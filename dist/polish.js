/* Visual polish for the workstation (2 Oct 2026). Interface only: no Qwen calls, no records changed.
   - AI panel: a one-row case snapshot (emotion / risk / priority), the reply draft moved up under the summary,
     and the full analysis details folded into one collapsible section (remembered in this browser).
   - Chat: avatars and day separators.
   - Motion: a short fade when the case or tab changes. */
const LEVEL_ZH = { low: '低', medium: '中', high: '高' };
function aiSnapshot(a) {
  const pill = (labelEn, labelZh, level, text) => {
    if (!level) return '';
    const lv = String(level).toLowerCase();
    const shown = typeof LANG !== 'undefined' && LANG === 'zh' ? LEVEL_ZH[lv] || level : lv;
    return `<span class="snap-pill ${lv}" title="${String(text || '').replace(/"/g, '&quot;').slice(0, 200)}"><small>${L(labelEn, labelZh)}</small>${shown}</span>`;
  };
  const emotion = a.emotion || {};
  const parts = [
    pill('Emotion', '情绪', emotion.intensity, `${emotion.label || ''} ${emotion.explanation || ''}`),
    pill('Risk', '风险', (a.potential_risk || {}).level, (a.potential_risk || {}).explanation),
    pill('Priority', '优先级', (a.service_priority || {}).level, (a.service_priority || {}).explanation),
  ].join('');
  if (!parts) return '';
  const intent = (a.intent || {}).label;
  return `<div class="ai-snapshot">${parts}${intent ? `<span class="snap-intent" title="${L('Intent', '意图')}">${String(intent).replace(/[<>&]/g, '')}</span>` : ''}</div>`;
}

(() => {
  if (typeof renderCase !== 'function') return;
  const T = (en, zh) => (typeof L === 'function' ? L(en, zh) : en);

  /* ---------- AI panel: draft up, details folded ---------- */
  function arrangeAi() {
    const body = document.getElementById('context-body');
    const divider = body?.querySelector('.details-divider');
    if (!divider || divider.dataset.arranged) return;
    divider.dataset.arranged = '1';
    const summary = body.querySelector('.attention-summary');
    const draftSection = body.querySelector('#ai-draft-reply')?.closest('section');
    if (summary && draftSection) {
      draftSection.classList.add('draft-up');
      summary.insertAdjacentElement('afterend', draftSection);
    }
    const details = document.createElement('details');
    details.className = 'ai-details';
    details.open = false; // always starts closed; opens on demand (tour, evidence links) — 4 Oct 2026
    const sum = document.createElement('summary');
    sum.innerHTML = `${T('Why the AI thinks this', 'AI 的判断依据')} <span>${T('intent, emotion, risk, priority, evidence, missing information, safety notes', '意图、情绪、风险、优先级、证据、缺失信息、安全提示')}</span>`;
    details.append(sum);
    let node = divider.nextElementSibling;
    while (node) {
      const next = node.nextElementSibling;
      details.append(node);
      node = next;
    }
    divider.replaceWith(details);
    /* Agent view first, technical details last (4 Oct 2026). Nothing is deleted except exact duplicates:
       - the emotion / risk / priority pills (already in the plugin's summary strip),
       - "Outstanding issue" (same text as "What needs attention now"),
       - "Suggested actions" / "Verification needed" (same as the next steps and checks in the summary).
       Run, model, token, image, cut-off and data-limit details move into a collapsed "Technical details". */
    body.querySelectorAll('.ai-snapshot').forEach((el) => el.remove());
    const heading = (el) => (el.querySelector('h4')?.textContent || '').trim();
    const DUPLICATE = ['Outstanding issue', '未解决的问题', 'Suggested actions', '建议的处理步骤'];
    const TECH = ['Retrieved knowledge', '检索到的知识'];
    const tech = document.createElement('details');
    tech.className = 'ai-tech dev-view-only'; // developer view only (?dev=1); staff see the agent view above
    const techSum = document.createElement('summary');
    techSum.innerHTML = `${T('Technical details', '技术详情')} <span>${T('run and reuse, model, tokens, images received, what the AI could not see', '运行与复用、模型、用量、AI 收到的图片、AI 看不到的信息')}</span>`;
    tech.append(techSum);
    const banner = body.querySelector('.reuse-banner');
    if (banner) {
      const line = document.createElement('p');
      line.className = 'ai-saved-line dev-view-only';
      line.textContent = `✓ ${banner.querySelector('strong')?.textContent || T('Saved result', '已保存的结果')}`;
      banner.insertAdjacentElement('beforebegin', line);
      tech.append(banner);
    }
    body.querySelectorAll('.ai-images, .ai-limits').forEach((el) => tech.append(el));
    details.querySelectorAll(':scope > section.ai-section').forEach((el) => {
      const h = heading(el);
      if (DUPLICATE.includes(h)) el.remove();
      else if (TECH.includes(h)) tech.append(el);
    });
    details.querySelectorAll('.ai-meta, .ai-validation').forEach((el) => tech.append(el));
    const reset = body.querySelector('.review-reset');
    // In the staff view the technical block is hidden, so the Reset button stays beside the draft where staff can use it.
    if (reset && DEV_VIEW) tech.append(reset);
    if (tech.children.length > 1) body.append(tech);
  }
  window.openAiDetails = () => { const d = document.querySelector('#context-body .ai-details'); if (d) d.open = true; };

  /* ---------- Chat: avatars and day separators ---------- */
  function decorateChat() {
    const box = document.getElementById('messages');
    if (!box || box.dataset.decorated === (activeCase?.id || '')) return;
    if (!box.querySelector('.message')) return;
    box.dataset.decorated = activeCase?.id || '';
    let lastDay = '';
    box.querySelectorAll('.message').forEach((m) => {
      if (m.classList.contains('placed-reply')) return;
      const time = m.querySelector('.message-meta time')?.textContent.trim() || '';
      const day = time.slice(0, 10);
      if (day && day !== lastDay) {
        lastDay = day;
        const sep = document.createElement('div');
        sep.className = 'day-sep';
        const d = new Date(`${day}T00:00:00`);
        sep.innerHTML = `<span>${isNaN(d) ? day : d.toLocaleDateString(typeof locale === 'function' ? locale() : 'en', { month: 'long', day: 'numeric', weekday: 'short' })}</span>`;
        m.insertAdjacentElement('beforebegin', sep);
      }
      if (!m.querySelector('.msg-avatar')) {
        const av = document.createElement('span');
        av.className = 'msg-avatar';
        av.setAttribute('aria-hidden', 'true');
        const agent = m.classList.contains('agent');
        av.textContent = agent ? T('A', '客') : Array.from(String((activeCase && (typeof tx === 'function' ? tx(activeCase.buyer) : activeCase.buyer)) || '?'))[0];
        m.classList.add('has-avatar');
        m.prepend(av);
      }
    });
    if (lastDay) box.classList.add('fade-in');
    setTimeout(() => box.classList.remove('fade-in'), 400);
  }

  /* ---------- Motion on tab change ---------- */
  let lastTab = null, lastCase = null;
  function motion() {
    const body = document.getElementById('context-body');
    if (!body) return;
    const sig = [typeof activeTab !== 'undefined' ? activeTab : '', activeCase?.id];
    if (sig[0] !== lastTab || sig[1] !== lastCase) {
      lastTab = sig[0]; lastCase = sig[1];
      body.classList.remove('fade-in');
      void body.offsetWidth;
      body.classList.add('fade-in');
    }
  }

  let queued = false;
  const run = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; arrangeAi(); decorateChat(); motion(); });
  };
  const messages = document.getElementById('messages');
  if (messages) new MutationObserver(() => { messages.dataset.decorated = messages.querySelector('.msg-avatar') ? messages.dataset.decorated : ''; run(); }).observe(messages, { childList: true });
  const ctx = document.getElementById('context-body');
  if (ctx) new MutationObserver(run).observe(ctx, { childList: true });
  run();
})();

/* Customer history (2 Oct 2026): other conversations and tickets under the same customer nickname,
   split into earlier and later than this conversation. Nicknames are masked in the data (for example 苏m**),
   so a match may be a different person; ticket statuses are final workbook snapshots. Display only. */
(() => {
  if (typeof renderCase !== 'function') return;
  const T = (en, zh) => (typeof L === 'function' ? L(en, zh) : en);
  const safe = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const firstTime = (c) => String(c.messages[0]?.['发送时间'] || '');
  const ticketType = (t) => String(t._sheet || '').replace(/工单$/, '');
  const isOpen = (t) => !t['完成时间'];
  const kindText = (t) => T(ticketType(t), ticketType(t));

  function row(c, when) {
    const tickets = c.tickets || [];
    const open = tickets.filter(isOpen).length;
    const ticketText = tickets.length
      ? `${T('Tickets', '工单')} ${tickets.length}: ${tickets.map((t) => `${safe(kindText(t))}${isOpen(t) ? `<em class="ch-open">${T('open', '未完结')}</em>` : `<em class="ch-done">${T('closed', '已完结')}</em>`}`).join(' ')}`
      : `<span class="ch-none">${T('No tickets', '无工单')}</span>`;
    return `<button type="button" class="ch-row ${when}${open ? ' has-open' : ''}" data-case="${safe(c.id)}" title="${safe(String(c.messages[0]?.message_text || '').slice(0, 80))}">
      <span class="ch-when">${when === 'before' ? T('Earlier', '此前') : T('Later', '之后')}</span>
      <span class="ch-date">${safe(firstTime(c).slice(5, 16))}</span>
      <span class="ch-id">${safe(c.id)}</span>
      <span class="ch-topic">${safe(typeof plainScene === "function" ? plainScene(label(c.subscene || c.scene)) : label(c.subscene || c.scene))}</span>
      <span class="ch-tickets">${ticketText}</span>
    </button>`;
  }

  // Rendered in the right-hand plugin's Customer tab (3–4 Oct 2026), not above the chat.
  function paint() {
    const header = document.getElementById('cust-history-slot');
    if (!header || !activeCase || typeof dataset === 'undefined' || !dataset) return;
    if (header.querySelector('.customer-history')?.dataset.historyOf === activeCase.id) return;
    header.querySelector('.customer-history')?.remove();
    const mine = firstTime(activeCase);
    const others = dataset.cases.filter((c) => c.buyer === activeCase.buyer && c.id !== activeCase.id)
      .sort((a, b) => firstTime(a).localeCompare(firstTime(b)));
    const before = others.filter((c) => firstTime(c) < mine);
    const after = others.filter((c) => firstTime(c) >= mine);
    const ownTickets = activeCase.tickets || [];
    const allTickets = [...before, ...after].flatMap((c) => c.tickets || []);
    const openTickets = allTickets.filter(isOpen).length;
    const el = document.createElement('details');
    el.className = `customer-history${before.length ? ' has-earlier' : ''}${openTickets ? ' has-open' : ''}`;
    el.dataset.historyOf = activeCase.id;
    if (!others.length) {
      el.classList.add('none');
      el.innerHTML = `<summary>${T('No other chats with this nickname', '没有该昵称的其他会话')}<span class="ch-sub" title="${T('Missing records do not prove this is the first contact.', '缺少记录不能证明这是首次联系。')}">${T('(not proof of first contact)', '（不代表首次联系）')}</span></summary>`;
    } else {
      const parts = [];
      parts.push(before.length ? `<b>${T(`${before.length} earlier`, `此前 ${before.length} 个会话`)}</b>` : T('no earlier conversation', '没有此前会话'));
      if (after.length) parts.push(T(`${after.length} later`, `之后 ${after.length} 个`));
      parts.push(allTickets.length ? `${T('tickets', '工单')} ${allTickets.length}${openTickets ? ` <em class="ch-open">${T(`${openTickets} open`, `${openTickets} 个未完结`)}</em>` : ''}` : T('no tickets', '无工单'));
      el.innerHTML = `<summary><strong>${T('Customer history', '客户历史')}</strong> · ${parts.join(' · ')}<span class="ch-sub">${T('same nickname', '同一昵称')}</span></summary>
        <div class="ch-list">${before.map((c) => row(c, 'before')).join('')}${after.map((c) => row(c, 'after')).join('')}</div>
        <p class="ch-note">${T('Nicknames are masked, so a match may be a different person. Ticket statuses are the final workbook snapshot, not the status at the time of this chat. Click a row to open it.', '昵称已脱敏，可能不是同一人。工单状态为工作簿最终快照，不代表本次聊天时的状态。点击某一行可打开该会话。')}</p>`;
      el.open = before.length > 0;
    }
    header.append(el);
  }
  window.paintCustomerHistory = paint;
})();

/* Chat images open small; click to enlarge or shrink (4 Oct 2026). */
document.addEventListener('click', (event) => { const img = event.target.closest('.att-img'); if (img) img.classList.toggle('zoomed'); });
