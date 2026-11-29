/* Free walkthrough: fictional prewritten examples, no Qwen calls. Each language has its own sample text and its own saved practice. */
const samples = {
  en: {
    delivery: {evidence: 'Customer: “My tracking has not changed since yesterday. Can you check?” Order: one sample item, paid ¥80. No live carrier update is available.', issue: 'Customer needs a delivery update; a delay or loss has not been confirmed.', step: 'Check the current carrier record using the linked order.', missing: 'Current carrier status and any expected delivery date.', reply: 'I can help check that for you. I’ll look at the latest tracking information and let you know what I find.'},
    gift: {evidence: 'Customer: “I’m looking for a gift.” No budget, preferences or verified catalogue is available.', issue: 'Need to understand the recipient’s preferences before choosing a gift.', step: 'Ask about budget and preferences, then consult the catalogue.', missing: 'Budget, recipient preferences and verified available products.', reply: 'Happy to help! What budget do you have in mind, and what kinds of products does the recipient enjoy?'},
  },
  zh: {
    delivery: {evidence: '买家：“我的物流从昨天开始就没更新了，能帮我查一下吗？” 订单：一件样品，实付 ¥80。没有实时的快递更新信息。', issue: '客户需要物流进展；尚未确认是否延误或丢件。', step: '根据关联订单查看快递公司的最新记录。', missing: '当前快递状态以及预计送达日期。', reply: '亲，我来帮您查一下。我会看看最新的物流信息，有结果马上告诉您。'},
    gift: {evidence: '买家：“我想买个礼物送人。” 没有预算、偏好信息，也没有经核实的商品目录。', issue: '选礼物之前需要先了解收礼人的偏好。', step: '先询问预算和偏好，再查阅商品目录。', missing: '预算、收礼人偏好以及经核实的在售商品。', reply: '很乐意帮您挑选！请问您的预算大概是多少？收礼人平时更喜欢护肤、彩妆还是护发类产品呢？'},
  },
};
function showSample() {
  const id = document.getElementById('sample').value;
  const s = samples[LANG === 'en' ? 'en' : 'zh'][id];
  for (const field of ['evidence', 'issue', 'step', 'missing']) document.getElementById(field).textContent = s[field];
  const area = document.getElementById('review');
  area.replaceChildren();
  const section = document.createElement('section');
  section.className = 'ai-section';
  section.innerHTML = `<h4>${L('Editable practice reply', '可编辑的练习回复')}</h4><textarea id="ai-draft-reply" class="ai-draft" rows="5"></textarea>`;
  area.append(section);
  const key = 'WALKTHROUGH_' + id + (LANG === 'en' ? '' : '_ZH');
  mountHumanReview(key, {run_id: 'mock-v1', analysis: {draft_reply: s.reply}}, {originalLabel: L('Original prewritten suggestion', '原始预写建议'), translationNote: false});
}
document.getElementById('sample').addEventListener('change', showSample);
onLangChange(showSample);
showSample();
