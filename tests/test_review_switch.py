"""The Qwen review step is a per-request switch. analyse_case keeps review on by default; the website routes use
backend.WEBSITE_REVIEW (off, the official setting) when a request sends no setting. Fake model; no Qwen calls."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import result_reuse
import staff_practice
import test_evaluation_plumbing as plumbing
from test_workstation_log_mode import FAKE, post


def analyse(**kwargs):
    """Run one analysis with a fake client; return (result, requests sent to the model, trace)."""
    requests = []

    def create(**kw):
        requests.append(kw)
        return NS(id='fake', model='fixture', usage=NS(prompt_tokens=1, completion_tokens=1, total_tokens=2),
                  choices=[NS(message=NS(content=json.dumps(plumbing.answer())), finish_reason='stop')])
    client = NS(chat=NS(completions=NS(create=create)))
    with tempfile.TemporaryDirectory() as temp, \
            patch.object(backend, 'ROOT', Path(temp)), \
            patch.object(backend, 'load_dataset', return_value=plumbing.dataset()), \
            patch.object(backend, 'qwen_config', return_value=('SECRET', 'https://example.invalid', 'fixture')), \
            patch.object(backend, 'OpenAI', return_value=client):
        result = backend.analyse_case('FIXTURE', 'm2', 'text', **kwargs)
        trace = json.loads((Path(temp) / 'evaluation/runs' / result['run_id'] / 'trace.json').read_text(encoding='utf-8'))
    return result, requests, trace


class ReviewSwitchTests(unittest.TestCase):
    def test_review_off_makes_one_model_call_and_still_applies_the_code_checks(self):
        result, requests, trace = analyse(review_enabled=False)
        self.assertEqual(len(requests), 1)
        self.assertEqual(result['review']['passes'], 1)
        self.assertIn('review switched off', result['review']['method'])
        self.assertIn('guardrails', result['review'])
        self.assertEqual(result['usage']['total_tokens'], 2)
        self.assertEqual(set(result['analysis']), backend.REQUIRED_OUTPUT_KEYS)
        stages = trace['stages']
        self.assertEqual(stages['review'], {'enabled': False})
        self.assertNotIn('reviewed_analysis', stages)
        for stage in ('initial_analysis', 'guardrail_audit', 'post_guardrails'):
            self.assertIn(stage, stages)

    def test_review_stays_on_by_default(self):
        result, requests, trace = analyse()
        self.assertEqual(len(requests), 2)
        self.assertEqual(result['review']['passes'], 2)
        self.assertIn('same-model evidence review', result['review']['method'])
        self.assertEqual(trace['stages']['review'], {'enabled': True})
        self.assertIn('reviewed_analysis', trace['stages'])


class ReviewSwitchRequestTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.store = patch.object(result_reuse, 'STORE', Path(self.temp.name) / 'store')
        self.store.start()
        self.fingerprint = patch.object(result_reuse, 'fingerprint', return_value=('a' * 64, {}))
        self.fingerprint.start()

    def tearDown(self):
        self.fingerprint.stop(); self.store.stop(); self.temp.cleanup()

    def test_request_passes_the_setting_and_defaults_to_the_official_setting(self):
        self.assertIs(backend.WEBSITE_REVIEW, False)
        with patch.object(backend, 'analyse_case', return_value=dict(FAKE)) as model:
            post({'case_id': 'S00005'})
            self.assertIs(model.call_args.kwargs['review_enabled'], False)
            post({'case_id': 'S00005', 'review_enabled': True})
            self.assertIs(model.call_args.kwargs['review_enabled'], True)

    def test_non_boolean_setting_rejected_without_model_call(self):
        with patch.object(backend, 'analyse_case') as model:
            sent = post({'case_id': 'S00005', 'review_enabled': 'no'})
        model.assert_not_called()
        self.assertEqual(sent['status'], 400)


class WebsiteReviewSettingTests(unittest.TestCase):
    """4 October 2026: every website route runs the official setting (review off) unless a request says otherwise."""

    def test_the_free_lookup_reads_review_off_results(self):
        handler = backend.ServiceStudioHandler.__new__(backend.ServiceStudioHandler)
        handler.path = '/api/saved-analysis?case_id=S00005'
        sent = {}
        handler.send_json = lambda status, data: sent.update(status=status, data=data)
        with patch.object(result_reuse, 'saved', return_value=None) as saved:
            handler.do_GET()
        self.assertEqual(saved.call_args.args, ('S00005', None, 'mapped', False))
        self.assertIs(saved.call_args.kwargs['review_enabled'], False)
        self.assertEqual(sent['data'], {'available': False, 'result': None})

    def test_staff_practice_runs_and_looks_up_with_review_off(self):
        case = 'PRACTICE_ONLY_DELIVERY_01'
        with patch.object(backend, 'analyse_case', return_value=dict(FAKE)) as model:
            staff_practice.analyse(case)
        self.assertIs(model.call_args.kwargs['review_enabled'], False)
        with patch.object(result_reuse, 'run', return_value=dict(FAKE)) as run, patch.object(result_reuse, 'saved', return_value=None) as saved:
            staff_practice.analyse(case, 'prefer')
            staff_practice.saved(case)
        self.assertIs(run.call_args.kwargs['review_enabled'], False)
        self.assertIs(saved.call_args.kwargs['review_enabled'], False)

    def test_no_website_text_still_says_two_calls(self):
        dist = Path(__file__).resolve().parents[1] / 'dist'
        one_call = ('2 billable', 'Two Qwen calls', 'about 2 Qwen calls', '2 次计费', '两次 Qwen 调用', '约 2 次 Qwen 调用', 'review retry', '复核重试')
        # The comparison page makes two calls in all: one comparator call and one full-system call.
        stale = {'app.js': one_call, 'todo.js': one_call, 'classic.html': one_call,
                 'practice.js': ('3 billable', '3 次计费', 'two full-system calls', '完整系统 2 次', '复核校验重试')}
        for name, phrases in stale.items():
            text = (dist / name).read_text(encoding='utf-8')
            for old in phrases:
                with self.subTest(file=name, text=old):
                    self.assertFalse(old in text, f'{name} still says {old!r}')


class ReviewSwitchSavedResultTests(unittest.TestCase):
    CASE = 'PRACTICE_ONLY_DELIVERY_01'

    def test_review_on_and_off_are_saved_separately(self):
        data, cutoff = staff_practice._inputs(self.CASE)
        args = (self.CASE, cutoff, 'text', False, data)
        on, components = result_reuse.fingerprint(*args)
        off, off_components = result_reuse.fingerprint(*args, review_enabled=False)
        self.assertNotEqual(on, off)
        self.assertIs(components['review_enabled'], True)
        self.assertIs(off_components['review_enabled'], False)
        self.assertEqual(result_reuse.fingerprint(*args, review_enabled=True)[0], on)


if __name__ == '__main__':
    unittest.main()
