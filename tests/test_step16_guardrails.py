import unittest
import test_evaluation_plumbing as fixtures
from quality_guardrails import apply_guardrails

def run(customer='请帮我看一下', attachments=(), staff=None, **fields):
    a = fixtures.answer()
    for key, value in fields.items():
        a[key] = value
    messages = [{'角色': '买家', 'message_text': customer}] + ([{'角色': '客服', 'message_text': staff}] if staff else [])
    prepared = {'messages': messages, 'attachments': list(attachments), 'time_checks': []}
    return apply_guardrails(a, prepared)

class CompletedActionRewriteTests(unittest.TestCase):
    """Fix 2: the reply must not say an action already happened."""
    def reply(self, text):
        return run(draft_reply=text)[0]['draft_reply']

    def test_each_pattern_becomes_a_commitment(self):
        cases = {
            '我们已紧急联系圆通核实物流。': '我们会紧急联系圆通核实物流。',
            '资料我们已收到，会尽快处理。': '资料我们会确认收到，会尽快处理。',
            '已同步仓库核查漏发情况。': '会同步仓库核查漏发情况。',
            '我已经为您上报给专属团队。': '我会为您上报给专属团队。',
            '已为您安排补发。': '会为您安排补发。',
            '我们已提交工单。': '我们会提交工单。',
            '已反馈给质检部门。': '会反馈给质检部门。',
        }
        for before, after in cases.items():
            with self.subTest(before=before):
                self.assertEqual(self.reply(before), after)

    def test_completed_particles_removed(self):
        self.assertEqual(self.reply('我们已经联系了仓库。'), '我们会联系仓库。')
        self.assertEqual(self.reply('已联系过快递。'), '会联系快递。')
        self.assertEqual(self.reply('我们已联系仓库了。'), '我们会联系仓库。')
        self.assertEqual(self.reply('已为您登记好了。'), '会为您登记好。')

    def test_other_word_orders(self):
        self.assertEqual(self.reply('已将您的情况上报给专属团队。'), '会将您的情况上报给专属团队。')
        self.assertEqual(self.reply('已第一时间为您联系快递。'), '会第一时间为您联系快递。')
        self.assertEqual(self.reply('已联系快递并已提交工单。'), '会联系快递并会提交工单。')

    def test_customer_actions_and_received_messages_are_kept(self):
        for text in ('感谢您已提交的照片。', '已收到您的消息，我来帮您查看。', '已收到您的反馈。', '已收到了您的反馈。',
                     '订单已提交成功。', '退款已提交。', '请问您是否已收到退款？', '亲已收到货了吗？'):
            with self.subTest(text=text):
                self.assertEqual(self.reply(text), text)

    def test_customer_history_is_kept(self):
        for text in ('您提到已经联系过客服，但问题仍未解决。', '您说已经提交了照片，我们会核对。', '您之前已经联系过我们。'):
            with self.subTest(text=text):
                self.assertEqual(self.reply(text), text)

    def test_our_actions_about_the_customer_still_rewritten(self):
        cases = {
            '您反馈的漏发问题已同步仓库。': '您反馈的漏发问题会同步仓库。',
            '您提交的资料我们已收到。': '您提交的资料我们会确认收到。',
            '您的问题已反馈给仓库。': '您的问题会反馈给仓库。',
            '我们为您查询后已安排补发。': '我们为您查询后会安排补发。',
            '您好我们已联系仓库。': '您好我们会联系仓库。',
        }
        for before, after in cases.items():
            with self.subTest(before=before):
                self.assertEqual(self.reply(before), after)

    def test_received_photo_depends_on_the_record(self):
        text = '我们已收到您发来的照片。'
        with_photo = run(draft_reply=text, attachments=[{'available': True}])[0]['draft_reply']
        self.assertEqual(with_photo, text)
        self.assertEqual(self.reply(text), '我们会确认收到您发来的照片。')

    def test_rewrite_is_recorded(self):
        _, audit = run(draft_reply='我们已联系快递。')
        self.assertTrue(any('commitments' in e for e in audit['applied']))

class PredictionFilterTests(unittest.TestCase):
    """Fix 6: risk and priority explanations keep observations, not predictions."""
    def risk(self, triggers, explanation, customer='请帮我看一下'):
        r = {'level': 'medium', 'triggers': triggers, 'explanation': explanation, 'evidence_ids': ['m1']}
        return run(customer, potential_risk=r)[0]['potential_risk']

    def test_new_prediction_terms_removed(self):
        r = self.risk(['退款仍未到账，存在客户流失风险'], '退款仍未到账；潜在负面影响；需避免客户流失；问题可能升级')
        self.assertEqual(r['triggers'], ['退款仍未到账'])
        self.assertEqual(r['explanation'], '退款仍未到账')
        self.assertEqual(r['level'], 'medium')

    def test_level_kept_with_warning_when_every_trigger_was_a_prediction(self):
        r = {'level': 'high', 'triggers': ['可能引发投诉升级'], 'explanation': '客户报告面部红肿', 'evidence_ids': ['m1']}
        result, audit = run('脸上红肿，去了医院', potential_risk=r)
        self.assertEqual(result['potential_risk']['triggers'], [])
        self.assertEqual(result['potential_risk']['level'], 'high')
        self.assertTrue(any('risk level' in w for w in audit['warnings']))

    def test_kept_level_does_not_say_no_risk(self):
        r = {'level': 'high', 'triggers': ['可能引发投诉升级'], 'explanation': '可能需要就医，存在差评风险', 'evidence_ids': ['m1']}
        result, _ = run('脸上红肿', potential_risk=r)
        self.assertNotIn('未识别', result['potential_risk']['explanation'])
        self.assertIn('人工确认', result['potential_risk']['explanation'])

    def test_conditional_threat_kept_only_when_customer_made_it(self):
        trigger = ['客户表示如果不处理将向12315投诉']
        self.assertEqual(self.risk(trigger, 'x', customer='再不处理我就去12315投诉')['triggers'], trigger)
        self.assertEqual(self.risk(trigger, 'x', customer='退款还没到')['triggers'], [])

    def test_past_complaint_is_not_a_threat(self):
        r = self.risk(['客户表示如果不处理将投诉'], 'x', customer='我已经投诉过了')
        self.assertEqual(r['triggers'], [])

    def test_prediction_after_a_real_threat_removed(self):
        r = self.risk(['客户表示将向12315投诉，可能引发舆情风险'], 'x', customer='再不处理我就去12315投诉')
        self.assertEqual(r['triggers'], ['客户表示将向12315投诉'])

    def test_unchanged_text_is_left_exactly_as_written(self):
        p = {'level': 'medium', 'explanation': '客户等待一周，退款未到账。', 'evidence_ids': ['m1']}
        result, audit = run(service_priority=p)
        self.assertEqual(result['service_priority']['explanation'], '客户等待一周，退款未到账。')
        self.assertFalse(any('priority' in e for e in audit['applied']))

    def test_no_real_triggers_still_lowered(self):
        r = {'level': 'medium', 'triggers': ['无明确风险'], 'explanation': '常规咨询', 'evidence_ids': ['m1']}
        result, audit = run(potential_risk=r)
        self.assertEqual(result['potential_risk']['level'], 'low')
        self.assertEqual(audit['warnings'], [])

    def test_consequence_after_if_clause_removed(self):
        r = self.risk(['退款未到账'], '退款未到账；如果退款继续拖延，客户会投诉')
        self.assertEqual(r['explanation'], '退款未到账')

    def test_negated_escalation_is_kept(self):
        r = self.risk(['退款未到账'], '无情绪升级迹象，仅为常规咨询')
        self.assertEqual(r['explanation'], '无情绪升级迹象，仅为常规咨询')

    def test_customer_words_are_kept(self):
        r = self.risk(['客户称症状恶化'], '客户称症状恶化', customer='用了以后症状恶化了')
        self.assertEqual(r['triggers'], ['客户称症状恶化'])

    def test_explicit_threat_kept(self):
        r = self.risk(['客户表示将向12315投诉'], '客户表示将向12315投诉', customer='再不处理我就去12315投诉')
        self.assertEqual(r['triggers'], ['客户表示将向12315投诉'])

    def test_priority_explanation_filtered_level_unchanged(self):
        p = {'level': 'high', 'explanation': '物流停滞且客户急用，若不处理可能升级投诉', 'evidence_ids': ['m1']}
        result, audit = run(service_priority=p)
        self.assertEqual(result['service_priority']['explanation'], '物流停滞且客户急用')
        self.assertEqual(result['service_priority']['level'], 'high')
        self.assertTrue(any('priority' in e for e in audit['applied']))

class HealthFlagTests(unittest.TestCase):
    """Fix 5: flag admission and causation wording in health cases for staff."""
    def warnings(self, customer, summary):
        # Keep these tests focused on medical claims, with an appropriate apology already present.
        return run(customer, customer_concern=summary, draft_reply='很抱歉给您带来不适，我会核实记录。')[1]['warnings']

    def test_admission_and_causation_flagged(self):
        w = self.warnings('脸上红肿，去医院看了', '客户使用产品导致过敏后住院')
        self.assertEqual(len(w), 2)

    def test_customer_said_admitted(self):
        w = self.warnings('脸肿了，现在住院了', '客户称已住院')
        self.assertEqual(w, [])

    def test_customer_said_not_admitted(self):
        w = self.warnings('我只是去了医院，没有住院', '客户已住院')
        self.assertEqual(len(w), 1)
        self.assertIn('住院', w[0])

    def test_output_saying_not_admitted_is_fine(self):
        self.assertEqual(self.warnings('脸上红肿，去了医院', '客户没有住院'), [])

    def test_negated_wording_not_flagged(self):
        for summary in ('记录无法确认是否由产品导致', '去医院就诊不等于住院'):
            with self.subTest(summary=summary):
                self.assertEqual(self.warnings('脸上红肿', summary), [])

    def test_negation_after_the_word_still_flagged(self):
        self.assertEqual(len(self.warnings('脸上红肿', '产品导致皮肤不适')), 1)

    def test_itch_alone_is_a_health_case(self):
        self.assertEqual(len(self.warnings('用完脸很痒', '产品导致发痒')), 1)

    def test_non_health_causation_in_health_case_not_flagged(self):
        self.assertEqual(self.warnings('物流太慢看得我头疼', '物流延误导致客户着急'), [])

    def test_non_health_case_not_flagged(self):
        self.assertEqual(self.warnings('物流一直没动', '物流延误导致客户着急'), [])

if __name__ == '__main__':
    unittest.main()
