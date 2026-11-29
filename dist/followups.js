/* Follow-up board (Section 5 / Step 21). Staff-entered records only: nothing is sent or executed.
   Board view (kanban) for moving cases between statuses; list view for full editing. */
const STATUSES = ['needs_review', 'in_progress', 'resolved'];
const statusLabel = (s) => ({ needs_review: L('Needs review', '待复核'), in_progress: L('In progress', '处理中'), resolved: L('Resolved', '已解决') })[s] || s;
const levelLabel = (v) => (v ? (LANG === 'zh' ? ({ low: '低', medium: '中', high: '高' })[v] || v : v) : '—');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const when = (iso) => (iso ? new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '');
const shorten = (text, n) => (text.length > n ? text.slice(0, n - 1) + '…' : text);

/* History lines are stored in English by the backend; show them in Chinese in 中文 mode. */
function historyText(text) {
  if (LANG !== 'zh') return text;
  const rules = [
    [/^Added to follow-up board from AI suggestion$/, () => '根据 AI 建议加入跟进看板'],
    [/^Added to follow-up board by staff$/, () => '由员工加入跟进看板'],
    [/^Owner set to “(.*)”$/, (m) => `负责人设为“${m[1] === 'unassigned' ? '未分配' : m[1]}”`],
    [/^Next action recorded \(not executed\)$/, () => '已记录下一步行动（未执行）'],
    [/^Commitment added \(due (.*), entered by staff\)$/, (m) => `已添加承诺（截止 ${m[1]}，由员工填写）`],
    [/^Commitment added \(no due date\)$/, () => '已添加承诺（无截止日期）'],
    [/^Commitment (\d+) marked done$/, (m) => `承诺 ${m[1]} 标记为已完成`],
    [/^Commitment (\d+) marked not done$/, (m) => `承诺 ${m[1]} 标记为未完成`],
    [/^Status changed from (\w+) to (\w+)$/, (m) => `状态从“${statusLabel(m[1])}”改为“${statusLabel(m[2])}”`],
    [/^Closing note recorded$/, () => '已记录结案说明'],
  ];
  for (const [pattern, fn] of rules) { const m = text.match(pattern); if (m) return fn(m); }
  return text;
}

let items = [];
let suggestions = [];
let filter = 'open';
let view = (() => { try { return localStorage.getItem('ss-fu-view') === 'list' ? 'list' : 'kanban'; } catch (_) { return 'kanban'; } })();
let resolvingId = null;

async function api(path, payload) {
  const response = await fetch(path, payload ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : undefined);
  const data = await response.json().catch(() => null);
  if (data === null) throw new Error(L('The follow-up board needs the current ClearReply backend. Start or restart it with: python scripts/backend.py --port 8768, then press Ctrl + F5.', '跟进看板需要最新的清答后端。请运行 python scripts/backend.py --port 8768 启动或重启后端，然后按 Ctrl + F5。'));
  if (!response.ok) { const error = new Error(data.error || `HTTP ${response.status}`); error.status = response.status; throw error; }
  return data;
}

const caseLink = (id) => `<a href="/?case=${encodeURIComponent(id)}&from=board">${esc(id)}</a>`;

function aiBadges(s) {
  if (!s) return (typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? `<span class="kb-tag staff">${L('Added by staff', '员工添加')}</span>` : '';
  return `<span class="kb-tag ${esc(s.priority || '')}" title="${L('AI suggestion · suggested urgency, not a deadline', 'AI 建议 · 建议的紧急程度，并非期限')}">${L('Priority', '优先级')} ${esc(levelLabel(s.priority))}</span>`
    + `<span class="kb-tag ${esc(s.risk || '')}" title="${L('AI suggestion', 'AI 建议')}">${L('Risk', '风险')} ${esc(levelLabel(s.risk))}</span>`;
}

function aiLine(s) {
  if (!s) return `<span class="ai-muted">${L('Added by staff', '由员工添加')}</span>`;
  return `${L('AI suggestion: priority', 'AI 建议：优先级')} <b>${esc(levelLabel(s.priority))}</b> · ${L('risk', '风险')} <b>${esc(levelLabel(s.risk))}</b>${s.run_id && (typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? ` · ${L('run', '运行')} ${esc(s.run_id)}` : ''} <span class="ai-muted">${L('(suggested urgency, not a deadline)', '（建议的紧急程度，并非期限）')}</span>`;
}

/* ---------- Board (kanban) view ---------- */
function boardCard(item) {
  const open = item.commitments.filter((c) => !c.done);
  const nextDue = open.map((c) => c.due_date).filter(Boolean).sort()[0];
  const i = STATUSES.indexOf(item.status);
  const meta = [`${L('Owner', '负责人')}: ${esc(item.owner || L('Unassigned', '未分配'))}`];
  if (open.length) meta.push(L(`${open.length} open commitment${open.length > 1 ? 's' : ''}`, `${open.length} 项未完成承诺`));
  if (nextDue) meta.push(`${L('next due', '最近截止')} ${esc(nextDue)}`);
  const overdue = item.status !== 'resolved' && nextDue && nextDue < today();
  const prev = i > 0 ? STATUSES[i - 1] : null;
  const next = i < 2 ? STATUSES[i + 1] : null;
  return `<article class="kb-card ${esc(item.status)}${overdue ? ' overdue' : ''}" draggable="true" data-id="${esc(item.id)}">
    <header>${caseLink(item.case_id)}<span>${overdue ? `<span class="kb-tag overdue">${L('Overdue', '已逾期')}</span>` : ''}${aiBadges(item.ai_suggestion)}</span></header>
    <p class="kb-reason">${esc(shorten((typeof fuReason === 'function' ? fuReason(item.reason) : item.reason), 140))}</p>
    <p class="kb-meta">${meta.join(' · ')}</p>
    <div class="kb-actions">
      ${prev ? `<button type="button" data-move="${prev}" title="${L('Move to', '移到')} ${esc(statusLabel(prev))}">← ${esc(statusLabel(prev))}</button>` : ''}
      ${next ? `<button type="button" data-move="${next}" title="${L('Move to', '移到')} ${esc(statusLabel(next))}">${esc(statusLabel(next))} →</button>` : ''}
      <button type="button" data-details>${L('Details', '详情')}</button>
      <a class="kb-open" href="/?case=${encodeURIComponent(item.case_id)}&from=board" title="${L('Open the chat with its Follow-up tab', '打开对话及其跟进标签')}">${L('Open chat →', '打开对话 →')}</a>
    </div>
  </article>`;
}

function renderBoard() {
  document.getElementById('fu-board').innerHTML = STATUSES.map((status) => {
    const list = items.filter((i) => i.status === status).sort((a, b) => b.updated_utc.localeCompare(a.updated_utc));
    return `<section class="kb-col ${status}" data-status="${status}" aria-label="${esc(statusLabel(status))}">
      <h3>${esc(statusLabel(status))} <span class="kb-count">${list.length}</span></h3>
      <div class="kb-drop">${list.length ? list.map(boardCard).join('') : `<p class="kb-empty">${L('No cases', '暂无案例')}<small class="rv">${L('Drag a card here', '可把卡片拖到这里')}</small></p>`}</div>
    </section>`;
  }).join('');
}

async function move(id, status) {
  const item = items.find((i) => i.id === id);
  if (!item || item.status === status) return;
  if (status === 'resolved') { openResolve(item); return; }
  const note = document.getElementById('fu-board-status');
  try {
    const { item: updated } = await api('/api/followups/update', { id, status });
    items = items.map((i) => (i.id === id ? updated : i));
    render();
    note.textContent = L(`${item.case_id} moved to ${statusLabel(status)} · nothing was sent or executed.`, `${item.case_id} 已移到“${statusLabel(status)}” · 未发送或执行任何内容。`);
  } catch (error) {
    note.textContent = error.message;
  }
}

function openResolve(item) {
  resolvingId = item.id;
  document.getElementById('fu-resolve-case').textContent = `${item.case_id} · ${shorten((typeof fuReason === 'function' ? fuReason(item.reason) : item.reason), 100)}`;
  document.getElementById('fu-resolve-note').value = item.closing_note || '';
  document.getElementById('fu-resolve-status').textContent = '';
  document.getElementById('fu-resolve').showModal();
}

document.getElementById('fu-resolve-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const note = document.getElementById('fu-resolve-note').value;
  const status = document.getElementById('fu-resolve-status');
  if (!note.trim()) { status.textContent = L('Add a closing note before resolving.', '请先填写结案说明再结案。'); return; }
  try {
    const { item: updated } = await api('/api/followups/update', { id: resolvingId, closing_note: note, status: 'resolved' });
    items = items.map((i) => (i.id === resolvingId ? updated : i));
    document.getElementById('fu-resolve').close();
    render();
    document.getElementById('fu-board-status').textContent = L(`${updated.case_id} resolved · nothing was sent or executed.`, `${updated.case_id} 已结案 · 未发送或执行任何内容。`);
  } catch (error) {
    status.textContent = error.message;
  }
});
document.getElementById('fu-resolve-cancel').addEventListener('click', () => document.getElementById('fu-resolve').close());

const board = document.getElementById('fu-board');
board.addEventListener('click', (event) => {
  const card = event.target.closest('.kb-card');
  if (!card) return;
  if (event.target.dataset.move) move(card.dataset.id, event.target.dataset.move);
  if (event.target.hasAttribute('data-details')) showDetails(card.dataset.id);
});
board.addEventListener('dragstart', (event) => {
  const card = event.target.closest('.kb-card');
  if (card) { event.dataTransfer.setData('text/plain', card.dataset.id); event.dataTransfer.effectAllowed = 'move'; }
});
board.addEventListener('dragover', (event) => {
  const col = event.target.closest('.kb-col');
  if (col) { event.preventDefault(); board.querySelectorAll('.kb-col').forEach((c) => c.classList.toggle('drop-target', c === col)); }
});
board.addEventListener('dragleave', (event) => { if (!board.contains(event.relatedTarget)) board.querySelectorAll('.kb-col').forEach((c) => c.classList.remove('drop-target')); });
board.addEventListener('drop', (event) => {
  const col = event.target.closest('.kb-col');
  board.querySelectorAll('.kb-col').forEach((c) => c.classList.remove('drop-target'));
  if (!col) return;
  event.preventDefault();
  move(event.dataTransfer.getData('text/plain'), col.dataset.status);
});

function showDetails(id) {
  view = 'list'; filter = 'all';
  render();
  const el = document.querySelector(`.fu-card[data-id="${CSS.escape(id)}"]`);
  if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('highlight'); setTimeout(() => el.classList.remove('highlight'), 2000); }
}

/* ---------- List view (full editing) ---------- */
function card(item) {
  const commitments = item.commitments.map((c, i) => `<li><label><input type="checkbox" data-done="${i}" ${c.done ? 'checked' : ''}> ${esc(c.text)}</label> <span class="ai-muted">${c.due_date ? `${L('due', '截止')} ${esc(c.due_date)} · ${L('entered by staff', '由员工填写')}` : L('no due date', '无截止日期')}</span></li>`).join('') || `<li class="ai-muted">${L('None recorded.', '暂无记录。')}</li>`;
  const history = item.history.slice().reverse().map((h) => `<li><span class="ai-muted">${esc(when(h.at))}</span> ${esc(historyText(h.change))}</li>`).join('');
  return `<article class="fu-card ${esc(item.status)}" data-id="${esc(item.id)}">
    <header><h3>${caseLink(item.case_id)}</h3><span class="fu-badge ${esc(item.status)}">${esc(statusLabel(item.status))}</span></header>
    <p class="fu-reason">${esc((typeof fuReason === 'function' ? fuReason(item.reason) : item.reason))}</p>
    <p${item.ai_suggestion ? '' : ' class="rv"'}>${aiLine(item.ai_suggestion)}</p>
    <p class="rv">${L('Evidence:', '证据：')} ${item.evidence_ids.length ? item.evidence_ids.map((e) => `<code>${esc(e)}</code>`).join(' ') + ` · <a href="/?case=${encodeURIComponent(item.case_id)}&from=board">${L('open case to view', '打开案例查看')}</a>` : `<span class="ai-muted">${L('none attached', '未附证据')}</span>`}</p>
    <div class="fu-grid">
      <label>${L('Owner', '负责人')}<input data-field="owner" value="${esc(item.owner)}" maxlength="100" placeholder="${L('Unassigned', '未分配')}"></label>
      <label>${L('Status', '状态')}<select data-field="status">${STATUSES.map((v) => `<option value="${v}" ${v === item.status ? 'selected' : ''}>${esc(statusLabel(v))}</option>`).join('')}</select></label>
    </div>
    <label>${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? L('Recorded next action (not executed)', '记录的下一步行动（未执行）') : L('Next step', '下一步')}<textarea data-field="next_action" rows="2" maxlength="2000">${esc(item.next_action)}</textarea></label>
    <details class="fu-fold" ${item.commitments.length ? 'open' : ''}><summary>${L('Promises to the customer', '对客户的承诺')} <small>${item.commitments.length}</small></summary>${item.commitments.length ? `<ul class="fu-commitments">${commitments}</ul>` : ''}
    <div class="fu-commit-add"><input data-new-commitment maxlength="500" placeholder="${L('What was promised to the customer', '向客户承诺了什么')}"><input type="date" data-new-due aria-label="${L('Due date (optional, entered by staff)', '截止日期（可选，由员工填写）')}"><button type="button" data-action="add-commitment">${L('Add commitment', '添加承诺')}</button></div>
    <p class="ai-muted rv">${L('Due dates are only what staff entered. The system does not invent company response deadlines.', '截止日期只来自员工填写。系统不会编造公司的响应时限。')}</p></details>
    <details class="fu-fold" ${item.closing_note || item.status === 'resolved' ? 'open' : ''}><summary>${L('Closing note', '结案说明')}</summary><label>${L('What was done and why the case is closed (required to resolve)', '做了什么、为什么可以结案（结案时必填）')}<textarea data-field="closing_note" rows="2" maxlength="2000">${esc(item.closing_note)}</textarea></label></details>
    <div class="fu-actions"><button type="button" data-action="save">${L('Save changes', '保存修改')}</button><span class="fu-status" role="status"></span></div>
    <details class="fu-fold"><summary>${L('History', '历史记录')} <small>${item.history.length}</small></summary><ul class="fu-history">${history}</ul></details>
  </article>`;
}

function renderList() {
  const shown = items.filter((i) => (filter === 'all' ? true : filter === 'open' ? i.status !== 'resolved' : i.status === filter))
    .sort((a, b) => b.updated_utc.localeCompare(a.updated_utc));
  document.getElementById('fu-list').innerHTML = shown.length ? shown.map(card).join('') : `<p class="ai-muted">${L('No follow-ups in this view.', '此视图中没有跟进记录。')}</p>`;
  document.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === filter)));
}

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/* Summary chips beside the title: red / yellow / green counts plus overdue commitments. */
function renderStats() {
  const count = (s) => items.filter((i) => i.status === s).length;
  const late = items.filter((i) => i.status !== 'resolved' && i.commitments.some((c) => !c.done && c.due_date && c.due_date < today())).length;
  document.getElementById('fu-stats').innerHTML = STATUSES.map((s) => `<span class="fu-stat ${s}"><b>${count(s)}</b> ${esc(statusLabel(s))}</span>`).join('')
    + (late ? `<span class="fu-stat late"><b>${late}</b> ${L('overdue', '已逾期')}</span>` : '');
}

function render() {
  renderStats();
  document.getElementById('fu-board').hidden = view !== 'kanban';
  document.getElementById('fu-list').hidden = view !== 'list';
  document.getElementById('fu-list-filters').hidden = view !== 'list';
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  if (view === 'kanban') renderBoard(); else renderList();
}

function renderSuggestions(list) {
  suggestions = list;
  document.getElementById('fu-suggest-panel').hidden = !list.length;
  document.getElementById('fu-suggestions').innerHTML = list.length
    ? list.map((s, i) => `<div class="fu-suggestion"><div>${caseLink(s.case_id)} · ${L('priority', '优先级')} <b>${esc(levelLabel(s.ai_priority))}</b> · ${L('risk', '风险')} <b>${esc(levelLabel(s.ai_risk))}</b> <span class="ai-muted rv">${L('saved', '保存于')} ${esc(when(s.saved_utc))}</span><span class="fu-sug-reason" title="${esc(s.reason)}">${esc(s.reason)}</span></div><button type="button" data-suggest="${i}">${L('Track', '加入跟进')}</button></div>`).join('')
    : `<p class="ai-muted">${L('No saved high-priority or high-risk analyses waiting.', '目前没有待处理的高优先级或高风险分析。')}</p>`;
}

document.getElementById('fu-suggestions').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-suggest]');
  if (!button) return;
  const s = suggestions[Number(button.dataset.suggest)];
  try {
    await api('/api/followups/create', { case_id: s.case_id, reason: s.reason || L('Flagged by saved analysis', '由已保存的分析标记'), ai_priority: s.ai_priority, ai_risk: s.ai_risk, evidence_ids: s.evidence_ids, run_id: s.run_id });
    await load();
  } catch (error) { button.textContent = error.status === 409 ? L('Already on board', '已在看板上') : L('Failed', '失败'); button.title = error.message; }
});

async function load() {
  try {
    const data = await api('/api/followups');
    items = data.items;
    renderSuggestions(data.suggestions);
    render();
  } catch (error) {
    document.getElementById('fu-list').hidden = false;
    document.getElementById('fu-list').innerHTML = `<p class="fu-error">${esc(error.message)}</p>`;
    document.getElementById('fu-suggestions').innerHTML = '';
  }
}

document.getElementById('fu-list').addEventListener('click', async (event) => {
  const cardEl = event.target.closest('.fu-card');
  if (!cardEl) return;
  const id = cardEl.dataset.id;
  const status = cardEl.querySelector('.fu-status');
  const item = items.find((i) => i.id === id);
  let payload = null;
  if (event.target.dataset.action === 'save') {
    payload = { id };
    for (const field of cardEl.querySelectorAll('[data-field]')) payload[field.dataset.field] = field.value;
    if (payload.status === item.status) delete payload.status;
  } else if (event.target.dataset.action === 'add-commitment') {
    payload = { id, add_commitment: { text: cardEl.querySelector('[data-new-commitment]').value, due_date: cardEl.querySelector('[data-new-due]').value } };
  } else if (event.target.matches('[data-done]')) {
    payload = { id, commitment_done: { index: Number(event.target.dataset.done), done: event.target.checked } };
  }
  if (!payload) return;
  try {
    const { item: updated } = await api('/api/followups/update', payload);
    items = items.map((i) => (i.id === id ? updated : i));
    render();
    const again = document.querySelector(`.fu-card[data-id="${CSS.escape(id)}"] .fu-status`);
    if (again) again.textContent = L('Saved · nothing was sent or executed.', '已保存 · 未发送或执行任何内容。');
  } catch (error) {
    status.textContent = error.message;
    if (event.target.matches('[data-done]')) event.target.checked = !event.target.checked;
  }
});

document.querySelectorAll('[data-filter]').forEach((button) => button.addEventListener('click', () => { filter = button.dataset.filter; render(); }));
document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => {
  view = button.dataset.view;
  try { localStorage.setItem('ss-fu-view', view); } catch (_) {}
  render();
}));

document.getElementById('fu-add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const status = document.getElementById('fu-add-status');
  try {
    await api('/api/followups/create', { case_id: form.get('case_id').trim(), reason: form.get('reason'), owner: form.get('owner') });
    event.target.reset();
    status.textContent = '';
    document.getElementById('fu-add-dialog').close();
    document.getElementById('fu-board-status').textContent = L('Added. Nothing was sent or executed.', '已添加。未发送或执行任何内容。');
    filter = 'open';
    await load();
  } catch (error) {
    status.textContent = error.status === 409 ? L('This case already has an open follow-up.', '此案例已有未结案的跟进记录。') : error.message;
  }
});

document.getElementById('fu-add-open').addEventListener('click', () => {
  document.getElementById('fu-add-status').textContent = '';
  document.getElementById('fu-add-dialog').showModal();
  document.querySelector('#fu-add [name="case_id"]').focus();
});
document.getElementById('fu-add-close').addEventListener('click', () => document.getElementById('fu-add-dialog').close());

onLangChange(() => { renderSuggestions(suggestions); render(); });
load();

/* Arriving from "Track follow-up" in the workstation (?focus=<case id>): scroll to the new card and highlight it. */
(() => {
  const focus = new URLSearchParams(location.search).get('focus');
  if (!focus) return;
  const timer = setInterval(() => {
    const item = items.find((i) => i.case_id === focus && i.status !== 'resolved');
    const el = item && document.querySelector(`.kb-card[data-id="${CSS.escape(item.id)}"], .fu-card[data-id="${CSS.escape(item.id)}"]`);
    if (!el) return;
    clearInterval(timer);
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('highlight');
    setTimeout(() => el.classList.remove('highlight'), 3000);
    history.replaceState(null, '', 'followups.html');
  }, 200);
  setTimeout(() => clearInterval(timer), 8000);
})();
