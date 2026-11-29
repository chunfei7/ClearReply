"""What staff see when the model API fails. Uses fake failures only; no Qwen calls."""
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from types import SimpleNamespace

from openai import APIConnectionError, APIStatusError, APITimeoutError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend

# Minimal stand-ins, so the test works with any openai/httpx version.
REQUEST = SimpleNamespace(method='POST', url='https://example.invalid/v1/chat/completions')


def status_error(code):
    return APIStatusError('fake', response=SimpleNamespace(status_code=code, request=REQUEST, headers={}), body=None)


def post(payload):
    handler = backend.ServiceStudioHandler.__new__(backend.ServiceStudioHandler)
    body = json.dumps(payload).encode()
    handler.path = '/api/analyse-case'
    handler.headers = {'Content-Length': str(len(body))}
    handler.rfile = io.BytesIO(body)
    sent = {}
    handler.send_json = lambda status, data: sent.update(status=int(status), data=data)
    handler.do_POST()
    return sent


class ApiFailureTests(unittest.TestCase):
    def check(self, exc, status, words):
        with patch.object(backend, 'analyse_case', side_effect=exc):
            sent = post({'case_id': 'S00005'})
        self.assertEqual(sent['status'], status)
        self.assertTrue(sent['data']['nothing_sent'])
        for word in words:
            self.assertIn(word, sent['data']['error'])
        self.assertNotIn('SECRET', json.dumps(sent['data']))
        return sent['data']

    def test_wrong_api_key(self):
        self.check(status_error(401), 502, ['API key', 'DASHSCOPE_API_KEY'])

    def test_model_not_found(self):
        self.check(status_error(404), 502, ['DASHSCOPE_MODEL'])

    def test_rate_limit(self):
        self.check(status_error(429), 502, ['quota'])

    def test_server_error(self):
        self.check(status_error(503), 502, ['server error'])

    def test_timeout_is_not_reported_as_connection_failure(self):
        self.check(APITimeoutError(request=REQUEST), 504, ['did not respond'])

    def test_network_failure(self):
        self.check(APIConnectionError(request=REQUEST), 502, ['Could not connect'])

    def test_missing_configuration(self):
        self.check(RuntimeError('Missing .env setting: DASHSCOPE_API_KEY'), 503, ['DASHSCOPE_API_KEY'])

    def test_invalid_model_output(self):
        self.check(RuntimeError('Qwen did not return valid JSON'), 503, ['valid JSON'])

    def test_failure_log_run_id_is_reported(self):
        exc = RuntimeError('Review failed output validation twice')
        exc.run_id = 'RUN-FAIL-1'
        data = self.check(exc, 503, ['validation'])
        self.assertEqual(data['run_id'], 'RUN-FAIL-1')

    def test_analyse_case_attaches_run_id_and_logs_failure(self):
        # ROOT points at a temporary folder so the trace never runs git on the real repository.
        with tempfile.TemporaryDirectory() as temp:
            with patch.object(backend, 'ROOT', Path(temp)), \
                    patch.object(backend, '_analyse_case', side_effect=RuntimeError('boom')):
                with self.assertRaises(RuntimeError) as caught:
                    backend.analyse_case('S00005', trace_directory=temp)
            run_id = caught.exception.run_id
            trace = json.loads((Path(temp) / run_id / 'trace.json').read_text(encoding='utf-8'))
            self.assertEqual(trace['status'], 'failed')

    def test_failed_practice_run_is_not_saved_for_reuse(self):
        import result_reuse
        with tempfile.TemporaryDirectory() as temp, \
                patch.object(result_reuse, 'STORE', Path(temp) / 'store'), \
                patch.object(result_reuse, 'fingerprint', return_value=('b' * 64, {})), \
                patch.object(backend, 'analyse_case', side_effect=APITimeoutError(request=REQUEST)):
            sent = post({'case_id': 'S00005', 'reuse': 'prefer', 'log': 'practice'})
            self.assertEqual(sent['status'], 504)
            self.assertFalse((Path(temp) / 'store').exists())


if __name__ == '__main__':
    unittest.main()
