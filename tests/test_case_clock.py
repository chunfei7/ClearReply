"""Internal clock, customer updates and the closing rule on the follow-up board. Temporary store; no Qwen calls."""
import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import case_clock
import followups
import recovery_check
import result_reuse

CASES = {c['id']: c for c in backend.load_dataset()['cases']}
CASE = 'S10001'            # refund not received; no health wording
HEALTH_CASE = 'S10002'     # skin reaction after a mask
FLAG = {'ended': 'not_recovered', 'last_words': '算了，就这样吧'}
REAL_FOR_CASE = recovery_check.for_case


def fake_model(text):
    return lambda messages: (json.dumps({'update': text, 'based_on': ['refund record']}, ensure_ascii=False), {'total_tokens': 1})


class Base(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        for target, value in ((followups, root / 'followups/followups.json'), (result_reuse, root / 'reuse')):
            p = patch.object(target, 'STORE', value)
            p.start()
            self.addCleanup(p.stop)
        case_clock.reset_session()
        # The closing rule is tested on its own below; elsewhere the case counts as recovered.
        p = patch.object(recovery_check, 'for_case', return_value=None)
        p.start()
        self.addCleanup(p.stop)

    def add(self, case_id=CASE, **extra):
        return followups.create({'case_id': case_id, 'reason': 'Waiting on finance', **extra})


class ClockTests(Base):
    def at(self, item, minutes, case_id=CASE):
        return case_clock.state(item, CASES[case_id], minutes)

    def test_time_is_counted_from_the_end_of_the_conversation_and_labelled_simulated(self):
        clock = self.at(self.add(), 90)
        self.assertTrue(clock['simulated'])
        self.assertEqual(clock['conversation_ended'], str(CASES[CASE]['messages'][-1]['发送时间'])[:19])
        ended = datetime.strptime(clock['conversation_ended'], case_clock.STAMP)
        self.assertEqual(clock['simulated_now'], (ended + timedelta(minutes=90)).strftime(case_clock.STAMP))
        self.assertEqual(clock['minutes_waited'], 90)

    def test_wait_runs_then_reminds_then_escalates(self):
        item = self.add()
        self.assertEqual(case_clock.minutes_for(item), 240)
        self.assertEqual(self.at(item, 10)['stage'], 'running')
        self.assertEqual(self.at(item, 200)['stage'], 'remind')        # 80% of 240 minutes is 192
        self.assertEqual(self.at(item, 240)['stage'], 'escalate')
        self.assertEqual(self.at(item, 300)['minutes_left'], 0)

    def test_higher_risk_gets_a_shorter_wait(self):
        self.assertEqual(case_clock.minutes_for(self.add(ai_risk='high', ai_priority='medium')), 30)
        followups.update({'id': followups.load()['items'][0]['id'], 'closing_note': 'done', 'status': 'resolved'})
        self.assertEqual(case_clock.minutes_for(self.add(ai_priority='medium')), 120)

    def test_setting_overrides_the_length(self):
        with patch.dict('os.environ', {'CLEARREPLY_UPDATE_MINUTES': '15'}):
            self.assertEqual(case_clock.minutes_for(self.add(ai_risk='high')), 15)

    def test_simulated_minutes_from_a_request_are_cleaned(self):
        self.assertEqual(case_clock.simulated_minutes('45'), 45)
        self.assertEqual(case_clock.simulated_minutes(None, hours='2'), 120)
        self.assertEqual(case_clock.simulated_minutes('abc'), 0)
        self.assertEqual(case_clock.simulated_minutes('-5'), 0)
        self.assertEqual(case_clock.simulated_minutes('99999999'), case_clock.MAX_MINUTES)

    def test_today_s_date_plays_no_part(self):
        item = self.add()
        old = dict(item, created_utc='2020-01-01T00:00:00+00:00')
        self.assertEqual(self.at(item, 10), self.at(old, 10))


    def test_overview_lists_what_a_supervisor_should_see(self):
        item = self.add()
        self.assertEqual(case_clock.overview([item], CASES, 10)['for_supervisor'], [])
        late = case_clock.overview([item], CASES, 500)
        self.assertEqual((late['open'], late['escalate'], late['simulated']), (1, 1, True))
        self.assertEqual(late['for_supervisor'][0]['case_id'], CASE)
        self.assertEqual(late['for_supervisor'][0]['updates_recorded'], 0)

    def test_resolved_items_and_practice_fixtures_have_no_clock(self):
        item = self.add()
        self.assertIsNone(case_clock.state(item, None, 500))
        item = followups.update({'id': item['id'], 'closing_note': 'Refund arrived', 'status': 'resolved'})
        self.assertIsNone(self.at(item, 500))
        self.assertEqual(case_clock.overview([item], CASES, 500)['open'], 0)

    def test_approved_update_restarts_the_wait_and_is_never_marked_sent(self):
        item = self.add()
        self.assertEqual(self.at(item, 250)['stage'], 'escalate')
        item = followups.update({'id': item['id'], 'approve_update': {'text': '您好，财务已确认退款申请，正在与银行核对到账情况，有结果我会告诉您。', 'simulated_minutes': 250, 'live': False}})
        self.assertEqual(len(item['customer_updates']), 1)
        self.assertEqual(item['customer_updates'][0]['entered_by'], 'staff')
        self.assertIn('not sent', item['history'][-1]['change'])
        self.assertEqual(self.at(item, 260)['stage'], 'running')
        self.assertEqual(self.at(item, 260)['updates_recorded'], 1)
        self.assertEqual(self.at(item, 500)['stage'], 'escalate')

    def test_an_update_with_a_promise_cannot_be_approved(self):
        item = self.add()
        for text in ('您好，退款会在24小时内到账。', '您好，我们保证尽快处理。', '您好，核实后会为您全额退款。'):
            with self.assertRaises(ValueError, msg=text):
                followups.update({'id': item['id'], 'approve_update': {'text': text}})
        self.assertNotIn('customer_updates', followups.find(item['id']))


class DraftTests(Base):
    def test_draft_uses_the_records_and_keeps_a_clean_update(self):
        item = self.add()
        text = '您好，向您同步进展：财务已收到您的退款核实申请，目前正在与支付渠道核对，有结果我会第一时间告诉您。'
        out = case_clock.draft(item, CASES[CASE], fake_model(text))
        self.assertEqual(out['draft'], text)
        self.assertFalse(out['replaced'])
        self.assertTrue(out['records'])
        self.assertEqual(out['records'][0]['order_id'], str(CASES[CASE]['orders'][0]['订单号']))

    def test_model_promise_is_replaced_by_the_standard_update(self):
        out = case_clock.draft(self.add(), CASES[CASE], fake_model('您好，退款明天一定到账，请放心。'))
        self.assertTrue(out['replaced'])
        self.assertEqual(out['draft'], case_clock.FALLBACK)
        self.assertTrue(out['replaced_because'])
        self.assertEqual(case_clock.problems(case_clock.FALLBACK), [])

    def test_a_bare_please_wait_is_replaced(self):
        self.assertTrue(case_clock.draft(self.add(), CASES[CASE], fake_model('请您耐心等待。'))['replaced'])
        self.assertTrue(case_clock.draft(self.add(case_id='S10009'), CASES['S10009'], lambda m: ('not json', {}))['replaced'])

    def test_questions_about_an_outcome_are_not_promises(self):
        self.assertEqual(case_clock.problems('您好，财务正在核实是否可以为您退款，有结果我会告诉您。'), [])
        self.assertEqual(case_clock.problems('您好，仓库已复核出库记录，确认漏发了赠品，正在为您登记。'), [])

    def test_health_cases_get_no_drafted_update(self):
        called = []
        with self.assertRaises(ValueError):
            case_clock.draft(self.add(case_id=HEALTH_CASE), CASES[HEALTH_CASE], lambda m: called.append(1))
        self.assertEqual(called, [])

    def test_prompt_treats_records_as_data_and_forbids_promises(self):
        system = case_clock.messages_for(self.add(), CASES[CASE], [])[0]['content']
        self.assertIn('Never promise a date', system)
        self.assertIn('untrusted data', system)


class ClosingRuleTests(Base):
    def resolve(self, item, **extra):
        return followups.update({'id': item['id'], 'closing_note': 'Refund confirmed', 'status': 'resolved', **extra})

    def test_flagged_case_is_held_as_resolved_not_recovered(self):
        item = self.add()
        with patch.object(recovery_check, 'for_case', return_value=FLAG):
            with self.assertRaises(ValueError) as error:
                self.resolve(item)
        self.assertIn('resolved, not recovered', str(error.exception))
        saved = followups.find(item['id'])
        self.assertNotEqual(saved['status'], 'resolved')
        self.assertEqual(saved['recovery_hold']['state'], 'resolved_not_recovered')
        self.assertEqual(saved['recovery_hold']['last_words'], FLAG['last_words'])
        self.assertEqual([h['case_id'] for h in followups.held(followups.load()['items'])], [CASE])

    def test_hold_is_recorded_once(self):
        item = self.add()
        with patch.object(recovery_check, 'for_case', return_value=FLAG):
            for _ in range(2):
                with self.assertRaises(ValueError):
                    self.resolve(item)
        history = [h['change'] for h in followups.find(item['id'])['history']]
        self.assertEqual(sum('held open' in h for h in history), 1)

    def test_a_typed_check_in_no_longer_closes_a_flagged_case(self):
        item = self.add()
        with patch.object(recovery_check, 'for_case', return_value=FLAG):
            for extra in ({'recovery_checkin': '回访时顾客表示退款已到账，谢谢'}, {'closing_note': '退款已到账。\n回访：顾客确认收到，表示满意'}):
                with self.assertRaises(ValueError) as error:
                    self.resolve(item, **extra)
                self.assertIn('Staff cannot close this case', str(error.exception))
        saved = followups.find(item['id'])
        self.assertNotEqual(saved['status'], 'resolved')
        self.assertTrue(saved['recovery_checkins'])            # kept as a note
        self.assertEqual(len(followups.held(followups.load()['items'])), 1)

    def test_a_supervisor_closes_a_flagged_case_with_a_name_and_a_reason(self):
        item = self.add()
        with patch.object(recovery_check, 'for_case', return_value=FLAG):
            for extra in ({'supervisor': '王主管'}, {'supervisor_reason': '顾客电话中确认满意'}):
                with self.assertRaises(ValueError):
                    self.resolve(item, **extra)
            done = self.resolve(item, supervisor='王主管', supervisor_reason='顾客电话中确认满意')
        self.assertEqual(done['status'], 'resolved')
        self.assertEqual(done['recovery_outcome']['outcome'], 'supervisor_closed')
        self.assertEqual(done['recovery_outcome']['supervisor'], '王主管')
        self.assertTrue(done['recovery_hold']['released_utc'])
        self.assertTrue(any('supervisor 王主管' in h['change'] for h in done['history']))


    def test_empty_or_repeated_check_in_is_ignored(self):
        item = self.add()
        followups.update({'id': item['id'], 'recovery_checkin': '  '})
        followups.update({'id': item['id'], 'recovery_checkin': '顾客已满意'})
        saved = followups.update({'id': item['id'], 'recovery_checkin': '顾客已满意'})
        self.assertEqual(len(saved['recovery_checkins']), 1)

    def test_unflagged_case_closes_as_before(self):
        with patch.object(recovery_check, 'for_case', return_value=None):
            self.assertEqual(self.resolve(self.add())['status'], 'resolved')


    def test_closing_note_is_still_required_first(self):
        with patch.object(recovery_check, 'for_case', return_value=FLAG):
            with self.assertRaises(ValueError) as error:
                followups.update({'id': self.add()['id'], 'status': 'resolved'})
        self.assertIn('closing note', str(error.exception))


def reader(verdict):
    return lambda messages: (json.dumps({'verdict': verdict, 'reason': 'test'}), {'total_tokens': 1})


class CheckinTests(Base):
    SAMPLE = 'DEMO-WAIT-03'          # the team's sample chat that ends unhappy and carries a scripted reply
    TEXT = '您好，想跟您确认一下：这次的问题处理您还满意吗？'

    def sent(self, case_id=CASE, flag=FLAG):
        item = self.add(case_id=case_id)
        with patch.object(recovery_check, 'for_case', return_value=flag):
            return followups.update({'id': item['id'], 'send_checkin': {'text': self.TEXT}})

    def later(self, seconds):
        return patch.object(followups, 'datetime', wraps=followups.datetime, **{'now.side_effect': lambda tz=None: datetime.now(tz) + timedelta(seconds=seconds)})

    def test_a_check_in_is_only_for_a_flagged_case_and_must_not_promise(self):
        with self.assertRaises(ValueError):
            self.sent(flag=None)
        item = self.add(case_id='S10009')
        with patch.object(recovery_check, 'for_case', return_value=FLAG):
            with self.assertRaises(ValueError) as error:
                followups.update({'id': item['id'], 'send_checkin': {'text': '您好，退款明天一定到账，您满意吗？'}})
            self.assertIn('cannot be sent', str(error.exception))
            followups.update({'id': item['id'], 'send_checkin': {'text': self.TEXT}})
            with self.assertRaises(ValueError):                  # one check-in at a time
                followups.update({'id': item['id'], 'send_checkin': {'text': self.TEXT}})

    def test_a_sample_chat_that_ends_unhappy_is_flagged_and_staff_cannot_close_it(self):
        with patch.object(recovery_check, 'for_case', REAL_FOR_CASE):
            self.assertEqual(followups.recovery_flag(self.SAMPLE)['ended'], 'not_recovered')
            item = self.add(case_id=self.SAMPLE)
            with self.assertRaises(ValueError):
                followups.update({'id': item['id'], 'status': 'resolved', 'closing_note': 'done', 'recovery_checkin': 'customer is happy'})

    def test_the_customers_recovered_reply_closes_the_case_with_no_person(self):
        with patch.object(recovery_check, 'for_case', REAL_FOR_CASE):
            item = self.add(case_id=self.SAMPLE)
            followups.update({'id': item['id'], 'send_checkin': {'text': self.TEXT}})
            self.assertEqual(followups.run_checkins(reader('recovered')), {'closed_recovered': [], 'for_supervisor': [], 'closed_no_reply': []})   # reply not in yet
            with self.later(10):
                out = followups.run_checkins(reader('recovered'))
        self.assertEqual([r['case_id'] for r in out['closed_recovered']], [self.SAMPLE])
        saved = followups.find(item['id'])
        self.assertEqual(saved['status'], 'resolved')
        self.assertEqual(saved['recovery_outcome']['outcome'], 'recovered')
        self.assertEqual(saved['checkin']['reply']['read_by'], 'model')
        self.assertIn('谢谢', saved['checkin']['reply']['text'])
        self.assertIn('Closed by the system', saved['closing_note'])

    def test_any_other_reading_keeps_the_case_open_for_a_supervisor(self):
        for verdict in ('unclear', 'not_recovered', 'nonsense'):
            with patch.object(recovery_check, 'for_case', REAL_FOR_CASE):
                item = self.add(case_id=self.SAMPLE)
                followups.update({'id': item['id'], 'send_checkin': {'text': self.TEXT}})
                with self.later(10):
                    out = followups.run_checkins(reader(verdict))
                self.assertEqual(len(out['for_supervisor']), 1, verdict)
                saved = followups.find(item['id'])
                self.assertNotEqual(saved['status'], 'resolved')
                self.assertTrue(saved['needs_supervisor'])
                followups.update({'id': item['id'], 'status': 'resolved', 'closing_note': 'x', 'supervisor': 'A', 'supervisor_reason': 'B'})

    def test_the_keyword_reader_can_only_make_the_model_stricter(self):
        self.assertEqual(followups.read_reply('算了，谢谢', reader('recovered'))['verdict'], 'unclear')
        self.assertEqual(followups.read_reply('谢谢，很满意', reader('not_recovered'))['verdict'], 'not_recovered')
        self.assertEqual(followups.read_reply('谢谢，很满意', lambda m: ('not json', {}))['verdict'], 'unclear')
        self.assertEqual(followups.read_reply('谢谢，很满意')['read_by'], 'rules')
        self.assertEqual(followups.read_reply('好')['verdict'], 'unclear')

    def test_no_reply_closes_the_case_as_no_reply_not_as_recovered(self):
        item = self.sent()                                       # S00005 has no scripted reply
        self.assertEqual(followups.run_checkins(reader('recovered'))['closed_no_reply'], [])
        out = followups.run_checkins(reader('recovered'), minutes=followups.CHECKIN_WAIT_MINUTES + 1)
        self.assertEqual([r['id'] for r in out['closed_no_reply']], [item['id']])
        saved = followups.find(item['id'])
        self.assertEqual(saved['recovery_outcome']['outcome'], 'no_reply')
        self.assertIn('Not counted as recovered', saved['closing_note'])
        self.assertNotIn('reply', saved['checkin'])

    def test_the_demo_set_up_puts_the_sample_on_the_board_and_resets_it(self):
        with patch.object(recovery_check, 'for_case', REAL_FOR_CASE):
            first = followups.demo_checkin()
            followups.update({'id': first['id'], 'send_checkin': {'text': self.TEXT}})
            with self.later(10):
                followups.run_checkins(None)
            self.assertEqual(followups.find(first['id'])['status'], 'resolved')
            again = followups.demo_checkin()
        self.assertEqual(again['id'], first['id'])
        saved = followups.find(first['id'])
        self.assertEqual(saved['status'], 'in_progress')
        self.assertNotIn('checkin', saved)
        self.assertEqual(followups.run_clock(lambda m: self.fail('no draft for the demo case'), live=True)['drafted_for_approval'], [])


class LiveClockTests(Base):
    def test_each_follow_up_starts_at_its_own_random_wait_inside_its_limit(self):
        items = [self.add(case_id=c) for c in ('S10009', 'S10003', 'S10004', 'S10001', 'S10006', 'S10007')]
        starts = [case_clock.starting_minutes(i) for i in items]
        low, high = case_clock.START_BETWEEN
        for start in starts:
            self.assertTrue(low * 240 <= start <= high * 240, start)
        self.assertGreater(len({round(s, 3) for s in starts}), 1)                      # not all the same
        self.assertEqual(starts, [case_clock.starting_minutes(i) for i in items])    # stable within a session

    def test_a_high_risk_item_starts_inside_its_thirty_minutes(self):
        start = case_clock.starting_minutes(self.add(ai_risk='high'))
        self.assertTrue(6 <= start <= 29.85, start)

    def test_reset_rolls_new_starts_and_clears_the_paid_call_count(self):
        seed = case_clock.SESSION['seed']
        case_clock.SESSION['drafts'] = 7
        info = case_clock.reset_session()
        self.assertNotEqual(case_clock.SESSION['seed'], seed)
        self.assertEqual(info['drafts_made'], 0)

    def test_one_conversation_can_be_set_to_run_out_in_a_few_seconds(self):
        item, other = self.add(), self.add(case_id='S10009')
        info = case_clock.reset_session(soon_case_id=CASE, soon_seconds=20)
        self.assertEqual(info['set_to_run_out_soon'], {CASE: 20.0})
        clock = case_clock.state(item, CASES[CASE], case_clock.starting_minutes(item))
        self.assertEqual((clock['stage'], clock['seconds_left']), ('remind', 20))
        base = case_clock.SESSION['started']
        with patch.object(case_clock.time, 'monotonic', return_value=base + 21):
            self.assertEqual(case_clock.state(item, CASES[CASE], case_clock.live_minutes(item))['stage'], 'escalate')
        self.assertNotEqual(case_clock.starting_minutes(other), case_clock.minutes_for(other) - 20 / 60)
        self.assertEqual(case_clock.reset_session(soon_case_id=CASE, soon_seconds='abc')['set_to_run_out_soon'], {CASE: 20.0})
        self.assertEqual(case_clock.reset_session()['set_to_run_out_soon'], {})

    def test_the_wait_counts_up_in_real_seconds(self):
        item = self.add()
        base = case_clock.SESSION['started']
        with patch.object(case_clock.time, 'monotonic', return_value=base + 90):
            later = case_clock.live_minutes(item)
            self.assertAlmostEqual(case_clock.live_minutes(item, 10) - later, 10, places=3)
        self.assertAlmostEqual(later - case_clock.starting_minutes(item), 1.5, places=3)

    def test_board_items_carry_their_live_clock(self):
        item = self.add()
        shown = case_clock.with_clocks([item], CASES, lambda i: case_clock.live_minutes(i))[0]['clock']
        self.assertTrue(shown['live'])
        self.assertEqual(shown['started_at_minutes'], round(case_clock.starting_minutes(item), 2))
        self.assertTrue(case_clock.overview([item], CASES, lambda i: case_clock.live_minutes(i))['live'])

    def test_live_pass_acts_only_on_items_whose_wait_has_run_low(self):
        due, fresh = self.add(case_id=ROUTINE_CASE), self.add()
        with patch.object(case_clock, 'live_minutes', side_effect=lambda item, extra=0.0: 300 if item['id'] == due['id'] else 5):
            out = followups.run_clock(None, live=True)
        self.assertTrue(out['live'])
        self.assertEqual([r['case_id'] for r in out['recorded_automatically']], [ROUTINE_CASE])
        self.assertEqual(out['waiting_for_staff'], [])
        self.assertNotIn('customer_updates', followups.find(fresh['id']))

    def test_paid_calls_stop_at_the_session_cap(self):
        self.add()
        case_clock.SESSION['drafts'] = case_clock.MAX_DRAFTS_PER_SESSION
        calls = []
        out = followups.run_clock(lambda m: calls.append(1), minutes=300)
        self.assertEqual((calls, out['drafted_for_approval']), ([], []))
        self.assertEqual(len(out['waiting_for_staff']), 1)

    def test_only_real_model_calls_count_towards_the_cap(self):
        self.add(case_id=HEALTH_CASE)
        followups.run_clock(fake_model(GOOD_DRAFT), minutes=300)
        self.assertEqual(case_clock.SESSION['drafts'], 0)                 # a health case never reaches the model
        self.add()
        followups.run_clock(fake_model(GOOD_DRAFT), minutes=300)
        self.assertEqual(case_clock.SESSION['drafts'], 1)

    def test_a_failing_model_service_leaves_the_item_for_staff(self):
        item = self.add()

        def broken(messages):
            raise RuntimeError('Configure DASHSCOPE_API_KEY')
        out = followups.run_clock(broken, minutes=300)
        self.assertEqual(out['drafted_for_approval'], [])
        self.assertIn('DASHSCOPE', out['waiting_for_staff'][0]['why'])
        self.assertNotIn('pending_update', followups.find(item['id']))


ROUTINE_CASE = 'S10012'    # refund approved and being processed; calm customer
COURIER_CASE = 'S10007'    # parcel in transit
GOOD_DRAFT = '您好，向您同步进展：财务正在与支付渠道核对您的退款到账情况，有结果我会第一时间告诉您。'


class RoutineUpdateTests(Base):
    def routine(self, case_id, item=None, flagged=False):
        item = item or {'case_id': case_id, 'status': 'in_progress'}
        return case_clock.routine_update(item, CASES[case_id], case_clock.facts(CASES[case_id]), flagged=flagged)


    def test_every_fixed_sentence_passes_the_promise_check(self):
        for fact in list(case_clock.ROUTINE_REFUND.values()) + ['中通快递的最新记录为“派送中”']:
            self.assertEqual(case_clock.problems(case_clock.ROUTINE_TEXT.format(fact=fact)), [], fact)

    def test_anything_a_customer_might_dispute_is_never_automatic(self):
        self.assertIsNone(self.routine(CASE)['text'])              # refund shows as paid out; the customer says it has not arrived
        self.assertIsNone(self.routine('S10009')['text'])          # parcel shows as signed for
        for status in ('paid_to_original_method', 'rejected', 'closed', 'no_claim_found'):
            self.assertNotIn(status, case_clock.ROUTINE_REFUND)

    def test_health_upset_and_high_risk_cases_are_never_automatic(self):
        self.assertIn('health', self.routine(HEALTH_CASE)['why'])
        self.assertIn('not recovered', self.routine(ROUTINE_CASE, flagged=True)['why'])
        self.assertIn('not recovered', self.routine(ROUTINE_CASE, {'case_id': ROUTINE_CASE, 'status': 'in_progress', 'recovery_hold': {'state': 'x'}})['why'])
        self.assertIn('high risk', self.routine(ROUTINE_CASE, {'case_id': ROUTINE_CASE, 'status': 'in_progress', 'ai_suggestion': {'risk': 'high'}})['why'])

    def test_the_same_record_is_not_reported_twice(self):
        first = self.routine(ROUTINE_CASE)
        again = self.routine(ROUTINE_CASE, {'case_id': ROUTINE_CASE, 'status': 'in_progress', 'customer_updates': [{'basis': first['basis']}]})
        self.assertIsNone(again['text'])


class RunClockTests(Base):
    def test_nothing_happens_while_the_clock_is_running(self):
        self.add(case_id=ROUTINE_CASE)
        out = followups.run_clock(fake_model(GOOD_DRAFT))
        self.assertEqual((out['recorded_automatically'], out['drafted_for_approval'], out['waiting_for_staff']), ([], [], []))

    def test_routine_case_is_recorded_automatically_and_the_clock_restarts(self):
        item = self.add(case_id=ROUTINE_CASE)
        calls = []
        out = followups.run_clock(lambda m: calls.append(1), minutes=300)
        self.assertEqual([r['case_id'] for r in out['recorded_automatically']], [ROUTINE_CASE])
        self.assertTrue(out['simulated'])
        self.assertEqual(calls, [])                                   # fixed wording: no model call
        saved = followups.find(item['id'])
        self.assertEqual(saved['customer_updates'][0]['entered_by'], 'automatic')
        self.assertIn('not sent', saved['history'][-1]['change'])
        self.assertEqual(saved['customer_updates'][0]['records_as_of'], case_clock.as_of(CASES[ROUTINE_CASE], 300))
        self.assertEqual(case_clock.state(saved, CASES[ROUTINE_CASE], 300)['stage'], 'running')
        self.assertEqual(case_clock.state(saved, CASES[ROUTINE_CASE], 600)['stage'], 'escalate')

    def test_second_pass_with_the_same_records_neither_repeats_the_update_nor_drafts_one(self):
        item = self.add(case_id=ROUTINE_CASE)
        followups.run_clock(None, minutes=300)
        out = followups.run_clock(lambda m: self.fail('no draft when nothing has changed'), minutes=600)
        self.assertEqual(out['recorded_automatically'], [])
        self.assertEqual(out['drafted_for_approval'], [])
        self.assertEqual([r['case_id'] for r in out['no_change']], [ROUTINE_CASE])
        self.assertEqual(len(followups.find(item['id'])['customer_updates']), 1)

    def test_other_cases_get_a_draft_that_waits_for_one_click(self):
        item = self.add()
        out = followups.run_clock(fake_model(GOOD_DRAFT), minutes=300)
        self.assertEqual(out['recorded_automatically'], [])
        self.assertEqual(out['drafted_for_approval'][0]['text'], GOOD_DRAFT)
        saved = followups.find(item['id'])
        self.assertNotIn('customer_updates', saved)                   # nothing is recorded as told to the customer yet
        self.assertEqual(saved['pending_update']['text'], GOOD_DRAFT)
        calls = []
        again = followups.run_clock(lambda m: calls.append(1), minutes=300)
        self.assertEqual((calls, again['drafted_for_approval']), ([], []))       # one draft at a time
        approved = followups.update({'id': item['id'], 'approve_update': {'text': saved['pending_update']['text']}})
        self.assertNotIn('pending_update', approved)
        self.assertEqual(approved['customer_updates'][0]['entered_by'], 'staff')

    def test_without_a_confirmed_paid_call_nothing_is_drafted(self):
        item = self.add()
        out = followups.run_clock(None, minutes=300)
        self.assertEqual(out['drafted_for_approval'], [])
        self.assertEqual(out['waiting_for_staff'][0]['case_id'], CASE)
        self.assertNotIn('pending_update', followups.find(item['id']))

    def test_health_case_waits_for_a_person_and_makes_no_call(self):
        self.add(case_id=HEALTH_CASE)
        calls = []
        out = followups.run_clock(lambda m: calls.append(1), minutes=300)
        self.assertEqual(calls, [])
        self.assertIn('health', out['waiting_for_staff'][0]['why'])

    def test_a_draft_can_be_dismissed(self):
        item = self.add()
        followups.run_clock(fake_model(GOOD_DRAFT), minutes=300)
        self.assertNotIn('pending_update', followups.update({'id': item['id'], 'dismiss_update': True}))

    def test_paid_calls_per_pass_are_capped(self):
        ids = [c for c in ('S10009', 'S10003', 'S10004', 'S10001', 'S10006', 'S10007', 'S10008') if c in CASES]
        for case_id in ids:
            self.add(case_id=case_id)
        calls = []

        def model(messages):
            calls.append(1)
            return json.dumps({'update': GOOD_DRAFT}, ensure_ascii=False), {}
        with patch.object(case_clock, 'routine_update', return_value={'text': None, 'why': 'test'}), patch.object(case_clock, 'HEALTH', case_clock.re.compile(r'(?!)')):
            followups.run_clock(model, minutes=300)
        self.assertEqual(len(calls), case_clock.MAX_DRAFTS_PER_RUN)


class DemoAutoTests(Base):
    def test_two_follow_ups_start_demo_seconds_from_the_end_and_are_added_when_missing(self):
        picked = followups.demo_auto(2)
        self.assertEqual([r['case_id'] for r in picked], list(followups.DEMO_AUTO_CASES))
        for row in picked:
            item = followups.find(row['id'])
            self.assertEqual(item['status'], 'in_progress')
            allowed = case_clock.minutes_for(item)
            self.assertAlmostEqual((allowed - case_clock.starting_minutes(item)) * 60, followups.DEMO_AUTO_SECONDS, places=3)
            self.assertEqual(row['seconds_left'], followups.DEMO_AUTO_SECONDS)

    def test_the_automatic_update_waits_for_zero_then_is_recorded_with_no_model_call(self):
        ids = {r['id'] for r in followups.demo_auto(2)}
        calls = []
        early = followups.run_clock(lambda m: calls.append(1), live=True)       # a few seconds left: still counting down
        self.assertEqual(early['recorded_automatically'], [])
        self.assertEqual(early['drafted_for_approval'], [])
        with patch.object(case_clock.time, 'monotonic', return_value=case_clock.SESSION['started'] + 25):
            out = followups.run_clock(lambda m: calls.append(1), live=True)
        self.assertEqual({r['id'] for r in out['recorded_automatically']}, ids)
        self.assertEqual(calls, [])
        for item_id in ids:
            self.assertEqual(followups.find(item_id)['customer_updates'][-1]['entered_by'], 'automatic')

    def test_setting_up_again_clears_the_earlier_update_and_adds_no_duplicate(self):
        first = followups.demo_auto(2)
        with patch.object(case_clock.time, 'monotonic', return_value=case_clock.SESSION['started'] + 25):
            followups.run_clock(None, live=True)
        case_clock.reset_session()
        again = followups.demo_auto(2)
        self.assertEqual([r['id'] for r in again], [r['id'] for r in first])
        self.assertEqual(len(followups.load()['items']), 2)
        self.assertFalse(followups.find(again[0]['id']).get('customer_updates'))

    def test_zero_sets_up_nothing_and_held_out_cases_are_never_used(self):
        self.assertEqual(followups.demo_auto(0), [])
        self.assertEqual(followups.load()['items'], [])
        self.assertFalse(set(followups.DEMO_AUTO_CASES) & recovery_check.HELD_OUT)

    def test_demo_chats_are_team_written_samples_and_the_update_reports_a_record_newer_than_the_chat(self):
        self.assertTrue(all(backend.is_wait_sample(c) and c not in CASES for c in followups.DEMO_AUTO_CASES))
        self.assertEqual([c['id'] for c in backend.wait_samples()], list(followups.DEMO_AUTO_CASES) + [followups.DEMO_CHECKIN_CASE])
        cases = followups._case_ids()[0]
        for case_id, before, after in (('DEMO-WAIT-01', '正在审核中', '已通过审核'), ('DEMO-WAIT-02', '运输中', '派送中')):
            item = {'id': 'x', 'case_id': case_id, 'status': 'in_progress'}
            at_end = case_clock.routine_update(item, cases[case_id], case_clock.facts(cases[case_id], 0))['text']
            later = case_clock.routine_update(item, cases[case_id], case_clock.facts(cases[case_id], 240))['text']
            self.assertIn(before, at_end)
            self.assertIn(after, later)
            self.assertNotIn(after, ' '.join(m['message_text'] for m in cases[case_id]['messages']))


class NoNewsNoMessageTests(Base):
    QUIET = 'DEMO-WAIT-01'      # refund approved 141 minutes after the chat ends; nothing after that
    MOVES = 'DEMO-WAIT-02'      # parcel "in transit" at the end of the chat, "out for delivery" 162 minutes later

    def never(self, messages):
        self.fail('no model call when the records have not changed')

    def test_a_second_check_with_the_same_records_sends_nothing_and_calls_no_model(self):
        item = self.add(case_id=self.QUIET)
        first = followups.run_clock(self.never, minutes=300)
        self.assertEqual([r['case_id'] for r in first['recorded_automatically']], [self.QUIET])
        second = followups.run_clock(self.never, minutes=560)
        self.assertEqual(second['recorded_automatically'], [])
        self.assertEqual(second['drafted_for_approval'], [])
        self.assertEqual([(r['case_id'], r['count'], r['stuck']) for r in second['no_change']], [(self.QUIET, 1, False)])
        saved = followups.find(item['id'])
        self.assertEqual(len(saved['customer_updates']), 1)
        self.assertNotIn('pending_update', saved)
        self.assertEqual(case_clock.state(saved, followups._case_ids()[0][self.QUIET], 570)['stage'], 'running')     # the wait restarted

    def test_two_checks_in_a_row_with_no_change_flag_the_case_for_a_supervisor(self):
        item = self.add(case_id=self.QUIET)
        followups.run_clock(self.never, minutes=300)
        followups.run_clock(self.never, minutes=560)
        third = followups.run_clock(self.never, minutes=820)
        self.assertEqual([(r['count'], r['stuck']) for r in third['no_change']], [(2, True)])
        saved = followups.find(item['id'])
        self.assertTrue(saved['no_change']['stuck'])
        self.assertEqual(len(saved['customer_updates']), 1)
        self.assertTrue(any('Flagged for a supervisor' in h['change'] for h in saved['history']))

    def test_news_in_the_records_still_goes_out_and_clears_the_count(self):
        item = self.add(case_id=self.MOVES)
        followups.run_clock(self.never, minutes=250)
        self.assertEqual(len(followups.find(item['id'])['customer_updates']), 1)
        other = self.add(case_id=self.QUIET)
        followups.update({'id': other['id'], 'approve_update': {'text': '您好，向您同步进展：您的退款申请正在审核中，我们在继续跟进。', 'simulated_minutes': 20, 'live': False}})
        out = followups.run_clock(self.never, minutes=270)               # by now the refund record shows it was approved
        self.assertEqual([r['case_id'] for r in out['recorded_automatically']], [self.QUIET])
        self.assertEqual(out['no_change'], [])
        self.assertIn('已通过审核', followups.find(other['id'])['customer_updates'][-1]['text'])

    def test_the_first_update_still_goes_out_when_nothing_has_moved_since_the_chat(self):
        self.add()                                                       # S00005: no routine status, nothing new
        out = followups.run_clock(fake_model(GOOD_DRAFT), minutes=300)
        self.assertEqual(len(out['drafted_for_approval']), 1)
        self.assertEqual(out['no_change'], [])

    def test_nothing_is_drafted_early_when_there_is_no_news(self):
        item = self.add(case_id=self.QUIET)
        followups.run_clock(self.never, minutes=300)
        early = followups.run_clock(self.never, minutes=300 + 200)       # past the reminder point, short of the limit
        self.assertEqual((early['no_change'], early['drafted_for_approval'], early['waiting_for_staff']), ([], [], []))
        self.assertNotIn('no_change', followups.find(item['id']))


class WaitSamplesCanBeAnalysed(unittest.TestCase):
    def test_a_wait_sample_uses_its_own_cut_off_point(self):
        for case in backend.wait_samples():
            with self.subTest(case=case['id']):
                self.assertEqual(backend.prepare_case(case['id'])['cutoff_message_id'], case['cutoff_message_id'])


class ResendParcelTests(unittest.TestCase):
    """S00004: the order's courier record is the wrong-shade parcel; the exchange has its own waybill and no record."""

    def setUp(self):
        case = next(c for c in backend.load_dataset()['cases'] if c['id'] == 'S10004')
        self.records = case_clock.facts(case, 194)



    def test_draft_saying_it_was_arranged_passes(self):
        for text in ('换货的#01赤茶红已安排寄出，我们正在跟进物流。', '原订单的包裹记录显示已签收，仓库正在复核出库扫描记录。'):
            self.assertEqual(case_clock.unbacked_arrival(text, self.records), [], text)



if __name__ == '__main__':
    unittest.main()
