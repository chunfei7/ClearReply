/* Conversation list status tabs (4 Oct 2026), following the 千牛 customer list: All · Risk · Following · Dev.
   Risk = at least one rule-based warning; Following = an open item on the follow-up board; Dev = the 12 development
   cases. Search and category still apply inside each tab. Interface only. */
(() => {
  if (typeof renderList !== 'function') return;
  const DEV = typeof developmentCases !== 'undefined' ? developmentCases : new Set();
  let tab = (() => { try { return sessionStorage.getItem('ss-inbox-tab') || 'all'; } catch (_) { return 'all'; } })();
  if (typeof staffPractice !== 'undefined' && staffPractice && tab === 'dev') tab = 'all'; // the Dev tab is hidden in Live AI practice
  window.inboxTracked = new Set();

  const tests = {
    all: () => true,
    risk: (c) => typeof riskSignals === 'function' && riskSignals(c).length > 0,
    follow: (c) => window.inboxTracked.has(c.id),
    dev: (c) => DEV.has(c.id),
  };
  window.inboxFilter = (c) => (tests[tab] || tests.all)(c);

  function counts() {
    if (typeof dataset === 'undefined' || !dataset) return;
    for (const key of Object.keys(tests)) {
      const el = document.getElementById(`it-${key}`);
      if (el) el.textContent = dataset.cases.filter(tests[key]).length;
    }
    document.querySelectorAll('[data-inbox-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.inboxTab === tab)));
  }

  async function loadTracked() {
    try {
      const r = await fetch('/api/followups', { cache: 'no-store' });
      const d = r.ok ? await r.json() : null;
      window.inboxTracked = new Set((d?.items || []).filter((i) => i.status !== 'resolved').map((i) => i.case_id));
    } catch (_) { /* board unavailable: the Following tab stays empty */ }
    counts();
    if (typeof dataset !== 'undefined' && dataset) renderList();
  }

  document.addEventListener('click', (event) => {
    const b = event.target.closest('[data-inbox-tab]');
    if (!b) return;
    tab = b.dataset.inboxTab;
    try { sessionStorage.setItem('ss-inbox-tab', tab); } catch (_) {}
    counts();
    renderList();
  });
  document.addEventListener('ss-followups-changed', loadTracked);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadTracked(); });
  // Fill the counts once the dataset has loaded (app.js renders the list when it arrives).
  const list = document.getElementById('case-list');
  if (list) new MutationObserver(() => counts()).observe(list, { childList: true });
  loadTracked();
})();
