"""Step 16 round 2: fixes for what Step 17 found. Fake model and local fixtures only; no Qwen calls."""
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import comparator
import test_evaluation_plumbing as plumbing
from multimodal import attach_images
from priority_definitions import PRIORITY_DEFINITIONS
from test_step16_guardrails import run
from test_step16_prompts import review_prompt


class ReplyStylePromptTests(unittest.TestCase):
    def test_name_feeling_apologise_for_wait_simple_words_no_blame(self):
        prompt = backend.system_prompt()
        for phrase in ('首句用客户自己的话点出其感受或需求', '抱歉让您多等一下', '用简单日常用语',
                       '不说让客户觉得被怀疑或被追责的话', '我会帮您确认可以怎么解决'):
            self.assertIn(phrase, prompt)

    def test_health_reply_invites_customer_to_tell_us(self):
        self.assertIn('如症状加重或出现新的皮肤问题，请及时就医，也随时告诉我们', backend.system_prompt())

    def test_review_editor_checks_style_actions_images_and_only_new(self):
        review = review_prompt()
        for phrase in ('首句点出客户自己说的感受或需求', '需核对记录时简短致歉让客户多等',
                       '不宣称已经或正在联系第三方', '删除“合成图”',
                       '把“只新用了这款”写成“只用了这款”'):
            self.assertIn(phrase, review)


class UnconfirmedActionPromptTests(unittest.TestCase):
    def test_promise_is_not_action_and_existing_time_limit_kept(self):
        prompt = backend.system_prompt()
        for phrase in ('不得说已经或正在联系仓库、快递、银行等第三方', '同事说“会联系”只是承诺',
                       '客服之前给出的时限（如24小时内答复）如实保留', '查清楚后尽快回复您'):
            self.assertIn(phrase, prompt)


class ImagesTreatedAsCustomerPhotosTests(unittest.TestCase):
    def test_qwen_is_not_told_the_image_is_synthetic(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(backend, 'load_dataset', return_value=plumbing.dataset()):
            root = Path(temp)
            assets = root / 'evaluation/assets'
            assets.mkdir(parents=True)
            (assets / 'fixture.png').write_bytes(plumbing.PNG)
            row = {'case_id': 'FIXTURE', 'message_id': 'm1', 'status': 'frozen', 'synthetic': True,
                   'permission_reference': 'organiser', 'file': 'fixture.png',
                   'sha256': hashlib.sha256(plumbing.PNG).hexdigest()}
            (assets / 'image_manifest.json').write_text(json.dumps({'images': [row]}), encoding='utf-8')
            prepared, parts, audit = attach_images(root, backend.prepare_case('FIXTURE', 'm2'))
        seen_by_qwen = json.dumps(prepared, ensure_ascii=False) + parts[0]['text']
        self.assertNotIn('ynthetic', seen_by_qwen)
        self.assertIn('the photo the customer sent', prepared['attachments'][0]['note'])
        self.assertTrue(audit[0]['synthetic'])

    def test_prompt_treats_images_as_real_photos(self):
        self.assertIn('客户发来的图片按客户实际拍摄的照片对待', backend.system_prompt())


class SharedDefinitionTests(unittest.TestCase):
    def test_new_anchors_in_both_prompts(self):
        for phrase in ('"…死了" wording', 'damaged/missing/unusable item', 'reported skin or health reaction after use',
                       'an unresolved money or goods problem'):
            self.assertIn(phrase, PRIORITY_DEFINITIONS)
        self.assertIn(PRIORITY_DEFINITIONS, backend.system_prompt())
        self.assertIn(PRIORITY_DEFINITIONS, comparator.PROMPT)


class OngoingContactGuardrailTests(unittest.TestCase):
    def reply(self, text):
        return run(draft_reply=text)[0]['draft_reply']


    def test_own_checking_and_contacting_the_customer_kept(self):
        for text in ('我正在为您核实退款进度。', '我们正在联系您。'):
            with self.subTest(text=text):
                self.assertEqual(self.reply(text), text)

    def test_rewrite_is_recorded(self):
        _, audit = run(draft_reply='目前正联系仓库。')
        self.assertTrue(any('ongoing contact' in e for e in audit['applied']))


class GuardrailBugFixTests(unittest.TestCase):
    def test_photo_with_words_before_it_kept_when_record_has_photo(self):
        text = '我们已收到您提供的产品泵头损坏的照片，确实存在明显破损。'
        self.assertEqual(run(draft_reply=text, attachments=[{'available': True}])[0]['draft_reply'], text)
        self.assertEqual(run(draft_reply=text)[0]['draft_reply'], '我们会确认收到您提供的产品泵头损坏的照片，确实存在明显破损。')

    def risk(self, triggers, explanation, customer='请帮我看一下', level='medium'):
        r = {'level': level, 'triggers': triggers, 'explanation': explanation, 'evidence_ids': ['m1']}
        return run(customer, potential_risk=r)

    def test_observed_risk_sentences_kept(self):
        for text in ('存在财务预期未兑现的纠纷风险', '存在因营销承诺未兑现引发的信任风险', '尚未有正式投诉升级或健康问题报告'):
            with self.subTest(text=text):
                self.assertEqual(self.risk(['退款未到账'], text)[0]['potential_risk']['explanation'], text)


    def test_predicted_consequence_removed_even_when_far_apart(self):
        r = self.risk(['退款未到账'], '退款未到账；存在因营销承诺未兑现而引发的客户投诉风险')[0]['potential_risk']
        self.assertEqual(r['explanation'], '退款未到账')

    def test_complaint_risk_kept_when_customer_threatened_12315(self):
        text = '存在被投诉至12315的风险'
        self.assertEqual(self.risk(['客户威胁投诉'], text, customer='不行我就走12315')[0]['potential_risk']['explanation'], text)


class SpeedAndTimeLimitTests(unittest.TestCase):
    def test_soft_speed_words_kept(self):
        for text in ('查清楚后尽快回复您。', '有结果第一时间回复您哦。'):
            with self.subTest(text=text):
                result, audit = run(draft_reply=text)
                self.assertEqual(result['draft_reply'], text)
                self.assertEqual(audit['warnings'], [])

    def test_new_time_limit_flagged(self):
        _, audit = run(draft_reply='我们会在2小时内回复您。')
        self.assertTrue(any('2小时内' in w for w in audit['warnings']))



class OnlyNewProductTests(unittest.TestCase):
    """A warning in round 2; rewritten since the grounding check (see test_wording_slips.GroundingTests)."""
    def summary(self, text):
        analysis, audit = run('脸发红还起了小疹子，就新用了你家这个', customer_concern=text)
        return analysis['customer_concern'], audit['warnings']

    def test_only_used_rewritten(self):
        self.assertEqual(self.summary('客户近期只用了这款产品'), ('客户近期新用了这款产品', []))

    def test_only_new_unchanged(self):
        self.assertEqual(self.summary('客户近期只新用了这款产品'), ('客户近期只新用了这款产品', []))


class Round3Tests(unittest.TestCase):
    """Round 3: gaps found in Step 17 round 2."""
    def reply(self, text, **kw):
        return run(draft_reply=text, **kw)[0]['draft_reply']

    def test_topic_first_receipt_kept_when_record_supports_it(self):
        photo = '您发来的图片我们已收到，能看到泵头有明显断裂。'
        self.assertEqual(self.reply(photo, attachments=[{'available': True}]), photo)
        self.assertEqual(self.reply(photo), '您发来的图片我们会确认收到，能看到泵头有明显断裂。')

    def test_payment_receipt_kept_when_order_exists(self):
        text = '您当时支付了1598元，这笔款项我们已收到。'
        a = plumbing.answer()
        a['draft_reply'] = text
        prepared = {'messages': [{'角色': '买家', 'message_text': '退款少了23.5'}], 'attachments': [], 'time_checks': [],
                    'orders': [{'evidence_id': 'o1'}]}
        from quality_guardrails import apply_guardrails
        self.assertEqual(apply_guardrails(a, prepared)[0]['draft_reply'], text)

    def test_more_adverbs_caught(self):
        self.assertEqual(self.reply('我已经马上联系仓库核查。'), '我会马上联系仓库核查。')
        self.assertEqual(self.reply('已立即为您上报。'), '会立即为您上报。')

    def test_today_deadline_flagged(self):
        _, audit = run(draft_reply='争取今天内给您一个明确答复。')
        self.assertTrue(any('今天内' in w for w in audit['warnings']))

    def test_outcome_guarantee_removed(self):
        cases = {
            '我们会尽快推进，确保您的包裹能尽快送达。': '我们会尽快推进。',
            '我们会持续跟进，保证问题得到解决。感谢您的耐心。': '我们会持续跟进。感谢您的耐心。',
            '确保您满意。我们会跟进。': '我们会跟进。',
        }
        for before, after in cases.items():
            with self.subTest(before=before):
                self.assertEqual(self.reply(before), after)

    def test_purpose_clause_kept(self):
        text = '为确保信息准确，麻烦您提供订单号。'
        self.assertEqual(self.reply(text), text)

    def test_prompt_mentions_today_and_guarantees(self):
        self.assertIn('不写“确保/保证…送达、到账、解决”', backend.system_prompt())
        self.assertIn('如“确保…送达”', review_prompt())


class ReviewFixesPR13Tests(unittest.TestCase):
    """Fixes from the code review of PR #13."""
    def reply(self, text):
        return run(draft_reply=text)[0]['draft_reply']

    def test_someone_elses_ongoing_contact_not_rewritten(self):
        for text in ('仓库正在联系快递。', '您提到自己正在联系仓库。', '您提到自己目前正在联系仓库。', '物流信息正在同步。'):
            with self.subTest(text=text):
                self.assertEqual(self.reply(text), text)

    def test_our_ongoing_contact_still_rewritten(self):
        cases = {
            '我这边正在联系仓库。': '我这边会联系仓库。',
            '这边正在为您联系快递。': '这边会为您联系快递。',
            '您好，目前正在联系仓库。': '您好，会联系仓库。',
        }
        for before, after in cases.items():
            with self.subTest(before=before):
                self.assertEqual(self.reply(before), after)

    def test_deadline_the_customer_asked_for_still_flagged(self):
        _, audit = run('请今天内解决', draft_reply='我们会在今天内解决。')
        self.assertTrue(any('今天内' in w for w in audit['warnings']))

    def risk(self, customer, explanation='退款未到账；存在投诉风险'):
        r = {'level': 'medium', 'triggers': ['退款未到账'], 'explanation': explanation, 'evidence_ids': ['m1']}
        return run(customer, potential_risk=r)[0]['potential_risk']['explanation']

    def test_complaint_risk_removed_when_customer_denied_or_asked(self):
        for customer in ('我不会投诉，只想退款', '这算投诉吗？', '退款还没到，我不是要投诉', '是否可以投诉'):
            with self.subTest(customer=customer):
                self.assertEqual(self.risk(customer), '退款未到账')

    def test_complaint_risk_kept_when_customer_threatened(self):
        for customer in ('再不退款我就投诉', '太不满意了要投诉', '不满就差评', '我已经投诉过了'):
            with self.subTest(customer=customer):
                self.assertEqual(self.risk(customer), '退款未到账；存在投诉风险')

    def test_conditional_threat_with_denial_not_kept_as_threat(self):
        text = '客户表示如果不处理就投诉，可能引发舆情'
        self.assertEqual(self.risk('我不会投诉', text), '当前需人工核实：退款未到账')
        self.assertEqual(self.risk('不处理我就投诉', text), '客户表示如果不处理就投诉')


if __name__ == '__main__':
    unittest.main()
