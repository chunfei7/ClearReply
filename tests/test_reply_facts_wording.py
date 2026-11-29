"""The reply check against the records, with the wider Chinese and English wording (25 Nov 2026).

Each group lists replies that must be flagged and replies that must not be: safe wording that only sounds similar."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import reply_facts  # noqa: E402

ORDER, WAYBILL = '7300110001000000001', '881234567890123'
BASE = {'order_id': ORDER, 'product': '示例丝绒唇釉 #01晚霞红', 'waybill': WAYBILL, 'carrier': '圆通快递'}
PAID = [dict(BASE, refund_records=[{'status': 'paid_to_original_method', 'amount': 228, 'evidence_id': 'R2'}])]
REJECTED = [dict(BASE, refund_records=[{'status': 'rejected', 'evidence_id': 'R3'}])]
ON_THE_WAY = [dict(BASE, courier={'carrier': '圆通快递', 'latest_events': [{'status': '派送中'}]})]
NOTHING_SENT = [{'order_id': '9'}]
PACKED_NO_GIFT = [dict(BASE, courier={'latest_events': [{'status': '已签收'}]},
                       warehouse={'evidence_id': 'F1', 'lines': [{'line': 'item', 'name': '唇釉', 'scanned': 1}]})]


def ids(text, records):
    return [f['id'] for f in reply_facts.check(text, records)]


class Wording(unittest.TestCase):
    def flagged(self, rule, records, texts):
        for text in texts:
            with self.subTest(text=text):
                self.assertIn(rule, ids(text, records))

    def clear(self, rule, records, texts):
        for text in texts:
            with self.subTest(text=text):
                self.assertNotIn(rule, ids(text, records))

    def test_money_said_to_have_arrived(self):
        self.flagged('refund_arrival', PAID, [
            '亲，退款已经到账了哦', '钱已经退到您的支付宝了', '退款成功啦，请查收', '款已原路退回到您的银行卡上了',
            '您应该已经收到退款了', '228元已入账', '退款已完成，钱都到了', '您收到了这笔退款',
            'Your refund has arrived.', 'The money is now in your account.', 'Your refund was successful.',
            "You've already received the refund.", 'The amount has been credited to your card.',
            'It has been credited back to your account.', 'You have been successfully refunded.',
            'Your refund of 8.8 yuan has already arrived in your account.'])
        self.clear('refund_arrival', PAID, [
            '您好，退款 228 元已原路退回，请留意到账情况。', '退款预计 1-3 个工作日内到账', '您收到退款后请告诉我们一声',
            'Your refund has been processed and should appear in your account within 3-5 business days.',
            'Once you receive the refund, please let us know.', 'Your parcel has arrived at the sorting centre.'])

    def test_refund_amount_in_many_forms(self):
        self.flagged('refund_amount', PAID, [
            '查到已经为您退款8.8元', '退您8块8', '退款￥8.8已发出', '给您退八块八', '给您退了二百元',
            'We refunded you 8.8 yuan.', 'A refund of RMB 8.8 was issued.', 'You were refunded $8.8.', '退款 200 块钱'])
        self.clear('refund_amount', PAID, ['退款228元已原路退回', '给您退二百二十八元', 'A refund of ¥228 was issued.',
                                           '这款面霜 40 元起，有多种规格'])

    def test_promising_a_refund_that_was_rejected(self):
        self.flagged('refund_rejected', REJECTED, [
            '已为您通过价保申请', '我们同意您的退款', '退款申请已审核通过', '这边可以给您办理退款',
            'Your refund request has been approved.', "We've approved your refund.", 'The claim was accepted.'])
        self.clear('refund_rejected', REJECTED, ['这边帮您再核实一下退款申请的情况', 'We are checking your refund request.'])

    def test_refusing_a_refund_that_was_paid(self):
        self.flagged('refund_approved', PAID, [
            '很抱歉，无法为您办理退款', '您的订单不符合退款条件', '退款申请已被驳回', '我们拒绝了您的退款',
            'Sorry, we cannot offer a refund.', 'This order is not eligible for a refund.', 'Your refund request was declined.'])

    def test_parcel_said_to_be_delivered(self):
        self.flagged('not_signed', ON_THE_WAY, [
            '快递已经送到了', '物流显示签收了哦', '显示已经妥投', '快递放在菜鸟驿站了', '您已经收到货了', '包裹已经放到丰巢了',
            'Your parcel has been delivered.', 'It was signed for yesterday.', "You've received the package.",
            'The package was left at the locker.'])
        self.clear('not_signed', ON_THE_WAY, ['您收到后请检查一下', '包裹正在派送中，请保持电话畅通',
                                              'Once you receive it, please check the shade.', 'It is out for delivery today.'])

    def test_said_not_shipped_when_the_courier_has_it(self):
        self.flagged('already_shipped', ON_THE_WAY, [
            '您的订单还没发货', '还在仓库打包中', '尚未出库', '还没寄出哦',
            'It has not been shipped yet.', 'Your order is still in the warehouse.', "It hasn't been dispatched."])
        self.clear('already_shipped', ON_THE_WAY, ['我们没有发现问题', '还没发票的话可以申请', 'We have not found any problem.'])

    def test_said_shipped_with_no_record(self):
        self.flagged('not_shipped', NOTHING_SENT, [
            '已经发货了', '包裹已经在路上了', '今天已交给快递', '已经寄出啦', '已经给您发货了', '已为您安排发货',
            'It has been shipped.', 'Your order is on its way.', 'It was handed to the courier this morning.'])

    def test_gift_said_to_be_sent_when_none_was_packed(self):
        self.flagged('gift_not_packed', PACKED_NO_GIFT, [
            '赠品已经随包裹一起发出了', '小样都放进去了哦', '已经附上赠品了',
            'The free gift was included in your parcel.', 'We have included a sample.'])


class NewChecks(unittest.TestCase):
    def test_wrong_order_number(self):
        self.assertIn('wrong_order_no', ids('您的订单7300110001000009999已为您处理', PAID))
        self.assertNotIn('wrong_order_no', ids(f'您的订单{ORDER}已为您处理', PAID))

    def test_wrong_tracking_number(self):
        self.assertIn('wrong_tracking_no', ids('物流单号是881234567890000，请查收', PAID))
        self.assertIn('wrong_tracking_no', ids('Your tracking number is YT8812345678901.', PAID))
        self.assertNotIn('wrong_tracking_no', ids(f'物流单号是{WAYBILL}，请查收', PAID))
        self.assertNotIn('wrong_tracking_no', ids('有问题可以拨打13812345678联系我们', PAID))    # a phone number

    def test_wrong_courier(self):
        self.assertIn('wrong_courier', ids('已经用顺丰给您发出了', PAID))
        self.assertIn('wrong_courier', ids('It was shipped via SF Express.', PAID))
        self.assertNotIn('wrong_courier', ids('已经用圆通快递给您发出了', PAID))
        self.assertNotIn('wrong_courier', ids('我们会用顺丰为您补发', PAID))      # the resend's courier is not in the records yet

    def test_wrong_shade(self):
        self.assertIn('wrong_shade', ids('已为您补发#05珊瑚橘，请留意查收', PAID))
        self.assertIn('wrong_shade', ids('We will send you a new #05 now.', PAID))
        self.assertNotIn('wrong_shade', ids('把错发的#05珊瑚橘原样寄回就好', PAID))      # the item sent by mistake
        self.assertNotIn('wrong_shade', ids('已为您补发#01晚霞红', PAID))

    def test_a_correct_reply_has_no_findings(self):
        self.assertEqual(reply_facts.check(f'您好，订单{ORDER}的退款228元已原路退回，请留意到账情况。', PAID), [])


class SampleChats(unittest.TestCase):
    """The same rules on the sample chats, through case_clock.facts."""
    @classmethod
    def setUpClass(cls):
        import backend
        import case_clock
        cases = {c['id']: c for c in backend.load_dataset()['cases']}
        cls.refund = case_clock.facts(cases['S10001'], 0)     # 苏m**: ¥268 refund paid out
        cls.shade = case_clock.facts(cases['S10004'], 0)      # 朱y**: ordered #01晚霞红

    def test_wrong_refund_amount(self):
        found = ids('查到已经为您退款26.8元，退款已经到账了。', self.refund)
        self.assertIn('refund_amount', found)
        self.assertIn('refund_arrival', found)

    def test_wrong_shade_resend(self):
        self.assertIn('wrong_shade', ids('已为您补发#05珊瑚橘', self.shade))
        self.assertNotIn('wrong_shade', ids('已为您补发#01晚霞红', self.shade))

if __name__ == '__main__':
    unittest.main()
