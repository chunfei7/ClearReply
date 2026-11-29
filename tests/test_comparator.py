"""No real competition cases, credentials or network calls."""
import json
import unittest
from unittest.mock import patch
import test_evaluation_plumbing as fixtures
import backend
import comparator
answer = fixtures.answer


class ComparatorTests(unittest.TestCase):
    setUp = fixtures.PlumbingTests.setUp
    write_manifest = fixtures.PlumbingTests.write_manifest
    fake_client = fixtures.PlumbingTests.fake_client

    def run_fake(self, outputs):
        requests = []
        client = self.fake_client(outputs, requests)
        with patch.object(backend, 'ROOT', self.root), patch.object(backend, 'qwen_config', return_value=('SECRET', 'https://example.invalid', 'fixture-model')), patch.object(backend, 'OpenAI', return_value=client) as factory:
            result = comparator.analyse_comparator('FIXTURE', 'm2')
        self.assertEqual(factory.call_args.kwargs['max_retries'], 0)
        return result, requests

    def test_same_input_as_full_system_one_call_no_rewrite(self):
        result, requests = self.run_fake([answer()])
        self.assertEqual(len(requests), 1)
        self.assertEqual(result['analysis'], answer())
        full_requests = []
        client = self.fake_client([answer(), answer()], full_requests)
        with patch.object(backend, 'ROOT', self.root), patch.object(backend, 'qwen_config', return_value=('SECRET', 'https://example.invalid', 'fixture-model')), patch.object(backend, 'OpenAI', return_value=client):
            backend.analyse_case('FIXTURE', 'm2')
        for key in ('model', 'temperature', 'max_tokens', 'response_format'):
            self.assertEqual(requests[0][key], full_requests[0][key])
        self.assertEqual(requests[0]['messages'][1], full_requests[0]['messages'][1])

    def test_invalid_schema_preserved_without_retry(self):
        result, requests = self.run_fake([{}])
        self.assertFalse(result['output_valid'])
        self.assertEqual(result['analysis'], {})
        self.assertEqual(len(requests), 1)

    def test_bad_citation_flagged_without_rewriting(self):
        output = answer()
        output['evidence'][0]['id'] = 'future'
        result, requests = self.run_fake([output])
        self.assertEqual(result['invalid_evidence_ids'], ['future'])
        self.assertEqual(result['analysis'], output)
        self.assertEqual(len(requests), 1)

    def test_failure_logged_without_retry(self):
        with self.assertRaises(RuntimeError): self.run_fake([RuntimeError('SECRET')])
        path = next((self.root/'evaluation/runs').glob('*/trace.json'))
        trace = json.loads(path.read_text(encoding='utf-8'))
        self.assertEqual(len(trace['calls']), 1)
        self.assertEqual(trace['status'], 'failed')
        self.assertFalse(trace['usage_complete'])
        self.assertNotIn('SECRET', path.read_text(encoding='utf-8'))

    def test_explicit_cutoff_required(self):
        with self.assertRaises(ValueError): comparator.analyse_comparator('FIXTURE', None)


if __name__ == '__main__': unittest.main()
