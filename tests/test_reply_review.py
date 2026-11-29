import sys,unittest,copy
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from quality_guardrails import reply_review_warnings,apply_guardrails
from agent_workflow import SPECIALISTS
class ReplyReviewTests(unittest.TestCase):
 def check(self,customer,reply):
  a={'draft_reply':reply};p={'messages':[{'角色':'买家','message_text':customer}]};before=copy.deepcopy(a)
  result=reply_review_warnings(a,p);self.assertEqual(a,before);return result
 def test_internal_identity_flagged(self):
  for reply in ['您好，我是退款专员。','I am your refund specialist.']:
   self.assertTrue(any('identity' in x for x in self.check('退款进度如何',reply)))
 def test_future_colleague_not_identity(self):self.assertEqual(self.check('退款进度如何','我会先核实记录，再请负责同事协助。'),[])
 def test_apology_present(self):self.assertEqual(self.check('我用了面膜脸红肿刺痛','很抱歉让您经历这些不适。我会核实资料。'),[])
 def test_neutral_enquiries(self):
  for text in ['想买套装送人','我是敏感肌，这个会过敏吗？','请问退款进度如何？']:
   self.assertEqual(self.check(text,'您好，我会为您核实。'),[])
 def test_waiting_complaint(self):self.assertTrue(any('apology' in x for x in self.check('等了一周还没收到退款，急死了','我会查看退款记录。')))
 def test_both_specialists_have_role_boundary(self):
  for prompt in SPECIALISTS.values():self.assertIn('internal specialist role',prompt)
if __name__=='__main__':unittest.main()
