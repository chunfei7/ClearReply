/* Sample shop policy for staff (4 Oct 2026). Under the draft reply, shows the policy lines the backend finds for the
   open case (GET /api/policy-lines). The lines are a general industry reference and are never sent to Qwen.
   Read-only: the panel adds nothing to the draft. What staff type themselves is covered by the reply safety check
   (creative.js). Interface only: no Qwen calls, nothing sent, no records changed. */
(() => {
  if (typeof MutationObserver === 'undefined') return;
  const T = (en, zh) => (typeof L === 'function' ? L(en, zh) : en);
  const safe = (text) => (typeof esc === 'function' ? esc(text)
    : String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));
  const cache = new Map(); // case id -> the address's answer, asked once per case

  function policyFor(caseId) {
    if (!cache.has(caseId)) {
      cache.set(caseId, fetch(`/api/policy-lines?case_id=${encodeURIComponent(caseId)}`)
        .then((r) => (r.ok ? r.json() : null)).catch(() => null));
    }
    return cache.get(caseId);
  }

  /* ---------- Panel under the draft ---------- */
  function paint(panel, data) {
    const row = (line) => `<div class="policy-line">
        <div class="policy-line-head"><strong>${safe(line.id)} · ${safe(line.title)}</strong>
          <span class="policy-tag ${line.tell_customer ? 'tell' : ''}">${line.tell_customer ? T('May be told', '可告知客户') : T('Staff only', '仅供客服')}</span></div>
        <p>${safe(line.text)}</p>
        ${line.staff_note ? `<p class="ai-muted">${T('Staff note:', '内部备注：')} ${safe(line.staff_note)}</p>` : ''}
      </div>`;
    panel.innerHTML = `<div class="policy-head"><h4>${T('Shop policy (sample)', '店铺政策（示例）')}</h4>
        <span class="policy-tag not-seen" title="${T('These lines are shown to staff only. The AI analysis never receives them.', '这些条目只给客服看，AI 分析不会收到。')}">${T('Not seen by AI', 'AI 未查看')}</span></div>
      <p class="ai-muted">${safe(data.label)}</p>${data.lines.map(row).join('')}`;
  }

  function mount() {
    const draft = document.getElementById('ai-draft-reply');
    const caseId = typeof activeCase !== 'undefined' && activeCase ? activeCase.id : null;
    const host = draft?.closest('section');
    if (!host || !caseId || host.dataset.policyCase === caseId) return;
    host.dataset.policyCase = caseId;
    policyFor(caseId).then((data) => {
      if (!document.body.contains(host) || host.dataset.policyCase !== caseId || !data?.lines?.length) return;
      const panel = document.createElement('section');
      panel.className = 'ai-section policy-panel';
      host.insertAdjacentElement('afterend', panel);
      panel.repaint = () => paint(panel, data);
      panel.repaint();
    });
  }

  /* Re-apply after the app re-renders. */
  let queued = false;
  const refresh = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; mount(); });
  };
  new MutationObserver(refresh).observe(document.body, { childList: true, subtree: true });
  if (typeof onLangChange === 'function') onLangChange(() => document.querySelectorAll('.policy-panel').forEach((panel) => panel.repaint?.()));
  refresh();
})();
