"""Section 9: duplicate-run protection, optional price settings and timing. No Qwen calls."""
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend

FAKE = {'run_id': 'RUN-U', 'analysis': {}, 'usage': {'input_tokens': 10, 'output_tokens': 5, 'total_tokens': 15}}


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


class DuplicateRunTests(unittest.TestCase):
    def tearDown(self):
        backend.RUNNING_CASES.clear()

    def test_second_request_for_a_running_case_is_refused_without_model_call(self):
        backend.RUNNING_CASES.add('S10001')
        with patch.object(backend, 'analyse_case') as model:
            sent = post({'case_id': 'S10001'})
        model.assert_not_called()
        self.assertEqual(sent['status'], 409)
        self.assertTrue(sent['data']['nothing_sent'])

    def test_other_cases_are_not_blocked_and_lock_is_released(self):
        backend.RUNNING_CASES.add('S10006')
        with patch.object(backend, 'analyse_case', return_value=dict(FAKE)) as model:
            sent = post({'case_id': 'S10001'})
        self.assertEqual(sent['status'], 200)
        model.assert_called_once()
        self.assertEqual(backend.RUNNING_CASES, {'S10006'})

    def test_lock_is_released_after_a_failure(self):
        with patch.object(backend, 'analyse_case', side_effect=RuntimeError('boom')):
            post({'case_id': 'S10001'})
        self.assertNotIn('S10001', backend.RUNNING_CASES)


class PriceConfigTests(unittest.TestCase):
    def config(self, **env):
        keys = ('DASHSCOPE_PRICE_INPUT_PER_MILLION', 'DASHSCOPE_PRICE_OUTPUT_PER_MILLION', 'DASHSCOPE_PRICE_CURRENCY')
        clean = {k: v for k, v in os.environ.items() if k not in keys}
        with patch.dict(os.environ, {**clean, **env}, clear=True), patch.object(backend, 'load_dotenv'):
            return backend.price_config()

    def test_no_prices_means_no_cost_shown(self):
        self.assertIsNone(self.config())

    def test_both_prices_required_and_numeric(self):
        self.assertIsNone(self.config(DASHSCOPE_PRICE_INPUT_PER_MILLION='0.2'))
        self.assertIsNone(self.config(DASHSCOPE_PRICE_INPUT_PER_MILLION='abc', DASHSCOPE_PRICE_OUTPUT_PER_MILLION='1'))
        self.assertIsNone(self.config(DASHSCOPE_PRICE_INPUT_PER_MILLION='-1', DASHSCOPE_PRICE_OUTPUT_PER_MILLION='1'))

    def test_valid_prices(self):
        self.assertEqual(self.config(DASHSCOPE_PRICE_INPUT_PER_MILLION='0.2', DASHSCOPE_PRICE_OUTPUT_PER_MILLION='0.8', DASHSCOPE_PRICE_CURRENCY='AUD'),
                         {'input_per_million': 0.2, 'output_per_million': 0.8, 'currency': 'AUD'})


class TimingTests(unittest.TestCase):
    def test_elapsed_seconds_reported(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(backend, 'ROOT', Path(temp)), \
                patch.object(backend, '_analyse_case', return_value={'usage': {}}):
            result = backend.analyse_case('S10001', trace_directory=temp)
        self.assertIsInstance(result['elapsed_seconds'], float)


if __name__ == '__main__':
    unittest.main()
