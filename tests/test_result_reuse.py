import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import result_reuse
import staff_practice

CASE = 'PRACTICE_ONLY_DELIVERY_01'
FAKE = {'run_id': 'RUN-1', 'analysis': {'draft_reply': 'x'}, 'usage': {'total_tokens': 6805}}


class ResultReuseTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.store = patch.object(result_reuse, 'STORE', Path(self.temp.name) / 'analysis-reuse')
        self.store.start()

    def tearDown(self):
        self.store.stop()
        self.temp.cleanup()

    def test_store_is_outside_evaluation_and_web_root(self):
        real = result_reuse.backend.ROOT / 'analysis-reuse'
        self.assertNotIn('evaluation', real.parts)
        self.assertNotIn('dist', real.parts)

    def test_prefer_reuses_unchanged_result_without_model_call(self):
        with patch.object(staff_practice.backend, 'analyse_case', return_value=dict(FAKE)) as model:
            first = staff_practice.analyse(CASE, 'prefer')
            second = staff_practice.analyse(CASE, 'prefer')
        self.assertEqual(model.call_count, 1)
        self.assertFalse(first['reuse']['reused'])
        self.assertTrue(second['reuse']['reused'])
        self.assertEqual(second['reuse']['new_tokens'], 0)
        self.assertEqual(second['reuse']['original_run_id'], 'RUN-1')
        self.assertEqual(second['run_id'], 'RUN-1')

    def test_fresh_always_calls_model(self):
        with patch.object(staff_practice.backend, 'analyse_case', return_value=dict(FAKE)) as model:
            staff_practice.analyse(CASE, 'prefer')
            fresh = staff_practice.analyse(CASE, 'fresh')
        self.assertEqual(model.call_count, 2)
        self.assertFalse(fresh['reuse']['reused'])

    def test_changed_inputs_are_not_reused(self):
        with patch.object(staff_practice.backend, 'analyse_case', return_value=dict(FAKE)) as model:
            staff_practice.analyse(CASE, 'prefer')
            with patch.object(result_reuse.backend, 'system_prompt', return_value='changed prompt'):
                again = staff_practice.analyse(CASE, 'prefer')
        self.assertEqual(model.call_count, 2)
        self.assertFalse(again['reuse']['reused'])

    def test_other_case_does_not_receive_saved_result(self):
        with patch.object(staff_practice.backend, 'analyse_case', return_value=dict(FAKE)):
            staff_practice.analyse(CASE, 'prefer')
        self.assertIsNone(staff_practice.saved('PRACTICE_AU_PRODUCT_01'))
        self.assertTrue(staff_practice.saved(CASE)['reuse']['reused'])

    def test_free_lookup_never_calls_model(self):
        with patch.object(staff_practice.backend, 'analyse_case') as model:
            self.assertIsNone(staff_practice.saved(CASE))
            model.assert_not_called()

    def test_off_mode_does_not_store(self):
        with patch.object(staff_practice.backend, 'analyse_case', return_value=dict(FAKE)):
            staff_practice.analyse(CASE)
        self.assertFalse(result_reuse.STORE.exists())

    def test_invalid_mode_rejected(self):
        with patch.object(staff_practice.backend, 'analyse_case') as model:
            with self.assertRaises(ValueError):
                staff_practice.analyse(CASE, 'always')
            model.assert_not_called()

    def test_official_case_rejected_before_lookup(self):
        with self.assertRaises(ValueError):
            staff_practice.saved('S00005')


if __name__ == '__main__':
    unittest.main()
