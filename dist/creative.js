/* Creative workstation helpers (2 Oct 2026). Interface only: no Qwen calls, nothing sent, no records changed.
   1. Evidence spotlight: hover an AI point to light up the chat messages it cites (and the reverse).
   2. Reply safety check: live rule-based chips under the editable reply.
   (A case journey strip was tried and removed on 2 Oct 2026.) */
(() => {
  const T = (en, zh) => (typeof L === 'function' ? L(en, zh) : en);
  const safe = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const hasApp = typeof renderCase === 'function';

  /* ---------- 1. Evidence spotlight ---------- */
  const keyOf = (record) => (record ? String(record.message_id || record['订单号'] || record['工单号']) : null);
  function citedKeys(scope) {
    if (typeof sources === 'undefined') return [];
    return [...scope.querySelectorAll('[data-source]')].map((b) => keyOf(sources[Number(b.dataset.source)])).filter(Boolean);
  }
  function clearSpot() {
    document.querySelectorAll('.spot, .spot-ai').forEach((el) => el.classList.remove('spot', 'spot-ai'));
  }
  let scrollTimer = null;
  function spotlight(keys, scroll) {
    clearSpot();
    let first = null;
    for (const key of new Set(keys)) {
      const msg = document.getElementById(`message-${key}`);
      if (msg) { msg.classList.add('spot'); first = first || msg; continue; }
      const record = typeof caseRecordById === 'function' ? caseRecordById(key) : null;
      if (record) {
        const chip = document.querySelectorAll('.summary-row span')[record['工单号'] && !record.message_id && !record['订单号'] ? 1 : 0];
        chip?.classList.add('spot');
      }
    }
    clearTimeout(scrollTimer);
    if (scroll && first) {
      scrollTimer = setTimeout(() => {
        const box = document.getElementById('messages');
        const r = first.getBoundingClientRect(), b = box?.getBoundingClientRect();
        if (b && (r.top < b.top || r.bottom > b.bottom)) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 250);
    }
  }
  if (hasApp) {
    const body = document.getElementById('context-body');
    body?.addEventListener('mouseover', (event) => {
      if (activeTab !== 'ai') return;
      const target = event.target.closest('[data-source], .ai-evidence-row, .ai-section');
      if (!target || !body.contains(target)) return;
      const keys = target.matches('[data-source]') ? [keyOf(sources[Number(target.dataset.source)])].filter(Boolean) : citedKeys(target);
      if (keys.length) spotlight(keys, false); // highlight only; the chat scrolls on click (4 Oct 2026)
    });
    body?.addEventListener('click', (event) => {
      if (activeTab !== 'ai') return;
      const target = event.target.closest('.ai-evidence-row');
      if (!target || !body.contains(target) || event.target.closest('button, a, textarea, input')) return;
      const keys = citedKeys(target);
      if (keys.length) spotlight(keys, true);
    });
    body?.addEventListener('mouseleave', () => { clearTimeout(scrollTimer); clearSpot(); });
    const chat = document.getElementById('messages');
    chat?.addEventListener('mouseover', (event) => {
      if (activeTab !== 'ai') return;
      const msg = event.target.closest('.message');
      document.querySelectorAll('.spot-ai').forEach((el) => el.classList.remove('spot-ai'));
      if (!msg) return;
      const key = msg.id.replace(/^message-/, '');
      document.querySelectorAll('#context-body [data-source]').forEach((b) => {
        if (keyOf(sources[Number(b.dataset.source)]) === key) (b.closest('.ai-evidence-row') || b.closest('.ai-section'))?.classList.add('spot-ai');
      });
    });
    chat?.addEventListener('mouseleave', () => document.querySelectorAll('.spot-ai').forEach((el) => el.classList.remove('spot-ai')));
  }

  /* ---------- 2. Reply safety check ---------- */
  const RULES = [
    { id: 'promise', find: (t) => (typeof promiseHits === 'function' ? promiseHits(t) : null), level: 'warn', en: 'Possible promise', zh: '可能的承诺', okEn: 'No promises', okZh: '无承诺用语',
      tip: ['Promises an outcome, amount or deadline. Only keep it if it is approved.', '承诺了结果、金额或时限。只有经过批准才能保留。'],
      // The word list is promiseHits (promise-check.js, 4 Oct 2026); this `re` is only used when that file is not loaded.
      re: /会(尽快|马上|立即|直接|优先)?(为您|给您|帮您)(申请|安排|办理|登记)?(换货|退款|退货|补发|补寄|重发|赔偿|补偿|退差价|补差价|发出|寄出|更换)|(为您|给您|帮您)(申请|安排|办理)(换货|退款|退货退款|补发|补寄|赔偿|补偿|退差价|补差价)|(发出|寄出|补发|补寄)(一?[瓶支件个份套盒])?新的|保证|一定(会|给|帮)|肯定(会|能)|马上到账|今天(内)?(到账|发货|处理)|\d+\s*(小时|个?工作日|天)内(到账|处理|回复|给您)|已(经)?(为您|给您)?(退款|退回|补发|补偿|赔偿|打款|处理好)|全额(退款|赔偿)|包退|(赔偿?|补偿|返还?)(您|你)?\s*\d+(\.\d+)?\s*(元|块)?|\d+\s*(元|块)\s*的?(补偿|优惠券|红包|无门槛)|优惠券|红包|代金券|guarantee|definitely|will be refunded (today|within)|coupon|voucher/gi },
    { id: 'diagnosis', level: 'warn', en: 'Diagnosis or cause', zh: '诊断或归因', okEn: 'No diagnosis', okZh: '无诊断或归因',
      tip: ['Do not diagnose or say what caused a reaction. Repeat what the customer said and suggest seeing a doctor.', '不要诊断或判断反应原因。只复述客户所说，并建议就医。'],
      re: /是过敏|过敏反应是|诊断|(产品|面膜|精华)(导致|引起|造成)|不是(我们)?产品的?问题|没有副作用|绝对安全|100%\s*安全|激素脸|属于过敏|应该是过敏|就是过敏|是敏感肌|是正常(现象|反应)|正常的排毒|排毒(反应|期)?|建立耐受|闷痘|激素依赖|烂脸|(跟|和|与)(我们的?)?(产品|商品)(无关|没有?关系)|(产品|商品)(本身)?没有?(任何)?问题|不是(产品|商品)(导致|引起|造成)的?|过(几|两|一|三)天就(会)?(好|消|退)|(会|就)自己(好|消|退)|(涂|擦|抹)(点|些)?(药膏|激素药|芦荟胶|红霉素|皮炎平|bb霜)|吃(点)?(抗过敏药|氯雷他定|开瑞坦|西替利嗪)|不用(去)?(看医生|就医|去医院)|没(有)?必要(去)?(就医|看医生|去医院)|diagnos|caused by (the|our) product|perfectly safe|allergic reaction|it('?s| is) (just |probably |likely )?an? allerg(y|ic)|purg(e|ing)|detox|normal reaction|nothing to do with (our|the) product|not (caused by|from) (our|the) product|will go away|clear up on its own|take (an )?antihistamine|apply (some )?(hydrocortisone|aloe|steroid)|no need to see a doctor|safe for (all|every)/gi },
    { id: 'blame', level: 'warn', en: 'May blame the customer', zh: '可能在责怪客户', okEn: 'No blame', okZh: '未责怪客户',
      tip: ['Rephrase so it does not sound like the customer is at fault.', '换一种说法，避免让客户觉得是自己的错。'],
      re: /您?自己的(问题|原因)|是您(的)?(问题|原因|责任)|你没(看|仔细)|使用不当|您操作有误|是您(自己)?(没|未)(看|仔细|按|注意|核对)|您(自己)?(没有?|未)按(照)?说明|您用错了|您(操作|使用)(不当|错误|有误)|您的?(地址|信息|电话|色号)(填|写|选)错|怪(您|你)|谁让(您|你)|您(自己)?(选|拍|下单)错|早(就)?(应该|该)(告诉|说|联系)我们|your (own )?(fault|mistake)|you should have|you did(n't| not) (read|follow|check)|you entered the wrong|you chose the wrong|you failed to|that'?s on you|you were supposed to/gi },
  ];
  const EMPATHY = /抱歉|理解|不好意思|辛苦|着急|担心|难受|感谢|sorry|understand|apolog|thank/i;

  /* Warmth check (3 Oct 2026): does the reply sound like it was written for this customer? Soft hints only (ℹ / ✓),

     never a warning. The waiting sentence our own prompt asks for ("核对需要一点时间，抱歉让您多等一下") is not

     treated as a template phrase. Uses only the current chat and its order. */

  const TEMPLATE_PHRASES = /给您带来的?不便|带来不便|深表歉意|亲亲|请耐心等待|感谢您的理解与支持|如有疑问请随时联系|祝您生活愉快/g;

  const ISSUE_WORDS = /泵头|破损|压坏|坏了|漏液|漏了|少了|少发|漏发|空的|没收到|签收|物流|快递|发货|退款|到账|打款|退货|换货|补发|色号|过敏|泛红|刺痒|红肿|疹|价保|差价|赠品|发票|运费|正品|积分|会员|预售|尾款|优惠|套装|肤质/g;

  function warmthChips(text) {

    const t = text.trim();

    if (!t || typeof activeCase === 'undefined' || !activeCase) return [];

    const chips = [];

    chips.push(EMPATHY.test(t)

      ? { level: 'ok', label: T('Acknowledges how they feel', '回应了客户的感受') }

      : { level: 'info', label: T('No acknowledgement yet', '尚未回应客户的感受'), tip: T('Consider acknowledging how the customer feels in the first sentence.', '可以在第一句先回应客户的感受。') });

    const said = ((activeCase.messages || []).filter((m) => m['角色'] === '买家').map((m) => String(m.message_text || '')).join(' ').match(ISSUE_WORDS) || []);

    const issues = [...new Set(said)];

    if (issues.length) {

      const named = issues.filter((w) => t.includes(w));

      chips.push(named.length

        ? { level: 'ok', label: `${T('Names their issue', '提到了客户的问题')}${T(': ', '：')}${named.slice(0, 3).join(T(', ', '、'))}` }

        : { level: 'info', label: `${T('Does not name their issue yet', '尚未提到客户的具体问题')}${T(' (they said: ', '（客户提到：')}${issues.slice(0, 3).join(T(', ', '、'))}${T(')', '）')}`, tip: T('Repeating the customer’s own words shows the reply was written for them.', '复述客户自己的说法，让客户感到回复是针对他的。') });

    }

    const profile = typeof profileFacts === 'function' ? profileFacts(activeCase) : { facts: [], productWords: [], orders: [] };

    const details = [...profile.productWords.filter((w) => t.includes(w)), ...profile.orders.map((o) => String(o['订单号'] || '')).filter((n) => n && t.includes(n.slice(-6))).map(() => T('order number', '订单号')),

      ...profile.facts.filter((f) => t.includes(f.word)).map((f) => f.word)];

    if (profile.productWords.length || profile.facts.length) {

      chips.push(details.length

        ? { level: 'ok', label: `${T('Uses their details', '用到了客户的信息')}${T(': ', '：')}${[...new Set(details)].slice(0, 3).join(T(', ', '、'))}` }

        : { level: 'info', label: T('No product or order detail yet', '尚未提到商品或订单信息'), tip: T('Mention the product or what the customer told you, so it does not read like a template.', '提到具体商品或客户告诉你的信息，避免像模板回复。') });

    }

    const templates = [...new Set(t.match(TEMPLATE_PHRASES) || [])];

    if (templates.length) chips.push({ level: 'info', label: `${T('Template phrase', '模板化用语')}${T(': ', '：')}${templates.slice(0, 3).map((x) => `“${x}”`).join(' ')}`, tip: T('Fine to keep if the rest of the reply is specific to this customer.', '如果回复其余部分是针对该客户的，可以保留。') });

    return chips;

  }



  function checkReply(text) {
    const chips = [];
    const t = text.trim();
    if (!t) return [{ level: 'info', label: T('Empty reply', '回复为空') }];
    for (const rule of RULES) {
      const hits = [...new Set((rule.find?.(t) || t.match(rule.re) || []).map((s) => s.trim()))].slice(0, 3);
      chips.push(hits.length
        ? { level: 'warn', label: `${T(rule.en, rule.zh)}${T(': ', '：')}${hits.map((h) => `“${h}”`).join(' ')}`, tip: T(rule.tip[0], rule.tip[1]) }
        : { level: 'ok', label: T(rule.okEn, rule.okZh) });
    }
    const n = Array.from(t).length;
    chips.push(n > 220 ? { level: 'info', label: T(`${n} characters · quite long for chat`, `${n} 字 · 对聊天来说偏长`) }
      : n < 15 ? { level: 'info', label: T(`${n} characters · very short`, `${n} 字 · 很短`) }
      : { level: 'ok', label: T(`${n} characters`, `${n} 字`) });
    return chips;
  }
  function paintCheck(area, box) {
    const chips = checkReply(area.value);
    const warns = chips.filter((c) => c.level === 'warn').length;
    box.innerHTML = `<span class="sc-title">${warns ? `${T(`${warns} thing${warns > 1 ? 's' : ''} to check`, `${warns} 处需要检查`)}` : `✓ ${T('Reply check', '回复检查')}`}</span>`
      + chips.map((c) => `<span class="sc-chip ${c.level}"${c.tip ? ` title="${safe(c.tip)}"` : ''}>${c.level === 'ok' ? '✓' : c.level === 'warn' ? '⚠' : 'ℹ'} ${safe(c.label)}</span>`).join('')
      + (() => { const w = warmthChips(area.value); return w.length ? `<span class="sc-break"></span><span class="sc-title warm">${T('Warmth', '温度检查')}</span>` + w.map((c) => `<span class="sc-chip ${c.level}"${c.tip ? ` title="${safe(c.tip)}"` : ''}>${c.level === 'ok' ? '✓' : 'ℹ'} ${safe(c.label)}</span>`).join('') : ''; })()
      + `<span class="sc-note">${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? T('Rule-based hints only · nothing is blocked or sent', '仅为规则提示 · 不会阻止或发送任何内容') : T('Hints only · nothing is blocked or sent', '仅为提示 · 不会阻止或发送任何内容')}</span>`;
    box.classList.toggle('has-warn', warns > 0);
  }
  /* ---------- Edit highlighting: what the agent changed compared with the AI draft ---------- */
  function diffOps(a, b) {
    a = Array.from(a); b = Array.from(b);
    if (a.length * b.length > 400000) return null; // very long texts: skip the detailed view
    const n = a.length, m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const ops = [];
    const push = (type, ch) => { const last = ops[ops.length - 1]; if (last && last.type === type) last.text += ch; else ops.push({ type, text: ch }); };
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { push('same', a[i]); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { push('del', a[i]); i++; }
      else { push('add', b[j]); j++; }
    }
    while (i < n) push('del', a[i++]);
    while (j < m) push('add', b[j++]);
    // Readability: absorb tiny unchanged fragments (≤ 2 characters) between edits, then show each
    // changed block as one deletion followed by one addition instead of interleaved characters.
    const blocks = [];
    let del = '', add = '';
    const flush = () => { if (del) blocks.push({ type: 'del', text: del }); if (add) blocks.push({ type: 'add', text: add }); del = ''; add = ''; };
    ops.forEach((o, k) => {
      const between = o.type === 'same' && Array.from(o.text).length <= 2 && k > 0 && k < ops.length - 1;
      if (o.type === 'same' && !between) { flush(); blocks.push(o); return; }
      if (o.type !== 'add') del += o.text;
      if (o.type !== 'del') add += o.text;
    });
    flush();
    return blocks;
  }
  function paintDiff(area, box) {
    const original = area.closest('section')?.querySelector('.review-original')?.textContent;
    if (typeof original !== 'string' || !original.trim()) { box.hidden = true; return; }
    const now = area.value;
    if (now === original) {
      box.hidden = false;
      box.classList.add('unchanged');
      box.innerHTML = `<summary>${T('Same as the AI draft · no edits yet', '与 AI 草稿相同 · 尚未修改')}</summary>`;
      return;
    }
    const ops = diffOps(original, now);
    const removed = ops ? ops.filter((o) => o.type === 'del').reduce((n, o) => n + Array.from(o.text).length, 0) : 0;
    const added = ops ? ops.filter((o) => o.type === 'add').reduce((n, o) => n + Array.from(o.text).length, 0) : 0;
    const percent = Math.min(100, Math.round(100 * Math.max(removed, added) / Math.max(Array.from(original).length, 1)));
    const wasOpen = box.open;
    box.hidden = false;
    box.classList.remove('unchanged');
    box.innerHTML = `<summary>${T(`Changed from the AI draft · about ${percent}% · ${added} added, ${removed} removed`, `相比 AI 草稿的修改 · 约 ${percent}% · 新增 ${added} 字，删除 ${removed} 字`)}</summary>`
      + (ops ? `<p class="diff-text">${ops.map((o) => o.type === 'same' ? safe(o.text) : o.type === 'add' ? `<ins>${safe(o.text)}</ins>` : `<del>${safe(o.text)}</del>`).join('')}</p>
        <p class="diff-legend"><ins>${T('added by agent', '客服新增')}</ins> <del>${T('removed from AI draft', '从 AI 草稿删除')}</del></p>`
        : `<p class="diff-legend">${T('Text too long for a detailed comparison.', '文本太长，无法逐字对比。')}</p>`);
    box.open = wasOpen || box.dataset.autoOpened !== '1';
    box.dataset.autoOpened = '1';
  }

  function mountChecks() {
    document.querySelectorAll('textarea.ai-draft, #ai-draft-reply').forEach((area) => {
      if (area.dataset.safetyCheck) return;
      area.dataset.safetyCheck = '1';
      const box = document.createElement('div');
      box.className = 'safety-check';
      box.setAttribute('aria-live', 'polite');
      area.insertAdjacentElement('afterend', box);
      const diff = document.createElement('details');
      diff.className = 'edit-diff';
      box.insertAdjacentElement('afterend', diff);
      const paint = () => { paintCheck(area, box); paintDiff(area, diff); };
      area.addEventListener('input', paint);
      area.closest('section')?.addEventListener('click', () => setTimeout(paint, 0));
      new MutationObserver(paint).observe(area, { attributes: true, attributeFilter: ['value'] });
      paint();
      setTimeout(paint, 0); // after mountHumanReview restores a saved draft
    });
  }

  /* Re-apply after the app re-renders. */
  let queued = false;
  const refresh = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; mountChecks(); });
  };
  new MutationObserver(refresh).observe(document.body, { childList: true, subtree: true });
  if (typeof onLangChange === 'function') onLangChange(() => {
    document.querySelectorAll('.safety-check').forEach((box) => { const area = box.previousElementSibling; if (area) { paintCheck(area, box); const d = box.nextElementSibling; if (d?.classList.contains('edit-diff')) paintDiff(area, d); } });
  });
  refresh();
})();
