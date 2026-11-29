"""Lookups sized to the question: an effort label from the orchestrator agent, a budget enforced by code, repeated
lookups refused, and a product search that finds sets. No paid calls: a fake model drives the real Qwen-Agent loop."""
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
os.environ.setdefault('CLEARREPLY_GROWTH_STORE', tempfile.mkdtemp())
import backend  # noqa: E402
import business_records as br  # noqa: E402
import specialist_team as st  # noqa: E402

REAL_METER = st._meter
FINDING = {'issue_type': '礼品推荐', 'findings': [{'point': '目录中有礼盒', 'evidence_ids': ['DEMO-PROD-CR60601']}],
           'checks_needed': [], 'customer_reply_points': ['询问预算'], 'must_not_say': [], 'needs_staff': False, 'urgent': False}
ANSWER = {'content': json.dumps(FINDING, ensure_ascii=False)}


def chunk(content=None, tools=None, usage=None):
    if usage:
        return NS(choices=[], usage=NS(prompt_tokens=100, completion_tokens=20, total_tokens=120))
    delta = NS(content=content)
    if tools:
        delta.tool_calls = [NS(index=n, id=f'call-{n}', function=NS(name=name, arguments=json.dumps(args))) for n, (name, args) in enumerate(tools)]
    return NS(choices=[NS(delta=delta)], usage=None)


class FakeModel:
    def __init__(self, turns):
        self.turns, self.requests = list(turns), []

    def install(self, agent, calls, label):
        def create(*args, **kwargs):
            self.requests.append(kwargs)
            return iter([chunk(**self.turns.pop(0)), chunk(usage=True)])
        agent.llm._chat_complete_create = create
        REAL_METER(agent, calls, label)


def look(name, **args):
    return {'tools': [('records-' + name, args)]}


def run(turns, effort='medium', spec='product_advisor'):
    fake = FakeModel(turns)
    with patch.object(st, '_meter', fake.install):
        report = st.run_specialist(st.load_roster()[spec], '推荐礼品', backend.prepare_case('S10010'),
                                   st._llm_cfg('fake', 'k', 'https://example.invalid/v1'), [], effort=effort)
    return report, fake


class ProductSearch(unittest.TestCase):
    def find(self, text):
        return br.get_product_info('S10010', '2026-12-31 00:00:00', text)

    def test_a_word_for_a_set_finds_the_gift_sets(self):
        for word in ('套装', '礼盒', '套组', '护肤套装', '想买个套装送人'):
            with self.subTest(word=word):
                got = self.find(word)
                self.assertTrue(got['found'])
                self.assertTrue(all(p['step'] == '礼盒' for p in got['products']), [p['name'] for p in got['products']])

    def test_a_category_or_a_tag_finds_products(self):
        self.assertTrue(self.find('香水')['found'])
        self.assertTrue(all(p['category'] == '香水' for p in self.find('香水')['products']))
        self.assertTrue(self.find('控油')['found'])
        self.assertTrue(all('控油' in p['tags'] or '控油' in p['name'] for p in self.find('控油')['products']))


    def test_nothing_found_says_what_can_be_searched_instead_of_inviting_another_try(self):
        got = self.find('无人机')
        self.assertFalse(got['found'])
        self.assertIn('护肤', got['catalogue_categories'])
        self.assertIn('similar word', got['hint'])


class Effort(unittest.TestCase):
    def setUp(self):
        self.team = st.load_roster()
        self.prepared = backend.prepare_case('S10001')

    def pick(self, items, prepared=None):
        return st.validate_route(json.dumps({'specialists': items}), self.team, prepared or self.prepared)['specialists']

    def test_search_rounds_follow_the_effort_label(self):
        advisor = self.team['product_advisor']
        self.assertEqual([st.search_rounds(advisor, e) for e in ('simple', 'medium', 'hard', 'odd')], [1, 2, 3, 2])
        each_once = min(len(advisor['tools']), st.MAX_LOOKUPS)
        self.assertEqual(st.lookup_limit(advisor, 'simple'), each_once)                 # a simple part may still use each tool once, in one round
        self.assertEqual(st.lookup_limit(advisor, 'medium'), each_once)
        self.assertEqual(st.lookup_limit(advisor, 'hard'), st.MAX_LOOKUPS)

    def test_orchestrator_label_is_kept_and_a_missing_or_odd_one_is_medium(self):
        picked = self.pick([{'id': 'refund', 'effort': 'simple'}, {'id': 'logistics', 'effort': 'HARD'}, {'id': 'returns'}, {'id': 'generalist', 'effort': 'tiny'}])
        self.assertEqual([p['effort'] for p in picked], ['simple', 'hard', 'medium', 'medium'])
        self.assertEqual(picked[0]['lookups'], st.lookup_limit(self.team['refund'], 'simple'))

    def test_health_and_safety_is_never_given_the_small_budget(self):
        self.assertEqual(self.pick([{'id': 'health_safety', 'effort': 'simple'}])[0]['effort'], 'medium')
        prepared = dict(self.prepared, messages=[dict(self.prepared['messages'][0], message_text='用了以后脸上红肿')])
        added = self.pick([{'id': 'refund', 'effort': 'simple'}], prepared)[1]
        self.assertEqual((added['id'], added['effort']), ('health_safety', 'medium'))
        self.assertEqual(st.search_rounds(self.team['health_safety'], 'simple'), st.search_rounds(self.team['health_safety'], 'medium'))

    def test_the_orchestrator_is_asked_for_an_effort_label(self):
        self.assertIn('"effort"', st.ROUTE_FORMAT)
        for word in ('simple', 'medium', 'hard'):
            self.assertIn(word, st.ROUTE_FORMAT)


class Budget(unittest.TestCase):
    def test_the_specialist_is_told_its_limits_and_to_ask_for_all_lookups_in_one_turn(self):
        report, fake = run([ANSWER], effort='simple')
        system = fake.requests[0]['messages'][0]['content']
        budget = st.lookup_limit(st.load_roster()['product_advisor'])
        self.assertIn(f'You have 1 round of lookups and {budget} lookups in total', system)
        self.assertIn('ONE turn', system)
        self.assertEqual((report['effort'], report['search_rounds'], report['lookup_budget'], report['lookups_refused']), ('simple', 1, budget, 0))
        self.assertIn('You have 2 rounds of lookups', run([ANSWER])[1].requests[0]['messages'][0]['content'])

    def test_several_lookups_asked_in_one_turn_all_run(self):
        report, fake = run([{'tools': [('records-get_product_info', {'sku_or_name': '礼盒'}), ('records-get_member_account', {})]}, ANSWER], effort='simple')
        self.assertEqual([c['tool'] for c in report['tool_calls']], ['get_product_info', 'get_member_account'])
        self.assertEqual(len(report['tool_records']), 2)
        self.assertEqual(len(fake.requests), 2)                    # one turn of lookups, one turn to answer
        self.assertFalse(report['wrapped_up'])

    def test_after_its_rounds_the_specialist_gets_no_tools_and_answers_in_the_same_run(self):
        for effort, rounds in (('simple', 1), ('medium', 2), ('hard', 3)):
            with self.subTest(effort=effort):
                words = ['礼盒', '香水', '控油']
                report, fake = run([look('get_product_info', sku_or_name=w) for w in words[:rounds]] + [ANSWER], effort=effort)
                self.assertEqual(len(report['tool_calls']), rounds)
                self.assertEqual(len(fake.requests), rounds + 1)
                self.assertTrue(all('tools' in r for r in fake.requests[:rounds]))
                self.assertNotIn('tools', fake.requests[-1])          # nothing left to call: it has to answer
                self.assertFalse(report['wrapped_up'])                # and no second, wrap-up call is needed
                self.assertEqual(report['findings']['issue_type'], '礼品推荐')

    def test_the_same_lookup_twice_is_refused_and_not_run_again(self):
        twice = {'tools': [('records-get_product_info', {'sku_or_name': '礼盒'})] * 2}
        report, fake = run([twice, ANSWER])
        self.assertEqual([c['tool'] for c in report['tool_calls']], ['get_product_info'])
        self.assertEqual(len(report['tool_records']), 1)
        self.assertEqual(report['lookups_refused'], 1)
        self.assertIn('lookup_refused', json.dumps(fake.requests[-1]['messages'], ensure_ascii=False))
        self.assertNotIn('tools', fake.requests[-1])              # a refusal ends the search
        self.assertEqual(report['findings']['issue_type'], '礼品推荐')

    def test_a_lookup_past_the_budget_is_refused(self):
        spec = st.load_roster()['generalist']                     # two tools, so a budget of two
        many = {'tools': [('records-lookup_policy', {'query': q}) for q in ('退款', '换货', '运费')]}
        fake = FakeModel([many, ANSWER])
        with patch.object(st, '_meter', fake.install):
            report = st.run_specialist(spec, '回答政策问题', backend.prepare_case('S10010'), st._llm_cfg('fake', 'k', 'https://example.invalid/v1'), [])
        self.assertEqual((report['lookup_budget'], len(report['tool_calls']), report['lookups_refused']), (2, 2, 1))
        self.assertEqual(len(fake.requests), 2)

    def test_if_the_turn_without_tools_fails_the_wrap_up_turn_still_answers(self):
        fake = FakeModel([look('get_member_account'), 'fail', ANSWER])
        real = fake.install

        def install(agent, calls, label):
            real(agent, calls, label)
            create = agent.llm._chat_complete_create

            def flaky(*args, **kwargs):
                if fake.turns and fake.turns[0] == 'fail':
                    fake.turns.pop(0)
                    fake.requests.append(kwargs)
                    raise RuntimeError('model service refused the request')
                return create(*args, **kwargs)
            agent.llm._chat_complete_create = flaky
        with patch.object(st, '_meter', install):
            report = st.run_specialist(st.load_roster()['product_advisor'], '推荐礼品', backend.prepare_case('S10010'),
                                       st._llm_cfg('fake', 'k', 'https://example.invalid/v1'), [], effort='simple')
        self.assertTrue(report['wrapped_up'])
        self.assertEqual(len(report['tool_calls']), 1)
        self.assertEqual(report['findings']['issue_type'], '礼品推荐')


if __name__ == '__main__':
    unittest.main()
