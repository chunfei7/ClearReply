/* "Follow-up" tab in the workstation's right panel (3 Oct 2026). The full board record for the open case, next to
   the chat: why it is tracked, status, owner, next action, commitments, closing note and the full history, plus
   earlier resolved follow-ups for the same case. Edits use the same /api/followups endpoints as the team board.
   Staff records only: nothing is sent to a customer and no Qwen call is made (translation is on demand). */
(() => {
  if (typeof renderCase !== 'function' || typeof renderContext !== 'function' || (typeof staffPractice !== 'undefined' && staffPractice)) return;
  const T = (en, zh) => (typeof L === 'function' ? L(en, zh) : en);
  const safe = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const reasonOf = (r) => (typeof fuReason === 'function' ? fuReason(r) : String(r ?? ''));
  const histOf = (h) => (typeof fuHistoryText === 'function' ? fuHistoryText(h) : h);
  const STATUS = { needs_review: ['Needs review', '待复核'], in_progress: ['In progress', '处理中'], resolved: ['Resolved', '已解决'] };
  const stLabel = (s) => T(...(STATUS[s] || [s, s]));
  const LEVEL = { high: ['high', '高'], medium: ['medium', '中'], low: ['low', '低'] };
  const when = (iso) => { const d = new Date(iso); return isNaN(d) ? safe(iso) : d.toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  let all = [];

  /* Typing that is not saved yet, kept in memory per case and card so a redraw does not wipe it: changing tab,
     coming back to the window, or another action on the card (5 Oct 2026). A field is forgotten once it is saved. */
  const unsaved = new Map(); // "case id|card id" -> { field: text }
  const FIELDS = '[data-fut-field], [data-fut-new], [data-fut-due], [data-fut-reason], [data-fut-owner]';
  const fieldName = (el) => el.dataset.futField || ['futNew', 'futDue', 'futReason', 'futOwner'].find((k) => k in el.dataset);
  // The case id sits in data-fut-case, not data-case: app.js opens a case on any click inside a [data-case] element.
  const cardKey = (card) => `${card.closest('.fut-wrap')?.dataset.futCase || ''}|${card.dataset.futId || ''}`;
  const forget = (key, fields) => { if (!fields) return void unsaved.delete(key); const kept = unsaved.get(key); if (kept) fields.forEach((f) => delete kept[f]); };
  document.addEventListener('input', (event) => {
    const el = event.target.closest?.(FIELDS);
    const card = el?.closest('.fut-card');
    if (card) unsaved.set(cardKey(card), { ...unsaved.get(cardKey(card)), [fieldName(el)]: el.value });
  });

  /* ---------- Tab button ---------- */
  const tabs = document.querySelector('.context .tabs');
  const btn = document.createElement('button');
  btn.setAttribute('role', 'tab');
  btn.setAttribute('aria-selected', 'false');
  btn.dataset.tab = 'followup';
  btn.innerHTML = `<span class="fut-label"></span> <span id="fut-dot" class="fut-dot" hidden></span>`;
  const paintLabel = () => { btn.querySelector('.fut-label').textContent = T('Follow-up', '跟进'); };
  paintLabel();
  tabs?.append(btn);

  async function fetchAll() {
    try { const r = await fetch('/api/followups', { cache: 'no-store' }); all = r.ok ? (await r.json()).items || [] : []; }
    catch (_) { all = []; }
    return all;
  }
  function paintDot() {
    const dot = document.getElementById('fut-dot');
    if (!dot || !activeCase) return;
    const open = all.find((i) => i.case_id === activeCase.id && i.status !== 'resolved');
    dot.hidden = !open;
    dot.className = `fut-dot ${open ? open.status : ''}`;
    dot.title = open ? stLabel(open.status) : '';
  }

  /* ---------- Content ---------- */
  function aiLine(s) {
    if (!s || (!s.priority && !s.risk)) return '';
    const lv = (x) => T(...(LEVEL[x] || [x, x]));
    return `<p class="fut-ai">${T('AI suggestion when tracked', '加入时的 AI 建议')}: ${s.priority ? `${T('priority', '优先级')} <b>${safe(lv(s.priority))}</b>` : ''}${s.priority && s.risk ? ' · ' : ''}${s.risk ? `${T('risk', '风险')} <b>${safe(lv(s.risk))}</b>` : ''}</p>`;
  }

  function historyList(item) {
    return item.history.slice().reverse().map((h) => `<li><time>${when(h.at)}</time><span>${safe(histOf(h.change))}</span></li>`).join('');
  }

  function openCard(item) {
    const late = (c) => !c.done && c.due_date && c.due_date < today();
    const commits = item.commitments.map((c, i) => `<li class="${c.done ? 'done' : ''}${late(c) ? ' late' : ''}"><label><input type="checkbox" data-fut-done="${i}" ${c.done ? 'checked' : ''}> <span>${safe(c.text)}</span></label><em>${c.due_date ? `${T('due', '截止')} ${safe(c.due_date)}${late(c) ? ` · ${T('overdue', '已逾期')}` : ''}` : T('no due date', '无截止日期')}</em></li>`).join('');
    return `<section class="fut-card ${safe(item.status)}" data-fut-id="${safe(item.id)}">
      <header class="fut-head">
        <span class="fut-status ${safe(item.status)}">${safe(stLabel(item.status))}</span>
        <span class="fut-meta">${T('Tracked', '加入于')} ${when(item.created_utc)}<span class="rv"> · ${T('updated', '更新于')} ${when(item.updated_utc || item.created_utc)}</span></span>
        <span class="fut-space"></span>
        ${typeof LANG !== 'undefined' && LANG === 'en' && typeof fuTranslateDom === 'function' ? `<button type="button" class="fub-tr" data-fut-tr title="Machine translation of the Chinese text in this record · uses the Qwen API">${fuTrOn.get() ? 'Show original' : 'Translate to English'}</button>` : ''}
      </header>
      <div class="fut-block fut-why"><h4 class="rv">${T('Why it is tracked', '跟进原因')}</h4><p class="fut-reason">${safe(reasonOf(item.reason))}</p>${aiLine(item.ai_suggestion)}
        ${item.evidence_ids?.length ? `<p class="fut-evidence rv">${T('Evidence', '证据')}: ${item.evidence_ids.map((e) => `<code>${safe(e)}</code>`).join(' ')}</p>` : ''}</div>
      <div class="fut-steps" role="group" aria-label="${T('Status', '状态')}">
        ${['needs_review', 'in_progress', 'resolved'].map((s) => `<button type="button" data-fut-status="${s}" aria-pressed="${s === item.status}" class="${s}">${safe(stLabel(s))}</button>`).join('')}
      </div>
      <div class="fut-block fut-form">
        <label>${T('Owner', '负责人')}<input data-fut-field="owner" maxlength="100" value="${safe(item.owner)}" placeholder="${T('Unassigned', '未分配')}"></label>
        <label>${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? T('Next action (recorded, not executed)', '下一步（仅记录，未执行）') : T('Next step', '下一步')}<textarea data-fut-field="next_action" rows="2" maxlength="2000" placeholder="${T('e.g. Check replacement policy, then reply with options', '例如：核对换货政策，然后回复客户可选方案')}">${safe(item.next_action)}</textarea></label>
        <div class="fut-row"><button type="button" class="fut-primary" data-fut-save>${T('Save', '保存')}</button><span class="fut-msg" role="status"></span></div>
      </div>
      <details class="fut-block fut-fold" ${commits ? 'open' : ''}><summary>${T('Promises to the customer', '对客户的承诺')} <small>${item.commitments.length}</small></summary>
        ${commits ? `<ul class="fut-commits">${commits}</ul>` : ''}
        <div class="fut-add"><input data-fut-new maxlength="500" placeholder="${T('What was promised', '承诺了什么')}"><input type="date" data-fut-due aria-label="${T('Due date (optional)', '截止日期（可选）')}"><button type="button" data-fut-add>${T('Add', '添加')}</button></div>
        <p class="fut-muted rv">${T('Due dates are only what staff entered.', '截止日期仅来自员工填写。')}</p>
      </details>
      <details class="fut-block fut-fold" ${item.closing_note ? 'open' : ''}><summary>${T('Close this case', '结案')}</summary>
        <textarea data-fut-field="closing_note" rows="2" maxlength="2000" placeholder="${T('What was done and why the case can be closed (required to resolve)', '做了什么、为什么可以结案（结案时必填）')}">${safe(item.closing_note)}</textarea>
        <div class="fut-row"><button type="button" data-fut-resolve>${T('Save note and resolve', '保存说明并结案')}</button></div>
      </details>
      <details class="fut-block fut-fold"><summary>${T('History', '历史记录')} <small>${item.history.length}</small></summary><ol class="fut-history">${historyList(item)}</ol></details>
    </section>`;
  }

  function pastCard(item) {
    return `<details class="fut-past"><summary><span class="fut-status resolved">${safe(stLabel('resolved'))}</span> ${when(item.updated_utc || item.created_utc)} · ${safe(reasonOf(item.reason).slice(0, 60))}</summary>
      ${item.closing_note ? `<p><b>${T('Closing note', '结案说明')}:</b> ${safe(item.closing_note)}</p>` : ''}
      ${item.commitments.length ? `<ul class="fut-commits">${item.commitments.map((c) => `<li class="${c.done ? 'done' : ''}">${c.done ? '☑' : '☐'} ${safe(c.text)}${c.due_date ? ` <em>${safe(c.due_date)}</em>` : ''}</li>`).join('')}</ul>` : ''}
      <ol class="fut-history">${historyList(item)}</ol></details>`;
  }

  function emptyCard() {
    const s = typeof riskSignals === 'function' ? riskSignals(activeCase) : [];
    const suggested = s.length && typeof riskReason === 'function' ? riskReason(s) : '';
    return `<section class="fut-card fut-empty">
      <p class="fut-muted">${T('This case is not on the follow-up board.', '此案例尚未加入跟进看板。')}</p>
      <label>${T('Why should it be followed up?', '为什么需要跟进？')}<textarea data-fut-reason rows="3" maxlength="1000" placeholder="${T('e.g. Customer is waiting for a replacement decision', '例如：客户在等待换货结果')}">${safe(suggested)}</textarea></label>
      <label>${T('Owner (optional)', '负责人（可选）')}<input data-fut-owner maxlength="100"></label>
      <div class="fut-row"><button type="button" class="fut-primary" data-fut-create>${T('Track this case', '加入跟进')}</button><span class="fut-msg" role="status"></span></div>
    </section>`;
  }

  let token = 0;
  async function renderFollowup() {
    const body = document.getElementById('context-body');
    const caseId = activeCase.id;
    const mine = ++token;
    if (!body.querySelector('.fut-wrap')) body.innerHTML = `<div class="fut-wrap"><span class="skeleton w80"></span><span class="skeleton w60"></span></div>`;
    await fetchAll();
    if (mine !== token || activeTab !== 'followup' || activeCase?.id !== caseId) return;
    paintDot();
    const mineItems = all.filter((i) => i.case_id === caseId);
    const open = mineItems.find((i) => i.status !== 'resolved');
    const past = mineItems.filter((i) => i.status === 'resolved').sort((a, b) => String(b.updated_utc).localeCompare(String(a.updated_utc)));
    body.innerHTML = `<div class="fut-wrap" data-fut-case="${safe(caseId)}">
      <p class="fut-note">${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? T('Staff record from the team board · edits here update the board · nothing is sent to the customer.', '团队看板中的员工记录 · 在此修改会同步到看板 · 不会向客户发送任何内容。') : ''} <a href="followups.html">${T('Open board', '打开看板')} →</a></p>
      ${open ? openCard(open) : emptyCard()}
      ${past.length ? `<h4 class="fut-past-title">${T('Earlier follow-ups for this case', '此案例以前的跟进')} (${past.length})</h4>${past.map(pastCard).join('')}` : ''}
    </div>`;
    const card = body.querySelector('.fut-card');
    const kept = card && unsaved.get(cardKey(card));
    if (kept) card.querySelectorAll(FIELDS).forEach((el) => { if (fieldName(el) in kept) el.value = kept[fieldName(el)]; });
    if (fuTrOn.get() && LANG === 'en' && typeof fuTranslateDom === 'function') fuTranslateDom([body.querySelector('.fut-wrap')]).catch(() => {});
  }

  // Take over rendering for this tab only; every other tab is rendered by app.js as before.
  const baseRender = renderContext;
  window.renderContext = renderContext = function () {
    if (activeTab !== 'followup' || !activeCase) { token++; return baseRender.apply(this, arguments); }
    document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === activeTab)));
    renderFollowup();
  };
  window.openFollowupTab = () => { activeTab = 'followup'; renderContext(); document.querySelector('.context')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };

  /* ---------- Actions ---------- */
  async function post(url, payload, card, okText, saved = []) { // saved: fields this request stores (null = the whole card)
    const msg = card.querySelector('.fut-msg');
    const key = cardKey(card);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || (r.status === 409 ? T('Already on the board', '已在看板中') : `HTTP ${r.status}`));
      forget(key, saved);
      window.showToast?.(okText);
      window.refreshFollowupIsland?.();
      document.dispatchEvent(new CustomEvent('ss-followups-changed'));
      await renderFollowup();
      return true;
    } catch (e) { if (msg) { msg.textContent = e.message; msg.classList.add('err'); } else window.showToast?.(e.message); return false; }
  }
  const field = (card, name) => card.querySelector(`[data-fut-field="${name}"]`)?.value ?? '';

  document.addEventListener('click', (event) => {
    const card = event.target.closest('.fut-card');
    if (!card) return;
    const id = card.dataset.futId;
    const sent = T(' · nothing sent', ' · 未发送任何内容');
    if (event.target.closest('[data-fut-tr]')) { fuTrOn.set(!fuTrOn.get()); renderFollowup(); document.dispatchEvent(new CustomEvent('ss-followups-changed')); return; }
    if (event.target.closest('[data-fut-save]')) return void post('/api/followups/update', { id, owner: field(card, 'owner'), next_action: field(card, 'next_action') }, card, T('Saved', '已保存') + sent, ['owner', 'next_action']);
    const st = event.target.closest('[data-fut-status]');
    if (st) {
      const status = st.dataset.futStatus;
      if (st.getAttribute('aria-pressed') === 'true') return;
      if (status === 'resolved') { card.querySelector('[data-fut-field="closing_note"]')?.focus(); const m = card.querySelector('.fut-msg'); if (m) m.textContent = T('Write a closing note below, then “Save note and resolve”.', '请在下方填写结案说明，然后点击“保存说明并结案”。'); return; }
      return void post('/api/followups/update', { id, status }, card, T(`Moved to ${stLabel(status)}`, `已移到${stLabel(status)}`) + sent);
    }
    if (event.target.closest('[data-fut-add]')) {
      const text = card.querySelector('[data-fut-new]').value.trim();
      if (!text) { card.querySelector('[data-fut-new]').focus(); return; }
      return void post('/api/followups/update', { id, add_commitment: { text, due_date: card.querySelector('[data-fut-due]').value } }, card, T('Commitment added', '已添加承诺') + sent, ['futNew', 'futDue']);
    }
    if (event.target.closest('[data-fut-resolve]')) {
      const note = field(card, 'closing_note').trim();
      if (!note) { card.querySelector('[data-fut-field="closing_note"]').focus(); window.showToast?.(T('Add a closing note first', '请先填写结案说明')); return; }
      return void post('/api/followups/update', { id, closing_note: note, status: 'resolved' }, card, T('Resolved', '已结案') + sent, null);
    }
    if (event.target.closest('[data-fut-create]')) {
      const reason = card.querySelector('[data-fut-reason]').value.trim();
      if (!reason) { card.querySelector('[data-fut-reason]').focus(); return; }
      const caseId = activeCase.id;
      post('/api/followups/create', { case_id: caseId, reason, owner: card.querySelector('[data-fut-owner]').value.trim() }, card, T(`${caseId} added to the board · opening the board…`, `${caseId} 已加入看板 · 正在打开看板…`), null)
        .then((ok) => { if (ok) setTimeout(() => { location.href = `followups.html?focus=${encodeURIComponent(caseId)}`; }, 700); });
    }
  });
  document.addEventListener('change', (event) => {
    const box = event.target.closest('[data-fut-done]');
    const card = event.target.closest('.fut-card');
    if (!box || !card) return;
    post('/api/followups/update', { id: card.dataset.futId, commitment_done: { index: Number(box.dataset.futDone), done: box.checked } }, card, (box.checked ? T('Commitment done', '承诺已完成') : T('Commitment reopened', '承诺已重新打开')) + T(' · nothing sent', ' · 未发送任何内容'));
  });

  // Keep the tab dot current when the case changes or the board changes elsewhere.
  const header = document.getElementById('case-header');
  if (header) new MutationObserver(() => { fetchAll().then(paintDot); }).observe(header, { childList: true });
  document.addEventListener('ss-followups-changed', () => { if (activeTab !== 'followup') fetchAll().then(paintDot); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (activeTab === 'followup' && activeCase) renderFollowup(); else fetchAll().then(paintDot); } });
  if (typeof onLangChange === 'function') onLangChange(() => { paintLabel(); if (activeTab === 'followup' && activeCase) renderFollowup(); });
  fetchAll().then(paintDot);
  // Opened from the team board or its to-do list: start on this tab.
  if (['board', 'todo'].includes(new URLSearchParams(location.search).get('from'))) setTimeout(() => { if (activeCase) window.openFollowupTab(); }, 300);
})();
