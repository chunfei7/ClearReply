import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import agent_workflow
import test_evaluation_plumbing as plumbing
from test_workstation_log_mode import post

class MultiAgentTests(unittest.TestCase):
    def run_case(self, route):
        requests = []
        def create(**kw):
            requests.append(kw)
            value = route if len(requests) == 1 else plumbing.answer()
            return NS(id='fake', model='fake', usage=NS(prompt_tokens=10, completion_tokens=5, total_tokens=15), choices=[NS(message=NS(content=json.dumps(value)), finish_reason='stop')])
        client = NS(chat=NS(completions=NS(create=create)))
        with tempfile.TemporaryDirectory() as temp, patch.object(backend, 'ROOT', Path(temp)), patch.object(backend, 'load_dataset', return_value=plumbing.dataset()), patch.object(backend, 'qwen_config', return_value=('fake','https://example.invalid','fake')), patch.object(backend, 'OpenAI', return_value=client):
            result = backend.analyse_case('FIXTURE', 'm2', 'text', workflow='multi-agent-v1')
            self.assertFalse((Path(temp)/'evaluation').exists())
            self.assertTrue((Path(temp)/'multi-agent-runs'/result['run_id']/'trace.json').exists())
        return result, requests

    def test_refund_route_budget_usage_and_shared_guardrails(self):
        result, requests = self.run_case({'agent':'refund','reason':'Refund query','evidence_ids':['m1']})
        self.assertEqual(len(requests), 2)
        self.assertEqual(result['usage']['total_tokens'], 30)
        self.assertEqual(result['workflow']['routing']['agent'], 'refund')
        self.assertIn('refund specialist', requests[1]['messages'][0]['content'])
        self.assertIn('guardrails', result['review'])
        self.assertNotIn('m3', json.loads(requests[0]['messages'][1]['content'])['messages'].__str__())

    def test_invalid_route_falls_back_without_extra_calls(self):
        for route in ({'agent':'execute_refund'}, {'agent':'refund','reason':'bad','evidence_ids':['future']}):
            result, requests = self.run_case(route)
            self.assertEqual(result['workflow']['routing']['agent'],'generalist')
            self.assertTrue(result['workflow']['routing']['fallback'])
            self.assertEqual(len(requests),2)

    def test_generalist(self):
        result, _ = self.run_case({'agent':'generalist','reason':'Uncertain','evidence_ids':['m1']})
        self.assertFalse(result['workflow']['routing']['fallback'])

    def test_official_experiment_rejected(self):
        with patch.object(backend,'analyse_case') as run:
            response = post({'case_id':'S10001','workflow':'multi-agent-v1','log':'official'})
        self.assertEqual(response['status'],400)
        run.assert_not_called()

    def test_practice_uses_workflow_scoped_saved_results(self):
        with patch.object(backend,'analyse_case',return_value={}) as run, patch('result_reuse.run', side_effect=lambda *a, **k: a[5]()) as reuse:
            response=post({'case_id':'S10001','workflow':'multi-agent-v1','log':'practice','reuse':'prefer'})
        self.assertEqual(response['status'],200)
        self.assertEqual(reuse.call_args.kwargs['workflow'], 'multi-agent-v1')
        self.assertFalse(reuse.call_args.kwargs['review_enabled'])
        self.assertEqual(run.call_args.kwargs['workflow'],'multi-agent-v1')
