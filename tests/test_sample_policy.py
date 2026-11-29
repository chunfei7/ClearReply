"""Sample shop policy for staff only: the file, the keyword lookup, the sentences staff can add to a reply, and proof
that the analysis never receives a policy line. Fixtures and a fake model only."""
import json
import re
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import knowledge
import sample_policy
import test_evaluation_plumbing as plumbing
from quality_guardrails import REPLY_LAW

ROOT = Path(__file__).resolve().parents[1]
TODAY = date(2026, 10, 4)
DATA, _ = sample_policy.load(ROOT)
LINES = {line['id']: line for line in DATA['lines']}
STAFF_ONLY = {'KB-POL-04', 'KB-POL-20', 'KB-POL-28'}


def prepared(*customer, others=()):
    messages = [{'evidence_id': f'c{i}', '角色': '买家', 'message_text': text} for i, text in enumerate(customer)]
    messages += [{'evidence_id': f'a{i}', '角色': role, 'message_text': text} for i, (role, text) in enumerate(others)]
    return {'case_id': 'X', 'cutoff_time': '2026-05-05 10:00:00', 'messages': messages}


def shown(*customer, today=TODAY, **kwargs):
    return sample_policy.staff_lines(ROOT, prepared(*customer, **kwargs), today)


def ids(*customer, **kwargs):
    return [line['id'] for line in shown(*customer, **kwargs)['lines']]


class PolicyFileTests(unittest.TestCase):
    def test_28_lines_with_unique_ids_label_and_required_fields(self):
        self.assertEqual(DATA['label'], '行业通用参考，非欧莱雅官方政策')
        self.assertEqual([line['id'] for line in DATA['lines']], [f'KB-POL-{n:02d}' for n in range(1, 29)])
        for line in DATA['lines']:
            with self.subTest(line=line['id']):
                self.assertTrue(line['title'].strip() and line['text'].strip() and line['topic'].strip())
                self.assertIs(type(line['tell_customer']), bool)
                self.assertIs(type(line['single_source']), bool)
                self.assertTrue(line['keywords'] and line['basis'])
                self.assertIsInstance(line['staff_note'], str)

    def test_every_source_is_a_catalogue_entry_or_an_allowed_page(self):
        catalogue = {row['id'] for row in knowledge.catalogue(ROOT)[0]['sources']}
        used = {key for line in DATA['lines'] for key in line['basis']}
        self.assertEqual(used - catalogue - set(DATA['pages']), set())
        self.assertEqual(set(DATA['pages']) - used, set())
        for key, page in DATA['pages'].items():
            with self.subTest(page=key):
                url = urlparse(page['url'])
                self.assertEqual(url.scheme, 'https')
                self.assertTrue(url.hostname in {'www.sephora.cn', 'help.jd.com'} or url.hostname.endswith('.gov.cn'))

    def test_staff_only_lines_and_the_parts_moved_to_staff_notes(self):
        self.assertEqual({line['id'] for line in DATA['lines'] if not line['tell_customer']}, STAFF_ONLY)
        # Agreed 4 October 2026: possible deductions, delay causes and excuses are staff notes, not customer wording.
        for line_id, hidden in {'KB-POL-05': '扣除', 'KB-POL-07': '银行', 'KB-POL-08': '节假日', 'KB-POL-09': '天气', 'KB-POL-17': '送完即止'}.items():
            with self.subTest(line=line_id):
                self.assertNotIn(hidden, LINES[line_id]['text'])
                self.assertIn(hidden, LINES[line_id]['staff_note'])

    def test_the_readable_copy_matches_the_file(self):
        readable = (ROOT / 'knowledge/SAMPLE_POLICY.md').read_text(encoding='utf-8')
        self.assertIn(DATA['label'], readable)
        for line in DATA['lines']:
            with self.subTest(line=line['id']):
                label = 'may be told' if line['tell_customer'] else 'staff-only'
                self.assertIn(f"**{line['id']} {line['title']}** · {label}", readable)
                self.assertIn(line['text'], readable)
                if line['staff_note']:
                    self.assertIn(line['staff_note'], readable)
                if line['tell_customer']:
                    self.assertIn('- Sentence staff can add: ' + line['reply_sentence'], readable)
        self.assertEqual(readable.count('- Sentence staff can add: '), 25)

    def test_no_case_answers_or_official_claims_in_the_file(self):
        text = (ROOT / 'knowledge/sample_policy.json').read_text(encoding='utf-8')
        self.assertNotIn('S000', text)
        self.assertNotIn('官方政策规定', text)


class ReplySentenceTests(unittest.TestCase):
    """The wording reference for staff. Written in advance and approved by Chunfei on 4 October 2026."""

    def test_25_lines_have_a_sentence_and_the_staff_only_lines_have_none(self):
        self.assertEqual(sum(1 for line in DATA['lines'] if line.get('reply_sentence')), 25)
        for line in DATA['lines']:
            with self.subTest(line=line['id']):
                self.assertEqual(bool(line.get('reply_sentence', '').strip()), line['tell_customer'])

    def test_no_sentence_uses_staff_only_wording_a_law_or_an_official_claim(self):
        hidden = {'KB-POL-05': '扣', 'KB-POL-07': '银行', 'KB-POL-08': '节假日', 'KB-POL-09': '天气', 'KB-POL-17': '送完即止'}
        for line in DATA['lines']:
            sentence = line.get('reply_sentence', '')
            with self.subTest(line=line['id']):
                for term in line.get('staff_terms', []) + [hidden.get(line['id'], '《')]:
                    self.assertNotIn(term, sentence)
                self.assertIsNone(re.search(REPLY_LAW, sentence))
                self.assertIsNone(re.search(r'官方|平台规定|政策规定', sentence))

    def test_a_sentence_keeps_the_period_of_its_line_and_adds_no_other(self):
        # 七天内 and 48小时内 come from the lines; no sentence brings a number its line does not have.
        # 第二天 (the next day, 次日 in the line) is not a period.
        period = r'[0-9]+|(?<!第)[一二两三四五六七八九十]+(?=天|日|小时)'
        for line in DATA['lines']:
            with self.subTest(line=line['id']):
                self.assertLessEqual(set(re.findall(period, line.get('reply_sentence', ''))), set(re.findall(period, line['text'])))


class LookupTests(unittest.TestCase):
    def test_return_question_finds_the_return_lines_with_their_sentences(self):
        result = shown('请问这款可以七天无理由退货吗？还没拆封')
        self.assertEqual([line['id'] for line in result['lines']][:2], ['KB-POL-01', 'KB-POL-02'])
        self.assertEqual(result['lines'][0]['text'], LINES['KB-POL-01']['text'])
        self.assertEqual(result['lines'][0]['reply_sentence'], LINES['KB-POL-01']['reply_sentence'])
        self.assertEqual((result['label'], result['seen_by_ai']), (DATA['label'], False))
        self.assertEqual(set(result['lines'][0]), {'id', 'topic', 'title', 'text', 'tell_customer', 'staff_note',
                                                   'reply_sentence', 'basis', 'single_source'})


    def test_at_most_three_lines_and_none_when_nothing_matches(self):
        self.assertEqual(len(ids('发票怎么开？直播间说送小样没收到赠品，积分呢，还有价保差价')), sample_policy.MAX_LINES)
        result = shown('在吗')
        self.assertEqual((result['lines'], result['reason']), ([], 'No matching policy line.'))

    def test_allergy_return_line_only_when_a_return_is_raised_and_it_has_no_sentence(self):
        self.assertNotIn('KB-POL-04', ids('用了以后脸过敏了，红肿刺痛'))
        line = next(l for l in shown('用了以后脸过敏了，我要退货')['lines'] if l['id'] == 'KB-POL-04')
        self.assertEqual((line['tell_customer'], line['reply_sentence']), (False, ''))
        self.assertTrue(line['staff_note'])

    def test_sensitive_skin_line_is_withheld_when_a_reaction_is_reported(self):
        self.assertIn('KB-POL-28', ids('我是敏感肌，这款能用吗'))
        self.assertNotIn('KB-POL-28', ids('我是敏感肌，用了以后全脸发红还痒'))


    def test_lines_are_withheld_after_the_review_date(self):
        result = shown('请问可以七天无理由退货吗', today=date(2026, 11, 4))
        self.assertEqual(result['lines'], [])
        self.assertIn('review date has passed', result['reason'])


class NeverSentToQwenTests(unittest.TestCase):
    """Gate 1 (4 October 2026): Qwen turned a policy line into a promise. The analysis has no policy input at all."""
    DATASET = {'cases': [{'id': 'FIXTURE', 'messages': [
        {'message_id': 'm1', '发送时间': '2026-05-05T10:00:00', '角色': '买家', 'message_text': '请问这款可以七天无理由退货吗？'}],
        'orders': [], 'tickets': [], 'attachments': []}]}

    def analyse(self, evidence_id='m1'):
        answer = plumbing.answer()
        answer['evidence'] = [{'id': evidence_id, 'supports': '客户询问七天无理由退货'}]
        requests = []

        def create(**kw):
            requests.append(kw)
            return NS(id='fake', model='fixture', usage=NS(prompt_tokens=1, completion_tokens=1, total_tokens=2),
                      choices=[NS(message=NS(content=json.dumps(answer, ensure_ascii=False)), finish_reason='stop')])
        client = NS(chat=NS(completions=NS(create=create)))
        with tempfile.TemporaryDirectory() as temp, \
                patch.object(backend, 'ROOT', Path(temp)), \
                patch.object(backend, 'load_dataset', return_value=self.DATASET), \
                patch.object(backend, 'qwen_config', return_value=('SECRET', 'https://example.invalid', 'fixture')), \
                patch.object(backend, 'OpenAI', return_value=client):
            result = backend.analyse_case('FIXTURE', 'm1', 'text', review_enabled=False)
        return result, requests

    def test_the_request_to_qwen_has_no_policy_text_although_a_line_matches(self):
        self.assertEqual(ids('请问这款可以七天无理由退货吗？'), ['KB-POL-01'])
        result, requests = self.analyse()
        system, user = (m['content'] for m in requests[0]['messages'])
        self.assertEqual(system, backend.system_prompt())
        for text in ('KB-POL', 'retrieved_policy', 'reply_sentence', LINES['KB-POL-01']['text']):
            self.assertNotIn(text, system + user)
        self.assertEqual(result['knowledge_sources'], [])
        self.assertNotIn('policy', result)

    def test_an_output_that_cites_a_policy_line_is_rejected(self):
        with self.assertRaisesRegex(RuntimeError, 'cited evidence outside the cutoff'):
            self.analyse('KB-POL-01')

    def test_the_analysis_takes_no_policy_switch(self):
        with self.assertRaises(TypeError):
            backend.analyse_case('FIXTURE', 'm1', 'text', policy_enabled=True)

    def test_the_policy_address_reads_the_case_up_to_its_stopping_point(self):
        with patch.object(backend, 'load_dataset', return_value=self.DATASET):
            lines = sample_policy.staff_lines(ROOT, backend.prepare_case('FIXTURE', 'm1'), TODAY)['lines']
            self.assertEqual([line['id'] for line in lines], ['KB-POL-01'])
            with self.assertRaisesRegex(ValueError, 'Unknown case_id'):
                backend.prepare_case('NOPE', 'm1')


if __name__ == '__main__':
    unittest.main()
