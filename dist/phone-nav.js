/* Phone layout of the workstation (20 Nov 2026).

   On a phone the three columns (chat list, chat, AI panel) do not fit side by side, and stacking them made one very
   long page. Here one of them is shown at a time, with a bar at the bottom to switch: Chats · Chat · AI assistant.
   Interface only. On screens wider than 760 px the bar is hidden and nothing changes. */
(function () {
  'use strict';
  const ws = document.querySelector('.workspace');
  if (!ws) return;
  const zh = () => (document.documentElement.lang || '').toLowerCase().startsWith('zh') || (typeof LANG !== 'undefined' && LANG === 'zh');
  const TABS = [['inbox', 'Chats', '会话'], ['chat', 'Chat', '对话'], ['ai', 'AI assistant', 'AI 助手']];
  const nav = document.createElement('nav');
  nav.className = 'ph-nav'; nav.setAttribute('aria-label', 'Sections');
  nav.innerHTML = TABS.map(([k, en, cn]) => `<button type="button" data-ph="${k}" data-zh="${cn}">${en}</button>`).join('');
  document.body.appendChild(nav);
  const label = () => nav.querySelectorAll('button').forEach((b, i) => { b.textContent = zh() ? TABS[i][2] : TABS[i][1]; });
  function show(k) {
    document.body.dataset.ph = k;
    nav.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ph === k)));
  }
  nav.addEventListener('click', (e) => { const b = e.target.closest('[data-ph]'); if (b) show(b.dataset.ph); });
  // picking a chat opens it; asking for the analysis opens the AI panel
  document.addEventListener('click', (e) => {
    if (e.target.closest('.case-button')) show('chat');
    else if (e.target.closest('.conversation .analyse-button')) show('ai');
    else if (e.target.closest('.lang-switch, [data-lang]')) setTimeout(label, 50);
  });
  label(); setTimeout(label, 400);
  show(new URLSearchParams(location.search).has('case') ? 'chat' : 'inbox');
})();
