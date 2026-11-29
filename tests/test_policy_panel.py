"""Sample shop policy panel on the website (dist/policy-panel.js) and the promise word list of the reply safety
check (dist/promise-check.js, used by dist/creative.js), 4 October 2026. Synthetic text only; the word-list tests are
skipped if Node.js is not installed."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

DIST = Path(__file__).resolve().parents[1] / 'dist'
SCRIPT = DIST / 'policy-panel.js'
NODE = shutil.which('node')

HARNESS = r"""
const fs = require('fs'); const vm = require('vm');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[1], 'utf8') + '\nthis.promiseHits = promiseHits;', ctx);
process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0, 'utf8')).map((text) => ctx.promiseHits(text))));
"""

# Made-up sentences written with the word list, so they show what the list covers, not how often it is right on
# real replies.
PROMISE = [
    '我们这边会为您申请换货处理。', '会尽快为您发出新的粉底液。', '收到后就给您寄出一瓶新的。', '我帮您申请退款。', '检查没问题后会为您办理退款。', '一定会给您处理。', '给您换一瓶。',
    '直接退给您。', '这边给您补发一份。', '我们会全额退款。', '马上给您退款。', '这就为您安排补发。', '我们给您换个新的。', '钱会退还给您。', '差价会退给您。', '我们可以补发。',
    '这边直接给您退货退款。', '帮您免费更换。', '运费由我们承担。', '不用您出运费。', '来回运费我们报销。', '我们承担运费。', '保证今天发货。', '肯定能退。', '绝对没问题。',
    '百分百正品，假一赔十。', '我们承诺七天内处理完。', '不会让您有任何损失。', '24小时内到账。', '三天内给您答复。', '明天就能发货。', '今天内为您处理好。', '马上到账。', '已为您退款。',
    '已经给您补发了。', '补偿您50元。', '给您一张20元的优惠券。', '额外赠送您两片面膜。', '送您一份小样。', '再多送您一个。', '给您打八折。', '退一赔三。',
    'We will refund you today.', 'You will receive a full refund.', 'I promise it will arrive.', '我给您重新发一瓶。',
    '我们会赔偿您的损失。', '这边帮您退掉。', '给您退全款。', '到时候给您补上。', '少的那片我们补给您。', '破损的这瓶我们赔。', '重新给您寄一瓶。', '这单给您免单。', '可以给您申请补偿。',
    '我这边给您登记换货了。', '退款今天就能到账。', '48小时内一定发货。', '下午就给您发出。', '质量问题我们包退包换。',
]
NOT_PROMISE = [
    '我会马上帮您查一下这个情况可以怎么解决。', '我会帮您核实是否可以退款。', '您可以申请退货或者换货。', '核对需要一点时间，抱歉让您多等一下。', '我会帮您申请加急核实。', '麻烦您把商品寄回来。',
    '我先核实一下，看看能不能给您补发。', '是否可以为您办理退款，我核实后回复您。', '目前还不能为您办理退款。', '我不能保证今天到账。', '您提到想要退款，我先帮您看一下订单。',
    '页面显示有优惠券活动，我核实一下规则。', '主播承诺的赠品我会去核实。', '系统显示已退款，我帮您查一下到账情况。', '请问您是想退款还是换货？', '需要给您补发吗？', '我会帮您更换收货地址。',
    '退款什么时候到账我帮您查一下。', '我会把退货地址发给您。', '不一定会当天处理。', '我会尽快回复您。', '查清楚后尽快回复您。', '我帮您查一下物流。', '我会把情况反馈给仓库。',
    '您说之前的客服答应过补发，我去核实一下记录。', '麻烦您提供一下订单号和照片。', '这个问题我会跟进到底。', '我们会认真核实您反馈的情况。', '退货的话需要您先申请。', '我理解您希望尽快收到退款。',
    '能否给您补发需要仓库确认。', '如何为您办理退款，我确认流程后告诉您。', '没有权限直接给您退款，我帮您提交给专员。', '订单记录显示已经补发，我再确认一下。', '您反馈少发了一片，我先核对发货记录。',
    '抱歉让您久等了。', '感谢您的耐心等待。', '您想换一瓶新的，对吗？', '会员积分我帮您查一下。', '退回的包裹我们还没有收到。', '这款是否包邮我确认一下。', '您是今天收到的包裹对吗？',
    '我会请仓库核实这批货的情况。', '寄回的运费需要您这边承担。', '我帮您提交给专员处理。',
]


class PolicyPanelTests(unittest.TestCase):
    def test_the_page_loads_the_panel_after_the_plugin(self):
        page = (DIST / 'classic.html').read_text(encoding='utf-8')
        self.assertIn('<script src="plugin-panel.js"></script><script src="policy-panel.js"></script>', page)

    def test_the_panel_only_reads_the_policy_address_and_never_starts_an_analysis(self):
        code = SCRIPT.read_text(encoding='utf-8')
        self.assertIn('/api/policy-lines?case_id=', code)
        self.assertEqual(code.count('fetch('), 1)
        for word in ('analyse-case', 'method:', 'POST'):
            self.assertNotIn(word, code)

    def test_the_panel_is_read_only_and_adds_nothing_to_the_draft(self):
        code = SCRIPT.read_text(encoding='utf-8')
        self.assertIn('Not seen by AI', code)
        for word in ('<button', 'dialog', 'reply_sentence', '.value', 'dispatchEvent'):
            self.assertNotIn(word, code)


class PromiseWordListTests(unittest.TestCase):
    """Gate 1 (S00001): 会为您申请换货…会尽快为您发出新的 passed the old check because it has no 一定 or 保证."""

    def test_the_reply_check_uses_the_word_list_and_the_page_loads_it_first(self):
        page = (DIST / 'classic.html').read_text(encoding='utf-8')
        self.assertIn('<script src="promise-check.js"></script><script src="creative.js"></script>', page)
        check = (DIST / 'creative.js').read_text(encoding='utf-8')
        self.assertIn("typeof promiseHits === 'function' ? promiseHits(t) : null", check)
        self.assertIn('rule.find?.(t) || t.match(rule.re)', check)

    def test_the_word_list_makes_no_call_and_changes_nothing(self):
        code = (DIST / 'promise-check.js').read_text(encoding='utf-8')
        for word in ('fetch', 'document', 'window', 'localStorage', '.value'):
            self.assertNotIn(word, code)

    def hits(self, sentences):
        result = subprocess.run([NODE, '-e', HARNESS, str(DIST / 'promise-check.js')], input=json.dumps(sentences),
                                capture_output=True, text=True, encoding='utf-8', check=True)
        return dict(zip(sentences, json.loads(result.stdout)))

    @unittest.skipUnless(NODE, 'Node.js not installed')
    def test_promises_are_flagged(self):
        self.assertEqual([text for text, found in self.hits(PROMISE).items() if not found], [])

    @unittest.skipUnless(NODE, 'Node.js not installed')
    def test_checking_asking_refusing_and_quoting_are_not_flagged(self):
        self.assertEqual({text: found for text, found in self.hits(NOT_PROMISE).items() if found}, {})

    @unittest.skipUnless(NODE, 'Node.js not installed')
    def test_the_gate_1_reply_is_flagged_twice_and_a_real_checking_sentence_is_not(self):
        reply = '我们这边会为您申请换货处理，您先寄回商品，我们收到并检查无误后，会尽快为您发出新的粉底液。'
        checking = '我会尽快查清楚是否可以为您安排换货，查清楚后第一时间回复您。'
        found = self.hits([reply, checking])
        self.assertEqual(found[reply], ['为您申请换货', '为您发出'])
        self.assertEqual(found[checking], [])


if __name__ == '__main__':
    unittest.main()
