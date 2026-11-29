/* Small interface helpers (2 Oct 2026): confirmation toasts, keyboard case switching and analysis progress.
   Interface only: nothing here calls Qwen, sends a reply or changes a record. */
(() => {
  /* Toast: brief confirmation in the corner, e.g. after copying or approving a reply. */
  let toastTimer = null;
  window.showToast = (message) => {
    let el = document.getElementById('ui-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ui-toast';
      el.className = 'ui-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  };

  /* Keyboard: J / K (or ↓ / ↑ while the case list has focus) open the next / previous case in the filtered list. */
  const editable = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || editable(document.activeElement)) return;
    if (document.querySelector('dialog[open]')) return;
    const inList = document.activeElement && document.activeElement.closest && document.activeElement.closest('#case-list');
    const key = event.key.toLowerCase();
    const step = key === 'j' || (inList && event.key === 'ArrowDown') ? 1 : key === 'k' || (inList && event.key === 'ArrowUp') ? -1 : 0;
    if (!step) return;
    const buttons = [...document.querySelectorAll('#case-list .case-button')];
    if (!buttons.length) return;
    event.preventDefault();
    const current = buttons.findIndex((b) => b.classList.contains('active'));
    const next = buttons[Math.min(Math.max(current + step, 0), buttons.length - 1)];
    if (!next || next === buttons[current]) return;
    next.click();
    const fresh = document.querySelector(`#case-list .case-button[data-case="${next.dataset.case}"]`);
    if (fresh) { fresh.scrollIntoView({ block: 'nearest' }); if (inList) fresh.focus({ preventScroll: true }); }
  });

  /* Analysis progress: the website runs one Qwen call (the review call has been off since 4 Oct 2026), then rule
     checks in code. 97 saved one-call runs took 9–33 s, median 17 s, plus one at 60 s (5 Oct 2026). The timer is real.
     If the review call is switched back on (WEBSITE_REVIEW in scripts/backend.py), add its step back here. */
  // This file also runs on pages without app.js (Team board), where multiAgentMode does not exist.
  const MULTI_MODE = typeof multiAgentMode !== 'undefined' && multiAgentMode;
  const TEAM_MODE = typeof workflowId !== 'undefined' && workflowId === 'multi-agent-v2';
  /* Specialist team: stage times are estimates from typical runs (39–57 s on 5 development cases); the timer is real. */
  const STEPS = TEAM_MODE ? [
    { at: 0, en: 'Preparing the evidence available at the analysis point', zh: '整理分析时间点前可用的证据' },
    { at: 2, en: 'Orchestrator chooses the specialists this case needs', zh: '协调智能体选择本案例需要的专员' },
    { at: 8, en: 'Specialists check refund, logistics, member and product records in parallel', zh: '专员并行查询退款、物流、会员和商品记录' },
    (typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? { at: 30, en: 'Combining the findings, then rule checks in code', zh: '汇总专员结论，随后由代码做规则检查' } : { at: 30, en: 'Combining the findings and checking the reply', zh: '汇总专员结论并检查回复' },
  ] : [
    { at: 0, en: 'Preparing the evidence available at the analysis point', zh: '整理分析时间点前可用的证据' },
    { at: 2, en: MULTI_MODE ? 'Orchestrator → selected specialist → rule checks · up to two model calls (waiting for server result)' : 'Qwen analyses the case · 1 call, then rule checks in code', zh: MULTI_MODE ? '调度智能体 → 专项智能体 → 规则检查 · 最多两次模型调用（等待服务器结果）' : 'Qwen 分析案例 · 1 次调用，随后由代码做规则检查' },
  ];
  function paintProgress() {
    document.querySelectorAll('.ai-progress[data-started]').forEach((box) => {
      const seconds = Math.max(0, (Date.now() - Number(box.dataset.started)) / 1000);
      let current = 0;
      STEPS.forEach((s, i) => { if (seconds >= s.at) current = i; });
      // Specialist team: use the real stage reported by the backend when it is available (checked-panel.js).
      const real = TEAM_MODE ? { routing: 1, specialists: 2, combining: 3 }[window.clearReplyLiveStage] : undefined;
      if (real !== undefined) current = real;
      const L2 = (en, zh) => (typeof L === 'function' ? L(en, zh) : en);
      box.innerHTML = `<ol class="ai-steps">${STEPS.map((s, i) => `<li class="${i < current ? 'done' : i === current ? 'now' : ''}">${L2(s.en, s.zh)}</li>`).join('')}</ol>
        <p class="ai-elapsed">${L2('Elapsed', '已用时')} ${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')} · ${(TEAM_MODE ? L2('usually about 40–60 seconds · risk alerts above are already live', '通常约 40–60 秒 · 上方的风险预警已即时显示') : MULTI_MODE ? L2('Routing and specialist analysis; duration varies', '正在进行路由和专项分析，耗时可能不同') : L2('usually about 10–30 seconds', '通常约 10–30 秒'))}</p>`;
    });
  }
  setInterval(paintProgress, 1000);
  new MutationObserver(() => { if (document.querySelector('.ai-progress[data-started]:empty')) paintProgress(); })
    .observe(document.body, { childList: true, subtree: true });
})();

/* Close the More and Translate menus when clicking elsewhere. */
document.addEventListener("click", (event) => {
  document.querySelectorAll("details.nav-more[open], details.translate-menu[open]").forEach((d) => { if (!d.contains(event.target)) d.open = false; });
});
