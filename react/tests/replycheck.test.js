// The reply's warmth chips: "names their issue" must work for an English reply as well as a Chinese one.
// Run from react/:  node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = { documentElement: {} };            // ui.js sets <html lang> when the language changes
const { setLang } = await import('../src/lib/ui.js');
const { checks } = await import('../src/lib/replycheck.js');

const chat = { messages: [
  { 角色: '买家', message_text: '你好，我这个面霜退款申请一个多星期了，钱到现在还没到' },
  { 角色: '买家', message_text: '26.8？我付的是268啊，而且到现在一分钱都没收到，急死了' },
] };
const issueChip = (text) => checks(chat).warmthChips(text).find((c) => /issue|问题/.test(c.label));
const CJK = /[㐀-鿿]/;

test('an English reply that says "refund" names their issue', () => {
  setLang('en');
  const chip = issueChip("We've refunded 26.8 yuan, and the refund has arrived.");
  assert.equal(chip.level, 'ok');
  assert.match(chip.label, /^Names their issue: refund/);
});

test('in English, an English reply that misses the issue lists the customer\'s words in English', () => {
  setLang('en');
  const chip = issueChip('Thank you for your patience.');
  assert.equal(chip.level, 'info');
  assert.match(chip.label, /they said: refund, not received/);
  assert.doesNotMatch(chip.label, CJK);
});

test('a Chinese reply still names the issue in Chinese', () => {
  setLang('zh');
  const chip = issueChip('您好，退款已经为您处理了');
  assert.equal(chip.level, 'ok');
  assert.match(chip.label, /退款/);
});
