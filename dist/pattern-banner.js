/* Workstation banner: this chat is part of a pattern seen across chats (scripts/pattern_watch.py).
   One line by default, so it never pushes the chat off the screen. "Review" opens the detail in place: who reported,
   the first step, the prepared messages, and Approve / Dismiss for staff. Rule-based, no model call. Nothing is sent:
   the decision is only recorded.
   Specialist-team mode only, so the standard workstation stays exactly as the demo video shows it. */
(function () {
  'use strict';
  const enabled = typeof workflowId !== 'undefined' && workflowId === 'multi-agent-v2';
  let caseId = '';
  let found = [];
  let busy = '';
  let openId = '';
  const safe = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const day = (at) => (at ? new Date(String(at).replace(' ', 'T')).toLocaleDateString(L('en-GB', 'zh-CN'), { month: 'short', day: 'numeric' }) : '');
  const chat = (id) => `<a href="/?workflow=multi-agent-v2&case=${encodeURIComponent(id)}">${safe(id)}</a>`;
  const english = () => !(typeof LANG !== 'undefined' && LANG === 'zh');

  function host() {
    let el = document.getElementById('pattern-banner');
    if (!el) {
      const note = document.querySelector('.history-note');
      if (!note) return null;
      el = document.createElement('div');
      el.id = 'pattern-banner';
      note.parentNode.insertBefore(el, note.nextSibling);
    }
    return el;
  }

  function one(s) {
    const others = s.others_in_data.length + s.sample_buyers;
    const d = s.decision, open = openId === s.id, working = busy === s.id;
    const line = `<b>${s.batch_code ? L('Same batch', '同一批次') : L('Same product', '同一商品')}</b> · ${L(`${s.reports.length} reports of ${String(s.name_en).toLowerCase()}`, `${s.reports.length} 次${s.name_zh}反馈`)} · ${L(`${others} other buyer${others === 1 ? '' : 's'}`, `${others} 位其他购买者`)}`;
    const state = d ? `<span class="pw-state${d.status === 'approved' ? ' ok' : ''}">${d.status === 'approved' ? L('Approved', '已批准') : L('Dismissed', '已忽略')}</span>` : `<span class="pw-go">${open ? L('Close', '收起') : L('Review', '查看')}</span>`;
    const quote = (text, gloss) => `<blockquote>${safe(text)}${english() ? `<small>${safe(gloss)}</small>` : ''}</blockquote>`;
    const actions = d
      ? `<div class="pw-do"><button type="button" class="pw-link" data-pw="reopen" data-id="${safe(s.id)}" ${working ? 'disabled' : ''}>${L('Undo', '撤销')}</button></div>`
      : `<div class="pw-do"><button type="button" class="pw-btn primary" data-pw="approve" data-id="${safe(s.id)}" ${working ? 'disabled' : ''}>${L('Approve messages', '批准消息')}</button><button type="button" class="pw-btn" data-pw="dismiss" data-id="${safe(s.id)}" ${working ? 'disabled' : ''}>${L('Dismiss', '忽略')}</button></div>`;
    const body = !open ? '' : `<div class="pw-body">
        <ul class="pw-said">${s.reports.map((r) => `<li title="${safe(r.said)}">${chat(r.case_id)}<time>${safe(day(r.at))}</time><span>“${safe(r.said)}”</span></li>`).join('')}</ul>
        <p class="pw-first"><b>${L('First', '第一步')}</b> ${safe(L(s.check_en, s.check_zh))}</p>
        <p class="pw-label">${L('To the other buyers', '发给其他购买者')}</p>${quote(s.messages.others_zh, s.messages.others_en)}
        <details class="pw-more"><summary>${L('Thank-you message, sent after the check', '核查后的致谢消息')}</summary>${quote(s.messages.thanks_zh, s.messages.thanks_en)}</details>
        ${actions}<p class="pw-quiet">${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? L('Fixed rules, no AI call · not used in this chat\'s analysis · batch codes and sample buyers are demo records · nothing is sent', '固定规则判断，未调用 AI · 不用于本会话的分析 · 批次号和示例购买者为演示记录 · 不会发送任何消息') : L('Nothing is sent until you approve', '批准之前不会发送任何消息')}</p></div>`;
    return `<section class="pw-banner${d ? ' decided' : ''}${open ? ' open' : ''}"><button type="button" class="pw-line" data-pw-toggle="${safe(s.id)}" aria-expanded="${open}"><span class="pw-line-text">${line}</span>${state}</button>${body}</section>`;
  }

  function render() {
    const el = host();
    if (el) el.innerHTML = found.map(one).join('');
  }

  function load(id) {
    if (id !== caseId) openId = '';
    caseId = id;
    if (!enabled) return;
    fetch('/api/patterns/case?case_id=' + encodeURIComponent(id), { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { signals: [] }))
      .then((d) => { if (caseId === id) { found = d.signals || []; render(); } })
      .catch(() => { if (caseId === id) { found = []; render(); } });
  }

  document.addEventListener('click', (event) => {
    const toggle = event.target.closest('#pattern-banner [data-pw-toggle]');
    if (toggle) { openId = openId === toggle.dataset.pwToggle ? '' : toggle.dataset.pwToggle; render(); return; }
    const button = event.target.closest('#pattern-banner [data-pw]');
    if (!button || busy) return;
    busy = button.dataset.id; render();
    fetch('/api/patterns/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: button.dataset.id, action: button.dataset.pw }) })
      .catch(() => null)
      .finally(() => { busy = ''; load(caseId); });
  });
  if (typeof onLangChange === 'function') onLangChange(render);
  window.patternBanner = load;
})();
