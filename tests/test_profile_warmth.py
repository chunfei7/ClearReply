"""Customer profile line (dist/profile-card.js) and warmth check phrases (react/src/lib/replycheck.js).
Synthetic text only; skipped if Node.js is not installed."""
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

DIST = Path(__file__).resolve().parents[1] / 'dist'
NODE = shutil.which('node')

HARNESS = r"""
const fs = require('fs'); const vm = require('vm');
const ctx = { L: (en, zh) => zh, document: { addEventListener() {}, getElementById() { return null; } } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[1], 'utf8') + '\nthis.profileFacts = profileFacts;', ctx);
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const r = ctx.profileFacts(input);
process.stdout.write(JSON.stringify({ facts: r.facts.map((f) => ({ key: f.key, word: f.word, quote: f.quote })), orders: r.orders.length, productWords: r.productWords }));
"""


def msg(role, text, mid='m1'):
    return {'角色': role, 'message_text': text, 'message_id': mid, '消息序号': 1}


@unittest.skipUnless(NODE, 'Node.js not installed')
class ProfileFactsTests(unittest.TestCase):
    def run_js(self, case):
        result = subprocess.run([NODE, '-e', HARNESS, str(DIST / 'profile-card.js')], input=json.dumps(case),
                                capture_output=True, text=True, encoding='utf-8', check=True)
        return json.loads(result.stdout)


    def test_agent_words_never_become_customer_facts(self):
        out = self.run_js({'messages': [msg('客服', '您是油皮吗？预算多少？')], 'orders': []})
        self.assertEqual(out['facts'], [])

    def test_nothing_stated_means_no_facts(self):
        out = self.run_js({'messages': [msg('买家', '请问什么时候发货')], 'orders': []})
        self.assertEqual(out['facts'], [])
        self.assertEqual(out['orders'], 0)


class WarmthPhraseTests(unittest.TestCase):
    """The waiting sentence our own prompt asks for must not count as a template phrase."""
    def setUp(self):
        src = (DIST.parent / 'react/src/lib/replycheck.js').read_text(encoding='utf-8')
        m = re.search(r'const TEMPLATE_PHRASES = /(.+?)/g;', src)
        self.assertIsNotNone(m)
        self.pattern = re.compile(m.group(1))

    def test_prompt_waiting_sentence_is_not_flagged(self):
        self.assertIsNone(self.pattern.search('核对需要一点时间，抱歉让您多等一下。'))

    def test_listed_template_phrases_are_flagged(self):
        for phrase in ['给您带来不便', '深表歉意', '亲亲', '请耐心等待']:
            self.assertIsNotNone(self.pattern.search(phrase), phrase)


if __name__ == '__main__':
    unittest.main()
