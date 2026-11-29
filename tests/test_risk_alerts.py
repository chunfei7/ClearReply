"""Rule-based risk alerts in the workstation (dist/risk-alerts.js). Synthetic cases only; skipped if Node.js is not installed."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / 'dist' / 'risk-alerts.js'
NODE = shutil.which('node')

HARNESS = r"""
const fs = require('fs'); const vm = require('vm');
const ctx = { L: (en, zh) => zh, document: { addEventListener() {} } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[1], 'utf8') + '\nthis.api = { riskSignals, riskBadges, riskAlertHtml, aiRiskAlert, riskUseCases, riskReason };', ctx);
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const out = input.map(([fn, arg]) => {
  const value = ctx.api[fn](arg);
  return fn === 'riskSignals' ? value.map((s) => ({ kind: s.kind, words: s.words, records: s.records.length, notes: (s.notes || []).length })) : (value === undefined ? null : value);
});
process.stdout.write(JSON.stringify(out));
"""


def msg(role, text, mid='m1'):
    return {'角色': role, 'message_text': text, 'message_id': mid, '消息序号': 1}


@unittest.skipUnless(NODE, 'Node.js not installed')
class RiskAlertTests(unittest.TestCase):
    def run_js(self, calls):
        result = subprocess.run([NODE, '-e', HARNESS, str(SCRIPT)], input=json.dumps(calls), capture_output=True,
                                text=True, encoding='utf-8', check=True)
        return json.loads(result.stdout)

    def test_customer_health_words_raise_health_alert(self):
        [signals] = self.run_js([['riskSignals', {'messages': [msg('买家', '用了以后脸上红肿刺痛，我现在在医院')], 'tickets': []}]])
        self.assertEqual([s['kind'] for s in signals], ['health'])
        self.assertEqual(set(signals[0]['words']), {'红肿', '刺痛', '医院'})

    def test_agent_wording_never_triggers(self):
        [signals] = self.run_js([['riskSignals', {'messages': [msg('客服', '如有过敏请停用并就医，也可以投诉')], 'tickets': []}]])
        self.assertEqual(signals, [])

    def test_not_suitable_is_not_a_health_signal(self):
        out = self.run_js([['riskSignals', {'messages': [msg('买家', '这个色号不适合我')], 'tickets': []}],
                           ['riskSignals', {'messages': [msg('买家', '用完有点不适')], 'tickets': []}]])
        self.assertEqual(out[0], [])
        self.assertEqual(out[1][0]['kind'], 'health')

    def test_escalation_words_and_ticket_flags(self):
        [signals] = self.run_js([['riskSignals', {
            'messages': [msg('买家', '再不处理我就打12315')],
            'tickets': [{'_sheet': '不良反应工单', '工单号': 'T1'}, {'_sheet': '物流工单', '客诉加急': '是', '工单号': 'T2'}]}]])
        kinds = {s['kind']: s for s in signals}
        self.assertEqual(kinds['escalation']['words'], ['12315'])
        self.assertEqual(kinds['escalation']['records'], 1)
        self.assertEqual(kinds['health']['records'], 1)

    def test_no_signals_means_no_alert_html(self):
        out = self.run_js([['riskAlertHtml', {'messages': [msg('买家', '请问什么时候发货')], 'tickets': []}],
                           ['riskBadges', {'messages': [], 'tickets': []}]])
        self.assertEqual(out, ['', ''])

    def test_alert_html_is_escaped_and_labelled_as_rules(self):
        [html] = self.run_js([['riskAlertHtml', {'messages': [msg('买家', '过敏了', mid='"><img src=x>')], 'tickets': []}]])
        self.assertNotIn('<img', html)
        self.assertIn('不是 AI 判断', html)
        self.assertIn('不诊断', html)

    def test_ai_alert_only_for_high_risk_or_priority(self):
        out = self.run_js([['aiRiskAlert', {'potential_risk': {'level': 'medium'}, 'service_priority': {'level': 'medium'}}],
                           ['aiRiskAlert', {'potential_risk': {'level': 'high'}, 'service_priority': {'level': 'low'}}],
                           ['aiRiskAlert', {'service_priority': {'level': 'high'}}]])
        self.assertEqual(out[0], '')
        self.assertIn('风险 高', out[1])
        self.assertIn('track-followup', out[1])
        self.assertIn('优先级 高', out[2])
        self.assertIn('不是期限', out[2])

    # Four warning types named in the brief (3 Oct 2026): complaint, repeat contact, emotion escalating, refund check.
    def test_emotion_from_strong_wording_or_repeated_chasing(self):
        out = self.run_js([['riskSignals', {'messages': [msg('买家', '都一个礼拜了还没到，到底怎么回事')], 'tickets': []}],
                           ['riskSignals', {'messages': [msg('买家', '少了一件'), msg('买家', '麻烦尽快'), msg('买家', '快点处理')], 'tickets': []}],
                           ['riskSignals', {'messages': [msg('买家', '请问什么时候发货'), msg('客服', '亲别急，马上发')], 'tickets': []}]])
        self.assertEqual([s['kind'] for s in out[0]], ['emotion'])
        self.assertIn('到底', out[0][0]['words'])
        self.assertEqual([s['kind'] for s in out[1]], ['emotion'])
        self.assertEqual(out[1][0]['notes'], 1)
        self.assertEqual(out[2], [])


    def test_repeat_contact_needs_same_nickname_and_city_within_14_days(self):
        def case(cid, buyer, when, city):
            return {'id': cid, 'buyer': buyer, 'messages': [dict(msg('买家', '你好'), **{'发送时间': when})], 'tickets': [],
                    'orders': [{'收货省': '浙江', '收货市': city}]}
        cases = [case('A1', '甲a**', '2026-05-01 10:00:00', '杭州'), case('A2', '甲a**', '2026-05-03 10:00:00', '杭州'),
                 case('A3', '甲a**', '2026-05-04 10:00:00', '宁波'), case('A4', '甲a**', '2026-06-01 10:00:00', '杭州')]
        out = self.run_js([['riskUseCases', cases], ['riskSignals', cases[1]], ['riskSignals', cases[2]],
                           ['riskSignals', cases[3]], ['riskSignals', cases[0]]])
        self.assertEqual([s['kind'] for s in out[1]], ['repeat'])
        self.assertEqual(out[2], [])   # different delivery city
        self.assertEqual(out[3], [])   # more than 14 days later
        self.assertEqual(out[4], [])   # nothing earlier


    def test_agent_wording_never_triggers_new_types(self):
        [signals] = self.run_js([['riskSignals', {'messages': [msg('客服', '上次说的仅退款已经到账了，别急，尽快给您处理到底')], 'tickets': []}]])
        self.assertEqual(signals, [])

    def test_saved_reason_names_every_type(self):
        [reason] = self.run_js([['riskReason', [{'kind': 'refund', 'words': ['仅退款'], 'records': []},
                                                {'kind': 'repeat', 'words': [], 'records': []}]]])
        self.assertEqual(reason, '规则提示: 退款核查 / 重复进线 · 仅退款')

if __name__ == '__main__':
    unittest.main()
