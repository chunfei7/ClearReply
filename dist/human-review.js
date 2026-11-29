/* Human workspace only: never sent to the model or treated as an executed action. */

/* Uses the page language when i18n.js is loaded; English otherwise. */
const tr = (en, zh) => (typeof L === "function" ? L(en, zh) : en);
const reviewLocale = () => (typeof locale === "function" ? locale() : "en-AU");

/* Character-level edit distance (insert/delete/replace), used only for the local trial measure. */
function editDistance(a, b) {
  a = Array.from(a); b = Array.from(b);
  let prev = Array.from({length: b.length + 1}, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

function formatDuration(ms) {
  if (!(ms >= 0)) return null;
  const total = Math.round(ms / 1000), m = Math.floor(total / 60), s = total % 60;
  return m ? `${m} ${tr('min', '分')} ${String(s).padStart(2, '0')} ${tr('s', '秒')}` : `${s} ${tr('s', '秒')}`;
}

function mountHumanReview(caseId, result, options = {}) {
  const draft = document.getElementById('ai-draft-reply');
  if (!draft) return;
  const original = result.analysis?.draft_reply || '';
  const key = 'service-studio-review-v1:' + JSON.stringify([caseId, result.run_id || result]);
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (_) {}
  let approved = saved.approved || null;
  draft.value = typeof saved.draft === 'string' ? saved.draft : original;
  draft.dataset.humanDraft = 'true';
  draft.setAttribute('aria-label', tr('Reply draft', '回复草稿'));
  const section = draft.closest('section');
  section.dataset.humanReview = 'true';
  const controls = document.createElement('div');
  controls.className = 'human-review';
  controls.innerHTML = `<p class="review-status" role="status"></p>
    <div class="review-buttons"><button type="button" data-copy>${tr('Copy reply', '复制回复')}</button><button type="button" data-approve>${tr('Approve draft', '批准草稿')}</button><button type="button" data-unapprove hidden>${tr('Undo approval', '撤销批准')}</button></div>
    <p class="review-feedback" role="status"></p>
    <p class="review-metrics"></p>
    <details><summary>${options.originalLabel || tr('Original AI suggestion', 'AI 原始建议')}</summary><p class="review-original"></p></details>
    <h4>${tr('Record your next action', '记录下一步行动')}</h4>
    <label for="human-next-action">${tr('What will you do next?', '你下一步打算做什么？')}</label>
    <textarea id="human-next-action" rows="3" maxlength="4000" placeholder="${tr('For example: check the linked order, then update the customer', '例如：查看关联订单，然后回复客户')}"></textarea>
    <button type="button" data-save>${tr('Save next action', '保存下一步行动')}</button>
    <p class="action-status" role="status"></p>
    <button type="button" class="review-reset" data-reset>${tr('Reset to original suggestion', '恢复为原始建议')}</button>
    <p class="ai-muted">${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? tr('Local notes on this browser only; not shared with teammates. Approval does not send a reply. Saving an action does not execute it.', '笔记仅保存在本浏览器中，不会与队友共享。批准不会发送回复，保存行动也不会执行该行动。') : tr('Approving does not send the reply.', '批准不会发送回复。')}${options.translationNote === false || (typeof LANG !== 'undefined' && LANG === 'zh') ? '' : ' Your draft stays in its original language when translating advice.'}</p>`;
  section.append(controls);
  controls.querySelector('.review-original').textContent = original;
  const action = controls.querySelector('textarea');
  action.value = typeof saved.action === 'string' ? saved.action : '';
  const status = controls.querySelector('.review-status');
  const feedback = controls.querySelector('.review-feedback');
  const metrics = controls.querySelector('.review-metrics');
  // Trial measures are still recorded, but shown to team leads on Team board → Overview, not to the agent.
  if (metrics) metrics.hidden = true;
  const actionStatus = controls.querySelector('.action-status');
  const approve = controls.querySelector('[data-approve]');
  const unapprove = controls.querySelector('[data-unapprove]');
  const when = iso => new Date(iso).toLocaleString(reviewLocale(), {day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
  function paintMetrics() {
    const m = saved.metrics;
    if (!approved || !m) { metrics.textContent = ''; return; }
    const parts = [tr(`${m.editPercent}% of the suggestion changed (${m.editedChars} characters edited)`, `建议内容改动 ${m.editPercent}%（编辑了 ${m.editedChars} 个字符）`)];
    const toApproval = formatDuration(m.msToApproval);
    if (toApproval) parts.push(tr(`${toApproval} from first view to approval`, `从首次查看到批准用时 ${toApproval}`));
    const toAction = saved.actionSavedAt && saved.firstShown ? formatDuration(Date.parse(saved.actionSavedAt) - Date.parse(saved.firstShown)) : null;
    if (toAction) parts.push(tr(`${toAction} from first view to saved next action`, `从首次查看到保存下一步行动用时 ${toAction}`));
    metrics.textContent = tr('Trial measures (this browser only): ', '试用测量（仅限本浏览器）：') + parts.join(' · ');
  }
  function paint() {
    status.textContent = approved ? tr('✓ Approved draft · not sent · ', '✓ 已批准草稿 · 未发送 · ') + when(approved) : tr('Draft · needs human review', '草稿 · 需人工复核');
    status.classList.toggle('approved', !!approved);
    draft.classList.toggle('approved-draft', !!approved);
    approve.hidden = !!approved;
    unapprove.hidden = !approved;
    approve.disabled = !draft.value.trim() || !!approved;
    controls.querySelector('[data-copy]').disabled = !draft.value.trim();
    paintMetrics();
  }
  function persist() {
    saved = {...saved, draft: draft.value, approved};
    try { localStorage.setItem(key, JSON.stringify(saved)); return true; }
    catch (_) { feedback.textContent = tr('Browser storage unavailable. Copy your reply before leaving this view.', '浏览器存储不可用。离开此页面前请先复制回复。'); return false; }
  }
  if (!saved.firstShown) { saved.firstShown = new Date().toISOString(); persist(); }
  draft.addEventListener('input', () => { if (approved) window.clearReplyLearn?.('forget', caseId, result); approved = null; saved.metrics = null; feedback.textContent = ''; persist(); paint(); });
  approve.addEventListener('click', () => {
    if (!draft.value.trim()) return;
    approved = new Date().toISOString();
    const editedChars = editDistance(original, draft.value);
    saved.metrics = {editedChars, editPercent: Math.round(100 * editedChars / Math.max(Array.from(original).length, 1)),
      msToApproval: Date.parse(approved) - Date.parse(saved.firstShown)};
    feedback.textContent = ''; persist(); paint();
    window.clearReplyLearn?.('approve', caseId, result, original, draft.value); // saved so later drafts can learn from it (checked-panel.js)
    window.showToast?.(tr('Draft approved · nothing has been sent', '草稿已批准 · 尚未发送任何内容'));
  });
  unapprove.addEventListener('click', () => { window.clearReplyLearn?.('forget', caseId, result); approved = null; saved.metrics = null; feedback.textContent = tr('Approval removed. The draft is unchanged.', '已撤销批准，草稿内容未改变。'); persist(); paint(); });
  controls.querySelector('[data-reset]').addEventListener('click', () => {
    if (approved) window.clearReplyLearn?.('forget', caseId, result);
    draft.value = original; approved = null; action.value = '';
    saved = {firstShown: new Date().toISOString()};
    actionStatus.textContent = '';
    feedback.textContent = tr('Reset to the original suggestion. Approval, next action and trial measures cleared.', '已恢复为原始建议，批准状态、下一步行动和试用测量均已清除。');
    persist(); paint();
  });
  const jump = document.querySelector('.jump-to-reply');
  if (jump) jump.addEventListener('click', () => { draft.scrollIntoView({block: 'center'}); draft.focus({preventScroll: true}); });
  controls.querySelector('[data-copy]').addEventListener('click', async () => {
    const text = draft.value;
    try { await navigator.clipboard.writeText(text); feedback.textContent = tr('Reply copied. Nothing has been sent.', '回复已复制，尚未发送任何内容。'); window.showToast?.(feedback.textContent); }
    catch (_) { draft.focus(); draft.select(); feedback.textContent = tr('Clipboard unavailable. Press Ctrl+C to copy the selected reply.', '无法使用剪贴板。请按 Ctrl+C 复制已选中的回复。'); }
  });
  action.addEventListener('input', () => { actionStatus.textContent = tr('Unsaved changes to next action.', '下一步行动有未保存的修改。'); });
  controls.querySelector('[data-save]').addEventListener('click', () => {
    if (!action.value.trim()) { actionStatus.textContent = tr('Enter a next action before saving.', '请先填写下一步行动再保存。'); return; }
    saved.action = action.value.trim(); saved.actionSavedAt = new Date().toISOString();
    if (persist()) { actionStatus.textContent = tr('Next action saved locally · not executed.', '下一步行动已在本地保存 · 未执行。'); window.showToast?.(actionStatus.textContent); paintMetrics(); }
  });
  if (saved.action) actionStatus.textContent = tr('Saved next action · not executed.', '已保存的下一步行动 · 未执行。');
  paint();
}
