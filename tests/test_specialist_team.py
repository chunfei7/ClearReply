"""Specialist team (workflow multi-agent-v2). No paid calls: a fake model drives the real Qwen-Agent
loop, which calls the real MCP tool server over stdio."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
# The hand-written team only: specialists grown on this computer (team-growth/) must not change these tests.
os.environ.setdefault('CLEARREPLY_GROWTH_STORE', tempfile.mkdtemp())
import backend  # noqa: E402
import business_records as br  # noqa: E402
import specialist_team as st  # noqa: E402

CASE, ORDER = 'S10001', '7300110001000000001'      # 退款迟迟不到账
SERVER_TOOLS = set(br.TOOLS)
API_KEYS = {'model', 'messages', 'stream', 'stream_options', 'temperature', 'extra_body', 'tools', 'response_format', 'seed'}


def chunk(content=None, tool=None, usage=None):
    if usage:
        return NS(choices=[], usage=NS(prompt_tokens=100, completion_tokens=20, total_tokens=120))
    delta = NS(content=content)
    if tool:
        delta.tool_calls = [NS(id='call-1', function=NS(name=tool[0], arguments=json.dumps(tool[1])))]
    return NS(choices=[NS(delta=delta)], usage=None)


class FakeModel:
    """Plays scripted turns per agent name; records every request's keyword arguments."""
    def __init__(self, script):
        self.script, self.requests = {k: list(v) for k, v in script.items()}, []

    def install(self, agent, calls, label):
        turns = self.script[label]          # shared, so a wrap-up turn continues the same script

        def create(*args, **kwargs):
            self.requests.append((label, kwargs))
            turn = turns.pop(0)
            return iter([chunk(**turn), chunk(usage=True)])
        agent.llm._chat_complete_create = create
        REAL_METER(agent, calls, label)


REAL_METER = st._meter


def first_message(case_id):
    return backend.prepare_case(case_id)['messages'][0]['evidence_id']


class RosterAndRecords(unittest.TestCase):
    def test_packing_record_is_bound_to_the_case_and_cutoff_and_adds_new_facts(self):
        case = next(c for c in br.dataset()['cases'] if c['subscene'] == '漏发赠品' and c['orders'] and c['orders'][0].get('赠品'))
        order = case['orders'][0]
        record = br.get_fulfilment_record(case['id'], case['messages'][-1]['发送时间'], order['订单号'])
        self.assertTrue(record['found'] and record['synthetic'])
        self.assertTrue(record['lines'][0]['batch_code'])                       # not in the chat or the order
        gift = next(line for line in record['lines'] if line['line'] == 'gift')
        self.assertEqual((gift['ordered'], gift['scanned']), (1, 0))
        self.assertNotIn('case_id', record)
        self.assertFalse(br.get_fulfilment_record(case['id'], order['下单时间'], order['订单号'])['found'])   # not packed yet
        with self.assertRaises(ValueError):
            br.get_fulfilment_record(CASE, '2026-12-31 00:00:00', order['订单号'])                             # another case's order
        self.assertIn('get_fulfilment_record', SERVER_TOOLS)



    def test_a_promise_or_offer_staff_added_is_never_passed_to_another_case(self):
        import reply_memory as rm
        promises = ['我们会全额退款给您', '明天给您答复', '24小时回复您', '给您重新发货', '运费由我们承担', '给您补偿20元',
                    '送您一张优惠券', '我们保证三天内到账', '核实后为您退款', '这边给您再寄一瓶', '今天内处理好', '三个工作日处理完',
                    '邮费我们报销', '一定帮您解决', '款项很快到账', '已于［日期］发出']
        for phrase in promises:
            with self.subTest(phrase=phrase):
                self.assertEqual(rm._safe_added({'added': [phrase]}), [])
        # Wording that promises nothing still travels: apology, empathy, a check, a soft "we will get back to you".
        harmless = ['让您久等了真的很抱歉', '非常理解您着急的心情', '我会联系财务核实', '有结果马上回复您']
        self.assertEqual(rm._safe_added({'added': harmless}), harmless)



    def test_prepared_action_needs_an_allowed_type_and_staff_approval(self):
        import os
        import prepared_actions as pa
        team = st.load_roster()
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, {'CLEARREPLY_DEMO_STORE': temp}):
            raw = {'type': 'refund_investigation', 'summary': '客户称退款七天未到账，请财务核实打款记录。', 'evidence_ids': ['M1', 'NOT-VISIBLE']}
            proposal = pa.validate(raw, team['refund'], {'M1'}, CASE, 'cutoff')
            self.assertEqual(proposal['evidence_ids'], ['M1'])               # evidence the specialist could not see is dropped
            self.assertEqual(proposal['status'], 'awaiting_staff_approval')
            self.assertIsNone(pa.validate(raw, team['logistics'], {'M1'}, CASE, 'cutoff'))        # not on that specialist's list
            self.assertIsNone(pa.validate(dict(raw, type='issue_refund'), team['refund'], {'M1'}, CASE, 'cutoff'))
            self.assertIsNone(pa.validate(None, team['refund'], {'M1'}, CASE, 'cutoff'))
            self.assertEqual(pa.created_for_case(CASE), {})                   # proposing creates nothing
            with self.assertRaises(ValueError):
                pa.approve(proposal['proposal_id'], proposal['summary'], False)
            with self.assertRaises(ValueError):
                pa.approve('0' * 20, proposal['summary'], True)               # only stored proposals can be approved
            first = pa.approve(proposal['proposal_id'], '客户称退款七天未到账，请财务核实打款记录（已编辑）。', True)
            again = pa.approve(proposal['proposal_id'], proposal['summary'], True)
            self.assertTrue(first['ticket_id'].startswith('DEMO-ACT-'))
            self.assertEqual(again['ticket_id'], first['ticket_id'])          # approving twice does not create two tickets
            self.assertTrue(again['reused'])
            self.assertIn('已编辑', pa.created_for_case(CASE)[proposal['proposal_id']]['summary'])
            handoff = pa.safety_handoff(team['health_safety'], ['M1'], CASE, 'cutoff')
            self.assertEqual((handoff['type'], handoff['added_by']), ('safety_handoff', 'fixed rule'))
            self.assertIn('不适', handoff['summary'])
            question = pa.safety_handoff(team['health_safety'], ['M1'], CASE, 'cutoff', enquiry=True)
            self.assertIn('孕期', question['summary'])                         # a pregnancy question is not reported as a reaction
            self.assertIn('未提到任何不适', question['summary'])
        self.assertEqual(pa.allowed_for(team['product_advisor']), [])
        self.assertIn('null', pa.prompt_block(team['generalist']))


    def test_pregnancy_question_is_an_enquiry_but_any_symptom_makes_it_a_reaction(self):
        self.assertTrue(st.health_enquiry_only('孕妇能用吗'))
        self.assertTrue(st.health_enquiry_only('哺乳期可以用这个精华吗'))
        self.assertFalse(st.health_enquiry_only('我怀孕了，用了以后脸发红'))
        self.assertFalse(st.health_enquiry_only('快递怎么还没到'))

    def test_every_specialist_may_make_all_the_lookups_its_rules_list(self):
        team = st.load_roster()
        for spec in team.values():
            limit = st.lookup_limit(spec)
            named = {tool for tool in spec['tools'] if tool in spec['rules']}
            self.assertGreaterEqual(limit, len(named), spec['id'])           # the stated limit never forces a required lookup to be skipped
            self.assertLess(limit, st.MAX_TURNS_PER_SPECIALIST, spec['id'])  # and one turn is always left to answer

    def test_member_profile_is_available_for_recommendations_and_bonus_gifts(self):
        team = st.load_roster()
        self.assertIn('get_member_account', team['product_advisor']['tools'])
        self.assertIn('get_member_account', team['replacement']['tools'])

    def test_eight_specialists_each_with_own_rules_knowledge_and_known_tools(self):
        team = st.load_roster()
        self.assertEqual(len(team), 8)
        for spec in team.values():
            self.assertIn('## Never', spec['rules'])
            self.assertTrue(spec['tools'] and set(spec['tools']) <= SERVER_TOOLS)
            self.assertTrue(spec['knowledge']['policy_lines'] or spec['knowledge']['sources'])
        self.assertEqual(len({s['rules'] for s in team.values()}), 8)




    def test_points_balance_ignores_later_redemptions(self):
        case = next(c for c in br.dataset()['cases'] if c['subscene'] == '积分兑换咨询')
        last = case['messages'][-1]['发送时间']
        now = br.get_member_account(case['id'], last)
        self.assertTrue(now['history'])
        redeemed = now['history'][0]['at']
        earlier = br.get_member_account(case['id'], redeemed[:10] + ' 00:00:00')
        self.assertEqual(earlier['points'] - now['points'], 500)

    def test_reuse_fingerprint_covers_the_policy_and_source_files(self):
        import result_reuse
        _, components = result_reuse.fingerprint(CASE, None, 'mapped', False, workflow='multi-agent-v2')
        self.assertIn('knowledge/sample_policy.json', components['specialist_team_sha256'])
        self.assertIn('knowledge/sources.json', components['specialist_team_sha256'])

    def test_policy_and_sources_are_real_files_not_synthetic(self):
        self.assertFalse(br.lookup_policy('退款多久到账')['synthetic'])
        self.assertTrue(br.lookup_policy('退款多久到账')['lines'])
        self.assertFalse(br.search_sources('不良反应')['synthetic'])


class Routing(unittest.TestCase):
    def setUp(self):
        self.team = st.load_roster()
        self.prepared = backend.prepare_case(CASE)
        self.mid = self.prepared['messages'][0]['evidence_id']

    def test_no_upper_limit_on_specialists(self):
        raw = json.dumps({'specialists': [{'id': i, 'task': 't', 'evidence_ids': [self.mid]} for i in self.team]})
        self.assertEqual(len(st.validate_route(raw, self.team, self.prepared)['specialists']), 8)

    def test_unknown_duplicate_and_future_ids_are_dropped(self):
        raw = json.dumps({'specialists': [{'id': 'execute_refund'}, {'id': 'refund', 'evidence_ids': ['future', self.mid]},
                                          {'id': 'refund'}]})
        picked = st.validate_route(raw, self.team, self.prepared)['specialists']
        self.assertEqual([p['id'] for p in picked], ['refund'])
        self.assertEqual(picked[0]['evidence_ids'], [self.mid])

    def test_invalid_output_falls_back_to_generalist(self):
        picked = st.validate_route('not json', self.team, self.prepared)['specialists']
        self.assertEqual([p['id'] for p in picked], ['generalist'])

    def test_health_wording_always_adds_health_safety(self):
        prepared = dict(self.prepared, messages=[dict(self.prepared['messages'][0], message_text='用了以后脸上红肿，还有退款没到')])
        raw = json.dumps({'specialists': [{'id': 'refund', 'task': 't'}]})
        picked = st.validate_route(raw, self.team, prepared)['specialists']
        self.assertEqual([p['id'] for p in picked], ['refund', 'health_safety'])
        self.assertEqual(picked[1]['added_by'], 'fixed rule')
        self.assertEqual(picked[1]['words'], ['红肿'])                     # the customer's words that triggered it, for the workstation's message tags


class EndToEnd(unittest.TestCase):

    def test_specialist_that_stops_mid_search_gets_one_wrap_up_turn_without_tools(self):
        finding = {'issue_type': '礼品推荐', 'findings': [{'point': '目录中有可选商品', 'evidence_ids': ['DEMO-PROD-CR60601']}],
                   'checks_needed': [], 'customer_reply_points': ['询问预算'], 'must_not_say': [], 'needs_staff': False, 'urgent': False}
        fake = FakeModel({'product_advisor': [
            {'tool': ('records-get_product_info', {'sku_or_name': '套装'})},
            {'content': '让我再搜索一下是否有其他套装产品：'},
            {'content': json.dumps(finding, ensure_ascii=False)}]})
        calls, early = [], []
        with patch.object(st, '_meter', fake.install):
            report = st.run_specialist(st.load_roster()['product_advisor'], '推荐礼品', backend.prepare_case('S10010'),
                                       st._llm_cfg('fake', 'k', 'https://example.invalid/v1'), calls,
                                       on_lookup=lambda results: early.append((len(fake.requests), results)))
        self.assertTrue(report['wrapped_up'])
        # The lookup is handed over as soon as its record is back, before the specialist writes anything further.
        self.assertEqual([(seen, [r['tool'] for r in results]) for seen, results in early], [(1, ['get_product_info'])])
        self.assertIn('result', early[0][1][0])
        self.assertIsNone(report['parse_error'])
        self.assertEqual(report['findings']['issue_type'], '礼品推荐')
        last = fake.requests[-1][1]
        self.assertNotIn('tools', last)                       # the wrap-up turn cannot call tools
        self.assertIn('tool_results_so_far', last['messages'][-1]['content'])
        self.assertEqual(len(calls), 3)


    def test_team_board_index_gives_warehouse_and_shared_batches_without_held_out_cases(self):
        import business_records as br
        held_out = {'S00018', 'S00009', 'S00012', 'S00026', 'S00028', 'S00070', 'S00092', 'S00095'}
        index = br.operations_index(held_out)
        self.assertTrue(index['synthetic'])
        self.assertFalse(held_out & set(index['by_case']))
        self.assertTrue(index['by_case']['S10009']['warehouses'])
        seen = {}
        for case_id, entry in index['by_case'].items():
            for batch in entry['batches']:
                seen.setdefault((batch['sku'], batch['batch_code']), set()).add(case_id)
        self.assertTrue(any(len(cases) > 1 for cases in seen.values()))          # orders of one product share a batch
        self.assertLessEqual(max(len({code for sku, code in seen if sku == s}) for s in {sku for sku, _ in seen}), 2)

    def test_progress_lists_a_specialist_once_and_replaces_its_early_entry(self):
        import analysis_progress as ap
        ap.start('CASE-P')
        ap.add_specialist('CASE-P', {'id': 'refund', 'partial': True, 'tool_results': [{'tool': 'get_refund_record'}]})
        ap.add_specialist('CASE-P', {'id': 'logistics', 'partial': True, 'tool_results': []})
        ap.add_specialist('CASE-P', {'id': 'refund', 'tool_results': [{'tool': 'get_refund_record'}], 'checks_needed': ['x']})
        seen = {s['id']: s for s in ap.read('CASE-P')['specialists']}
        self.assertEqual(len(ap.read('CASE-P')['specialists']), 2)
        self.assertNotIn('partial', seen['refund'])
        self.assertTrue(seen['logistics']['partial'])

    def test_official_logging_is_refused(self):
        with self.assertRaises(ValueError):
            backend.analyse_case(CASE, workflow='multi-agent-v3')


if __name__ == '__main__':
    unittest.main()
