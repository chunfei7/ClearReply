"""The reply check against the records: fixed rules, no model call."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import reply_facts  # noqa: E402

PAID = [{'order_id': '1', 'refund_records': [{'status': 'approved', 'amount': 228, 'evidence_id': 'R1'},
                                             {'status': 'paid_to_original_method', 'amount': 228, 'evidence_id': 'R2'}]}]
REJECTED = [{'order_id': '2', 'refund_records': [{'status': 'rejected', 'evidence_id': 'R3'}]}]
ON_THE_WAY = [{'order_id': '3', 'courier': {'latest_events': [{'status': '派送中'}]}}]
PACKED_NO_GIFT = [{'order_id': '4', 'courier': {'latest_events': [{'status': '已签收'}]},
                   'warehouse': {'evidence_id': 'F1', 'lines': [{'line': 'item', 'name': '面霜', 'scanned': 1}]}}]
PACKED_GIFT = [{'order_id': '5', 'warehouse': {'evidence_id': 'F2', 'lines': [{'line': 'item', 'name': '面霜', 'scanned': 1}, {'line': 'gift', 'name': '面霜中样15ml', 'scanned': 1}]}}]
ids = lambda found: [f['id'] for f in found]


class ReplyFacts(unittest.TestCase):
    def test_a_reply_that_matches_the_records_has_no_findings(self):
        self.assertEqual(reply_facts.check('您好，退款 228 元已原路退回，请留意到账情况。', PAID), [])

    def test_saying_the_money_arrived_is_flagged_because_no_record_shows_arrival(self):
        found = reply_facts.check('亲，退款已经到账了哦', PAID)
        self.assertEqual(ids(found), ['refund_arrival'])
        self.assertEqual(found[0]['evidence_id'], 'R2')
        self.assertIn('到账', found[0]['said'])

    def test_a_wrong_refund_amount_is_flagged(self):
        self.assertEqual(ids(reply_facts.check('这边给您退款 200 元', PAID)), ['refund_amount'])

    def test_an_amount_that_is_not_about_money_back_is_left_alone(self):
        self.assertEqual(reply_facts.check('这款面霜 40 元起，有多种规格', PAID), [])

    def test_promising_a_refund_that_was_rejected_is_flagged(self):
        self.assertEqual(ids(reply_facts.check('已为您通过价保申请', REJECTED)), ['refund_rejected'])

    def test_refusing_a_refund_that_was_paid_is_flagged(self):
        self.assertEqual(ids(reply_facts.check('很抱歉，无法为您办理退款', PAID)), ['refund_approved'])

    def test_saying_signed_for_when_still_out_for_delivery_is_flagged(self):
        self.assertEqual(ids(reply_facts.check('物流显示签收了哦', ON_THE_WAY)), ['not_signed'])

    def test_saying_not_shipped_when_the_courier_has_it_is_flagged(self):
        self.assertEqual(ids(reply_facts.check('您的订单还没发货', ON_THE_WAY)), ['already_shipped'])

    def test_saying_the_gift_was_sent_when_none_was_packed_is_flagged(self):
        found = reply_facts.check('赠品已经随包裹一起发出了', PACKED_NO_GIFT)
        self.assertEqual(ids(found), ['gift_not_packed'])
        self.assertEqual(found[0]['evidence_id'], 'F1')


    def test_empty_text_and_no_records_give_nothing(self):
        self.assertEqual(reply_facts.check('', PAID), [])
        self.assertEqual(reply_facts.check('您好，请稍等', []), [])


if __name__ == '__main__':
    unittest.main()
