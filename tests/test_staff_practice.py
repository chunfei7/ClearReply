import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import staff_practice

class StaffPracticeTests(unittest.TestCase):
    def test_only_independent_cases(self):
        data = staff_practice.display_dataset()
        self.assertEqual(len(data['cases']), 2)
        self.assertTrue(all(c['id'].startswith('PRACTICE_') for c in data['cases']))
        self.assertTrue(all(c['warnings'] for c in data['cases']))

    def test_cannot_run_official_case(self):
        with patch.object(staff_practice.backend, 'analyse_case') as model:
            with self.assertRaises(ValueError): staff_practice.analyse('S00005')
            model.assert_not_called()

    def test_fixed_cutoff_and_separate_log_directory(self):
        with patch.object(staff_practice.backend, 'analyse_case', return_value={'ok':True}) as model:
            staff_practice.analyse('PRACTICE_ONLY_DELIVERY_01')
            args, kwargs = model.call_args
            self.assertEqual(args, ('PRACTICE_ONLY_DELIVERY_01', 'practice-m2', 'text'))
            self.assertEqual(kwargs['trace_directory'], staff_practice.backend.ROOT/'staff-practice-runs')
            self.assertEqual(kwargs['dataset']['cases'][0]['id'], args[0])

    def test_duplicate_run_blocked(self):
        staff_practice._lock.acquire()
        try:
            with self.assertRaises(RuntimeError): staff_practice.analyse('PRACTICE_ONLY_DELIVERY_01')
        finally: staff_practice._lock.release()

if __name__ == '__main__': unittest.main()
