/* Team board side panel (2 Oct 2026): a to-do list of urgent cases not yet tracked, and an AI pre-analysis
   queue for the 12 development cases. Pre-analysis runs one case at a time in practice mode only
   (log: practice, knowledge lookup off), reuses saved results for free, and asks before any paid call.
   Nothing is sent to a customer. */
(() => {
  const HELD_OUT = new Set(['S00018', 'S00009', 'S00012', 'S00026', 'S00028', 'S00070', 'S00092', 'S00095']);
  const DEV = ['S00001', 'S00002', 'S00003', 'S00005', 'S00006', 'S00010', 'S00015', 'S00022', 'S00024', 'S00029', 'S00034', 'S00044'];
  const safe = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  let dataset = null;
  const ready = new Map(); // case id -> 'ready' | 'none' | 'running' | 'queued' | 'failed' | 'stopped'
  const aiSummary = new Map(); // case id -> saved analysis (for the one-line AI summary)

  /* Context for a to-do row: who, what product, what they said (alert words highlighted), when, tickets. */
  function snippet(text, words, max = 70) {
    const t = String(text || '').replace(/\s+/g, ' ');
    const hit = words.map((w) => t.indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
    const start = Math.max(0, Math.min(hit - 18, t.length - max));
    let out = safe((start ? '…' : '') + t.slice(start, start + max) + (start + max < t.length ? '…' : ''));
    for (const w of words) out = out.split(safe(w)).join(`<mark>${safe(w)}</mark>`);
    return out;
  }
  function context(c, s) {
    const words = s.flatMap((x) => x.words);
    const msg = s.flatMap((x) => x.messages)[0];
    const lastCustomer = [...c.messages].reverse().find((m) => m['角色'] === '买家');
    const product = (c.orders[0] || {})['商品名称'];
    const openTickets = (c.tickets || []).filter((t) => !t['完成时间']).length;
    const last = String(c.messages[c.messages.length - 1]?.['发送时间'] || '');
    const saved = aiSummary.get(c.id);
    const issue = saved?.analysis?.outstanding_issue || saved?.analysis?.customer_concern;
    const facts = [label(c.subscene || c.scene), product, ...((typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? [`${c.messages.length} ${L('msgs', '条消息')}`, last.slice(5, 16)] : []),
      (c.tickets || []).length ? (openTickets ? L(`${openTickets} open ticket(s)`, `${openTickets} 个工单未完结`) : L('tickets closed', '工单已完结')) : ''].filter(Boolean);
    return `<div class="todo-who"><b class="fu-tr-skip rv">${safe(typeof tx === 'function' ? tx(c.buyer) : c.buyer)}</b><span>${facts.map(safe).join(' · ')}</span></div>
      ${msg ? `<blockquote class="todo-quote" title="${safe(msg.message_text)}">${L('Customer', '买家')}: <span data-tr-whole>${snippet(msg.message_text, words)}</span></blockquote>` : `<div class="todo-words">${s.flatMap((x) => x.records.map((r) => L(r.label[0], r.label[1]))).map(safe).join(' · ')}</div>`}
      ${lastCustomer && lastCustomer !== msg ? `<div class="todo-latest" title="${safe(lastCustomer.message_text)}">${L('Latest', '最新')}: <span data-tr-whole>${safe(String(lastCustomer.message_text).slice(0, 46))}${String(lastCustomer.message_text).length > 46 ? '…' : ''}</span></div>` : ''}
      ${issue ? `<div class="todo-ailine"><em>AI</em><span data-tr-whole>${safe(String(issue).slice(0, 80))}</span></div>` : ''}`;
  }
  let running = false, stopRequested = false, controller = null;

  const tracked = () => new Set((typeof items !== 'undefined' ? items : []).filter((i) => i.status !== 'resolved').map((i) => i.case_id));

  function renderTodo() {
    const list = document.getElementById('todo-list');
    if (!dataset || !list) return;
    const onBoard = tracked();
    const rows = dataset.cases.filter((c) => !HELD_OUT.has(c.id) && !onBoard.has(c.id))
      .map((c) => ({ c, s: riskSignals(c) })).filter((x) => x.s.length)
      .sort((a, b) => (riskRank(a.s) - riskRank(b.s)) || (DEV.includes(b.c.id) - DEV.includes(a.c.id)) || a.c.id.localeCompare(b.c.id));
    document.getElementById('todo-count').textContent = rows.length;
    list.innerHTML = rows.length ? rows.slice(0, 12).map(({ c, s }) => {
      const words = s.flatMap((x) => x.words).slice(0, 3).map((w) => `“${safe(w)}”`).join(' ') || s.flatMap((x) => x.records.map((r) => L(r.label[0], r.label[1]))).join(' · ');
      const dev = DEV.includes(c.id);
      const st = ready.get(c.id);
      const ai = !(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? '' : !dev ? `<span class="todo-ai muted" title="${L('AI analysis is available for development cases only', 'AI 分析仅对开发案例开放')}">${L('No AI', '无 AI')}</span>`
        : st === 'ready' ? `<span class="todo-ai ok">✓ ${L('AI ready', 'AI 就绪')}</span>`
        : st === 'running' ? `<span class="todo-ai run">${L('Analysing…', '分析中…')}</span>`
        : `<button type="button" class="todo-btn" data-pre="${safe(c.id)}">${L('Pre-analyse', '预分析')}</button>`;
      return `<div class="todo-row ${RISK_ORDER[riskRank(s)] || 'escalation'}">
        <div class="todo-top"><a href="/?case=${encodeURIComponent(c.id)}&from=todo">${safe(c.id)}</a>${riskBadges(c)}<span class="todo-scene">${safe(label(c.scene))}</span></div>
        ${context(c, s)}
        <div class="todo-actions">${ai}<button type="button" class="todo-btn dark" data-track="${safe(c.id)}">${L('Track', '加入跟进')}</button></div>
      </div>`;
    }).join('') + (rows.length > 12 ? `<p class="todo-more">${L(`+${rows.length - 12} more · see the “Risk” tab in the workstation`, `还有 ${rows.length - 12} 个 · 可在工作台的“风险”标签查看`)}</p>` : '')
      : `<p class="todo-empty">✓ ${L('Nothing waiting. Every alerted case is on the board.', '没有待处理的案例，所有有提示的案例都已加入看板。')}</p>`;
  }

  function renderPre() {
    const grid = document.getElementById('pre-grid');
    if (!grid) return;
    const readyCount = DEV.filter((id) => ready.get(id) === 'ready').length;
    document.getElementById('pre-count').textContent = `${readyCount}/${DEV.length}`;
    grid.innerHTML = DEV.map((id) => {
      const st = ready.get(id) || 'checking';
      const icon = { ready: '✓', running: '◌', queued: '…', failed: '!', stopped: '■', none: '○', checking: '·' }[st] || '○';
      const tip = { ready: L('AI ready', 'AI 就绪'), running: L('Analysing', '分析中'), queued: L('Queued', '排队中'), failed: L('Failed', '失败'), stopped: L('Stopped', '已停止'), none: L('Not analysed yet', '尚未分析'), checking: L('Checking', '检查中') }[st];
      return `<a class="pre-chip ${st}" href="/?case=${encodeURIComponent(id)}" title="${safe(`${id} · ${tip}`)}"><b>${icon}</b>${safe(id.replace('S000', ''))}</a>`;
    }).join('');
    const todoCount = DEV.filter((id) => ready.get(id) === 'none' || ready.get(id) === 'failed' || ready.get(id) === 'stopped').length;
    const run = document.getElementById('pre-run');
    run.hidden = running;
    run.disabled = !todoCount;
    run.textContent = todoCount ? L(`Pre-analyse ${todoCount} case${todoCount > 1 ? 's' : ''} not ready`, `预分析 ${todoCount} 个未就绪的案例`) : L('All development cases are ready', '所有开发案例均已就绪');
    document.getElementById('pre-stop').hidden = !running;
  }

  function progress(text, done, total) {
    const box = document.getElementById('pre-progress');
    if (!text) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `<div class="pre-bar"><i style="width:${total ? Math.round(100 * done / total) : 0}%"></i></div><span>${text}</span>`;
  }

  async function checkSaved(id) {
    try {
      const r = await fetch(`/api/saved-analysis?case_id=${encodeURIComponent(id)}&mode=case&workflow=multi-agent-v2`);
      const d = r.ok ? await r.json() : null;
      ready.set(id, d && d.available ? 'ready' : 'none');
      if (d && d.available && d.result) aiSummary.set(id, d.result);
    } catch (_) { ready.set(id, 'none'); }
  }

  async function analyse(id) {
    ready.set(id, 'running'); renderPre(); renderTodo();
    controller = new AbortController();
    try {
      const r = await fetch('/api/analyse-case', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ case_id: id, workflow: 'multi-agent-v2', reuse: 'prefer', log: 'practice', rag_enabled: false }) });
      ready.set(id, r.ok ? 'ready' : 'failed');
      if (r.ok) { const d = await r.json().catch(() => null); if (d && d.analysis) aiSummary.set(id, d); }
    } catch (e) { ready.set(id, e.name === 'AbortError' ? 'stopped' : 'failed'); }
    controller = null;
    try { sessionStorage.removeItem('ss-ov-saved-v2'); } catch (_) {}
  }

  async function runQueue(ids) {
    if (running || !ids.length) return;
    const paid = ids.length;
    if (!window.confirm(L(`Pre-analyse ${paid} development case${paid > 1 ? 's' : ''}? Each new analysis is a specialist-team run: several billable Qwen calls and about 1 minute per case. Practice mode, logs go to workstation-runs/. Cases run one at a time and you can stop at any point. Nothing is sent to a customer.`,
      `要预分析 ${paid} 个开发案例吗？每个新的分析都是一次专员团队运行：多次计费的 Qwen 调用，每个案例约 1 分钟。练习模式，日志写入 workstation-runs/。案例逐个运行，可随时停止。不会向客户发送任何内容。`))) return;
    running = true; stopRequested = false;
    ids.forEach((id) => ready.set(id, 'queued'));
    renderPre(); renderTodo();
    let done = 0;
    for (const id of ids) {
      if (stopRequested) { ready.set(id, 'none'); continue; }
      progress(L(`Analysing ${id} · ${done + 1} of ${ids.length}`, `正在分析 ${id} · 第 ${done + 1} / ${ids.length} 个`), done, ids.length);
      await analyse(id);
      done += 1;
      renderPre(); renderTodo();
    }
    running = false;
    const ok = ids.filter((id) => ready.get(id) === 'ready').length;
    progress(stopRequested ? L(`Stopped · ${ok} ready`, `已停止 · ${ok} 个已就绪`) : L(`Done · ${ok} of ${ids.length} ready`, `完成 · ${ok}/${ids.length} 个已就绪`), ids.length, ids.length);
    window.showToast?.(stopRequested ? L('Pre-analysis stopped · nothing was sent', '预分析已停止 · 未发送任何内容') : L('Pre-analysis finished · nothing was sent', '预分析完成 · 未发送任何内容'));
    renderPre(); renderTodo();
  }

  document.addEventListener('click', async (event) => {
    const pre = event.target.closest('[data-pre]');
    if (pre) { runQueue([pre.dataset.pre]); return; }
    if (event.target.closest('#pre-run')) {
      runQueue(DEV.filter((id) => ['none', 'failed', 'stopped'].includes(ready.get(id))));
      return;
    }
    if (event.target.closest('#pre-stop')) {
      stopRequested = true;
      controller?.abort();
      progress(L('Stopping… a request already sent to Qwen may still finish and be billed.', '正在停止……已发送给 Qwen 的请求可能仍会完成并计费。'), 0, 0);
      return;
    }
    const track = event.target.closest('[data-track]');
    if (track) {
      const c = dataset.cases.find((x) => x.id === track.dataset.track);
      const s = riskSignals(c);
      const reason = riskReason(s);
      track.disabled = true;
      try {
        const r = await fetch('/api/followups/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ case_id: c.id, reason, owner: '' }) });
        if (!r.ok && r.status !== 409) throw new Error();
        window.showToast?.(L(`${c.id} added to the board · nothing sent`, `${c.id} 已加入看板 · 未发送任何内容`));
        if (typeof load === 'function') await load();
      } catch (_) { track.disabled = false; window.showToast?.(L('Could not add · is the backend running?', '无法加入 · 后端是否在运行？')); }
    }
  });

  // Re-render the to-do list whenever the board reloads.
  const board = document.getElementById('fu-board');
  const list = document.getElementById('fu-list');
  const mo = new MutationObserver(() => renderTodo());
  if (board) mo.observe(board, { childList: true });
  if (list) mo.observe(list, { childList: true });
  if (typeof onLangChange === 'function') onLangChange(() => { renderTodo(); renderPre(); });

  /* English mode: on-demand machine translation of the Chinese text on the board and the to-do list (3 Oct 2026). */
  const trBtn = document.createElement('button');
  trBtn.type = 'button';
  trBtn.className = 'fu-tr-toggle';
  trBtn.title = 'Machine translation of Chinese case text on this page · uses the Qwen API · records are not changed';
  const trRoots = () => [document.getElementById('fu-board'), document.getElementById('fu-list'), document.getElementById('todo-list')];
  let trBusy = false;
  async function trApply() {
    if (trBusy || !fuTrOn.get() || LANG !== 'en' || typeof fuTranslateDom !== 'function') return;
    trBusy = true;
    try { await fuTranslateDom(trRoots()); } catch (e) { window.showToast?.(e.message); fuTrOn.set(false); paintTr(); }
    trBusy = false;
  }
  function paintTr() {
    trBtn.hidden = LANG !== 'en';
    trBtn.textContent = fuTrOn.get() ? 'Show original Chinese' : 'Translate Chinese text';
  }
  document.querySelector('.fu-toolbar h2')?.insertAdjacentElement('afterend', trBtn);
  trBtn.addEventListener('click', () => {
    fuTrOn.set(!fuTrOn.get()); paintTr();
    if (fuTrOn.get()) trApply(); else { if (typeof load === 'function') load(); renderTodo(); }
  });
  const trMo = new MutationObserver(() => { if (fuTrOn.get()) setTimeout(trApply, 0); });
  trRoots().forEach((el) => el && trMo.observe(el, { childList: true }));
  paintTr();
  if (typeof onLangChange === 'function') onLangChange(paintTr);

  renderPre();
  fetch('data.json').then((r) => r.json()).then((d) => { dataset = d; if (typeof riskUseCases === 'function') riskUseCases(d.cases); renderTodo(); });
  Promise.all(DEV.map(checkSaved)).then(() => { renderPre(); renderTodo(); });
})();
