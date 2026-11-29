import json
import unittest
from unittest.mock import patch
import test_evaluation_plumbing as fixtures
import backend
import comparator
import practice


class PracticeTests(unittest.TestCase):
    setUp=fixtures.PlumbingTests.setUp
    write_manifest=fixtures.PlumbingTests.write_manifest
    fake_client=fixtures.PlumbingTests.fake_client

    def test_fixed_case_does_not_read_competition_dataset(self):
        with patch.object(backend,'load_dataset',side_effect=AssertionError('Competition data accessed')):
            p=backend.prepare_case('PRACTICE_ONLY_DELIVERY_01','practice-m2',practice.fixture())
        self.assertEqual(p['case_id'],'PRACTICE_ONLY_DELIVERY_01')
        self.assertEqual(len(p['messages']),2)

    def test_complete_comparison_equal_inputs(self):
        a=fixtures.answer()
        a['service_priority']['evidence_ids']=['practice-m1'];a['intent']['evidence_ids']=[];a['emotion']['evidence_ids']=[];a['potential_risk']['evidence_ids']=[];a['evidence']=[]
        requests=[]
        client=self.fake_client([a,a],requests)
        with patch.object(backend,'ROOT',self.root),patch.object(backend,'qwen_config',return_value=('secret','https://example.invalid','fixture')),patch.object(backend,'OpenAI',return_value=client),patch.object(backend,'load_dataset',side_effect=AssertionError('Competition data accessed')):
            result=practice.compare()
        self.assertTrue(result['same_evidence_and_first_pass_settings'])
        self.assertEqual(len(requests),2)  # website setting: review off, so one call each
        self.assertEqual(result['results']['comparator']['calls'],1)
        self.assertEqual(result['results']['full_system']['calls'],1)

    def test_failure_retains_other_result_and_releases_lock(self):
        with patch.object(comparator,'analyse_comparator',side_effect=RuntimeError('secret')),patch.object(backend,'analyse_case',side_effect=RuntimeError('secret')):
            result=practice.compare()
        self.assertNotIn('secret',json.dumps(result))
        self.assertIsNone(result['same_evidence_and_first_pass_settings'])
        self.assertFalse(practice._lock.locked())

    def test_concurrent_run_rejected(self):
        practice._lock.acquire()
        try:
            with self.assertRaises(RuntimeError):practice.compare()
        finally:practice._lock.release()

if __name__=='__main__':unittest.main()
