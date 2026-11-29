"""Promises in an approved reply go onto the follow-up card with a due date. Fixed rules, no model call."""
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import followups  # noqa: E402

CASE, MON = 'S10001', date(2026, 11, 23)       # a Monday


class PromiseDue(unittest.TestCase):
    def test_day_words(self):
        self.assertEqual(followups.promise_due('明天一定给您退款', MON), '2026-11-24')
        self.assertEqual(followups.promise_due('今天内为您处理', MON), '2026-11-23')
        self.assertEqual(followups.promise_due('后天给您回复', MON), '2026-11-25')

    def test_counts_of_days_hours_and_working_days(self):
        self.assertEqual(followups.promise_due('3天内到账', MON), '2026-11-26')
        self.assertEqual(followups.promise_due('48小时内补发', MON), '2026-11-25')
        self.assertEqual(followups.promise_due('24 小时内回复您', MON), '2026-11-24')
        self.assertEqual(followups.promise_due('三个工作日内退回', date(2026, 11, 26)), '2026-12-01')   # Thursday + 3 working days = Tuesday

    def test_no_deadline_in_the_wording(self):
        self.assertEqual(followups.promise_due('会尽快为您安排补发', MON), '')


class RecordPromises(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        p = patch.object(followups, 'STORE', Path(self.temp.name) / 'followups/followups.json')
        p.start()
        self.addCleanup(p.stop)

    def test_a_promise_opens_a_follow_up_and_is_listed_with_its_due_date(self):
        out = followups.record_promises(CASE, ['明天一定给您退款'], MON)
        self.assertTrue(out['created'])
        self.assertEqual(out['added'], [{'text': '明天一定给您退款', 'due_date': '2026-11-24'}])
        item = followups.load()['items'][0]
        self.assertEqual((item['case_id'], item['status']), (CASE, 'in_progress'))
        self.assertEqual(item['commitments'][0]['entered_by'], 'approved_reply')
        self.assertFalse(item['commitments'][0]['done'])

    def test_the_same_promise_is_not_listed_twice_and_a_new_one_joins_the_same_card(self):
        followups.record_promises(CASE, ['明天一定给您退款'], MON)
        again = followups.record_promises(CASE, ['明天一定给您退款', '48小时内补发'], MON)
        self.assertFalse(again['created'])
        self.assertEqual([a['text'] for a in again['added']], ['48小时内补发'])
        items = followups.load()['items']
        self.assertEqual((len(items), len(items[0]['commitments'])), (1, 2))

    def test_no_promise_opens_nothing(self):
        out = followups.record_promises(CASE, [], MON)
        self.assertEqual((out['created'], out['added'], out['id']), (False, [], None))
        self.assertEqual(followups.load()['items'], [])

    def test_an_unknown_conversation_is_refused(self):
        with self.assertRaises(ValueError):
            followups.record_promises('NOPE', ['明天退款'], MON)


if __name__ == '__main__':
    unittest.main()
