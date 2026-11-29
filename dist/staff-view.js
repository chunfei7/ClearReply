/* Staff view of the AI result (20 Nov 2026).

   A staff member with hundreds of chats needs three things, in this order: what is wrong, the reply to send, and
   what to check before sending. Everything else is one click away. Details meant for reviewers (record codes,
   limits, demo tags, timings, how the AI team worked) are shown only with the "Reviewer details" switch, which is
   the site's existing developer view.

   Nothing is re-rendered here: the parts other scripts drew are regrouped where they stand, inside their own
   sections, so every button keeps working. Interface only: the analysis and its text are not changed; in staff
   view, record codes inside the AI's sentences are hidden and the original sentence stays in the tooltip. */
(function () {
  'use strict';
  const reviewer = typeof DEV_VIEW !== 'undefined' && DEV_VIEW;
  const T = (en, zh) => (typeof L === 'function' ? L(en, zh) : en);

  function addSwitch() {
    const bar = document.querySelector('.top-controls');
    if (!bar || bar.querySelector('.sv-switch')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sv-switch';
    button.setAttribute('aria-pressed', String(reviewer));
    const paint = () => {
      button.textContent = T('Reviewer details', '审核详情');
      button.title = reviewer
        ? T('On: record codes, data notes and technical details are shown. Click for the staff view.', '已开启：显示记录编号、数据说明和技术细节。点击切换为客服视图。')
        : T('Off: staff view. Click to show record codes, data notes and technical details.', '已关闭：客服视图。点击显示记录编号、数据说明和技术细节。');
    };
    paint();
    if (typeof onLangChange === 'function') onLangChange(paint);
    button.addEventListener('click', () => {
      try { localStorage.setItem('ss-dev-view', reviewer ? '0' : '1'); } catch (_) { /* storage unavailable */ }
      const url = new URL(location.href);
      url.searchParams.delete('dev');
      location.replace(url);
    });
    bar.insertBefore(button, bar.querySelector('.lang-switch'));
  }
  addSwitch();
  if (typeof staffPractice !== 'undefined' && staffPractice) document.documentElement.classList.add('sv-practice');
  if (reviewer) return;

  /* Record codes inside the AI's own sentences: (证据ID: 8052….PNM), DEMO-TRK-…, KB-POL-03. */
  const CODE = /（\s*证据\s*ID[:：]?\s*[\w.\-]+\s*）|证据\s*ID[:：]?\s*[\w.\-]+\s*的?|[（(]\s*(?:DEMO|KB)-[A-Z]+-[\w\-]+\s*[）)]|(?:DEMO|KB)-[A-Z]+-[\w\-]+/g;
  function tidy(root, selector) {
    root.querySelectorAll(selector).forEach((el) => {
      if (el.dataset.svRaw !== undefined || el.children.length) return;
      const raw = el.textContent;
      const clean = raw.replace(CODE, '').replace(/\s{2,}/g, ' ');
      el.dataset.svRaw = '1';
      if (clean !== raw) { el.textContent = clean; el.title = raw; }
    });
  }

  function group(tag, cls, heading, nodes) {
    nodes = nodes.filter(Boolean);
    if (!nodes.length) return null;
    const box = document.createElement(tag);
    box.className = cls;
    if (heading) box.insertAdjacentHTML('afterbegin', heading);
    nodes[0].parentNode.insertBefore(box, nodes[0]);
    nodes.forEach((n) => box.appendChild(n));
    return box;
  }
  const row = (cls, title, nodes) => group('details', 'sv-row ' + cls, `<summary>${title}</summary>`, nodes);

  function groupChecked(section) {
    const kids = [...section.children];
    kids.filter((k) => /^H[45]$/.test(k.tagName)).forEach((k) => k.classList.add('sv-gone'));
    const todo = kids.find((k) => k.matches('ul.cfy-todo'));
    const list = kids.find((k) => k.matches('ul.cfy-list'));
    const actions = kids.filter((k) => k.matches('.cfy-action'));
    const follows = kids.filter((k) => k.matches('.cfy-follow'));
    if (todo) group('div', 'sv-before', `<h4>${T('Before you send', '发送前请确认')}</h4>`, [todo]);
    if (list) row('sv-checked', T(`Records checked · ${list.children.length}`, `已核查的记录 · ${list.children.length}`), [list]);
    if (actions.length) row('sv-ticket', T(`Prepared for you · ${actions.length}`, `已为您准备 · ${actions.length}`), actions);
    if (follows.length) row('sv-follow', T(`After this is resolved · ${follows.length}`, `问题解决之后 · ${follows.length}`), follows);
  }

  function groupSummary(section) {
    const kids = [...section.children];
    const issue = kids.find((k) => k.tagName === 'P' && !k.classList.contains('ai-muted'));
    if (issue) issue.classList.add('sv-issue');
    kids.filter((k) => k.tagName === 'H4' || k.matches('p.ai-muted, .jump-to-reply')).forEach((k) => k.classList.add('sv-gone'));
    row('sv-steps', T('Suggested next steps', '建议的下一步'), kids.filter((k) => k.tagName === 'H5' || k.matches('ul, ol')));
    group('div', 'sv-track', '', kids.filter((k) => k.matches('.track-followup, .track-status')));
  }

  function groupReview(review) {
    const kids = [...review.children];
    const keep = (k) => k.matches('.review-status, .review-buttons, .review-feedback, .review-metrics');
    group('details', 'sv-more', `<summary>${T('More: original suggestion, notes, reset', '更多：原始建议、备注、重置')}</summary>`, kids.filter((k) => !keep(k)));
  }

  function arrange(root) {
    root.classList.add('sv');
    const checked = root.querySelector(':scope > .checked-for-you');
    if (checked && !checked.querySelector(':scope > .sv-before, :scope > .sv-row')) groupChecked(checked);
    const summary = root.querySelector(':scope > .attention-summary');
    if (summary && !summary.querySelector(':scope > .sv-row, :scope > .sv-track')) groupSummary(summary);
    const draft = root.querySelector('#ai-draft-reply');
    const reply = draft && draft.closest('section');
    if (reply) {
      reply.classList.add('sv-reply');
      const review = reply.querySelector('.human-review');
      if (review && !review.querySelector(':scope > .sv-more')) groupReview(review);
    }
    if (!root.querySelector(':scope > .sv-quiet')) {
      root.insertAdjacentHTML('beforeend', `<p class="sv-quiet">${T('AI suggestion · check it before you send · nothing is sent automatically', 'AI 建议 · 发送前请核对 · 不会自动发送')}</p>`);
    }
    tidy(root, '.cfy-todo li, .sv-steps li');
  }

  let queued = false;
  const host = document.querySelector('.context') || document.body;
  const watcher = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      watcher.disconnect();
      try { document.querySelectorAll('.context-body .ai-result').forEach(arrange); } finally { watcher.observe(host, { childList: true, subtree: true }); }
    });
  });
  watcher.observe(host, { childList: true, subtree: true });
  document.querySelectorAll('.context-body .ai-result').forEach(arrange);
})();
