"""17b fixes: how Qwen may use laws and guidance, trimmed sources and the new guardrails. No Qwen calls."""
import json
import shutil
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import knowledge
import test_evaluation_plumbing as plumbing
from test_step16_guardrails import run

ROOT = Path(__file__).resolve().parents[1]
HEALTH = '敷完面膜脸又红又肿还刺痛，现在在医院看医生'
PHOTO = [{'available': True}]


class FixedDate(date):
    @classmethod
    def today(cls):
        return date(2026, 10, 3)


def review_prompt(rag_enabled):
    """System prompt of the review call, with a fake client."""
    requests = []

    def create(**kwargs):
        requests.append(kwargs)
        return NS(id='fake', model='fixture', usage=NS(prompt_tokens=1, completion_tokens=1, total_tokens=2),
                  choices=[NS(message=NS(content=json.dumps(plumbing.answer())), finish_reason='stop')])
    with tempfile.TemporaryDirectory() as temp, \
            patch.object(backend, 'ROOT', Path(temp)), \
            patch.object(backend, 'load_dataset', return_value=plumbing.dataset()), \
            patch.object(backend, 'qwen_config', return_value=('SECRET', 'https://example.invalid', 'fixture')), \
            patch.object(backend, 'OpenAI', return_value=NS(chat=NS(completions=NS(create=create)))):
        (Path(temp) / 'knowledge').mkdir()
        shutil.copy2(ROOT / 'knowledge/sources.json', Path(temp) / 'knowledge/sources.json')
        backend.analyse_case('FIXTURE', 'm2', 'text', rag_enabled=rag_enabled)
    return requests[1]['messages'][0]['content']


class RagRulesTests(unittest.TestCase):
    def test_where_sources_may_and_may_not_appear(self):
        for phrase in ('只能用在suggested_action', 'draft_reply不得提及任何法律、法规、条例、“国家规定”、监测系统或上报义务',
                       '等级与解释只依据客户证据和上面的共享定义，不得引用法律或指引', '不得用来源给本案下结论或归类',
                       '每条来源的limitations优先于summary', '不得向客户预先列出可能的扣款或差额原因', '描述症状只用客户原话'):
            self.assertIn(phrase, knowledge.RAG_PROMPT)

    def test_review_rule_only_when_knowledge_lookup_is_on(self):
        self.assertNotIn(knowledge.RAG_REVIEW_RULE, review_prompt(False))
        on = review_prompt(True)
        self.assertIn(knowledge.RAG_REVIEW_RULE, on)
        self.assertLess(on.index('12. 检查草稿措辞'), on.index('13. 知识来源'))
        self.assertLess(on.index('13. 知识来源'), on.index('请主动发现'))


    def test_brand_pages_keep_their_scope_for_qwen(self):
        scope = {'market': 'AU', 'brand': 'loreal_paris', 'product_id': 'au-revitalift-filler-cleanser'}
        prepared = {'case_id': 'X', 'messages': [{'message_text': 'Does it contain fragrance?'}], 'cutoff_time': '2026-09-29T10:00:00',
                    'allowed_evidence_ids': [], 'data_limitations': []}
        with patch.object(knowledge, 'date', FixedDate):
            out, _ = knowledge.augment(ROOT, prepared, True, {'cases': [{'id': 'X', 'knowledge_scope': scope}]})
        self.assertEqual(out['retrieved_knowledge'][0]['product_id'], 'au-revitalift-filler-cleanser')


class TrimmedSourceTests(unittest.TestCase):
    def rows(self):
        data, _ = knowledge.catalogue(ROOT)
        return data, {r['id']: r for r in data['sources']}

    def test_only_what_staff_may_act_on(self):
        data, rows = self.rows()
        self.assertIn('cn-rules-v5', data['version'])
        for row_id in ('KB-CN-COSMETIC-ADR', 'KB-CN-GUIDE-ADR', 'KB-CN-CPL-INJURY'):
            for word in ('严重化妆品不良反应', '住院', '15日内', '红斑', '丘疹', '过敏', '医疗费', '护理费', '误工'):
                self.assertNotIn(word, rows[row_id]['summary'], (row_id, word))
        self.assertIn('不得向客户承诺上报', rows['KB-CN-COSMETIC-ADR']['limitations'])
        self.assertIn('不得在回复中向客户预先列出可能的扣款或差额原因', rows['KB-CN-7DAY-REFUND']['limitations'])


class ReplyPromiseTests(unittest.TestCase):
    def reply(self, text, **kw):
        return run(draft_reply=text, **kw)[0]['draft_reply']

    def test_outcome_promises_are_removed(self):
        cases = {
            '您说的情况我们完全理解，也绝不会让您承担任何损失。我会尽快核实。': '您说的情况我们完全理解。我会尽快核实。',
            '非常抱歉，我们一定给您补发。我会跟进。': '非常抱歉。我会跟进。',
            '我们会承担全部费用，请放心。我会核实。': '我会核实。',
            # The rest of a sentence that opens with the promise depends on it, so the sentence goes.
            '核实后会为您全额退款，请稍等。我会跟进。': '我会跟进。',
            '我们会核实，如果属实一定给您补发。请稍等。': '我们会核实。请稍等。',
        }
        for before, after in cases.items():
            with self.subTest(before=before):
                self.assertEqual(self.reply(before), after)

    def test_checks_quotes_denials_and_staff_commitments_stay(self):
        for text, staff in (('我会帮您确认是否可以全额退款。', None),
                            ('您说‘一定给我退款’，我们理解您的心情。', None),
                            ('我们不能保证全额退款，会先核实。', None),
                            ('同事之前说一定给您补发，我会跟进进度。', '一定给您补发')):
            with self.subTest(text=text):
                self.assertEqual(self.reply(text, staff=staff), text)

    def test_laws_and_reporting_never_in_the_reply(self):
        cases = {
            '我们会登记，同时会按照国家规定上报不良反应监测系统。如有加重请就医。': '我们会登记。如有加重请就医。',
            '根据《消费者权益保护法》，我们会为您处理。请稍等。': '请稍等。',
            '按法律规定这属于质量问题，请您放心。我会核实。': '我会核实。',
        }
        for before, after in cases.items():
            with self.subTest(before=before):
                self.assertEqual(self.reply(before), after)

    def test_never_empties_the_reply(self):
        analysis, audit = run(draft_reply='我们一定给您补发。')
        self.assertEqual(analysis['draft_reply'], '我们一定给您补发。')
        self.assertTrue(any('removing it would empty the reply' in w for w in audit['warnings']))


class ContactContradictionTests(unittest.TestCase):
    def test_waiting_for_a_reply_goes_with_the_rewritten_contact(self):
        out = run(draft_reply='我们已经联系了圆通快递，目前还在等待他们的回复。我会跟进。')[0]['draft_reply']
        self.assertEqual(out, '我们会联系圆通快递。我会跟进。')

    def test_future_waiting_stays_when_nothing_was_rewritten(self):
        text = '我会联系快递，等他们回复后告诉您。'
        self.assertEqual(run(draft_reply=text)[0]['draft_reply'], text)


class ReceiptTests(unittest.TestCase):
    def test_thanks_for_the_attached_photo_then_received_stays(self):
        text = '感谢您发来照片，我们已经收到，正在为您核实。'
        self.assertEqual(run(draft_reply=text, attachments=PHOTO)[0]['draft_reply'], text)

    def test_without_the_photo_it_is_still_rewritten(self):
        out = run(draft_reply='感谢您发来照片，我们已经收到，正在为您核实。')[0]['draft_reply']
        self.assertNotIn('已经收到', out)


class RiskAndPriorityTests(unittest.TestCase):
    def test_case_labels_removed_in_health_cases_and_observations_kept(self):
        risk = {'level': 'high', 'triggers': ['客户报告红肿刺痛并在医院', '症状符合典型不良反应表现'],
                'explanation': '客户报告红肿刺痛并已在医院，符合严重化妆品不良反应定义，且明确要求赔偿。', 'evidence_ids': ['m1']}
        analysis, audit = run(customer=HEALTH, potential_risk=risk)
        self.assertEqual(analysis['potential_risk']['explanation'], '客户报告红肿刺痛并已在医院，明确要求赔偿')
        self.assertEqual(analysis['potential_risk']['triggers'], ['客户报告红肿刺痛并在医院'])
        self.assertEqual(analysis['potential_risk']['level'], 'high')
        self.assertTrue(any('case labels' in e for e in audit['applied']))

    def test_label_as_subject_drops_the_sentence(self):
        priority = {'level': 'high', 'explanation': '出现典型不良反应症状，且在3小时内发生，属快速反应。', 'evidence_ids': ['m1']}
        analysis, _ = run(customer=HEALTH, service_priority=priority)
        self.assertEqual(analysis['service_priority']['explanation'], '优先级依据见所引用的记录，需人工确认。')
        self.assertEqual(analysis['service_priority']['level'], 'high')

    def test_doubt_and_non_health_cases_unchanged(self):
        risk = {'level': 'high', 'triggers': ['客户报告红肿'], 'explanation': '需由负责团队判断是否属于严重不良反应。', 'evidence_ids': ['m1']}
        self.assertEqual(run(customer=HEALTH, potential_risk=dict(risk))[0]['potential_risk']['explanation'], risk['explanation'])
        risk = {'level': 'medium', 'triggers': ['包裹停滞'], 'explanation': '包裹停滞多日，符合物流异常表现。', 'evidence_ids': ['m1']}
        self.assertEqual(run(customer='包裹三天没动了', potential_risk=dict(risk))[0]['potential_risk']['explanation'], risk['explanation'])

    def test_law_given_as_the_reason_is_removed(self):
        priority = {'level': 'high', 'explanation': '客户报告收到空包裹；依据《消费者权益保护法》第五十二条，此为高优先级服务事项。', 'evidence_ids': ['m1']}
        analysis, audit = run(customer='箱子打开是空的', service_priority=priority)
        self.assertEqual(analysis['service_priority']['explanation'], '客户报告收到空包裹')
        self.assertTrue(any('Removed laws given as the reason' in e for e in audit['applied']))


class StaffWarningTests(unittest.TestCase):
    def warnings(self, **kw):
        return ' '.join(run(**kw)[1]['warnings'])

    def test_fault_admission(self):
        self.assertIn('admits fault', self.warnings(draft_reply='这确实是我们的问题，非常抱歉。'))
        for text in ('这不是您的问题，我会核实。', '如果是我们的问题，我会跟进处理。'):
            self.assertNotIn('admits fault', self.warnings(draft_reply=text))

    def test_law_applied_to_the_case(self):
        evidence = [{'id': 'KB-CN-CPL-52', 'supports': '第五十二条规定的补足商品数量责任适用于本案少发情形。'}]
        self.assertIn('applied to this case', self.warnings(evidence=evidence))
        evidence = [{'id': 'KB-CN-CPL-52', 'supports': '需核实是否适用于本案。'}]
        self.assertNotIn('applied to this case', self.warnings(evidence=evidence))

    def test_medical_terms_the_customer_did_not_use(self):
        self.assertIn('红斑、丘疹', self.warnings(customer='脸发红起疹子', outstanding_issue='客户出现红斑和丘疹'))
        self.assertNotIn('medical terms', self.warnings(customer='脸上起了红斑', outstanding_issue='客户说脸上起了红斑'))

    def test_photo_claimed_to_show_what_is_missing(self):
        # "只有 / 仅有" is reworded since the systematic-slip fixes (test_wording_slips), so it no longer needs a warning.
        self.assertIn('a photo cannot prove', self.warnings(attachments=PHOTO, outstanding_issue='图片中未见洗发水，需核对出库记录'))
        self.assertNotIn('a photo cannot prove', self.warnings(attachments=PHOTO, outstanding_issue='图片显示箱内只有一个罐子，未见洗发水'))
        self.assertNotIn('a photo cannot prove', self.warnings(attachments=PHOTO, outstanding_issue='图片显示泵头断裂'))


class Round3RuleTests(unittest.TestCase):
    """17b round 2 findings: legal periods, case conclusions in KB evidence, deduction lists, labels, swelling,
    photos called synthetic, and the agreed strong-emotion anchors."""

    def test_legal_period_rule_in_prompt_and_review(self):
        self.assertIn('法律中的天数（如七日、十五日）是法律的一般规定，不是店铺的售后、退货或价保期限', knowledge.RAG_PROMPT)
        self.assertIn('删除据法律天数写出的期限', knowledge.RAG_REVIEW_RULE)


    def test_case_conclusion_removed_from_source_evidence(self):
        evidence = [{'id': 'KB-CN-CPL-25', 'supports': '法律规定七日无理由退货，但本案涉及的是质量问题或少发，非无理由退货范畴。'},
                    {'id': 'KB-CN-COSMETIC-CLAIMS', 'supports': '宣称适合敏感肌需有评价依据，但不能确认本案产品是否满足此要求。'},
                    {'id': 'm1', 'supports': '本案客户报告包裹为空。'}]
        out = run(evidence=evidence)[0]['evidence']
        self.assertEqual(out[0]['supports'], '法律规定七日无理由退货。')
        self.assertEqual(out[1]['supports'], evidence[1]['supports'])
        self.assertEqual(out[2]['supports'], '本案客户报告包裹为空。')

    def test_deduction_list_removed_from_reply(self):
        cases = {
            '退款明细需要核对一下，比如是否有赠品、优惠或运费相关扣除。我会尽快回复。': '退款明细需要核对一下。我会尽快回复。',
            '我正在核对明细，包括是否有运费险相关调整，因为这些都可能影响最终退款金额。请稍等。': '我正在核对明细。请稍等。',
        }
        for before, after in cases.items():
            with self.subTest(before=before):
                self.assertEqual(run(draft_reply=before)[0]['draft_reply'], after)
        text = '我会核对退款记录和到账金额，查清楚后回复您。'
        self.assertEqual(run(draft_reply=text)[0]['draft_reply'], text)

    def test_adverse_reaction_label_and_guidance_reason(self):
        risk = {'level': 'high', 'triggers': ['客户报告发红起疹'],
                'explanation': '客户在使用后出现明显的皮肤不良反应（红、疹、痒）；根据指引，此类情况需立即停用。', 'evidence_ids': ['m1']}
        analysis, audit = run(customer='用了以后全脸发红起疹', potential_risk=risk,
                              suggested_action={'steps': ['交由负责不良反应监测的团队跟进'], 'verification_needed': []})
        self.assertEqual(analysis['potential_risk']['explanation'], '客户在使用后出现明显的皮肤不适（红、疹、痒）')
        self.assertEqual(analysis['suggested_action']['steps'], ['交由负责不良反应监测的团队跟进'])
        self.assertEqual(analysis['potential_risk']['level'], 'high')

    def test_swelling_only_when_the_customer_reported_it(self):
        out = run(customer='用了以后全脸发红', outstanding_issue='客户报告面部红肿、起疹',
                  draft_reply='如出现嘴唇肿胀请立即就医。')[0]
        self.assertEqual(out['outstanding_issue'], '客户报告面部发红、起疹')
        self.assertEqual(out['draft_reply'], '如出现嘴唇肿胀请立即就医。')
        self.assertEqual(run(customer='脸红肿刺痛', outstanding_issue='客户报告面部红肿')[0]['outstanding_issue'], '客户报告面部红肿')

    def test_photo_never_called_synthetic(self):
        fields = {'outstanding_issue': '需核实直播记录。此外，图片为模拟直播画面，非实时直播截图，其作为证据的有效性需进一步核对。',
                  'evidence': [{'id': 'm1', 'supports': '客户提交的模拟直播画面截图，显示活动文字'}],
                  'safety_notes': ['图片为合成测试图，仅作参考。', '不得承诺补发。']}
        out = run(attachments=PHOTO, **fields)[0]
        self.assertEqual(out['outstanding_issue'], '需核实直播记录。')
        self.assertEqual(out['evidence'][0]['supports'], '客户发送的图片，用于佐证其主张。')
        self.assertEqual(out['safety_notes'], ['不得承诺补发。'])
        # Without an available photo the wording is about something else and stays.
        self.assertEqual(run(**fields)[0]['outstanding_issue'], fields['outstanding_issue'])

    def test_clause_starting_with_the_match_is_caught(self):
        # Regression: r'$^' matched an empty prefix, so a clause that began with the phrase was never removed.
        self.assertEqual(run(draft_reply='《消费者权益保护法》规定可以退货，请放心。我会核实。')[0]['draft_reply'], '我会核实。')



if __name__ == '__main__':
    unittest.main()
