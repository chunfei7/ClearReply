import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace as NS
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import demo_store
import demo_mcp_client
import mcp_demo
import backend
import test_evaluation_plumbing as plumbing

class DemoTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.store=patch.object(demo_store,'STORE',Path(self.temp.name));self.store.start()
    def tearDown(self):
        self.store.stop();self.temp.cleanup()
    def test_workstation_case_is_isolated_and_bound_to_order(self):
        c=mcp_demo.workstation_case()
        self.assertEqual(c['id'],'DEMO-MCP-REFUND')
        self.assertEqual(c['messages'][0]['关联订单号'],demo_store.fixture()['order_id'])
        self.assertEqual(c['orders'][0]['订单号'],demo_store.fixture()['order_id'])
        with patch.object(mcp_demo,'run') as run:
            with self.assertRaises(ValueError):mcp_demo.workstation_run('S00005',True)
            with self.assertRaises(ValueError):mcp_demo.workstation_run(c['id'],False)
            run.assert_not_called()

    def test_cutoff_missing_and_unavailable(self):
        f=demo_store.fixture()
        record=demo_store.get_refund_status(f['order_id'],f['cutoff'])
        self.assertEqual(record['record']['evidence_id'],'DEMO-REFUND-002')
        self.assertNotIn('DEMO-REFUND-FUTURE',json.dumps(record))
        self.assertFalse(demo_store.get_refund_status(f['order_id'],f['cutoff'],'missing')['found'])
        self.assertFalse(demo_store.get_refund_status('unknown',f['cutoff'])['found'])
        with self.assertRaises(ValueError):demo_store.get_refund_status(f['order_id'],'2026-11-15T00:00:00+00:00')
        with self.assertRaises(RuntimeError):demo_store.get_refund_status(f['order_id'],f['cutoff'],'unavailable')
    def test_real_mcp_approval_and_idempotency(self):
        result=mcp_demo.run('delayed',False)
        self.assertEqual(result['model_calls'],0)
        self.assertEqual(result['tool_call']['transport'],'MCP stdio')
        self.assertEqual(set(result['tool_call']['available_tools']),{'get_refund_status','create_investigation_ticket'})
        p=result['proposal']
        with self.assertRaisesRegex(RuntimeError,'approval required'):
            demo_mcp_client.call('create_investigation_ticket',{'proposal_id':p['proposal_id']})
        with self.assertRaises(ValueError):mcp_demo.execute(p['proposal_id'],p['summary'],False)
        receipt=mcp_demo.execute(p['proposal_id'],p['summary'],True)
        again=mcp_demo.execute(p['proposal_id'],p['summary'],True)
        self.assertEqual(receipt['result']['ticket_id'],again['result']['ticket_id'])
        self.assertTrue(again['result']['reused'])
        with self.assertRaises(ValueError):mcp_demo.execute(p['proposal_id'],'Different approved summary text',True)
        with demo_store.db() as c:self.assertEqual(c.execute('SELECT COUNT(*) FROM tickets').fetchone()[0],1)
    def test_tool_failures_do_not_create_tickets(self):
        with self.assertRaisesRegex(RuntimeError,'lookup failed'):mcp_demo.run('unavailable',False)
        result=mcp_demo.run('ticket_failure',False);p=result['proposal']
        with self.assertRaisesRegex(RuntimeError,'no ticket created'):mcp_demo.execute(p['proposal_id'],p['summary'],True)
        with demo_store.db() as c:self.assertEqual(c.execute('SELECT COUNT(*) FROM tickets').fetchone()[0],0)
    def test_missing_record_has_no_fake_status(self):
        result=mcp_demo.run('missing',False)
        self.assertFalse(result['tool_call']['result']['found'])
        self.assertIn('couldn’t find',result['draft_reply'])
    def test_live_path_uses_shared_rules_and_tool_evidence(self):
        requests=[]
        def create(**kw):
            requests.append(kw)
            if len(requests)==1:value={'agent':'refund','reason':'Refund enquiry','evidence_ids':['DEMO-MESSAGE-001']}
            else:
                value=plumbing.answer()
                def rewrite(v):
                    if isinstance(v,dict):
                        for k,x in v.items():
                            if k=='evidence_ids':v[k]=['DEMO-MESSAGE-001']
                            elif k=='id':v[k]='DEMO-MESSAGE-001'
                            else:rewrite(x)
                    elif isinstance(v,list):
                        for x in v:rewrite(x)
                rewrite(value)
            return NS(id='fake',model='fake',usage=NS(prompt_tokens=10,completion_tokens=5,total_tokens=15),choices=[NS(message=NS(content=json.dumps(value)),finish_reason='stop')])
        client=NS(chat=NS(completions=NS(create=create)))
        with patch.object(backend,'qwen_config',return_value=('fake','https://example.invalid','fake')),patch.object(backend,'OpenAI',return_value=client):
            result=mcp_demo.run('delayed',True)
        self.assertEqual(result['model_calls'],2)
        self.assertEqual(result['usage']['total_tokens'],30)
        self.assertIn(backend.system_prompt(),requests[1]['messages'][0]['content'])
        self.assertIn('DEMO-REFUND-002',requests[1]['messages'][1]['content'])
        self.assertNotIn('DEMO-REFUND-FUTURE',requests[1]['messages'][1]['content'])
        self.assertIn('applied',result['guardrails'])
        with demo_store.db() as c:self.assertEqual(c.execute('SELECT COUNT(*) FROM tickets').fetchone()[0],0)

if __name__=='__main__':unittest.main()
