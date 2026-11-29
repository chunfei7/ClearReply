"""The growing specialist team (scripts/team_growth.py). No paid calls: the draft and the model are faked."""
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
sys.path.insert(0, str(ROOT / 'tests'))
os.environ['CLEARREPLY_GROWTH_STORE'] = tempfile.mkdtemp()      # never the real team-growth/ folder
import backend  # noqa: E402
import prepared_actions  # noqa: E402
import result_reuse  # noqa: E402
import specialist_team as st  # noqa: E402
import team_growth as tg  # noqa: E402
from test_specialist_team import FakeModel  # noqa: E402

LABEL = '空瓶回收'
DRAFT = {'name_en': 'Recycling specialist', 'name_zh': '空瓶回收专员',
         'covers': 'Questions about returning empty bottles and jars for recycling, and how to take part.',
         'job': 'Work out what the customer wants to recycle and what staff must confirm about the programme.',
         'check_first': ['Look up the shop policy for any recycling line (lookup_policy).', 'Check earlier contacts (get_customer_history).'],
         'never': ['Say which bottles are accepted unless a policy line says so.'],
         'hand_to_staff_when': ['The customer asks where to send bottles.'],
         'tools': ['lookup_policy', 'get_customer_history', 'get_related_products', 'delete_everything'],
         'policy_lines': ['KB-POL-15', 'KB-POL-NOPE'], 'sources': ['KB-NOPE'],
         'knowledge': [{'title': '可回收的空瓶', 'text': '本店正装产品的玻璃瓶和塑料瓶可以参加回收，小样和试用装不参加。'},
                       {'title': '回收方式', 'text': '顾客把空瓶洗净晾干后寄回，或在下次下单时备注随包裹回收。'},
                       {'title': '回收积分', 'text': '每个符合条件的空瓶记入会员积分，具体数量以记录为准。'}],
         'records': [{'title': '玻璃瓶', 'fields': [{'label': '材质', 'value': '玻璃'}, {'label': '每个积分', 'value': 20}]},
                     {'title': '塑料瓶', 'fields': [{'label': '材质', 'value': '塑料'}, {'label': '每个积分', 'value': '10'}]},
                     {'title': '小样', 'fields': [{'label': '材质', 'value': '不限'}, {'label': '每个积分', 'value': '不参加'}]}]}


def fake_call(reply):
    def complete(messages):
        complete.messages = messages
        return (reply if isinstance(reply, str) else json.dumps(reply, ensure_ascii=False)), {'prompt_tokens': 900, 'completion_tokens': 200, 'total_tokens': 1100}
    return complete


class Growth(unittest.TestCase):
    def setUp(self):
        self.store = tempfile.TemporaryDirectory()
        self.addCleanup(self.store.cleanup)
        env = patch.dict(os.environ, {'CLEARREPLY_GROWTH_STORE': self.store.name, 'CLEARREPLY_GROW_AFTER': '5'})
        env.start()
        self.addCleanup(env.stop)

    def fill(self, n, label=LABEL):
        for i in range(1, n + 1):
            last = tg.record(f'DEMO-GROW-{i:02d}', label, f'空瓶可以回收吗 {i}', {'findings': [{'point': '客户询问空瓶回收'}]}, f'run-{i}')
        return last

    def test_a_conversation_counts_once_and_health_never_counts(self):
        self.assertEqual(self.fill(3)['count'], 3)
        self.assertEqual(tg.record('DEMO-GROW-01', ' 空瓶 回收。', '还是空瓶', {}, 'again')['count'], 3)      # same chat, label cleaned
        self.assertIsNone(tg.record('S1', '过敏咨询', '脸上过敏了', {}))
        self.assertIsNone(tg.record('S2', LABEL, '用了以后泛红，空瓶能回收吗', {}))
        self.assertIsNone(tg.record('S3', '', '你好', {}))
        self.assertIn(LABEL, tg.label_hint())

    def test_nothing_is_drafted_before_the_threshold(self):
        last = self.fill(4)
        self.assertFalse(last['ready'])
        with self.assertRaises(ValueError):
            tg.draft(LABEL, fake_call(DRAFT))
        self.assertTrue(self.fill(5)['ready'])
        self.assertEqual(tg.overview()['waiting'][0], {'label': LABEL, 'count': 5, 'cases': [f'DEMO-GROW-{i:02d}' for i in range(1, 6)], 'threshold': 5, 'ready': True})

    def test_a_draft_is_checked_by_code_and_stays_a_candidate(self):
        self.fill(5)
        call = fake_call(DRAFT)
        spec = tg.draft(LABEL, call)
        self.assertEqual(spec['status'], 'candidate')
        self.assertEqual(spec['tools'], ['lookup_policy', 'get_customer_history'])       # selling and unknown tools dropped
        self.assertEqual(spec['actions'], [])
        self.assertEqual(spec['policy_lines'], ['KB-POL-15'])
        self.assertEqual(spec['sources'], [])
        for line in tg.FIXED_NEVER:
            self.assertIn(line, spec['rules'])                                           # code writes the safety lines
        self.assertEqual(spec['grown_from'], [f'DEMO-GROW-{i:02d}' for i in range(1, 6)])
        self.assertNotIn(spec['id'], st.load_roster())                                   # not on the team until approved
        self.assertEqual(tg.overview()['waiting'], [])                                   # no second draft for the same question
        with self.assertRaises(ValueError):
            tg.draft(LABEL, fake_call(DRAFT))
        self.assertNotIn('DEMO-GROW', call.messages[1]['content'])                       # case IDs are not sent
        self.assertIn(LABEL, call.messages[1]['content'])

    def test_bad_drafts_are_refused(self):
        self.fill(5)
        for bad in ('not json', {'name_en': 'x'}, dict(DRAFT, covers='Skin allergy and rash questions after using a product.'),
                    dict(DRAFT, name_zh='过敏专员')):
            with self.subTest(bad=str(bad)[:30]):
                with self.assertRaises(ValueError):
                    tg.draft(LABEL, fake_call(bad))
        self.assertEqual(tg.overview()['candidates'], [])

    def test_approve_adds_it_to_the_team_and_remove_takes_it_away(self):
        self.fill(5)
        before = result_reuse.fingerprint('S10001', None, 'mapped', False, workflow='multi-agent-v2')[0]
        single = result_reuse.fingerprint('S10001', None, 'mapped', False, workflow='single')[0]
        spec = tg.draft(LABEL, fake_call(DRAFT))
        with self.assertRaises(ValueError):
            tg.decide(spec['id'], 'remove')                                              # a candidate is not on the team
        tg.decide(spec['id'], 'approve')
        team = st.load_roster()
        self.assertEqual(len(team), 9)
        grown = team[spec['id']]
        self.assertTrue(grown['grown'])
        self.assertEqual(prepared_actions.allowed_for(grown), [])                        # read-only: no prepared actions
        self.assertEqual(st.lookup_limit(grown), 3)                                      # two shared lookups and its own records
        self.assertEqual([x['evidence_id'] for x in grown['knowledge']['policy_lines']], ['KB-POL-15'])
        prepared = backend.prepare_case('DEMO-GROW-06')
        picked = st.validate_route(json.dumps({'specialists': [{'id': spec['id'], 'task': 't'}]}), team, prepared)['specialists']
        self.assertEqual([p['id'] for p in picked], [spec['id']])                        # the orchestrator may now choose it
        self.assertNotEqual(result_reuse.fingerprint('S10001', None, 'mapped', False, workflow='multi-agent-v2')[0], before)
        self.assertEqual(result_reuse.fingerprint('S10001', None, 'mapped', False, workflow='single')[0], single)   # saved single-agent results stay valid
        self.assertTrue(tg.record('DEMO-GROW-06', LABEL, '空瓶回收', {})['covered'])
        tg.decide(spec['id'], 'remove')
        self.assertEqual(len(st.load_roster()), 8)
        self.assertEqual([s['id'] for s in tg.overview()['removed']], [spec['id']])
        self.assertTrue(tg.overview()['waiting'][0]['ready'])                            # can be drafted again

    def test_the_board_shows_the_team_and_the_same_chat_before_and_after(self):
        long = {'findings': [{'point': '客户询问空瓶回收' + '很长' * 400, 'evidence_ids': ['M1']}] * 20, 'checks_needed': ['确认是否有回收活动'] * 20}
        tg.record('DEMO-GROW-01', LABEL, '空瓶可以回收吗', long, 'run-1', ['lookup_policy'])
        for i in range(2, 6):
            tg.record(f'DEMO-GROW-{i:02d}', LABEL, '空瓶可以回收吗', {'findings': [{'point': '客户询问空瓶回收'}]}, f'run-{i}')
        board = tg.overview()
        self.assertEqual([s['id'] for s in board['team']][-1], 'generalist')
        self.assertEqual(len(board['team']), 8)
        refund = board['team'][0]
        self.assertEqual((refund['id'], refund['name_en'], refund['name_zh'], refund['lookups'], refund['actions']), ('refund', 'Refund specialist', '退款专员', 4, 2))
        self.assertEqual(len(refund['tools']), 4)
        self.assertIn('lookup_policy', refund['tools'])
        spec = tg.draft(LABEL, fake_call(DRAFT))                                          # long findings were stored as valid JSON
        self.assertIsNone(tg.overview()['candidates'][0]['before_after'])
        tg.decide(spec['id'], 'approve')
        self.assertIsNone(tg.before('S10009'))
        self.assertEqual(tg.before('DEMO-GROW-01')['label'], LABEL)
        tg.handled(spec['id'], 'DEMO-GROW-06', {'findings': [{'point': '新会话'}]}, ['lookup_policy'], 'run-6')
        self.assertIsNone(tg.overview()['active'][0]['before_after'])                     # a new chat has no "before"
        tg.handled(spec['id'], 'DEMO-GROW-01', {'findings': [{'point': '政策中没有回收条目', 'evidence_ids': ['KB-POL-15']}], 'checks_needed': ['向活动负责人确认']},
                   ['lookup_policy', 'get_customer_history'], 'run-7')
        grown = tg.overview()['active'][0]
        self.assertEqual((grown['handled'], grown['handled_cases']), (2, ['DEMO-GROW-06', 'DEMO-GROW-01']))
        pair = grown['before_after']
        self.assertEqual(pair['case_id'], 'DEMO-GROW-01')
        self.assertEqual((len(pair['before']['points']), len(pair['before']['checks']), pair['before']['lookups']), (8, 6, ['lookup_policy']))
        self.assertLessEqual(len(pair['before']['points'][0]), 300)
        self.assertEqual((pair['after']['points'], pair['after']['checks'], pair['after']['lookups']),
                         (['政策中没有回收条目'], ['向活动负责人确认'], ['lookup_policy', 'get_customer_history']))

    def test_a_draft_carries_its_own_knowledge_and_records(self):
        self.fill(5)
        call = fake_call(DRAFT)
        spec = tg.draft(LABEL, call)
        self.assertEqual([k['evidence_id'] for k in spec['knowledge']], [f"{spec['id']}-K{n}" for n in (1, 2, 3)])
        self.assertEqual(spec['knowledge'][0], {'evidence_id': f"{spec['id']}-K1", 'title': '可回收的空瓶', 'text': '本店正装产品的玻璃瓶和塑料瓶可以参加回收，小样和试用装不参加。'})
        self.assertEqual([r['evidence_id'] for r in spec['records']], [f"{spec['id']}-R{n}" for n in (1, 2, 3)])
        self.assertEqual(spec['records'][0]['fields'], [{'label': '材质', 'value': '玻璃'}, {'label': '每个积分', 'value': '20'}])   # a number becomes text
        self.assertIn('"knowledge"', call.messages[0]['content'])                        # asked for in the same single call
        self.assertIn('"records"', call.messages[0]['content'])
        shown = tg.overview()['candidates'][0]
        self.assertEqual((shown['knowledge'], shown['records']), (spec['knowledge'], spec['records']))    # the Team board can show both

    def test_knowledge_and_records_are_checked_by_code(self):
        self.fill(5)
        k, r = DRAFT['knowledge'], DRAFT['records']
        bad = {'no knowledge': dict(DRAFT, knowledge=None), 'no records': {x: y for x, y in DRAFT.items() if x != 'records'},
               'too few lines': dict(DRAFT, knowledge=k[:2]), 'too many lines': dict(DRAFT, knowledge=k * 3),
               'line is not an object': dict(DRAFT, knowledge=k[:2] + ['免费回收']), 'title missing': dict(DRAFT, knowledge=k[:2] + [{'text': '可以回收'}]),
               'title too long': dict(DRAFT, knowledge=k[:2] + [{'title': '很' * 41, 'text': '可以回收'}]),
               'text too long': dict(DRAFT, knowledge=k[:2] + [{'title': '规则', 'text': '长' * 241}]),
               'text is a list': dict(DRAFT, knowledge=k[:2] + [{'title': '规则', 'text': ['可以回收']}]),
               'same title twice': dict(DRAFT, knowledge=k[:2] + [k[0]]),
               'too few records': dict(DRAFT, records=r[:2]), 'too many records': dict(DRAFT, records=r * 3),
               'one field only': dict(DRAFT, records=r[:2] + [{'title': '铝罐', 'fields': [{'label': '材质', 'value': '铝'}]}]),
               'too many fields': dict(DRAFT, records=r[:2] + [{'title': '铝罐', 'fields': [{'label': f'字段{i}', 'value': '1'} for i in range(7)]}]),
               'fields missing': dict(DRAFT, records=r[:2] + [{'title': '铝罐'}]),
               'value too long': dict(DRAFT, records=r[:2] + [{'title': '铝罐', 'fields': [{'label': '材质', 'value': '铝' * 81}, {'label': '每个积分', 'value': '5'}]}]),
               'value is an object': dict(DRAFT, records=r[:2] + [{'title': '铝罐', 'fields': [{'label': '材质', 'value': {'a': 1}}, {'label': '每个积分', 'value': '5'}]}]),
               'health in knowledge': dict(DRAFT, knowledge=k[:2] + [{'title': '使用提醒', 'text': '如果皮肤过敏请停止使用。'}]),
               'health in a record': dict(DRAFT, records=r[:2] + [{'title': '铝罐', 'fields': [{'label': '材质', 'value': '铝'}, {'label': '备注', 'value': '泛红时停用'}]}])}
        for name, draft in bad.items():
            with self.subTest(name):
                with self.assertRaises(ValueError):
                    tg.draft(LABEL, fake_call(draft))
        self.assertEqual(tg.overview()['candidates'], [])                                # nothing was stored

    def test_one_approval_makes_the_knowledge_and_records_usable_and_removal_takes_them_away(self):
        self.fill(5)
        spec = tg.draft(LABEL, fake_call(DRAFT))
        self.assertFalse(tg.records_for(spec['id'])['found'])                            # a draft's records cannot be read
        digest = tg.digest()
        tg.decide(spec['id'], 'approve')                                                 # one decision: instructions, knowledge and records
        self.assertNotEqual(tg.digest(), digest)
        grown = st.load_roster()[spec['id']]
        self.assertEqual(grown['knowledge']['own_lines'], spec['knowledge'])             # its knowledge goes into its prompt
        self.assertEqual(grown['tools'], ['lookup_policy', 'get_customer_history', tg.OWN_LOOKUP])
        self.assertIn(f'`{tg.OWN_LOOKUP}`', grown['rules'])
        self.assertEqual(prepared_actions.allowed_for(grown), [])                        # still read-only
        self.assertTrue({f"{spec['id']}-K1", 'KB-POL-15'} <= st.knowledge_ids(grown))    # findings may cite its own lines
        mine = tg.records_for(spec['id'])
        self.assertEqual((mine['found'], mine['records']), (True, spec['records']))
        self.assertFalse(tg.records_for('grown_someone_else')['found'])                  # only its own records
        self.assertEqual(tg.overview()['active'][0]['records'], spec['records'])
        tg.decide(spec['id'], 'remove')
        self.assertFalse(tg.records_for(spec['id'])['found'])
        self.assertNotIn(spec['id'], st.load_roster())

    def test_its_own_lookup_reads_only_its_records_through_the_tool_server(self):
        import subprocess
        self.fill(5)
        spec = tg.draft(LABEL, fake_call(DRAFT))
        code = ("import json, specialist_tools_server as s; print(json.dumps({'tools': sorted(t.name for t in s.mcp._tool_manager.list_tools()),"
                " 'out': json.loads(s.lookup_own_records())}, ensure_ascii=False))")

        def ask(tools, who):
            env = dict(os.environ, CLEARREPLY_CASE_ID='DEMO-GROW-01', CLEARREPLY_CUTOFF='2026-12-31 00:00:00', CLEARREPLY_TOOLS=tools,
                       CLEARREPLY_SPECIALIST_ID=who, PYTHONIOENCODING='utf-8', PYTHONPATH=str(ROOT / 'scripts'))
            done = subprocess.run([sys.executable, '-c', code], env=env, capture_output=True, text=True, encoding='utf-8', timeout=60)
            self.assertEqual(done.returncode, 0, done.stderr[-400:])
            return json.loads(done.stdout.strip().splitlines()[-1])
        self.assertFalse(ask(tg.OWN_LOOKUP, spec['id'])['out']['found'])                 # still a draft: nothing to read
        tg.decide(spec['id'], 'approve')
        mine = ask('lookup_policy,' + tg.OWN_LOOKUP, spec['id'])
        self.assertEqual(mine['tools'], ['lookup_own_records', 'lookup_policy'])         # only the tools it was given
        self.assertEqual(mine['out']['records'], spec['records'])
        self.assertFalse(ask(tg.OWN_LOOKUP, 'refund')['out']['found'])                   # another specialist gets nothing
        self.assertNotIn(tg.OWN_LOOKUP, ask('lookup_policy', spec['id'])['tools'])       # not offered unless listed

    def test_a_specialist_approved_before_this_change_still_works(self):
        self.fill(5)
        spec = tg.draft(LABEL, fake_call(DRAFT))
        with tg._db() as c:                                                              # an older entry: no knowledge, no records
            body = {k: v for k, v in spec.items() if k not in ('knowledge', 'records', 'status')}
            c.execute('UPDATE specialists SET body=?, status=? WHERE id=?', (json.dumps(body, ensure_ascii=False), 'active', spec['id']))
        grown = st.load_roster()[spec['id']]
        self.assertNotIn('own_lines', grown['knowledge'])
        self.assertNotIn(tg.OWN_LOOKUP, grown['tools'])
        self.assertFalse(tg.records_for(spec['id'])['found'])
        self.assertIsNone(tg.overview()['active'][0]['records'])

    def test_a_rejected_draft_never_joins(self):
        self.fill(5)
        spec = tg.draft(LABEL, fake_call(DRAFT))
        tg.decide(spec['id'], 'reject')
        self.assertEqual(len(st.load_roster()), 8)
        with self.assertRaises(ValueError):
            tg.decide(spec['id'], 'approve')

    def test_threshold_is_adjustable_for_a_demo(self):
        with patch.dict(os.environ, {'CLEARREPLY_GROW_AFTER': '3'}):
            self.assertTrue(self.fill(3)['ready'])
        with patch.dict(os.environ, {'CLEARREPLY_GROW_AFTER': '1'}):
            self.assertEqual(tg.grow_after(), 2)                                         # never from a single chat


class Samples(unittest.TestCase):

    def test_sample_chats_run_with_the_specialist_team_only(self):
        from test_workstation_log_mode import post
        for workflow in ('single', 'multi-agent-v1'):
            response = post({'case_id': 'DEMO-GROW-01', 'workflow': workflow, 'log': 'practice'})
            self.assertEqual(response['status'], 400, workflow)
            self.assertIn('specialist team only', response['data']['error'])


class EndToEnd(unittest.TestCase):
    def test_a_question_only_the_generalist_takes_is_counted_under_its_label(self):
        case, mid = 'DEMO-GROW-01', 'DEMO-GROW-01-M1'
        finding = {'issue_type': LABEL, 'findings': [{'point': '客户询问空瓶回收活动', 'evidence_ids': [mid]}], 'checks_needed': ['确认是否有回收活动'],
                   'customer_reply_points': [], 'must_not_say': [], 'needs_staff': True, 'urgent': False, 'proposed_action': None}
        fake = FakeModel({'orchestrator': [{'content': json.dumps({'specialists': [{'id': 'generalist', 'task': '回答空瓶回收问题', 'evidence_ids': [mid]}]})}],
                          'generalist': [{'content': json.dumps(finding, ensure_ascii=False)}]})

        def create(**kwargs):
            answer = {'customer_concern': '空瓶回收', 'intent': {'label': '咨询', 'explanation': 'x', 'evidence_ids': [mid]},
                      'emotion': {'label': '平静', 'intensity': 'low', 'explanation': 'x', 'evidence_ids': [mid]}, 'outstanding_issue': '确认活动',
                      'service_priority': {'level': 'low', 'explanation': 'x', 'evidence_ids': [mid]},
                      'potential_risk': {'level': 'low', 'triggers': [], 'explanation': 'x', 'evidence_ids': [mid]},
                      'suggested_action': {'steps': ['确认是否有空瓶回收活动'], 'verification_needed': []}, 'draft_reply': '您好，我帮您确认一下是否有空瓶回收活动。',
                      'evidence': [{'id': mid, 'supports': '客户询问空瓶回收'}], 'missing_information': [], 'safety_notes': []}
            return NS(id='c', model='fake', usage=NS(prompt_tokens=50, completion_tokens=10, total_tokens=60),
                      choices=[NS(message=NS(content=json.dumps(answer, ensure_ascii=False)), finish_reason='stop')])
        with tempfile.TemporaryDirectory() as temp, tempfile.TemporaryDirectory() as store, \
                patch.dict(os.environ, {'CLEARREPLY_GROWTH_STORE': store, 'CLEARREPLY_MEMORY_STORE': temp}), \
                patch.object(backend, 'qwen_config', return_value=('k', 'https://example.invalid/v1', 'fake-model')), \
                patch.object(backend, 'OpenAI', return_value=NS(chat=NS(completions=NS(create=create)))), \
                patch.object(st, '_meter', fake.install), patch('run_trace.RunTrace.save'):
            tg.record('DEMO-GROW-07', LABEL, '空瓶回收', {})                              # an earlier chat of the same kind
            result = backend.analyse_case(case, workflow='multi-agent-v2', trace_directory=temp)
            self.assertEqual(result['workflow']['growth'], {'label': LABEL, 'count': 2, 'threshold': 5, 'ready': False, 'covered': False})
        asked = next(kw for label, kw in fake.requests if label == 'generalist')
        self.assertIn('Labels already in use: ' + LABEL, asked['messages'][-1]['content'])    # asked to reuse the same name
        self.assertFalse(result['workflow']['specialists'][0]['grown'])
        self.assertIsNone(result['workflow']['grown_before'])

    def test_a_chat_a_grown_specialist_takes_is_kept_for_before_and_after(self):
        case, mid = 'DEMO-GROW-01', 'DEMO-GROW-01-M1'
        finding = {'issue_type': LABEL, 'findings': [{'point': '样例政策中没有空瓶回收条目', 'evidence_ids': [mid]}], 'checks_needed': ['向活动负责人确认'],
                   'customer_reply_points': [], 'must_not_say': [], 'needs_staff': True, 'urgent': False, 'proposed_action': None}

        def create(**kwargs):
            answer = {'customer_concern': '空瓶回收', 'intent': {'label': '咨询', 'explanation': 'x', 'evidence_ids': [mid]},
                      'emotion': {'label': '平静', 'intensity': 'low', 'explanation': 'x', 'evidence_ids': [mid]}, 'outstanding_issue': '确认活动',
                      'service_priority': {'level': 'low', 'explanation': 'x', 'evidence_ids': [mid]},
                      'potential_risk': {'level': 'low', 'triggers': [], 'explanation': 'x', 'evidence_ids': [mid]},
                      'suggested_action': {'steps': ['确认是否有空瓶回收活动'], 'verification_needed': []}, 'draft_reply': '您好，我帮您确认一下是否有空瓶回收活动。',
                      'evidence': [{'id': mid, 'supports': '客户询问空瓶回收'}], 'missing_information': [], 'safety_notes': []}
            return NS(id='c', model='fake', usage=NS(prompt_tokens=50, completion_tokens=10, total_tokens=60),
                      choices=[NS(message=NS(content=json.dumps(answer, ensure_ascii=False)), finish_reason='stop')])
        with tempfile.TemporaryDirectory() as temp, tempfile.TemporaryDirectory() as store, \
                patch.dict(os.environ, {'CLEARREPLY_GROWTH_STORE': store, 'CLEARREPLY_MEMORY_STORE': temp, 'CLEARREPLY_GROW_AFTER': '2'}), \
                patch.object(backend, 'qwen_config', return_value=('k', 'https://example.invalid/v1', 'fake-model')), \
                patch.object(backend, 'OpenAI', return_value=NS(chat=NS(completions=NS(create=create)))), \
                patch('run_trace.RunTrace.save'):
            tg.record(case, LABEL, '空瓶回收', {'findings': [{'point': '客户询问空瓶回收'}]}, 'run-1')    # the generalist answered it first
            tg.record('DEMO-GROW-02', LABEL, '空瓶回收', {})
            spec = tg.draft(LABEL, fake_call(DRAFT))
            tg.decide(spec['id'], 'approve')
            fake = FakeModel({'orchestrator': [{'content': json.dumps({'specialists': [{'id': spec['id'], 'task': '回答空瓶回收问题', 'evidence_ids': [mid]}]})}],
                              spec['id']: [{'content': json.dumps(finding, ensure_ascii=False)}]})
            with patch.object(st, '_meter', fake.install):
                result = backend.analyse_case(case, workflow='multi-agent-v2', trace_directory=temp)
            pair = tg.overview()['active'][0]['before_after']
        asked = next(kw for label, kw in fake.requests if label == spec['id'])
        self.assertIn('本店正装产品的玻璃瓶和塑料瓶可以参加回收', json.dumps(asked['messages'], ensure_ascii=False))   # its own knowledge is in its prompt
        self.assertIn(tg.OWN_LOOKUP, json.dumps(asked, ensure_ascii=False, default=str))                             # and its own lookup is offered
        self.assertTrue(result['workflow']['specialists'][0]['grown'])
        self.assertIsNone(result['workflow']['growth'])                                   # not counted again: a specialist took it
        self.assertEqual(result['workflow']['grown_before']['label'], LABEL)
        self.assertEqual((pair['case_id'], pair['before']['points'], pair['after']['points']), (case, ['客户询问空瓶回收'], ['样例政策中没有空瓶回收条目']))


if __name__ == '__main__':
    unittest.main()
