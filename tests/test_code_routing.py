import sys,json,unittest
from pathlib import Path
from unittest.mock import Mock,patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import agent_workflow as a
class CodeRouteTests(unittest.TestCase):
 def prepared(self,text,role='买家'):return {'messages':[{'角色':role,'message_text':text,'evidence_id':'m1'}]}
 def test_clear_refund(self):self.assertEqual(a.code_route(self.prepared('退款还没收到'))['agent'],'refund')
 def test_health_overrides_refund(self):self.assertEqual(a.code_route(self.prepared('用了过敏在医院，退款还没收到'))['agent'],'generalist')
 def test_abstentions(self):
  for text in ['退款还没收到，另外快递丢了','不要退款了','退款还没收到，想换货','想买套装','退款还没收到，敏感肌用什么']:
   self.assertIsNone(a.code_route(self.prepared(text)))
  self.assertIsNone(a.code_route(self.prepared('退款还没收到','客服')))
 def test_full_message_abstains_on_unmatched_clauses(self):
  for text in ['退款还没收到，帮我推荐一款面霜','退款还没收到，发票开错了','退款还没收到，我的账号也登录不了','退款还没收到，收货地址也要修改','退款还没收到，用了以后脸上脱皮灼热','我不是问退款进度，我想问积分怎么用','如果退款没到账应该怎么办','页面写着退款没到账，但钱已经收到了','退款还没收到。哪种精华适合我？','退款还没收到，眼皮肿起来了']:
   with self.subTest(text=text):self.assertIsNone(a.code_route(self.prepared(text)))
 def test_polite_full_message(self):
  for text in ['您好，我的退款还没到账，谢谢','这笔退款什么时候到账？','退款到账了，但少了12.50元。']:
   with self.subTest(text=text):self.assertEqual(a.code_route(self.prepared(text))['agent'],'refund')
 def test_no_model_for_code_route(self):
  trace=Mock()
  with patch.object(a,'CODE_ROUTING_ENABLED',True):route,completion=a.route_case(None,'fake',trace,self.prepared('退款还没收到'))
  self.assertIsNone(completion);trace.complete.assert_not_called();self.assertEqual(route['evidence_ids'],['m1'])
if __name__=='__main__':unittest.main()
