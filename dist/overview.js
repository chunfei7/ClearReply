/* Today overview (2 Oct 2026): a read-only summary for staff. Reads data.json, the follow-up board and
   saved practice analyses. No Qwen calls; held-out test cases are excluded from case-level lists. */
const HELD_OUT = new Set(['S00018', 'S00009', 'S00012', 'S00026', 'S00028', 'S00070', 'S00092', 'S00095']);
const DEV_CASES = ['S00001', 'S00002', 'S00003', 'S00005', 'S00006', 'S00010', 'S00015', 'S00022', 'S00024', 'S00029', 'S00034', 'S00044'];
const STATUS = [['needs_review', 'Needs review', '待复核', '#e5484d'], ['in_progress', 'In progress', '处理中', '#f5b82e'], ['resolved', 'Resolved', '已解决', '#3fa564']];
const LEVELS = [['high', 'High', '高', '#e5484d'], ['medium', 'Medium', '中', '#f5b82e'], ['low', 'Low', '低', '#3fa564']];
const REVIEWER = typeof DEV_VIEW !== 'undefined' && DEV_VIEW;      // the Reviewer details switch (staff-view.js)
const ov = { data: null, followups: null, followupsFailed: false, saved: [] };
const h = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

function tile(value, en, zh, tone = '') {
  return `<div class="ov-tile ${tone}"><strong>${value}</strong><span>${L(en, zh)}</span></div>`;
}

/* Stacked bar with labelled segments (colour is never the only cue: each segment carries its label and count). */
function stacked(rows) {
  const total = rows.reduce((n, r) => n + r.value, 0);
  if (!total) return `<p class="fi-empty">${L('Nothing yet.', '暂无。')}</p>`;
  const bar = rows.filter((r) => r.value).map((r) => `<span class="ov-seg" style="flex:${r.value};background:${r.colour}" title="${h(`${r.label}: ${r.value} (${Math.round(100 * r.value / total)}%)`)}">${r.value}</span>`).join('');
  const legend = rows.map((r) => `<span><i style="background:${r.colour}"></i>${h(r.label)} <b>${r.value}</b></span>`).join('');
  return `<div class="ov-stack" role="img" aria-label="${h(rows.map((r) => `${r.label} ${r.value}`).join(', '))}">${bar}</div><div class="ov-legend">${legend}</div>`;
}

function render() {
  const d = ov.data;
  if (!d) return;
  const cases = d.cases;
  const visible = cases.filter((c) => !HELD_OUT.has(c.id));
  const signals = visible.map((c) => ({ c, s: riskSignals(c) }));
  const items = ov.followups || [];
  const openItems = items.filter((i) => i.status !== 'resolved');
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; // local date, same as the follow-up board
  const overdue = openItems.filter((i) => (i.commitments || []).some((c) => !c.done && c.due_date && c.due_date < todayStr));
  const alerted = signals.filter((x) => x.s.length);

  document.getElementById('ov-tiles').innerHTML = [
    tile(cases.length, 'Conversations', '会话'),
    tile(alerted.length, 'Cases with a risk warning', '有风险预警的案例', alerted.length ? 'amber' : ''),
    tile(ov.followupsPending ? '<span class="ov-wait"></span>' : ov.followupsFailed ? '—' : openItems.length, 'Open follow-ups', '未解决的跟进'),
    tile(ov.followupsPending ? '<span class="ov-wait"></span>' : ov.followupsFailed ? '—' : overdue.length, 'Follow-ups with overdue commitments', '有逾期承诺的跟进', overdue.length ? 'red' : ''),
    !REVIEWER ? '' : tile(ov.savedPending ? `${ov.saved.length}<small>/${DEV_CASES.length} · ${L('checking', '检查中')}${ov.savedProgress ? ` ${ov.savedProgress}/${DEV_CASES.length}` : ''}</small>` : `${ov.saved.length}<small>/${DEV_CASES.length}</small>`, 'Dev cases with AI ready', '开发案例 AI 就绪'),
  ].join('');

  const counts = {};
  cases.forEach((c) => { counts[c.scene] = (counts[c.scene] || 0) + 1; });
  const scenes = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = scenes[0]?.[1] || 1;
  document.getElementById('ov-scenes').innerHTML = scenes.map(([scene, n]) => `<div class="ov-bar-row" title="${h(`${label(scene)}: ${n}`)}"><span class="ov-bar-label">${h(label(scene))}</span><span class="ov-bar-track"><span class="ov-bar" style="width:${(100 * n / max).toFixed(1)}%"></span></span><span class="ov-bar-value">${n}</span></div>`).join('');

  document.getElementById('ov-followups').innerHTML = ov.followupsPending ? '<span class="skeleton w80"></span><span class="skeleton w60"></span>' : ov.followupsFailed
    ? `<p class="fi-empty">${L('Follow-up board unavailable · restart the backend.', '跟进看板不可用 · 请重启后端。')}</p>`
    : stacked(STATUS.map(([key, en, zh, colour]) => ({ label: L(en, zh), value: items.filter((i) => i.status === key).length, colour })));

  const levels = ov.saved.map((r) => (r.analysis?.service_priority || {}).level).filter(Boolean);
  document.getElementById('ov-priority').innerHTML = ov.savedPending && !levels.length ? '<span class="skeleton w80"></span>' : levels.length
    ? stacked(LEVELS.map(([key, en, zh, colour]) => ({ label: L(en, zh), value: levels.filter((l) => l === key).length, colour })))
    : `<p class="fi-empty">${L('No saved analyses yet. Open a development case in practice mode to create one.', '还没有已保存的分析。在练习模式下打开开发案例即可生成。')}</p>`;

  // Risk warnings by type: the four the brief names (complaint, repeat contact, emotion, refund) plus health.
  const tracked = new Set(openItems.map((i) => i.case_id));
  const desc = {
    health: ['Customer reports a skin or health reaction, or an adverse-reaction ticket exists.', '客户提到皮肤或健康不适，或存在不良反应工单。'],
    escalation: ['Customer mentions a complaint, 12315, media or legal action, or the ticket is marked escalated.', '客户提到投诉、12315、媒体或法律途径，或工单标记加急。'],
    refund: ['Refund paid more than one way, refund-only requests, or a refund raised again.', '多种方式退款、仅退款申请，或再次提出退款。'],
    emotion: ['Strong wording, or the customer chasing in several messages.', '措辞强烈，或客户多次催促。'],
    repeat: ['Customer says they contacted before, or same nickname and city contacted recently (a hint).', '客户表示之前联系过，或同一昵称和城市近期来过（仅为提示）。'],
  };
  document.getElementById('ov-risks').innerHTML = RISK_ORDER.map((kind) => {
    const list = signals.filter((x) => x.s.some((s) => s.kind === kind)).sort((a, b) => (tracked.has(a.c.id) - tracked.has(b.c.id)) || a.c.id.localeCompare(b.c.id));
    return `<div class="ov-risk-type ${kind}" title="${h(L(desc[kind][0], desc[kind][1]))}"><div class="ov-rt-head"><em class="risk-badge ${kind}">${h(riskKindLabel(kind, true))}</em><strong>${list.length}</strong></div>
      <p class="rv">${h(L(desc[kind][0], desc[kind][1]))}</p>
      <div class="ov-rt-cases">${list.slice(0, 6).map(({ c }) => `<a href="/?case=${encodeURIComponent(c.id)}" title="${h(label(c.subscene || c.scene))}">${h(c.id)}${tracked.has(c.id) ? ' ✓' : ''}</a>`).join('')}${list.length > 6 ? `<span>+${list.length - 6}</span>` : ''}${list.length ? '' : `<span>${L('None', '无')}</span>`}</div></div>`;
  }).join('') + `<p class="ai-muted ov-rt-foot">${L('✓ = already on the follow-up board. Untracked cases are listed on the Follow-ups tab under “To do”.', '✓ = 已在跟进看板。未跟进的案例见“跟进”页的“待处理”。')}</p>`;

  // Early warning by product: same product, two or more customers with a health or complaint alert (rules only).
  const byProduct = new Map();
  signals.forEach(({ c, s }) => {
    const kinds = new Set(s.map((x) => x.kind).filter((k) => k === 'health' || k === 'escalation'));
    if (!kinds.size) return;
    new Set((c.orders || []).map((o) => String(o['商品名称'] || '').trim()).filter(Boolean)).forEach((name) => {
      const p = byProduct.get(name) || { name, cases: [], buyers: new Set(), health: 0, escalation: 0 };
      p.cases.push(c); p.buyers.add(c.buyer || c.id);
      kinds.forEach((k) => { p[k] += 1; });
      byProduct.set(name, p);
    });
  });
  const flagged = [...byProduct.values()].filter((p) => p.buyers.size >= 2).sort((a, b) => (b.health - a.health) || (b.cases.length - a.cases.length) || a.name.localeCompare(b.name));
  document.getElementById('ov-products').innerHTML = flagged.length
    ? `<div class="ov-products">${flagged.slice(0, REVIEWER ? 8 : 4).map((p) => `<div class="ov-product"><div class="ov-product-head"><strong>${h(p.name)}</strong><span>${p.buyers.size} ${L('customers', '位客户')}</span></div><div class="ov-product-kinds">${p.health ? `<em class="risk-badge health">${h(riskKindLabel('health'))} ${p.health}</em>` : ''}${p.escalation ? `<em class="risk-badge escalation">${h(riskKindLabel('escalation'))} ${p.escalation}</em>` : ''}</div><div class="ov-rt-cases">${p.cases.slice(0, 6).map((c) => `<a href="/?case=${encodeURIComponent(c.id)}" title="${h(label(c.subscene || c.scene))}">${h(c.id)}${tracked.has(c.id) ? ' ✓' : ''}</a>`).join('')}${p.cases.length > 6 ? `<span>+${p.cases.length - 6}</span>` : ''}</div></div>`).join('')}</div>${flagged.length > (REVIEWER ? 8 : 4) ? `<p class="ai-muted ov-rt-foot">+${flagged.length - (REVIEWER ? 8 : 4)} ${L('more products', '个其他产品')}</p>` : ''}`
    : `<p class="fi-empty">${L('No product has alerts from two or more customers.', '没有产品被两位或以上客户反映。')}</p>`;

  renderManage();
  document.getElementById('ov-updated').textContent = `${L('Updated', '更新于')} ${new Date().toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}`;
}

/* Approved replies recorded by human-review.js in this browser (local only). */
function reviewStats() {
  const rows = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('service-studio-review-v1:')) continue;
      let caseId = '';
      try { caseId = JSON.parse(key.slice('service-studio-review-v1:'.length))[0]; } catch (_) {}
      if (String(caseId).startsWith('WALKTHROUGH_')) continue;
      const v = JSON.parse(localStorage.getItem(key) || '{}');
      if (v && v.approved && v.metrics) rows.push({ caseId, at: v.approved, edit: v.metrics.editPercent, ms: v.metrics.msToApproval });
    }
  } catch (_) { return null; }
  return rows;
}
function renderReview() {
  const box = document.getElementById('ov-review');
  const rows = reviewStats();
  if (rows === null) { box.innerHTML = `<p class="fi-empty">${L('Browser storage is unavailable.', '浏览器存储不可用。')}</p>`; return; }
  if (!rows.length) { box.innerHTML = `<p class="fi-empty">${L('No approved replies yet. Approve an AI draft in the workstation to see numbers here.', '还没有已批准的回复。在工作台批准 AI 草稿后，这里会显示统计。')}</p>`; return; }
  const avg = (xs) => (xs.length ? xs.reduce((n, x) => n + x, 0) / xs.length : null);
  const fmt = (ms) => { if (!(ms >= 0)) return '—'; const s = Math.round(ms / 1000); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}${L('s', ' 秒')}`; };
  const today = new Date().toDateString();
  const editAvg = avg(rows.map((r) => r.edit).filter((x) => Number.isFinite(x)));
  const small = rows.filter((r) => r.edit <= 20).length;
  const timeMid = (() => { const xs = rows.map((r) => r.ms).filter((x) => x >= 0).sort((a, b) => a - b); return xs.length ? xs[Math.floor(xs.length / 2)] : null; })();
  box.innerHTML = `<div class="ov-review-tiles">${[
    [rows.length, L('Replies approved', '已批准的回复')],
    [rows.filter((r) => new Date(r.at).toDateString() === today).length, L('Approved today', '今天批准')],
    [editAvg === null ? '—' : `${Math.round(editAvg)}%`, L('Average edit to the AI draft', 'AI 草稿平均改动')],
    [`${small}/${rows.length}`, L('Approved with ≤ 20% edits', '改动 ≤ 20% 即批准')],
    [fmt(timeMid), L('Median time to approve', '批准用时中位数')],
  ].map(([v, t]) => `<div class="ov-tile"><strong>${h(v)}</strong><span>${t}</span></div>`).join('')}</div>
  <div class="ov-review-list">${rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6).map((r) => `<a href="/?case=${encodeURIComponent(r.caseId)}"><b>${h(r.caseId)}</b><span class="ov-edit-bar"><i style="width:${Math.min(100, r.edit || 0)}%"></i></span><span>${L('edited', '改动')} ${h(r.edit)}% · ${fmt(r.ms)}</span></a>`).join('')}</div>`;
}

/* Load in stages so the page appears at once: the dataset first (tiles, categories, alerts), then the
   follow-up board, then the saved-analysis checks (about 0.2 s each on the backend). Saved-analysis results
   are kept for 2 minutes in this tab so coming back to the page is instant. */
const SAVED_KEY = 'ss-ov-saved-v2';      // v2: results of the specialist team (the one-call mode left the website)
function cachedSaved() {
  try { const c = JSON.parse(sessionStorage.getItem(SAVED_KEY) || 'null'); return c && Date.now() - c.at < 120000 ? c.results : null; } catch (_) { return null; }
}
async function load() {
  const cached = cachedSaved();
  ov.savedPending = !cached;
  if (cached) ov.saved = cached;
  const data = await fetch('data.json').then((r) => r.json());
  if (typeof riskUseCases === 'function') riskUseCases(data.cases);
  ov.data = data;
  ov.followupsPending = true;
  render();
  loadOperations();
  fetch('/api/followups', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject())).then((f) => { ov.followups = f.items; ov.followupsFailed = false; })
    .catch(() => { ov.followups = null; ov.followupsFailed = true; })
    .finally(() => { ov.followupsPending = false; render(); });
  if (cached) return;
  const found = [];
  let done = 0;
  await Promise.all(DEV_CASES.map((id) => fetch(`/api/saved-analysis?case_id=${encodeURIComponent(id)}&mode=case&workflow=multi-agent-v2`)
    .then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((x) => { if (x && x.available && x.result) found.push(x.result); done += 1; ov.saved = found.slice(); ov.savedProgress = done; render(); })));
  ov.savedPending = false;
  try { sessionStorage.setItem(SAVED_KEY, JSON.stringify({ at: Date.now(), results: found })); } catch (_) {}
  render();
}
/* Management view (19 Nov 2026, mentor session 1): where the problems come from, so a manager can decide staffing,
   training and which supplier to talk to. Rules and counts only, no Qwen call. Issue areas and couriers use the
   hackathon dataset; warehouses and product batches use the synthetic demo business records (labelled). */
let operations = null;
function renderManage() {
  const box = document.getElementById('ov-manage');
  if (!box || !ov.data) return;
  const rows = ov.data.cases.filter((c) => !HELD_OUT.has(c.id)).map((c) => ({ c, kinds: new Set(riskSignals(c).map((s) => s.kind)) }));
  const pct = (n, d) => (d ? `${Math.round(100 * n / d)}%` : '—');
  const links = (list) => list.slice(0, 5).map((c) => `<a href="/?case=${encodeURIComponent(c.id)}">${h(c.id)}</a>`).join(' ') + (list.length > 5 ? ` +${list.length - 5}` : '');
  const demo = `<em class="cfy-demo">${L('demo records', '模拟记录')}</em>`;
  const table = (head, body) => `<table class="ov-learn-table"><thead><tr>${head.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table>`;

  const areas = new Map();
  rows.forEach(({ c, kinds }) => {
    const a = areas.get(c.scene) || { scene: c.scene, n: 0, risk: 0, subs: {} };
    a.n += 1; if (kinds.size) a.risk += 1; a.subs[c.subscene || c.scene] = (a.subs[c.subscene || c.scene] || 0) + 1;
    areas.set(c.scene, a);
  });
  const areaRows = [...areas.values()].sort((a, b) => b.n - a.n).map((a) => {
    const top = Object.entries(a.subs).sort((x, y) => y[1] - x[1])[0];
    return `<tr><td>${h(label(a.scene))}</td><td>${a.n}</td><td>${a.risk} · ${pct(a.risk, a.n)}</td><td>${h(label(top[0]))} (${top[1]})</td></tr>`;
  });

  /* Share of each group's conversations that are about one kind of problem, flagged when clearly above the average. */
  const grouped = (keysOf, isProblem) => {
    const groups = new Map();
    let all = 0, bad = 0;
    rows.forEach((r) => keysOf(r.c).forEach((key) => {
      const g = groups.get(key) || { key, n: 0, problems: [] };
      g.n += 1; all += 1;
      if (isProblem(r)) { g.problems.push(r.c); bad += 1; }
      groups.set(key, g);
    }));
    const average = all ? bad / all : 0;
    return { average, list: [...groups.values()].sort((a, b) => (b.problems.length / b.n) - (a.problems.length / a.n) || b.n - a.n)
      .map((g) => ({ ...g, high: g.n >= 5 && g.problems.length >= 3 && g.problems.length / g.n >= 1.5 * average })) };
  };
  const shareRows = (result) => result.list.map((g) => `<tr><td>${h(g.key)}</td><td>${g.n}</td><td>${g.problems.length} · ${pct(g.problems.length, g.n)}${g.high ? ` <em class="risk-badge escalation">${L('above average', '高于平均')}</em>` : ''}</td><td>${g.problems.length ? links(g.problems) : '—'}</td></tr>`);
  const couriers = grouped((c) => [...new Set((c.orders || []).map((o) => o['快递公司']).filter(Boolean))], (r) => r.c.scene === '物流异常');
  const of = (c) => (operations && operations.by_case && operations.by_case[c.id]) || { warehouses: [], batches: [] };
  const warehouses = operations ? grouped((c) => of(c).warehouses, (r) => r.c.scene === '补发换货') : null;

  /* Early warning by batch: one product batch, two or more customers reporting a health reaction. */
  const batches = new Map();
  if (operations) rows.forEach((r) => of(r.c).batches.forEach((b) => {
    const key = `${b.sku}|${b.batch_code}`;
    const g = batches.get(key) || { ...b, n: 0, buyers: new Set(), cases: [] };
    g.n += 1;
    if (r.kinds.has('health')) { g.buyers.add(r.c.buyer || r.c.id); g.cases.push(r.c); }
    batches.set(key, g);
  }));
  const batchAlerts = [...batches.values()].filter((g) => g.buyers.size >= 2).sort((a, b) => b.buyers.size - a.buyers.size);

  /* One line per table says what it found; the table opens on a click. */
  const riskiest = [...areas.values()].filter((x) => x.n >= 5).sort((x, y) => y.risk / y.n - x.risk / x.n)[0];
  const worst = (result) => (result && result.list.length ? result.list[0] : null);
  const share = (g) => Math.round(100 * g.problems.length / g.n);
  const topCourier = worst(couriers), topWarehouse = worst(warehouses);
  const fold = (title, finding, body) => `<details class="mg-row"><summary><b>${title}</b><span>${finding}</span></summary>${body}</details>`;
  box.innerHTML = `${fold(L('Kinds of issue', '问题类型'),
    riskiest ? L(`${h(label(riskiest.scene))}: ${pct(riskiest.risk, riskiest.n)} of its chats carry a risk warning, the highest`, `${h(label(riskiest.scene))}：${pct(riskiest.risk, riskiest.n)} 的会话带有风险预警，占比最高`) : '',
    `<p class="ai-muted rv">${L('Where the volume is and how much of it carries a risk warning: a guide to staffing and training.', '会话量集中在哪里、其中多少带有风险预警：用于安排人手和培训。')}</p>
    ${table([L('Service category', '服务类别'), L('Conversations', '会话'), L('With a risk warning', '有风险预警'), L('Most common issue', '最常见的问题')], areaRows)}`)}
  ${fold(L('Couriers', '快递公司'),
    topCourier ? L(`${h(topCourier.key)}: ${share(topCourier)}% of its chats are delivery problems (average ${Math.round(100 * couriers.average)}%)`, `${h(topCourier.key)}：${share(topCourier)}% 的会话是物流异常（平均 ${Math.round(100 * couriers.average)}%）`) : '',
    `<p class="ai-muted rv">${L('Of the customers who contacted us with each courier, how many had a delivery problem.', '在联系客服的客户中，按快递公司统计有多少是物流异常。')}</p>
    ${table([L('Courier', '快递公司'), L('Conversations', '会话'), L('Delivery problems', '物流异常'), L('Cases', '案例')], shareRows(couriers))}`)}
  ${fold(L('Warehouses', '仓库'),
    topWarehouse ? L(`${h(topWarehouse.key)}: ${share(topWarehouse)}% of its chats are missing, wrong or damaged items (average ${Math.round(100 * warehouses.average)}%)`, `${h(topWarehouse.key)}：${share(topWarehouse)}% 的会话是漏发、错发或破损（平均 ${Math.round(100 * warehouses.average)}%）`) : L('Warehouse records are not available', '暂无仓库记录'),
    warehouses ? `<p class="ai-muted rv">${L('Of the conversations whose order each warehouse packed, how many were about a missing, wrong or damaged item.', '在各仓库发货的会话中，有多少是漏发、错发或破损。')} ${demo}</p>
    ${table([L('Warehouse', '仓库'), L('Conversations', '会话'), L('Item problems', '商品问题'), L('Cases', '案例')], shareRows(warehouses))}` : '')}
  ${fold(L('Product batches', '产品批号'),
    batchAlerts.length ? L(`${batchAlerts.length} batch${batchAlerts.length === 1 ? '' : 'es'} with a skin reaction reported twice. Decide on them under Today`, `${batchAlerts.length} 个批号被两次反映皮肤不适。请在“今日待办”中处理`) : L('No batch has two reaction reports', '没有批号被两次反映不适'),
    `<p class="ai-muted rv">${L('A batch is listed when two or more customers who received it report a health reaction. A prompt to check the batch, not proof that the batch is at fault.', '当同一批号有两位或以上客户反映健康不适时列出。这是核查该批次的提示，并不证明批次有问题。')} ${demo}</p>
    ${batchAlerts.length ? table([L('Product', '产品'), L('Batch', '批号'), L('Made on', '生产日期'), L('Customers reporting a reaction', '反映不适的客户'), L('Conversations with this batch', '该批号的会话'), L('Cases', '案例')],
      batchAlerts.map((g) => `<tr><td>${h(g.name)}</td><td><code>${h(g.batch_code)}</code></td><td>${h(g.made_on || '—')}</td><td><em class="risk-badge health">${g.buyers.size}</em></td><td>${g.n}</td><td>${links(g.cases)}</td></tr>`))
      : ''}`)}`;
}
function loadOperations() {
  return fetch('/api/operations-insights', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => { operations = d; renderManage(); }).catch(() => renderManage());
}
/* Learning from approved replies: server-side record (scripts/reply_memory.py), shared by everyone on this backend. */
let learning = null;
function renderLearning() {
  const box = document.getElementById('ov-learning');
  if (!box) return;
  if (!learning) { box.innerHTML = `<p class="fi-empty">${L('Learning record unavailable · restart the backend.', '学习记录不可用 · 请重启后端。')}</p>`; return; }
  if (!learning.approved) { box.innerHTML = `<p class="fi-empty">${L('No approved replies saved yet. Approve a draft in the workstation to start.', '还没有保存已批准的回复。在工作台批准一条草稿即可开始。')}</p>`; return; }
  const pct = (v) => (v === null || v === undefined ? '—' : `${v}%`);
  const list = (items) => (items.length ? `<ul>${items.map((x) => `<li><b>×${x.count}</b><span>${h(x.text)}</span></li>`).join('')}</ul>` : `<p class="fi-empty">${L('Nothing yet.', '暂无。')}</p>`);
  box.innerHTML = `<div class="ov-review-tiles">${[
    [learning.approved, L('Approved replies saved', '已保存的批准回复')],
    [pct(learning.average_edit_percent), L('Average change to the AI draft', 'AI 草稿平均改动')],
    [`${pct(learning.with_examples.average_edit_percent)}<small> · ${learning.with_examples.count}</small>`, L('Change when the draft was given earlier corrections', '参考过往修改时的改动')],
    [`${pct(learning.without_examples.average_edit_percent)}<small> · ${learning.without_examples.count}</small>`, L('Change with no earlier corrections', '未参考过往修改时的改动')],
  ].map(([v, t]) => `<div class="ov-tile"><strong>${v}</strong><span>${t}</span></div>`).join('')}</div>
  <h3 class="ov-learn-h">${L('Corrections and their results', '过往修改及其效果')}</h3>
  <p class="ai-muted">${L(`A case’s corrections are judged after ${learning.rules.min_uses} approved drafts were given them. They stop being sent when ${learning.rules.retire_uses} or more drafts needed ${learning.rules.retire_at_percent}% or more changed. Drafts written with no earlier corrections average ${learning.baseline_edit_percent}%${learning.baseline_is_default ? ' (assumed until there is data)' : ''}.`, `某案例的修改在被 ${learning.rules.min_uses} 条已批准草稿使用后开始评估；当 ${learning.rules.retire_uses} 条或以上草稿的改动达到 ${learning.rules.retire_at_percent}% 或以上时停止发送。未参考过往修改的草稿平均改动为 ${learning.baseline_edit_percent}%${learning.baseline_is_default ? '（暂无数据时的假定值）' : ''}。`)} ${learning.repeated_a_removed_phrase.drafts ? L(`${learning.repeated_a_removed_phrase.repeated} of ${learning.repeated_a_removed_phrase.drafts} such drafts repeated a phrase staff had already removed.`, `在 ${learning.repeated_a_removed_phrase.drafts} 条此类草稿中，有 ${learning.repeated_a_removed_phrase.repeated} 条重复了客服此前删除过的说法。`) : ''}</p>
  <table class="ov-learn-table"><thead><tr><th>${L('Corrections from', '修改来自')}</th><th>${L('Times used', '使用次数')}</th><th>${L('Drafts that used it were changed', '使用它的草稿改动')}</th><th>${L('Status', '状态')}</th><th></th></tr></thead><tbody>${learning.examples.map((x) => {
    const status = { new: L('New: not judged yet', '新范例：尚未评估'), active: L('In use', '使用中'), retired_by_results: L('Stopped: drafts needed heavy edits', '已停用：草稿改动过大'), retired_by_staff: L('Stopped by staff', '已由客服停用') }[x.status] || x.status;
    const off = x.status === 'retired_by_staff';
    return `<tr class="${x.status}"><td><a href="/?workflow=multi-agent-v2&case=${encodeURIComponent(x.case_id)}">${h(x.case_id)}</a></td><td>${x.times_used}</td><td>${pct(x.result_edit_percent)}</td><td>${h(status)}</td><td><button type="button" data-learn-retire="${h(x.memory_id)}" data-to="${off ? 'false' : 'true'}">${off ? L('Use again', '重新使用') : L('Stop using', '停止使用')}</button></td></tr>`;
  }).join('')}</tbody></table>
  <div class="ov-learn-cols"><div><h3>${L('Staff keep removing', '客服经常删除')}</h3>${list(learning.removed_by_staff)}</div><div><h3>${L('Staff keep adding', '客服经常补充')}</h3>${list(learning.added_by_staff)}</div></div>`;
}
function loadLearning() {
  return fetch('/api/reply-memory/insights', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => { learning = d; renderLearning(); }).catch(() => renderLearning());
}
loadLearning();
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-learn-retire]');
  if (!button) return;
  button.disabled = true;
  fetch('/api/reply-memory/retire', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ memory_id: button.dataset.learnRetire, retired: button.dataset.to === 'true' }) })
    .finally(loadLearning);
});
/* Manager view (20 Nov 2026): the board opens on what needs a decision. Three tabs keep the rest one click away:
   Today (decisions), Where problems are (counts and tables), AI team (how the team grows and learns). */
function renderToday() {
  const box = document.getElementById('ov-today');
  if (!box) return;
  const onBoard = new Set((recovery && recovery.on_board) || []);
  const left = (rows) => rows.filter((r) => !onBoard.has(r.case_id)).length;
  const items = [
    { n: patterns ? patterns.open : null, text: L('problems reported twice, waiting for a decision', '个共性问题等待决定'), go: 'ov-patterns-card' },
    { n: recovery ? left(recovery.not_recovered_rows) : null, text: L('customers not recovered', '位顾客尚未恢复'), go: 'ov-recovery-card' },
    { n: recovery ? left(recovery.waiting_rows) : null, text: L('customers waiting on a promise', '位顾客在等承诺兑现'), go: 'ov-recovery-card' },
    { n: growth ? growth.candidates.length + growth.waiting.filter((g) => g.ready).length : null, text: L('new specialists waiting for you', '位新专员等您处理'), go: 'ov-growth-card' },
    { n: Array.isArray(ov.followups) ? ov.followups.filter((i) => i.status !== 'resolved').length : null, text: L('open follow-ups', '个跟进未完成'), href: 'followups.html' },
  ];
  const item = (x) => {
    const inner = `<b>${x.n === null ? '…' : x.n}</b><span>${x.text}</span>`;
    const cls = `ov-today-item${x.n ? '' : ' zero'}`;
    return x.href ? `<a class="${cls}" href="${x.href}">${inner}</a>` : `<button type="button" class="${cls}" data-ov-jump="${x.go}">${inner}</button>`;
  };
  const waiting = items.filter((x) => x.n).length;
  box.innerHTML = `<h2>${waiting ? L('Needs you today', '今天需要您处理') : L('Nothing is waiting for you', '目前没有等您处理的事项')}</h2><div class="ov-today-row">${items.filter((x) => x.n).map(item).join('')}${items.filter((x) => !x.n).map(item).join('')}</div>`;
}
function setBoardTab(name, remember = true) {
  if (!['today', 'insights', 'team'].includes(name)) name = 'today';
  document.body.dataset.ovTab = name;
  document.querySelectorAll('[data-ov-go]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.ovGo === name)));
  if (remember) { try { sessionStorage.setItem('ss-board-tab', name); } catch (e) { /* storage unavailable */ } }
}
function showBoardCard(id) {
  const card = id && document.getElementById(id);
  const owner = card && card.closest('[data-ov-tab]');
  if (!owner) return false;
  setBoardTab(owner.dataset.ovTab);
  requestAnimationFrame(() => card.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  return true;
}
(() => {
  let saved = 'today';
  try { saved = sessionStorage.getItem('ss-board-tab') || 'today'; } catch (e) { /* storage unavailable */ }
  setBoardTab(saved, false);
  if (location.hash) setTimeout(() => showBoardCard(location.hash.slice(1)), 400);      // links from the workstation open the right tab
})();
window.addEventListener('hashchange', () => showBoardCard(location.hash.slice(1)));
document.addEventListener('click', (event) => {
  const tab = event.target.closest('[data-ov-go]');
  if (tab) { setBoardTab(tab.dataset.ovGo); return; }
  const jump = event.target.closest('[data-ov-jump]');
  if (jump) showBoardCard(jump.dataset.ovJump);
});
setTimeout(renderToday, 0);      // after the card data below is declared
setTimeout(renderToday, 1500);      // once the follow-up board has loaded
/* Closed is not the same as recovered (scripts/recovery_check.py): how chats ended, in the customer's last words.
   Each flagged chat is one row: the last words first, then one button that puts it on the follow-up board. */
let recovery = null;
let recoveryBusy = '';
let recoveryError = '';
const recoveryOpen = new Set();      // "Show more" lists the reader has opened
function renderRecovery() {
  const box = document.getElementById('ov-recovery');
  if (!box) return;
  if (!recovery) { box.innerHTML = `<p class="fi-empty">${L('Not available · restart the backend.', '不可用 · 请重启后端。')}</p>`; return; }
  const r = recovery, onBoard = new Set(r.on_board || []);
  const row = (x) => {
    const done = onBoard.has(x.case_id), busy = recoveryBusy === x.case_id;
    return `<li class="rc-item${done ? ' done' : ''}"><div class="rc-text"><p class="rc-last">“${h(x.last_words)}”</p>
      <p class="pw-meta"><a href="/?workflow=multi-agent-v2&case=${encodeURIComponent(x.case_id)}">${h(x.case_id)}</a> · ${h(typeof label === 'function' ? label(x.subscene) : x.subscene)}${x.closed_on_paper ? ` <em class="pw-tag warn">${L('ticket closed', '工单已完结')}</em>` : ''}</p></div>
      ${done ? `<span class="pw-state ok">${L('On the follow-up board', '已在跟进看板')}</span>` : `<button type="button" class="pw-btn" data-rc-add="${h(x.case_id)}" ${busy ? 'disabled' : ''}>${L('Follow up', '加入跟进')}</button>`}</li>`;
  };
  /* A group that shows no rows up front is one line: its heading is the thing you click. */
  const group = (kind, title, rows, shown = 4) => (!rows.length ? '' : !shown
    ? `<section class="rc-group ${kind}"><details data-rc-more="${kind}" ${recoveryOpen.has(kind) ? 'open' : ''}><summary class="rc-h">${title} <span>${rows.length}</span></summary><ul class="rc-list">${rows.map(row).join('')}</ul></details></section>`
    : `<section class="rc-group ${kind}"><h3 class="rc-h">${title} <span>${rows.length}</span></h3><ul class="rc-list">${rows.slice(0, shown).map(row).join('')}</ul>
    ${rows.length > shown ? `<details data-rc-more="${kind}" ${recoveryOpen.has(kind) ? 'open' : ''}><summary>${L(`Show ${rows.length - shown} more`, `再显示 ${rows.length - shown} 个`)}</summary><ul class="rc-list">${rows.slice(shown).map(row).join('')}</ul></details>` : ''}</section>`);
  box.innerHTML = `${REVIEWER ? `<p class="pw-big"><b class="bad">${r.not_recovered_rows.length}</b> ${L('not recovered', '尚未恢复')} · <b class="warn">${r.waiting_rows.length}</b> ${L('waiting on a promise', '等待承诺兑现')}</p>` : ''}
    <p class="rc-sum">${L(`${r.recovered} of ${r.started_upset} upset customers recovered`, `${r.started_upset} 位不满的顾客中有 ${r.recovered} 位已恢复`)}${REVIEWER ? ` · ${L(`${r.closed_but_flagged} of the chats below have a closed ticket`, `下方会话中有 ${r.closed_but_flagged} 个工单已完结`)}` : ''}</p>
    ${recoveryError ? `<p class="pw-error">${h(recoveryError)}</p>` : ''}
    ${group('bad', L('Not recovered', '尚未恢复'), r.not_recovered_rows, REVIEWER ? 4 : 3)}${group('warn', L('Waiting on a promise', '等待承诺兑现'), r.waiting_rows, REVIEWER ? 4 : 0)}`;
}
function loadRecovery() {
  return fetch('/api/recovery', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => { recovery = d; renderRecovery(); renderToday(); }).catch(() => renderRecovery());
}
loadRecovery();
document.addEventListener('toggle', (event) => {
  const more = event.target.dataset && event.target.dataset.rcMore;
  if (more) { if (event.target.open) recoveryOpen.add(more); else recoveryOpen.delete(more); }
}, true);
document.addEventListener('click', (event) => {
  const add = event.target.closest('#ov-recovery [data-rc-add]');
  if (!add || recoveryBusy || !recovery) return;
  const x = [...recovery.not_recovered_rows, ...recovery.waiting_rows].find((row) => row.case_id === add.dataset.rcAdd);
  if (!x) return;
  recoveryBusy = x.case_id; recoveryError = ''; renderRecovery();
  const body = { case_id: x.case_id, reason: L(x.reason_en, x.reason_zh), next_action: L(x.next_en, x.next_zh), evidence_ids: [x.last_message_id] };
  fetch('/api/followups/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then((res) => (res.ok || res.status === 409 ? null : res.json().then((d) => { recoveryError = `${L('Not added', '未添加')}: ${d.error || res.status}`; })))
    .catch((e) => { recoveryError = `${L('Not added', '未添加')}: ${e.message}`; })
    .finally(() => { recoveryBusy = ''; return loadRecovery(); });
});
/* Seen across chats (scripts/pattern_watch.py): problems two or more customers reported on one batch or product.
   Each row leads with the problem and its size, then the customers' words and the first step. Staff approve or
   dismiss on the row; the prepared messages are one click away. Decided rows shrink to one line and sink. */
let patterns = null;
let patternBusy = '';
const patternOpen = new Set();       // rows whose "Messages and buyers" the reader has opened
function renderPatterns() {
  const box = document.getElementById('ov-patterns');
  if (!box) return;
  if (!patterns) { box.innerHTML = `<p class="fi-empty">${L('Not available · restart the backend.', '不可用 · 请重启后端。')}</p>`; return; }
  if (!patterns.signals.length) { box.innerHTML = `<p class="fi-empty">${L('No problem has been reported twice on one batch or product.', '目前没有同一批次或同一商品被两次反馈的问题。')}</p>`; return; }
  const day = (at) => new Date(String(at).replace(' ', 'T')).toLocaleDateString(L('en-GB', 'zh-CN'), { month: 'short', day: 'numeric' });
  const chat = (id) => `<a href="/?workflow=multi-agent-v2&case=${encodeURIComponent(id)}">${h(id)}</a>`;
  const english = !(typeof LANG !== 'undefined' && LANG === 'zh');
  const quote = (text, gloss) => `<blockquote>${h(text)}${english ? `<small>${h(gloss)}</small>` : ''}</blockquote>`;
  const said = (s) => `<ul class="pw-said">${s.reports.map((r) => `<li title="${h(r.said)}">${chat(r.case_id)}<time>${h(day(r.at))}</time><span>“${h(r.said)}”</span></li>`).join('')}</ul>`;
  const row = (s) => {
    const others = s.others_in_data.length + s.sample_buyers, d = s.decision, busy = patternBusy === s.id;
    const title = `${h(L(s.name_en, s.name_zh))} · ${h(s.product)}`;
    if (d) {
      return `<article class="pw-row decided"><p class="pw-oneline"><b>${title}</b><span class="pw-state${d.status === 'approved' ? ' ok' : ''}">${d.status === 'approved' ? L('Approved by staff', '客服已批准') : L('Dismissed by staff', '客服已忽略')}</span><button type="button" class="pw-link" data-pw="reopen" data-id="${h(s.id)}" ${busy ? 'disabled' : ''}>${L('Undo', '撤销')}</button></p></article>`;
    }
    return `<article class="pw-row"><header class="pw-h"><div><h3>${title}</h3>
        <p class="pw-big"><b>${s.reports.length}</b> ${L('reports', '次反馈')} → <b>${others}</b> ${L(others === 1 ? 'other buyer' : 'other buyers', '位其他购买者')}</p></div>
        <div class="pw-do"><button type="button" class="pw-btn primary" data-pw="approve" data-id="${h(s.id)}" ${busy ? 'disabled' : ''}>${L('Approve messages', '批准消息')}</button><button type="button" class="pw-btn" data-pw="dismiss" data-id="${h(s.id)}" ${busy ? 'disabled' : ''}>${L('Dismiss', '忽略')}</button></div></header>
      ${REVIEWER ? said(s) : ''}
      <p class="pw-first"><b>${L('First', '第一步')}</b> ${h(L(s.check_en, s.check_zh))}${s.batch_code ? ` <span class="pw-meta">${L('batch', '批次')} ${h(s.batch_code)}</span>` : ''}</p>
      <details data-pw-more="${h(s.id)}" ${patternOpen.has(s.id) ? 'open' : ''}><summary>${REVIEWER ? L('Messages and buyers', '消息与购买者') : L('What the customers said, messages, buyers', '顾客原话、消息与购买者')}</summary>
        ${REVIEWER ? '' : said(s)}
        <p class="pw-label">${L('To the other buyers', '发给其他购买者')}</p>${quote(s.messages.others_zh, s.messages.others_en)}
        <details class="pw-more"><summary>${L('Thank-you message, sent after the check', '核查后的致谢消息')}</summary>${quote(s.messages.thanks_zh, s.messages.thanks_en)}</details>
        <p class="pw-label">${L('Other buyers', '其他购买者')}</p><p class="pw-meta">${s.others_in_data.length ? `${L('In the data', '数据中')}: ${s.others_in_data.map((o) => chat(o.case_id)).join(' ')}` : L('None in the data', '数据中没有')}${s.sample_buyers ? ` · ${L(`${s.sample_buyers} sample buyers`, `${s.sample_buyers} 位示例购买者`)}` : ''}</p>
      </details></article>`;
  };
  const waiting = patterns.signals.filter((s) => !s.decision), decided = patterns.signals.filter((s) => s.decision);
  box.innerHTML = `<p class="pw-big"><b>${waiting.length}</b> ${L('to decide', '个待处理')}${decided.length ? ` <span class="pw-meta">· ${decided.length} ${L('decided', '个已处理')}</span>` : ''}</p>${waiting.map(row).join('')}${decided.map(row).join('')}`;
}
function loadPatterns() {
  return fetch('/api/patterns', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => { patterns = d; renderPatterns(); renderToday(); }).catch(() => renderPatterns());
}
loadPatterns();
document.addEventListener('toggle', (event) => {
  const more = event.target.dataset && event.target.dataset.pwMore;
  if (more) { if (event.target.open) patternOpen.add(more); else patternOpen.delete(more); }
}, true);
document.addEventListener('click', (event) => {
  const button = event.target.closest('#ov-patterns [data-pw]');
  if (!button || patternBusy) return;
  patternBusy = button.dataset.id; renderPatterns();
  fetch('/api/patterns/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: button.dataset.id, action: button.dataset.pw }) })
    .catch(() => null)
    .finally(() => { patternBusy = ''; return loadPatterns(); });
});
/* Team growth (scripts/team_growth.py): questions no specialist covers, drafts to review, and the grown team. */
let growth = null;
let growthBusy = '';
let growthError = '';
let growthNew = '';      // the branch that was just added: drawn in once
let growthView = 'tree';   // 'tree' (boxes top to bottom, the default) or 'graph' (live network)
try { if (localStorage.getItem('clearreply-team-picture') === 'graph') growthView = 'graph'; } catch (e) { /* storage unavailable: keep the default */ }
let growthLoopRun = '';   // 'draft' or 'approve': the steps of the loop that were just taken light up in turn
/* How the team grows, as a loop: notice -> draft -> approve -> join -> notice again. Each question is shown at the
   step it has really reached (from /api/team-growth). */
function growthLoop() {
  const need = growth.threshold;
  const steps = [
    { word: L('Notice', '发现'), who: L('automatic', '自动'),
      text: L('Customers ask something no specialist covers. The generalist answers, and chats of the same kind are counted.', '客户问到没有专员负责的问题。通用专员先回答，同类会话被计数。'),
      chips: growth.waiting.filter((g) => !g.ready).map((g) => ({ go: 'bud:' + g.label, text: `${g.label} · ${g.count}/${g.threshold}` })) },
    { word: L('Draft', '起草'), who: L('orchestrator agent', '协调智能体'), cls: 'lp-orch',
      text: L(`At ${need} chats of one kind, a manager clicks Draft and the orchestrator agent writes a new specialist from those chats. One model call.`, `同类会话满 ${need} 个后，经理点击“起草”，协调智能体根据这些会话写出一位新专员。一次模型调用。`),
      chips: growth.waiting.filter((g) => g.ready).map((g) => ({ go: 'bud:' + g.label, text: `${g.label} · ${L('ready to draft', '可以起草')}` })) },
    { word: L('Approve', '批准'), who: L('a manager', '经理'), cls: 'lp-human',
      text: L('A manager reads the draft and approves or rejects it. The decision is a person\'s: nothing joins the team without it.', '经理阅读草稿，决定批准或不采用。由人来决定：未经批准，任何专员都不会加入团队。'),
      chips: growth.candidates.map((c) => ({ go: 'spec:' + c.id, text: `${L(c.name_en, c.name_zh)} · ${L('waiting for you', '等您决定')}` })) },
    { word: L('Join', '加入'), who: L('automatic', '自动'),
      text: L('The new specialist joins the team and takes the next chat of that kind. New kinds of question start the loop again.', '新专员加入团队，处理下一个同类会话。新的问题类型会再次开始这个循环。'),
      chips: growth.active.map((c) => ({ go: 'spec:' + c.id, text: L(c.name_en, c.name_zh), gold: true })) },
  ];
  const order = growthLoopRun === 'draft' ? ['n0', 'a0', 'n1', 'a1', 'n2'] : growthLoopRun === 'approve' ? ['n2', 'a2', 'n3', 'a3', 'n0'] : [];
  const lit = (key) => (order.includes(key) ? ` lp-lit" style="animation-delay:${(order.indexOf(key) * 0.3).toFixed(1)}s` : '');
  const C = 160, R = 106, NR = 32;
  const at = (deg, r = R) => { const a = deg * Math.PI / 180; return `${(C + r * Math.cos(a)).toFixed(1)},${(C + r * Math.sin(a)).toFixed(1)}`; };
  const arcs = steps.map((_, i) => {
    const from = -90 + i * 90 + 23, to = -90 + (i + 1) * 90 - 29;
    return `<path class="lp-arc${lit('a' + i)}" d="M${at(from)} A${R},${R} 0 0 1 ${at(to)}"/><polygon class="lp-head${lit('a' + i)}" points="${at(to + 10)} ${at(to, R - 10)} ${at(to, R + 10)}"/>`;
  }).join('');
  const nodes = steps.map((st, i) => {
    const [x, y] = at(-90 + i * 90).split(',').map(Number);
    const top = st.cls === 'lp-human'
      ? `<circle class="lp-icon" cx="${x}" cy="${y - 13}" r="4"/><path class="lp-icon" d="M${x - 7.5},${y - 1} a7.5,6.5 0 0 1 15,0 z"/>`
      : '';
    const badge = st.chips.length ? `<g class="lp-badge"><circle cx="${x + 24}" cy="${y - 24}" r="11.5"/><text x="${x + 24}" y="${y - 19}">${st.chips.length}</text></g>` : '';
    return `<g class="lp-node ${st.cls || ''}${lit('n' + i)}"><circle cx="${x}" cy="${y}" r="${NR}"/>${top}<text x="${x}" y="${y + (st.cls === 'lp-human' ? 14 : 5)}">${h(st.word)}</text>${badge}</g>`;
  }).join('');
  const list = steps.map((st, i) => `<li class="lp-s${i + 1}" title="${h(st.text)}"><span class="lp-n">${i + 1}</span><div><b>${h(st.word)}</b><em class="lp-who">${h(st.who)}</em><p class="rv">${h(st.text)}</p>${st.chips.length ? `<div class="lp-chips">${st.chips.map((c) => `<button type="button" class="lp-chip${c.gold ? ' gold' : ''}" data-lp-go="${h(c.go)}">${h(c.text)}</button>`).join('')}</div>` : ''}</div></li>`).join('');
  const written = (growth.team || []).length;
  return `<div class="lp"><svg viewBox="0 0 320 320" role="img" aria-label="${h(L('The growth loop: notice, draft, approve, join, then notice again', '成长循环：发现、起草、批准、加入，然后再次发现'))}">
      ${arcs}${nodes}<g class="lp-mid"><text class="lp-big" x="${C}" y="${C + 8}">${growth.active.length}</text><text class="lp-cap" x="${C}" y="${C + 26}">${L('grown so far', '已生成的专员')}</text><text class="lp-cap" x="${C}" y="${C - 30}">${L(`${written} written by the team`, `团队编写 ${written} 位`)}</text></g>
    </svg><ol class="lp-steps">${list}</ol></div>`;
}
function growthSum() {
  const written = (growth.team || []).length, grown = growth.active.length;
  return `<p class="tg-sum">${L(`Team now: <b>${written}</b> written by the team${grown ? ` + <b>${grown}</b> grown from customer questions = <b>${written + grown}</b> specialists` : ' · none grown yet'}`,
    `当前团队：团队编写 <b>${written}</b> 位${grown ? ` + 由客户问题生成 <b>${grown}</b> 位 = 共 <b>${written + grown}</b> 位专员` : ' · 尚未生成新专员'}`)}</p>`;
}
/* The team picture: a live graph by default, with the tidy tree one click away. */
function growthPicture() {
  const graph = growthView === 'graph' && window.TeamGraph;
  const tab = (id, text) => `<button type="button" data-grow-view="${id}" aria-pressed="${(id === 'graph') === !!graph}">${text}</button>`;
  const head = `<div class="tg-head">${growthSum()}<div class="tg-switch" role="group" aria-label="${h(L('Team picture', '团队图'))}">${tab('tree', L('Tree', '树状图'))}${tab('graph', L('Network', '关系网'))}</div></div>`;
  if (!graph) return head + growthTree();
  const dot = (kind, text) => `<span class="tg-key tgx-key-${kind}"><i></i>${text}</span>`;
  return `${head}<div class="tgx"><canvas id="tgx-canvas" role="img" aria-label="${h(L('The specialist team as a graph: the orchestrator agent, its specialists, their tools and the chats new specialists grew from. The Tree view lists the same team as text.', '专员团队关系图：协调智能体、各专员、它们的工具，以及生成新专员的会话。树状图以文字列出同一团队。'))}"></canvas>
    <div class="tgx-zoom"><button type="button" data-tgx="in" aria-label="${h(L('Zoom in', '放大'))}">+</button><button type="button" data-tgx="out" aria-label="${h(L('Zoom out', '缩小'))}">−</button><button type="button" data-tgx="fit" aria-label="${h(L('Fit to view', '适应窗口'))}">⤢</button></div>
    <div class="tgx-info" id="tgx-info" aria-live="polite"></div></div>
    <p class="tg-keys">${dot('orch', L('orchestrator agent', '协调智能体'))}${dot('written', L('specialist written by the team', '团队编写的专员'))}${dot('grown', L('grown and approved', '已生成并获批准'))}${dot('draft', L('draft waiting for approval', '草稿待批准'))}${dot('bud', L('question still being counted', '仍在累计的问题'))}${dot('tool', L('tool', '工具'))}${dot('chat', L('chat', '会话'))}</p>`;
}
/* Plain words for each tool, and where its records come from. */
const TOOL_WORDS = {
  lookup_policy: ['shop policy', '店铺政策', 'Searches the sample shop policy the team wrote.', '查询团队整理的示例店铺政策。', 'team file', '团队文件'],
  get_customer_history: ['customer history', '客户历史', 'Earlier chats, orders and tickets from the same customer.', '同一客户此前的会话、订单和工单。', 'hackathon data', '赛题数据'],
  search_sources: ['laws and guidance', '法规资料', 'Searches curated public laws, regulations and guidance.', '查询整理好的公开法律法规和指引。', 'team file', '团队文件'],
  get_member_account: ['member account', '会员账户', 'Member tier, points and past orders.', '会员等级、积分和历史订单。', 'demo system', '演示系统'],
  get_product_info: ['product info', '产品信息', 'The catalogue entry for a product.', '产品目录中的条目。', 'demo system', '演示系统'],
  get_price_history: ['price history', '价格记录', 'The listed price of the ordered product over time.', '所购产品的历史标价。', 'demo system', '演示系统'],
  get_refund_record: ['refund record', '退款记录', 'Refund, price-protection and return records for an order.', '订单的退款、保价和退货记录。', 'demo system', '演示系统'],
  get_tracking: ['parcel tracking', '物流跟踪', 'Courier tracking events for an order.', '订单的快递跟踪记录。', 'demo system', '演示系统'],
  get_fulfilment_record: ['packing record', '发货记录', 'The warehouse packing record and batch code for an order.', '订单的仓库打包记录和批次号。', 'demo system', '演示系统'],
  get_stock: ['stock', '库存', 'Sellable stock for a product on this chat\'s orders.', '本会话订单所涉产品的可售库存。', 'demo system', '演示系统'],
  get_related_products: ['related products', '相关产品', 'Products related to the one being discussed.', '与所讨论产品相关的产品。', 'demo system', '演示系统'],
};
const toolWord = (t) => (TOOL_WORDS[t] ? L(TOOL_WORDS[t][0], TOOL_WORDS[t][1]) : t);
const shortName = (s) => L(String(s.name_en || '').replace(/\s+specialist$/i, ''), s.name_zh);
/* The team as a tree, top to bottom: a chat comes in, the orchestrator agent picks specialists, each has its tools.
   Point at a box or a tool to see what it does; click to keep it open. */
function growthTree() {
  const tools = (list) => ((list || []).length ? `<div class="tt-tools"><em>${L('Tools', '工具')}</em>${list.map((t) => `<button type="button" class="tt-tool" data-tt="tool:${h(t)}">${h(toolWord(t))}</button>`).join('')}</div>` : '');
  const col = (kind, id, box, under = '') => `<div class="tt-col tt-${kind}${id === growthNew ? ' tt-new' : ''}" data-col="${h(id)}">${box}${under}</div>`;
  const chats = (n) => L(`from ${n} chat${n === 1 ? '' : 's'}`, `来自 ${n} 个会话`);
  const cols = [
    ...(growth.team || []).map((s) => col('written', s.id, `<button type="button" class="tt-box" data-tt="spec:${h(s.id)}"><b>${h(shortName(s))}</b></button>`, tools(s.tools))),
    ...growth.active.map((s) => col('grown', s.id, `<button type="button" class="tt-box" data-tt="spec:${h(s.id)}"><small class="tt-badge">${L('New', '新增')}</small><b>${h(shortName(s))}</b><span>${chats((s.grown_from || []).length)}</span></button>`, tools(s.tools))),
    ...growth.candidates.map((s) => col('draft', s.id, `<button type="button" class="tt-box" data-tt="spec:${h(s.id)}"><small class="tt-badge">${L('Draft', '草稿')}</small><b>${h(shortName(s))}</b><span>${L('waiting for approval', '待批准')}</span></button>`, tools(s.tools))),
    ...growth.waiting.map((g) => col('bud', 'bud:' + g.label, `<button type="button" class="tt-box" data-tt="bud:${h(g.label)}"><b>${h(g.label)}</b><span>${g.count} / ${g.threshold} ${L('chats', '个会话')}</span><i class="tt-bar"><u style="width:${Math.min(100, Math.round((g.count / g.threshold) * 100))}%"></u></i></button>`)),
  ];
  const key = (kind, text) => `<span class="tg-key tg-key-${kind}"><i></i>${text}</span>`;
  return `<div class="tt" id="tt"><div class="tt-scroll"><div class="tt-inner" style="--tt-n:${cols.length}">
      <div class="tt-flow">
        <div class="tt-side"><div class="tt-box tt-io"><b>${L('A chat comes in', '会话进入')}</b><span>${L('Staff click Analyse.', '客服点击“分析”。')}</span></div><i class="tt-arrow">→</i></div>
        <button type="button" class="tt-box tt-orch" data-tt="orch"><b>${L('Orchestrator agent', '协调智能体')}</b><span>${L('Picks every specialist the chat needs.', '挑选会话需要的所有专员。')}</span></button>
        <div class="tt-side"><i class="tt-arrow">→</i><div class="tt-box tt-io"><b>${L('Staff review', '人工审核')}</b><span>${L('One analysis and a draft reply. Nothing is sent automatically.', '一份分析和回复草稿。不会自动发送。')}</span></div></div>
      </div>
      <div class="tt-trunk"></div>
      <div class="tt-row">${cols.join('')}</div>
    </div></div>
    <div class="tt-detail" id="tt-detail" aria-live="polite"></div></div>
    <p class="tg-keys">${key('written', L('written by the team', '团队编写'))}${key('grown', L('grown and approved', '已生成并获批准'))}${key('draft', L('draft waiting for approval', '草稿待批准'))}${key('bud', L('question still being counted', '仍在累计的问题'))}</p>`;
}
let ttHover = '';     // the box or tool under the pointer
let ttPinned = '';    // the one a click keeps open
function ttDetail(type, id) {
  const link = (c) => `<a href="/?workflow=multi-agent-v2&case=${encodeURIComponent(c)}">${h(c)}</a>`;
  const words = (list) => (list || []).map((t) => h(toolWord(t))).join(L(', ', '、'));
  const everyone = [...(growth.team || []).map((s) => ({ ...s, kind: 'written' })), ...growth.active.map((s) => ({ ...s, kind: 'grown' })), ...growth.candidates.map((s) => ({ ...s, kind: 'draft' }))];
  if (type === 'orch') return `<b>${L('Orchestrator agent', '协调智能体')}</b> · ${L('Reads each chat and picks every specialist it needs; there is no limit on how many. A fixed rule in the code always adds Health and safety when a chat mentions health. The findings are then combined into one analysis for staff.', '阅读每个会话并挑选所需的全部专员，数量不设上限。代码中的固定规则会在会话提到健康问题时始终加入健康安全专员。随后各专员的结论汇总为一份分析，交给客服。')}`;
  if (type === 'spec') {
    const s = everyone.find((x) => x.id === id);
    if (!s) return '';
    const origin = s.kind === 'written' ? L('written by the team', '团队编写')
      : s.kind === 'grown' ? L(`grown from ${(s.grown_from || []).length} customer chats and approved by a manager`, `由 ${(s.grown_from || []).length} 个客户会话生成，经经理批准`)
        : L(`drafted from ${(s.grown_from || []).length} customer chats · waiting for your approval below`, `由 ${(s.grown_from || []).length} 个客户会话起草 · 请在下方批准`);
    return `<b>${h(L(s.name_en, s.name_zh))}</b> · ${origin}<br>${L('Handles', '负责')}: ${h(s.covers || '')}<br>${L('Tools', '工具')}: ${words(s.tools)}${s.kind === 'written' ? '' : `<br>${L('Chats it came from', '来源会话')}: <span class="ov-rt-cases">${(s.grown_from || []).map(link).join(' ')}</span>`}`;
  }
  if (type === 'tool') {
    const users = everyone.filter((s) => (s.tools || []).includes(id));
    const w = TOOL_WORDS[id];
    return `<b>${h(toolWord(id))}</b> <code>${h(id)}</code>${w ? ` · ${L(w[2], w[3])} ${L('Source', '来源')}: ${L(w[4], w[5])}.` : ''}<br>${L(`Used by ${users.length} of ${everyone.length} specialists`, `${everyone.length} 位专员中有 ${users.length} 位使用`)}: ${users.map((s) => h(shortName(s))).join(L(', ', '、'))}`;
  }
  if (type === 'bud') {
    const g = growth.waiting.find((x) => x.label === id);
    if (!g) return '';
    return `<b>“${h(g.label)}”</b> · ${L('No specialist covers this yet, so the generalist answers these chats for now.', '目前没有专员负责，暂时由通用专员回答这类会话。')}<br>${L(`${g.count} of ${g.threshold} chats counted`, `已累计 ${g.count}/${g.threshold} 个会话`)}: <span class="ov-rt-cases">${g.cases.map(link).join(' ')}</span><br>${g.ready ? L('Ready: use the Draft button below.', '已达到数量：可使用下方的起草按钮。') : L(`At ${g.threshold}, a Draft button appears below.`, `满 ${g.threshold} 个后，下方会出现起草按钮。`)}`;
  }
  return '';
}
function ttApply() {
  const root = document.getElementById('tt');
  if (!root) return;
  let key = ttHover || ttPinned;
  let [type, ...rest] = key.split(':');
  let detail = key ? ttDetail(type, rest.join(':')) : '';
  if (key && !detail) { if (key === ttPinned) ttPinned = ''; key = ''; type = ''; }      // it is no longer on the board
  const id = key.slice(type.length + 1);
  root.classList.toggle('tt-focus', !!key && type !== 'orch');
  root.querySelectorAll('.tt-col').forEach((c) => {
    const on = type === 'tool' ? !!c.querySelector(`.tt-tool[data-tt="${CSS.escape(key)}"]`) : type === 'spec' ? c.dataset.col === id : c.dataset.col === key;
    c.classList.toggle('tt-on', on);
  });
  root.querySelectorAll('.tt-tool').forEach((t) => t.classList.toggle('tt-hit', type === 'tool' && t.dataset.tt === key));
  root.querySelectorAll('[data-tt]').forEach((b) => b.classList.toggle('tt-sel', !!ttPinned && b.dataset.tt === ttPinned));
  document.getElementById('tt-detail').innerHTML = detail || `<span class="ai-muted">${typeof DEV_VIEW !== 'undefined' && DEV_VIEW ? L('Point at a box to see what it does, or at a tool to see who shares it. Click to keep it open.', '将鼠标移到方框上查看它的职责，移到工具上查看哪些专员共用它。点击可保持显示。') : L('Point at a box to see what it does. Click to keep it open.', '将鼠标移到方框上查看它的职责。点击可保持显示。')}</span>`;
}
const ttPoint = (event) => {
  const hit = event.target.closest && event.target.closest('#tt [data-tt]');
  const key = hit ? hit.dataset.tt : '';
  if (key !== ttHover) { ttHover = key; ttApply(); }
};
document.addEventListener('mouseover', ttPoint);
document.addEventListener('focusin', ttPoint);
/* The same chat, answered before and after a grown specialist existed. Shows what each recorded; it is not a score. */
function growthBeforeAfter(s) {
  if (s.status !== 'active') return '';
  const when = (at) => new Date(at).toLocaleString(L('en-GB', 'zh-CN'), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const link = (id) => `<a href="/?workflow=multi-agent-v2&case=${encodeURIComponent(id)}">${h(id)}</a>`;
  const pair = s.before_after;
  if (!pair) {
    return `<p class="ai-muted">${L(`Chats handled since it joined: ${s.handled}.`, `加入后已处理 ${s.handled} 个会话。`)} ${L('To see the same chat before and after, open one of the chats it grew from and analyse it again:', '想看同一会话的前后对比，请打开它来源的任一会话并重新分析：')} <span class="ov-rt-cases">${(s.grown_from || []).slice(0, 3).map(link).join(' ')}</span></p>`;
  }
  const side = (cls, title, who, x) => `<div class="ov-ba-side ${cls}"><h4>${title}</h4><p class="ai-muted">${who} · ${h(when(x.at))}</p>
    <ul>${x.points.map((p) => `<li>${h(p)}</li>`).join('') || `<li class="ai-muted">${L('No findings recorded.', '未记录要点。')}</li>`}</ul>
    <p class="ai-muted">${L('Tools used', '使用的工具')}: ${x.lookups.length ? x.lookups.map((t) => `<code>${h(t)}</code>`).join(' ') : L('none', '无')} · ${L('left for staff to check', '留给人工核对')}: ${x.checks.length}</p></div>`;
  return `<div class="ov-ba"><h4>${L('Same chat, before and after', '同一会话的前后对比')} · ${link(pair.case_id)}</h4><div class="ov-ba-grid">
    ${side('before', L('Before', '之前'), L('No specialist covered it · the generalist answered', '当时没有专员负责 · 由通用专员回答'), pair.before)}
    ${side('after', L('After', '之后'), h(L(s.name_en, s.name_zh)), pair.after)}</div>
    <p class="ai-muted">${L(`Chats handled since it joined: ${s.handled}. This shows what each one recorded. It is not a quality score.`, `加入后已处理 ${s.handled} 个会话。此处仅展示双方各自记录的内容，并非质量评分。`)}</p></div>`;
}
function renderGrowth() {
  const box = document.getElementById('ov-growth');
  if (!box) return;
  if (!growth) { box.innerHTML = `<p class="fi-empty">${L('Team growth record unavailable · restart the backend.', '团队成长记录不可用 · 请重启后端。')}</p>`; return; }
  const chats = (ids) => ids.map((id) => `<a href="/?workflow=multi-agent-v2&case=${encodeURIComponent(id)}">${h(id)}</a>`).join(' ');
  const waiting = growth.waiting.length ? growth.waiting.map((g) => {
    const pct = Math.min(100, Math.round((g.count / g.threshold) * 100));
    const busy = growthBusy === 'draft:' + g.label;
    return `<div class="ov-grow-row${g.ready ? ' ready' : ''}"><div class="ov-grow-head"><strong>${h(g.label)}</strong><span>${g.count} / ${g.threshold} ${L('conversations', '个会话')}</span></div>
      <div class="ov-grow-bar"><i style="width:${pct}%"></i></div><div class="ov-rt-cases">${chats(g.cases)}</div>
      ${g.ready ? `<button type="button" data-grow-draft="${h(g.label)}" ${busy ? 'disabled' : ''}>${busy ? L('Drafting…', '正在起草…') : (REVIEWER ? L('Draft a specialist · 1 billable call', '起草专员 · 1 次计费调用') : L('Draft a specialist', '起草专员'))}</button>` : `<p class="ai-muted">${L(`${g.threshold - g.count} more before a specialist is proposed.`, `还差 ${g.threshold - g.count} 个会话才会提议新增专员。`)}</p>`}</div>`;
  }).join('') : `<p class="fi-empty">${L('No uncovered questions yet. Analyse a conversation with the specialist team; when the generalist answers, it is counted here.', '暂无未覆盖的问题。用专员团队分析会话；由通用专员回答时会记在这里。')}</p>`;
  const card = (s) => {
    const busy = growthBusy.endsWith(':' + s.id);
    const buttons = s.status === 'candidate'
      ? `<button type="button" data-grow-decide="approve" data-id="${h(s.id)}" ${busy ? 'disabled' : ''}>${L('Approve: add to the team', '批准：加入团队')}</button><button type="button" class="quiet" data-grow-decide="reject" data-id="${h(s.id)}" ${busy ? 'disabled' : ''}>${L('Reject', '不采用')}</button>`
      : s.status === 'active' ? `<button type="button" class="quiet" data-grow-decide="remove" data-id="${h(s.id)}" ${busy ? 'disabled' : ''}>${L('Remove from the team', '从团队移除')}</button>` : '';
    return `<div class="ov-grow-spec ${h(s.status)}"><div class="ov-grow-head"><strong>${h(L(s.name_en, s.name_zh))}</strong><span>${h({ candidate: L('Draft: waiting for your approval', '草稿：待您批准'), active: L('On the team', '已加入团队'), removed: L('Removed', '已移除') }[s.status] || s.status)}</span></div>
      <p class="ov-grow-line">${L('Can check', '可查询')}: ${(s.tools || []).map((t) => h(toolWord(t))).join(L(', ', '、'))} · ${L(`from ${(s.grown_from || []).length} chats`, `来自 ${(s.grown_from || []).length} 个会话`)}${s.status === 'active' ? ` · ${L(`${s.handled || 0} handled since`, `加入后已处理 ${s.handled || 0} 个`)}` : ''}</p>
      <details class="ov-grow-more" ${s.status === 'candidate' ? 'open' : ''}><summary>${L('What it covers, its rules and source chats', '负责范围、规则与来源会话')}</summary>
      <p>${h(s.covers)}</p>
      <p class="ai-muted">${L('Grown from', '来源')}: “${h(s.label)}” · ${chats(s.grown_from || [])}${s.draft ? `<span class="rv"> · ${L('drafted in', '起草用时')} ${h(s.draft.seconds)}${L(' s', ' 秒')}${s.draft.usage && s.draft.usage.total_tokens ? ` · ${h(s.draft.usage.total_tokens)} tokens` : ''}</span>` : ''}</p>
      <p class="ai-muted rv">${L('Can check', '可查询')}: ${(s.tools || []).map((t) => `${h(toolWord(t))}<code class="rv"> ${h(t)}</code>`).join(L(', ', '、'))}${(s.policy_lines || []).length ? `<span class="rv"> · ${L('policy lines', '政策条目')}: ${s.policy_lines.map((t) => `<code>${h(t)}</code>`).join(' ')}</span>` : ''} · ${L('read-only', '只读')}</p>
      ${growthBeforeAfter(s)}<pre>${h(s.rules)}</pre></details>${buttons ? `<div class="ov-grow-actions">${buttons}</div>` : ''}</div>`;
  };
  const section = (title, items) => (items.length ? `<h3 class="ov-learn-h">${title} <small>${items.length}</small></h3>${items.map(card).join('')}` : '');
  box.innerHTML = `${growthError ? `<p class="fatal">${h(growthError)}</p>` : ''}${growthLoop()}${growthPicture()}
    <h3 class="ov-learn-h">${L('Questions no specialist covers yet', '暂无专员负责的问题')}</h3>${waiting}
    ${section(L('Drafts waiting for your approval', '待您批准的草稿'), growth.candidates)}${section(L('Grown specialists on the team', '已加入团队的新专员'), growth.active)}${section(L('Removed', '已移除'), growth.removed)}`;
  if (growthView === 'graph' && window.TeamGraph) {
    TeamGraph.mount(document.getElementById('tgx-canvas'), document.getElementById('tgx-info'), growth,
      { L, pulse: growthNew, openChat: (id) => { location.href = `/?workflow=multi-agent-v2&case=${encodeURIComponent(id)}`; } });
  }
  ttApply();
  const added = document.querySelector('.tt-col.tt-new');
  if (added) { const view = added.closest('.tt-scroll'); view.scrollLeft = added.offsetLeft - view.clientWidth / 2; }
}
function loadGrowth() {
  return fetch('/api/team-growth', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => { growth = d; renderGrowth(); renderToday(); }).catch(() => renderGrowth());
}
function growthPost(path, body, tag) {
  growthBusy = tag; growthError = ''; renderGrowth();
  return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then((r) => r.json().then((d) => { if (!r.ok) throw new Error(d.error || 'failed'); return d; }))
    .then((d) => {
      if (tag.startsWith('draft:') || tag.startsWith('approve:')) {
        growthNew = d.id;
        ttPinned = 'spec:' + d.id;      // the tree opens the new specialist's story
        growthLoopRun = tag.startsWith('draft:') ? 'draft' : 'approve';
        setTimeout(() => { growthNew = ''; growthLoopRun = ''; }, 4000);
        document.getElementById('ov-growth-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    })
    .catch((e) => { growthError = `${L('Not done', '未完成')}: ${e.message}`; })
    .finally(() => { growthBusy = ''; return loadGrowth(); });
}
loadGrowth();
document.addEventListener('click', (event) => {
  const view = event.target.closest('[data-grow-view]');
  if (view) {
    growthView = view.dataset.growView;
    try { localStorage.setItem('clearreply-team-picture', growthView); } catch (e) { /* storage unavailable */ }
    renderGrowth();
    return;
  }
  const go = event.target.closest('[data-lp-go]');
  if (go) {      // a question or specialist on the loop: open its story in the tree
    growthView = 'tree'; ttPinned = go.dataset.lpGo; renderGrowth();
    document.getElementById('tt')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  const box = event.target.closest('#tt [data-tt]');
  if (box) { ttPinned = ttPinned === box.dataset.tt ? '' : box.dataset.tt; ttApply(); return; }
  const zoom = event.target.closest('[data-tgx]');
  if (zoom && window.TeamGraph) { if (zoom.dataset.tgx === 'fit') TeamGraph.reset(); else TeamGraph.zoom(zoom.dataset.tgx === 'in' ? 1.25 : 0.8); return; }
  const draft = event.target.closest('[data-grow-draft]');
  if (draft) {
    const label = draft.dataset.growDraft;
    if (!window.confirm(L(`Draft a specialist for “${label}”? 1 billable Qwen call. Nothing joins the team until you approve it.`, `要为“${label}”起草一位专员吗？1 次计费 Qwen 调用。经您批准前不会加入团队。`))) return;
    growthPost('/api/team-growth/draft', { label, confirm_paid: true }, 'draft:' + label);
    return;
  }
  const decide = event.target.closest('[data-grow-decide]');
  if (decide) growthPost('/api/team-growth/' + decide.dataset.growDecide, { id: decide.dataset.id }, decide.dataset.growDecide + ':' + decide.dataset.id);
});
onLangChange(() => { render(); renderReview(); renderLearning(); renderGrowth(); renderPatterns(); renderRecovery(); renderToday(); renderManage(); });
renderReview();
load().catch(() => { document.getElementById('ov-tiles').innerHTML = `<p class="fatal">${L('Could not load the dataset. Open this page through the ClearReply backend.', '无法加载数据集。请通过清答后端打开此页面。')}</p>`; });
