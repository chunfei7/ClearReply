"""The reply check's word lists, widened on 25 Nov 2026: promise (dist/promise-check.js), diagnosis and blame
(dist/creative.js and react/src/lib/replycheck.js, kept identical). Each group has wording that must be flagged and
safe wording that must not. Skipped if Node.js is not installed."""
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which('node')

PROMISE = ['Rest assured, it will arrive tomorrow.', 'Your refund should appear in your account within 3-5 business days.',
           'I assure you we will fix this.', "We'll send you a new one.", 'You will get store credit for this.',
           "Shipping is on us.", "You won't have to pay anything.", '很快就到账了', '下次一定不会再发错了', '次日达，放心',
           '支持无条件退货', '再免费送您一份小样', '放心，我们一定处理好']
NOT_PROMISE = ['We will check whether we can refund you.', "I can't promise it will arrive today.", 'Could you send a photo?',
               'You mentioned you want a refund, let me look.', '我会尽快回复您。', '我会帮您核实是否可以退款。']
DIAGNOSIS = ['这个应该是过敏了', '这是正常的排毒反应', '跟我们的产品没有关系', '过几天就会好的', '可以涂点药膏',
             '不用去看医生', 'It is just an allergy.', 'This is a normal reaction.', 'It will go away in a few days.',
             'This has nothing to do with our product.', 'Take an antihistamine.']
NOT_DIAGNOSIS = ['请您先停用，如果不适持续请及时就医', '我们会把情况反馈给产品安全团队', 'Please stop using it and see a doctor if it continues.']
BLAME = ['是您没仔细看说明', '您的地址填错了', '您用错了', '这是您的责任', "You didn't read the instructions.",
         'You entered the wrong address.', "That's on you."]
NOT_BLAME = ['如果您没收到，请告诉我们', '麻烦您再核对一下地址', 'Could you double-check the address for us?']


def rule(path, rule_id):
    src = (ROOT / path).read_text(encoding='utf-8')
    m = re.search(r"\{ id: '" + rule_id + r"'.*?re: (/.*?/gi) \}", src, re.S)
    return m.group(1)


@unittest.skipUnless(NODE, 'Node.js is not installed')
class WordLists(unittest.TestCase):
    def run_regex(self, literal, texts):
        code = f"const re = {literal}; const t = JSON.parse(require('fs').readFileSync(0, 'utf8'));" \
               "process.stdout.write(JSON.stringify(t.map((x) => (x.match(re) || []).length > 0)));"
        out = subprocess.run([NODE, '-e', code], input=json.dumps(texts), capture_output=True, text=True, encoding='utf-8', check=True)
        return dict(zip(texts, json.loads(out.stdout)))

    def promise_hits(self, texts):
        harness = ("const fs=require('fs'),vm=require('vm');const ctx={};vm.createContext(ctx);"
                   "vm.runInContext(fs.readFileSync(process.argv[1],'utf8')+'\\nthis.p=promiseHits;',ctx);"
                   "process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map((t)=>ctx.p(t).length>0)));")
        out = subprocess.run([NODE, '-e', harness, str(ROOT / 'dist/promise-check.js')], input=json.dumps(texts),
                             capture_output=True, text=True, encoding='utf-8', check=True)
        return dict(zip(texts, json.loads(out.stdout)))

    def test_the_site_and_the_old_page_use_the_same_lists(self):
        for rule_id in ('diagnosis', 'blame'):
            self.assertEqual(rule('dist/creative.js', rule_id), rule('react/src/lib/replycheck.js', rule_id))

    def test_promise(self):
        self.assertEqual([t for t, hit in self.promise_hits(PROMISE).items() if not hit], [])
        self.assertEqual([t for t, hit in self.promise_hits(NOT_PROMISE).items() if hit], [])

    def test_diagnosis(self):
        literal = rule('dist/creative.js', 'diagnosis')
        self.assertEqual([t for t, hit in self.run_regex(literal, DIAGNOSIS).items() if not hit], [])
        self.assertEqual([t for t, hit in self.run_regex(literal, NOT_DIAGNOSIS).items() if hit], [])

    def test_blame(self):
        literal = rule('dist/creative.js', 'blame')
        self.assertEqual([t for t, hit in self.run_regex(literal, BLAME).items() if not hit], [])
        self.assertEqual([t for t, hit in self.run_regex(literal, NOT_BLAME).items() if hit], [])


if __name__ == '__main__':
    unittest.main()
