/* Right-hand plugin (4 Oct 2026). Following the organiser's example workstation (千牛), the right-hand area is the
   assistant plugin: decision support and quick tools without interrupting the chat. Everything that used to sit above
   the chat (rule-based warnings, the customer profile line, other chats with the same nickname) now lives here.
   - A summary strip at the top of the plugin: warnings and the AI snapshot (emotion / risk / priority) at a glance.
   - Tabs: AI Assist · Customer (warnings, profile, other chats) · Follow-up · Records (records / timeline / files).
   Interface only: no Qwen calls, nothing sent, no records changed. */
(() => {
  if (typeof renderCase !== 'function' || typeof renderContext !== 'function') return;
  const T = (en, zh) => (typeof L === 'function' ? L(en, zh) : en);
  const REC = [['records', 'Records', '记录'], ['timeline', 'Timeline', '时间线'], ['files', 'Files', '文件']];
  const tabs = document.querySelector('.context .tabs');
  const recBtn = tabs?.querySelector('[data-tab="records"]');
  const fuBtn = tabs?.querySelector('[data-tab="followup"]');
  if (tabs && fuBtn && recBtn) tabs.insertBefore(fuBtn, recBtn); // AI Assist · Customer · Follow-up · Records

  /* ---------- Summary strip ---------- */
  function strip() {
    const box = document.getElementById('plugin-strip');
    if (!box || !activeCase) return;
    const signals = typeof riskSignals === 'function' ? riskSignals(activeCase) : [];
    const ai = typeof aiByCase !== 'undefined' ? aiByCase.get(activeCase.id) : null;
    const snap = ai?.status === 'success' && typeof aiSnapshot === 'function' ? aiSnapshot(ai.data?.analysis || {}) : '';
    const aiPart = snap || `<span class="ps-muted">${ai?.status === 'success' ? T('AI analysis ready', 'AI 分析已就绪') : ai?.status === 'loading' ? T('AI analysing…', 'AI 分析中…') : T('AI not run yet', '尚未进行 AI 分析')}</span>`;
    box.innerHTML = `<button type="button" class="ps-warn" data-open-customer title="${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? T('Rule-based warnings from the records · open the Customer tab', '基于记录的规则预警 · 打开“客户与风险”') : T('Warnings from the records · open the Customer tab', '来自记录的预警 · 打开“客户与风险”')}">${signals.length ? riskBadges(activeCase) : `<span class="ps-ok">✓ ${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? T('No rule-based warnings', '无规则预警') : T('No warnings', '暂无预警')}</span>`}</button><div class="ps-ai">${aiPart}</div>`;
    teamLine(ai);
    const count = document.getElementById('cust-warn-count');
    if (count) { count.hidden = !signals.length; count.textContent = signals.length; }
  }

  /* ---------- Who analysed it: one line beside the heading; a click lists them (the chip box stays as it is) ---------- */
  let teamOpen = false, teamCase = '';
  const teamSafe = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  function teamLine(ai) {
    const head = document.querySelector('.context-heading');
    if (!head) return;
    let el = document.getElementById('ps-team');
    let box = document.getElementById('ps-team-list');
    const w = ai?.status === 'success' ? ai.data?.workflow : null;
    const seen = new Set(), list = [];
    for (const m of (w?.specialists || [])) if (m && m.id && !seen.has(m.id)) { seen.add(m.id); list.push(m); }
    const caseId = activeCase ? activeCase.id : '';
    if (caseId !== teamCase) { teamOpen = false; teamCase = caseId; }              // another chat: the list starts closed
    if (!list.length) { if (el) el.remove(); if (box) box.remove(); teamOpen = false; return; }
    if (!el) {
      el = document.createElement('button'); el.type = 'button'; el.id = 'ps-team'; el.className = 'ps-team'; el.dataset.teamToggle = '';
      el.setAttribute('aria-controls', 'ps-team-list');
      head.insertBefore(el, head.querySelector('.source-badge'));
    }
    if (!box) {
      box = document.createElement('div'); box.id = 'ps-team-list'; box.className = 'ps-team-list'; box.setAttribute('role', 'group');
      head.appendChild(box);
    }
    const n = list.length;
    el.title = T('Show which AI specialists analysed this chat', '查看分析这个会话的 AI 专员');
    el.innerHTML = T(`<span class="ps-pre">Analysed by</span><b>${n} AI specialist${n === 1 ? '' : 's'}</b><span class="ps-chev" aria-hidden="true">›</span>`,
      `<span class="ps-pre">由</span><b>${n} 位 AI 专员</b>分析<span class="ps-chev" aria-hidden="true">›</span>`);
    box.setAttribute('aria-label', T('AI specialists on this chat', '分析这个会话的 AI 专员'));
    box.innerHTML = list.map((m) => `<p><b>${teamSafe(T(m.name || m.id, m.name_zh || m.name || m.id))}</b>${m.issue_type ? ` · ${teamSafe(m.issue_type)}` : ''}</p>`).join('');
    setTeamOpen(teamOpen);
  }
  function setTeamOpen(open) {
    teamOpen = !!open;
    const el = document.getElementById('ps-team'), box = document.getElementById('ps-team-list');
    if (el) el.setAttribute('aria-expanded', String(teamOpen));
    if (box) box.hidden = !teamOpen;
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && teamOpen) { setTeamOpen(false); document.getElementById('ps-team')?.focus(); }
  });

  /* ---------- Customer tab ---------- */
  function customerTab() {
    const body = document.getElementById('context-body');
    const warn = typeof riskAlertHtml === 'function' ? riskAlertHtml(activeCase) : '';
    body.innerHTML = `<div class="cust-tab">
      <section class="cust-sec"><h4>${T('Warnings', '风险预警')}</h4>${warn || `<p class="cust-empty">✓ ${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? T('No rule-based warnings for this case.', '此案例没有规则预警。') : T('No warnings for this case.', '此案例暂无预警。')}</p>`}</section>
      <section class="cust-sec"><h4>${T('This customer', '客户画像')}</h4><div id="cust-profile-slot"></div></section>
      <section class="cust-sec"><h4>${T('Other chats with this nickname', '同一昵称的其他会话')}</h4><div id="cust-history-slot"></div></section>
    </div>`;
    window.paintCustomerProfile?.();
    window.paintCustomerHistory?.();
    body.scrollTop = 0;
  }

  /* ---------- Records · Timeline · Files under one tab ---------- */
  function subnav() {
    const body = document.getElementById('context-body');
    if (!body || body.querySelector('.rec-subnav')) return;
    const files = activeCase?.attachments?.length || 0;
    const nav = document.createElement('div');
    nav.className = 'rec-subnav';
    nav.setAttribute('role', 'tablist');
    nav.innerHTML = REC.map(([k, en, zh]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${activeTab === k}">${T(en, zh)}${k === 'files' && files ? ` (${files})` : ''}</button>`).join('');
    body.prepend(nav);
    recBtn?.setAttribute('aria-selected', 'true');
  }

  const base = renderContext;
  window.renderContext = renderContext = function () {
    strip();
    if (activeTab === 'customer' && activeCase) {
      document.querySelectorAll('.context .tabs [data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === 'customer')));
      customerTab();
      return;
    }
    const out = base.apply(this, arguments);
    if (REC.some(([k]) => k === activeTab)) subnav();
    return out;
  };
  window.openCustomerTab = () => { activeTab = 'customer'; renderContext(); };

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-open-customer]')) window.openCustomerTab();
    if (event.target.closest('[data-team-toggle]')) setTeamOpen(!teamOpen);
    else if (teamOpen && !event.target.closest('#ps-team-list')) setTeamOpen(false);   // a click anywhere else closes the list
  });
  if (typeof onLangChange === 'function') onLangChange(() => { if (activeCase) renderContext(); });
})();
