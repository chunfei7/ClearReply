import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import result_reuse

FAKE = {'run_id': 'RUN-X', 'analysis': {}, 'usage': {'total_tokens': 10}}


def post(payload):
    handler = backend.ServiceStudioHandler.__new__(backend.ServiceStudioHandler)
    body = json.dumps(payload).encode()
    handler.path = '/api/analyse-case'
    handler.headers = {'Content-Length': str(len(body))}
    handler.rfile = io.BytesIO(body)
    sent = {}
    handler.send_json = lambda status, data: sent.update(status=status, data=data)
    handler.do_POST()
    return sent


class WorkstationLogModeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.store = patch.object(result_reuse, 'STORE', Path(self.temp.name) / 'store')
        self.store.start()
        self.fingerprint = patch.object(result_reuse, 'fingerprint', return_value=('a' * 64, {}))
        self.fingerprint.start()

    def tearDown(self):
        self.fingerprint.stop(); self.store.stop(); self.temp.cleanup()

    def test_practice_run_logs_outside_evaluation(self):
        with patch.object(backend, 'analyse_case', return_value=dict(FAKE)) as model:
            sent = post({'case_id': 'S00005', 'reuse': 'prefer', 'log': 'practice'})
        self.assertEqual(model.call_args.kwargs['trace_directory'], backend.ROOT / 'workstation-runs')
        self.assertEqual(sent['data']['log_mode'], 'practice')

    def test_official_run_keeps_evaluation_log_and_never_reuses(self):
        with patch.object(backend, 'analyse_case', return_value=dict(FAKE)) as model:
            post({'case_id': 'S00005', 'reuse': 'prefer', 'log': 'practice'})
            sent = post({'case_id': 'S00005', 'reuse': 'prefer', 'log': 'official'})
        self.assertEqual(model.call_count, 2)
        self.assertIsNone(model.call_args.kwargs['trace_directory'])
        self.assertFalse(sent['data']['reuse']['reused'])
        self.assertEqual(sent['data']['log_mode'], 'official')

    def test_practice_reuses_without_model_call(self):
        with patch.object(backend, 'analyse_case', return_value=dict(FAKE)) as model:
            post({'case_id': 'S00005', 'reuse': 'prefer', 'log': 'practice'})
            sent = post({'case_id': 'S00005', 'reuse': 'prefer', 'log': 'practice'})
        self.assertEqual(model.call_count, 1)
        self.assertTrue(sent['data']['reuse']['reused'])

    def test_default_request_unchanged(self):
        with patch.object(backend, 'analyse_case', return_value=dict(FAKE)) as model:
            sent = post({'case_id': 'S00005'})
        self.assertIsNone(model.call_args.kwargs['trace_directory'])
        self.assertNotIn('reuse', sent['data'])

    def test_invalid_log_mode_rejected_without_model_call(self):
        with patch.object(backend, 'analyse_case') as model:
            sent = post({'case_id': 'S00005', 'log': 'somewhere'})
        model.assert_not_called()
        self.assertEqual(sent['status'], 400)


if __name__ == '__main__':
    unittest.main()
