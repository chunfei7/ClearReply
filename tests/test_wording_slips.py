"""Reply wording slips found in 17b round 3 (also seen with RAG off), the health risk floor, and the grounding check.
No Qwen calls."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import test_rag_safety
from test_step16_guardrails import run
from test_step16_prompts import review_prompt


def reply(text, **kw):
    return run(draft_reply=text, **kw)[0]['draft_reply']


class PromptRuleTests(unittest.TestCase):
    def test_reply_rules_in_both_modes(self):
        prompt = backend.system_prompt()
        for phrase in ('草稿不猜测原因', '核实前不确认客户所说的问题已经发生', '目前还不能确定，我会先核实',
                       '先说明“我这边暂时没有看到”，再请客户重新发送', '先承认其感受，说明我们会先核对哪些记录'):
            self.assertIn(phrase, prompt)
        self.assertIn('12. 检查草稿措辞', review_prompt())


class GuessedCauseTests(unittest.TestCase):
    def test_guessed_causes_removed(self):
        cases = {
            '我会查一下到账情况，因为退款到账有时会因银行处理速度而有延迟。请稍等。': '我会查一下到账情况。请稍等。',
            '我会查一下退款记录，看看是不是因为满减或运费结算的原因造成的。请稍等。': '我会查一下退款记录。请稍等。',
            '我会核实活动规则，因为有时候活动细节可能会有调整。请稍等。': '我会核实活动规则。请稍等。',
            '退款228元已于4月29日按原支付方式发出。由于不同银行或支付机构的处理时效会有差异，资金到达账户的时间可能有所不同。我会联系财务团队核实。': '退款228元已于4月29日按原支付方式发出。我会联系财务团队核实。',
        }
        for before, after in cases.items():
            with self.subTest(before=before):
                self.assertEqual(reply(before), after)

    def test_plain_time_needed_stays(self):
        for text in ('核对可能需要一点时间，抱歉让您多等一下。', '这不是因为您的原因，我会核实。'):
            self.assertEqual(reply(text), text)


class ConfirmedClaimTests(unittest.TestCase):
    def test_unverified_report_not_confirmed(self):
        self.assertEqual(reply('我会核实赠品设置。对于承诺没有及时兑现，我们深表歉意。请稍等。'), '我会核实赠品设置。请稍等。')
        self.assertEqual(reply('我会核实出库记录，这次确实少发了。请稍等。'), '我会核实出库记录。请稍等。')

    def test_what_a_photo_shows_and_feelings_stay(self):
        for text in ('这确实很着急，我会尽快核实。', '我们会核对是否确实少发了，请稍等。'):
            self.assertEqual(reply(text), text)


class NamedRemedyTests(unittest.TestCase):
    def test_remedies_not_named_before_checking(self):
        self.assertEqual(reply('我会帮您确认可以怎么解决，比如换货或补发。请稍等。'), '我会帮您确认可以怎么解决。请稍等。')


class TimeLimitTests(unittest.TestCase):
    def test_new_time_limit_removed(self):
        self.assertEqual(reply('我们会紧急联系快递核实，今天内一定会给您一个明确答复。请稍等。'), '我们会紧急联系快递核实。请稍等。')



class ReceiptTests(unittest.TestCase):
    def test_what_the_customer_told_us_was_received(self):
        text = '您说的‘下单送小样’这个情况我们已经收到，我会核实。'
        self.assertEqual(reply(text), text)


class RiskFloorTests(unittest.TestCase):
    def risk(self, customer, level='medium'):
        r = {'level': level, 'triggers': ['客户报告皮肤不适'], 'explanation': '符合中度风险标准', 'evidence_ids': ['m1']}
        analysis, audit = run(customer=customer, potential_risk=r)
        return analysis['potential_risk'], audit


    def test_denied_asked_or_unrelated_words_do_not_count(self):
        for customer in ('这款会不会痒？', '我没有过敏，就是想问成分', '心疼钱，包裹还没到'):
            with self.subTest(customer=customer):
                self.assertEqual(self.risk(customer)[0]['level'], 'medium')


class GroundingTests(unittest.TestCase):
    """What the output says the customer said, or a photo shows, has to be in the records."""
    NEW = '脸发红还起了小疹子，就新用了你家这个'
    PHOTO = [{'available': True}]

    def test_review_checks_the_reply_sentence_by_sentence_in_both_modes(self):
        for rag in (False, True):
            prompt = test_rag_safety.review_prompt(rag)
            for phrase in ('最后逐句核对draft_reply', '都要能在客户消息或图片中找到对应', '不等于客户已经做了', '图片只说图中看得到的'):
                self.assertIn(phrase, prompt)
            self.assertLess(prompt.index('12. 检查草稿措辞'), prompt.index('最后逐句核对draft_reply'))
            self.assertLess(prompt.index('最后逐句核对draft_reply'), prompt.index('请主动发现'))
        on = test_rag_safety.review_prompt(True)
        self.assertLess(on.index('13. 知识来源'), on.index('最后逐句核对draft_reply'))

    def test_only_used_becomes_newly_used_in_every_field(self):
        analysis, audit = run(self.NEW, draft_reply='您说是混敏皮，最近只用了这款产品，这些信息都帮您记下了。',
                              customer_concern='客户30岁，混敏皮，近期仅使用该产品。')
        self.assertEqual(analysis['draft_reply'], '您说是混敏皮，最近新用了这款产品，这些信息都帮您记下了。')
        self.assertEqual(analysis['customer_concern'], '客户30岁，混敏皮，近期新使用该产品。')
        self.assertTrue(any('newly used' in e for e in audit['applied']))
        # A question earlier in the sentence does not excuse a claim after the dash.
        step = '检查是否有其他可能影响皮肤的因素（如近期医美、新护肤品）——客户已回复仅使用本产品'
        self.assertEqual(run(self.NEW, customer_concern=step)[0]['customer_concern'],
                         '检查是否有其他可能影响皮肤的因素（如近期医美、新护肤品）——客户已回复新使用本产品')

    def test_only_used_stays_when_asked_said_or_a_duration(self):
        for customer, text in ((self.NEW, '需确认客户是否仅使用该产品。'), (self.NEW, '客户只用了3小时就开始发红。'),
                               (self.NEW, '照片仅用于内部核对。'), ('脸发红，最近只用了你家这个', '客户最近只用了这款产品。'),
                               ('包裹还没到，就新用了这个地址', '客户只用了这个地址。')):
            with self.subTest(text=text):
                self.assertEqual(run(customer, customer_concern=text)[0]['customer_concern'], text)

    def test_photo_cannot_confirm_what_is_missing(self):
        before = '您发来的照片我看到了，盒子里确实只有一个罐装产品，不是您买的洗发水。我会查出库记录。'
        analysis, audit = run(draft_reply=before, attachments=self.PHOTO)
        self.assertEqual(analysis['draft_reply'], '您发来的照片我看到了，盒子里只看到一个罐装产品，不是您买的洗发水。我会查出库记录。')
        self.assertTrue(any('a photo cannot confirm what is missing' in e for e in audit['applied']))
        self.assertEqual(run(draft_reply=before)[0]['draft_reply'], before)

    def test_visible_damage_and_other_sentences_stay(self):
        for text in ('看到您发来的图片，粉底液的泵头确实有破损。', '感谢您发来照片。仓库确实只有这一个批次，我会核实。'):
            with self.subTest(text=text):
                self.assertEqual(run(draft_reply=text, attachments=self.PHOTO)[0]['draft_reply'], text)


class SystematicSlipTests(unittest.TestCase):
    """Slips present in most of the 120 saved runs (root-cause check, 3 October 2026). Qwen's review left them in."""
    PHOTO = [{'available': True}]

    def priority(self, customer, emotion='medium'):
        fields = {'emotion': {'label': '焦急', 'intensity': emotion, 'explanation': '客户着急', 'evidence_ids': ['m1']},
                  'service_priority': {'level': 'medium', 'explanation': '需要跟进', 'evidence_ids': ['m1']}}
        analysis, audit = run(customer, **fields)
        return analysis['service_priority'], audit



    def test_priority_stays_without_both_conditions(self):
        for customer, emotion in (('箱子打开里面是空的，我要仅退款', 'medium'), ('快递三天没动了，太慢了', 'high'),
                                  ('这个可以退款吗？', 'high'), ('我没有要退款，就是问问成分', 'high')):
            with self.subTest(customer=customer):
                self.assertEqual(self.priority(customer, emotion)[0], {'level': 'medium', 'explanation': '需要跟进', 'evidence_ids': ['m1']})

    def test_strong_distress_without_a_money_or_goods_problem_still_asks_staff(self):
        priority, audit = self.priority('客服一直不回，急死了')
        self.assertEqual(priority['level'], 'medium')
        self.assertTrue(any('check whether priority should be high' in w for w in audit['warnings']))

    def test_photo_notes_say_has_not_only_has(self):
        fields = {'outstanding_issue': '客户称少了洗发水，但提供的图片显示箱内仅有一个白色罐装产品，未见洗发水。需核对出库记录。',
                  'evidence': [{'id': 'm1', 'supports': '客户发送的图片显示包裹内只有一个白色罐装物品，无洗发水'}]}
        out, audit = run(attachments=self.PHOTO, **fields)
        self.assertEqual(out['outstanding_issue'], '客户称少了洗发水，但提供的图片显示箱内有一个白色罐装产品，未见洗发水。需核对出库记录。')
        self.assertEqual(out['evidence'][0]['supports'], '客户发送的图片显示包裹内有一个白色罐装物品，未见洗发水')
        self.assertTrue(any('a photo cannot confirm what is missing' in e and 'internal' in e for e in audit['applied']))
        self.assertEqual(audit['warnings'], [])

    def test_only_has_stays_without_a_photo_or_before_the_photo_is_mentioned(self):
        text = '客户发送的图片显示包裹内只有一个白色罐装物品，无洗发水'
        self.assertEqual(run(outstanding_issue=text)[0]['outstanding_issue'], text)
        for text in ('仓库只有一个批次。需核对出库记录。', '客户只有一个订单，图片显示泵头断裂。'):
            with self.subTest(text=text):
                self.assertEqual(run(attachments=self.PHOTO, outstanding_issue=text)[0]['outstanding_issue'], text)



    def test_answers_whether_the_parcel_is_lost(self):
        before = '您好，非常理解您着急的心情。我们会紧急联系圆通快递核实。'
        out, audit = run('我的快递卡在昆明三四天了，是不是丢了？？', draft_reply=before)
        self.assertEqual(out['draft_reply'], '您好，非常理解您着急的心情。包裹是否丢失目前还不能确定，需要先核实。我们会紧急联系圆通快递核实。')
        self.assertTrue(any('whether the parcel is lost' in e for e in audit['applied']))

    def test_no_lost_parcel_sentence_when_it_does_not_apply(self):
        text = '我们会紧急联系圆通快递核实。'
        answered = '目前还不能确定是不是丢了，我会先核实。'
        for customer, reply_text in (('是不是丢了？？', answered), ('包裹没有丢，已经收到了', text), ('快递三天没动了', text)):
            with self.subTest(customer=customer):
                self.assertEqual(run(customer, draft_reply=reply_text)[0]['draft_reply'], reply_text)

    def test_urging_a_third_party_is_a_commitment_not_a_fact(self):
        self.assertEqual(reply('我们会紧急联系圆通快递，正在催促他们尽快处理。'), '我们会紧急联系圆通快递，会催促他们尽快处理。')
        self.assertEqual(reply('已催促快递尽快派送。'), '会催促快递尽快派送。')
        self.assertEqual(reply('快递员说正在催促网点。'), '快递员说正在催促网点。')

    def label(self, customer, text):
        intent = {'label': text, 'explanation': '客户描述了问题', 'evidence_ids': ['m1']}
        analysis, audit = run(customer, intent=intent)
        return analysis['intent']['label'], audit



    def test_simulated_image_wording_removed(self):
        fields = {'potential_risk': {'level': 'medium', 'triggers': ['客户称承诺未兑现'], 'evidence_ids': ['m1'],
                                     'explanation': '客户对承诺未兑现表示不满，且提供了所谓‘白纸黑字’的证据（虽为模拟图）'},
                  'safety_notes': ['模拟图片不能作为直接证据，需核实真实直播记录。', '不得承诺补发。']}
        out = run(attachments=self.PHOTO, **fields)[0]
        self.assertEqual(out['potential_risk']['explanation'], '客户对承诺未兑现表示不满')
        self.assertEqual(out['safety_notes'], ['不得承诺补发。'])


if __name__ == '__main__':
    unittest.main()
