import copy
import unittest
import test_evaluation_plumbing as fixtures
import backend
import comparator
from priority_definitions import PRIORITY_DEFINITIONS
from quality_guardrails import apply_guardrails

class PriorityTests(unittest.TestCase):
    def test_shared_definitions_in_both_prompts(self):
        self.assertIn(PRIORITY_DEFINITIONS,backend.system_prompt())
        self.assertIn(PRIORITY_DEFINITIONS,comparator.PROMPT)

    def test_invalid_priority_rejected(self):
        for p in (None,{}, {'level':'urgent','explanation':'Needs attention','evidence_ids':['m1']}, {'level':'high','explanation':'','evidence_ids':['m1']}, {'level':'high','explanation':'Needs attention','evidence_ids':[]}):
            a=fixtures.answer();a['service_priority']=p
            with self.subTest(priority=p),self.assertRaises(RuntimeError):backend.validate_analysis(a)

    def test_priority_independent_of_risk_guardrails(self):
        a=fixtures.answer();a['service_priority']['level']='high'
        expected=copy.deepcopy(a['service_priority'])
        result,_=apply_guardrails(a,{'messages':[],'attachments':[],'time_checks':[]})
        self.assertEqual(result['potential_risk']['level'],'low')
        self.assertEqual(result['service_priority'],expected)
        backend.validate_analysis(result)

    def test_priority_citations_are_collected(self):
        a=fixtures.answer();a['service_priority']['evidence_ids']=['outside-cutoff']
        self.assertIn('outside-cutoff',comparator.citation_ids(a))

if __name__=='__main__':unittest.main()
