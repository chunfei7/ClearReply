/* Customer profile card (3 Oct 2026): what this chat and its order tell us about the customer, in their own words.
   From the current conversation and its linked order only (nicknames are masked, so other chats are not merged).
   Interface only: nothing here is sent to Qwen, no Qwen call is made, and nothing is inferred beyond the quoted text.
   When an analysis exists, each fact says whether the AI saw it or it came after the analysis point. */
const PROFILE_RULES = [
  { key: 'skin', en: 'Skin type', zh: '肤质', re: /(?:大?油皮|干皮|混油|混干|混合性?皮?肤?|混敏皮?|敏感肌|敏感皮|痘痘?肌|中性皮|干性皮肤|油性皮肤)/ },
  { key: 'use', en: 'Use and timing', zh: '使用情况', re: /(?:用了|用完|使用了?|涂了|抹了).{0,8}(?:天|周|次|晚|早上|以后|之后)/ },
  { key: 'pref', en: 'Preference or purpose', zh: '偏好或用途', re: /(?:预算.{0,8}|想要.{0,10}|喜欢.{0,10}|偏好.{0,8}|不要.{0,8}|送(?:给)?(?:女朋友|男朋友|老婆|老公|妈妈|爸爸|朋友|闺蜜|同事)|自用|等着用.{0,6})/ },
];
/* Product-type words used to recognise the product in a reply (generic nouns, not brand claims). */
const PROFILE_PRODUCT_WORDS = /粉底液|粉底|气垫|粉饼|面膜|精华液?|面霜|乳液|爽肤水|化妆水|眼霜|防晒霜?|卸妆[水油乳]?|洁面|洗面奶|口红|唇釉|唇膏|眼影盘?|睫毛膏|眉笔|腮红|香水|洗发水|护发素|发膜|身体乳|套装|礼盒/g;

function profileFacts(c) {
  if (!c) return { facts: [], orders: [], productWords: [] };
  const customer = (c.messages || []).filter((m) => m['角色'] === '买家');
  const facts = [];
  for (const rule of PROFILE_RULES) {
    for (const m of customer) {
      const text = String(m.message_text || '');
      const hit = text.match(rule.re);
      if (!hit) continue;
      const i = hit.index;
      const quote = (i > 8 ? '…' : '') + text.slice(Math.max(0, i - 8), i + hit[0].length + 10) + (i + hit[0].length + 10 < text.length ? '…' : '');
      facts.push({ key: rule.key, label: [rule.en, rule.zh], word: hit[0], quote, message: m });
      break; // one quote per kind is enough for a glance
    }
  }
  const orders = (c.orders || []).slice(0, 2);
  const productWords = [...new Set(orders.flatMap((o) => String(o['商品名称'] || '').match(PROFILE_PRODUCT_WORDS) || []))];
  return { facts, orders, productWords };
}

(() => {
  if (typeof renderCase !== 'function') return;
  const T = (en, zh) => (typeof L === 'function' ? L(en, zh) : en);
  const safe = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

  function seenTag(record) {
    const ids = typeof aiByCase !== 'undefined' ? aiByCase.get(activeCase?.id)?.data?.visible_evidence_ids : null;
    if (!Array.isArray(ids) || typeof evidenceKey !== 'function') return '';
    return ids.includes(evidenceKey(record))
      ? `<i class="cp-seen">${T('seen by AI', 'AI 已查看')}</i>`
      : `<i class="cp-later">${T('after the analysis point', '晚于分析时间点')}</i>`;
  }

  function paint() {
    const header = document.getElementById('cust-profile-slot'); // right-hand plugin, Customer tab
    if (!header || !activeCase) return;
    const sig = `${activeCase.id}|${typeof LANG !== 'undefined' ? LANG : ''}|${typeof aiByCase !== 'undefined' ? aiByCase.get(activeCase.id)?.status || '' : ''}`;
    const existing = header.querySelector('.customer-profile');
    if (existing?.dataset.sig === sig) return;
    existing?.remove();
    const { facts, orders } = profileFacts(activeCase);
    const orderHtml = orders.map((o) => `<span class="cp-order" title="${safe(T('Order', '订单'))} ${safe(o['订单号'])} · ${safe(T('ordered', '下单'))} ${safe(String(o['下单时间'] || '').slice(0, 16))}">${safe(o['商品名称'])}${o['数量'] && String(o['数量']) !== '1' ? ` ×${safe(o['数量'])}` : ''} · ¥${safe(o['实付金额(元)'])} · ${safe(o['订单状态'])} <i class="cp-snap" title="${safe(T('Final workbook status, not the status at the time of this chat', '工作簿最终状态，不代表本次聊天时的状态'))}">${T('final snapshot', '最终快照')}</i>${seenTag(o)}</span>`).join('');
    const factHtml = facts.map((f) => `<span class="cp-fact"><b>${safe(T(f.label[0], f.label[1]))}</b> “${safe(f.quote)}” <button type="button" class="risk-jump" data-message="${safe(f.message.message_id)}">${T('message', '消息')} ${safe(f.message['消息序号'] ?? f.message.message_id)}</button>${seenTag(f.message)}</span>`).join('');
    const el = document.createElement('div');
    el.className = 'customer-profile';
    el.dataset.sig = sig;
    el.innerHTML = `<span class="cp-title">${T('This customer', '客户画像')}</span>
      ${orderHtml || `<span class="cp-none">${T('No linked order', '无关联订单')}</span>`}
      ${factHtml || `<span class="cp-none">${T('No skin type, usage or preference stated in this chat', '本次对话未提到肤质、使用情况或偏好')}</span>`}
      <span class="cp-note" title="${safe(T('Built from this conversation and its linked order only, using the customer’s own words. Nicknames are masked, so other conversations are not merged. Nothing here is sent to the AI.', '仅根据本次对话及其关联订单，引用客户原话。昵称已脱敏，因此不合并其他对话。此处内容不会发送给 AI。'))}">ⓘ ${T('this chat and its order only', '仅限本次对话及订单')}</span>`;
    header.append(el);
  }

  window.paintCustomerProfile = paint;

})();
