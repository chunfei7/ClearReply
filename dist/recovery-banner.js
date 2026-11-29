/* Workstation banner: how this chat ended (scripts/recovery_check.py).
   A ticket can be closed while the customer is still unhappy or is holding the shop to a promise. One line: the
   ending, the customer's last words, and one button that puts the chat on the follow-up board with a prepared note.
   Clicking the line shows how the chat started and the note. Rule-based, no model call; it reads wording only.
   Nothing is sent to the customer.
   Specialist-team mode only, so the standard workstation stays exactly as the demo video shows it. */
(function () {
  'use strict';
  const enabled = typeof workflowId !== 'undefined' && workflowId === 'multi-agent-v2';
  let caseId = '';
  let flag = null;
  let tracked = false;
  let busy = false;
  let open = false;
  let error = '';
  const safe = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

  function host() {
    let el = document.getElementById('recovery-banner');
    if (!el) {
      const after = document.getElementById('pattern-banner') || document.querySelector('.history-note');
      if (!after) return null;
      el = document.createElement('div');
      el.id = 'recovery-banner';
      after.parentNode.insertBefore(el, after.nextSibling);
    }
    return el;
  }

  function render() {
    const el = host();
    if (!el) return;
    if (!flag) { el.innerHTML = ''; return; }
    const action = tracked
      ? `<a class="pw-state ok" href="followups.html">${L('On the follow-up board', '已在跟进看板')}</a>`
      : `<button type="button" class="pw-btn primary" data-rc-add ${busy ? 'disabled' : ''}>${busy ? L('Adding…', '正在添加…') : L('Add to follow-up board', '加入跟进看板')}</button>`;
    const body = !open ? '' : `<div class="pw-body">
        <p class="pw-label">${L('How it started', '开始时')}</p><blockquote>${safe(flag.first_words)}</blockquote>
        <p class="pw-first"><b>${L('Follow-up note', '跟进备注')}</b> ${safe(L(flag.next_en, flag.next_zh))}</p>
        <p class="pw-quiet">${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? L('Read from the customer\'s last words by fixed rules, no AI call · rules cannot hear tone, so check before acting · nothing is sent to the customer', '由固定规则根据顾客最后的原话判断，未调用 AI · 规则无法识别语气，请先确认 · 不会向顾客发送任何消息') : L('Check before acting · nothing is sent to the customer', '请先确认再处理 · 不会向顾客发送任何消息')}</p></div>`;
    el.innerHTML = `<section class="pw-banner rc-banner ${safe(flag.ended)}${tracked ? ' decided' : ''}${open ? ' open' : ''}"><div class="pw-line">
        <button type="button" class="pw-toggle" data-rc-toggle aria-expanded="${open}"><b>${L('Ended', '结束时')}: ${safe(L(flag.name_en, flag.name_zh))}</b><span class="rc-quote">“${safe(flag.last_words)}”</span></button>
        ${flag.closed_on_paper ? `<em class="pw-tag warn">${L('ticket closed', '工单已完结')}</em>` : ''}${action}</div>
      ${error ? `<p class="pw-error">${safe(error)}</p>` : ''}${body}</section>`;
  }

  function load(id) {
    if (id !== caseId) open = false;
    caseId = id; error = '';
    if (!enabled) return;
    Promise.all([
      fetch('/api/recovery/case?case_id=' + encodeURIComponent(id), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { flag: null })),
      fetch('/api/followups', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { items: [] })),
    ]).then(([a, b]) => {
      if (caseId !== id) return;
      flag = a.flag;
      tracked = (b.items || []).some((i) => i.case_id === id && i.status !== 'resolved');
      render();
    }).catch(() => { if (caseId === id) { flag = null; render(); } });
  }

  document.addEventListener('click', (event) => {
    if (event.target.closest('#recovery-banner [data-rc-toggle]')) { open = !open; render(); return; }
    if (!event.target.closest('#recovery-banner [data-rc-add]') || busy || !flag) return;
    busy = true; error = ''; render();
    const body = { case_id: flag.case_id, reason: L(flag.reason_en, flag.reason_zh), next_action: L(flag.next_en, flag.next_zh), evidence_ids: [flag.last_message_id] };
    fetch('/api/followups/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then((r) => { if (r.ok || r.status === 409) { tracked = true; return null; } return r.json().then((d) => { error = `${L('Not added', '未添加')}: ${d.error || r.status}`; }); })
      .catch((e) => { error = `${L('Not added', '未添加')}: ${e.message}`; })
      .finally(() => { busy = false; render(); if (window.inboxTracked && tracked) window.inboxTracked.add(flag.case_id); });
  });
  if (typeof onLangChange === 'function') onLangChange(render);
  window.recoveryBanner = load;
})();
