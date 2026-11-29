/* Two problems, one reply (specialist team, workflow multi-agent-v2 only).
   Makes visible what the team already does: the orchestrator agent splits a chat into parts, each part goes to its
   own specialist, and the findings are combined into one reply. Three views, all drawn from the run's own data:
   1. a strip above the result: the data's single category beside the parts ClearReply found;
   2. a tag on each customer message showing which specialist was given it;
   3. lanes, one per specialist, side by side and joining into one reply (live while the analysis runs).
   Nothing here calls a model or changes the analysis. Loaded after checked-panel.js, whose panel it sits above. */
(function () {
  'use strict';
  if (typeof workflowId === 'undefined' || workflowId !== 'multi-agent-v2' || typeof window.checkedForYou !== 'function') return;
  const TOOLS = {
    lookup_policy: ['shop policy', '店铺政策'], get_customer_history: ['customer history', '客户历史'], search_sources: ['laws and guidance', '法规资料'],
    get_member_account: ['member account', '会员账户'], get_product_info: ['product info', '产品信息'], get_price_history: ['price history', '价格记录'],
    get_refund_record: ['refund record', '退款记录'], get_tracking: ['parcel tracking', '物流跟踪'], get_fulfilment_record: ['packing record', '发货记录'],
    get_stock: ['stock', '库存'], get_related_products: ['related products', '相关产品'],
  };
  const safe = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const toolName = (t) => (TOOLS[t] ? L(TOOLS[t][0], TOOLS[t][1]) : t);
  const nameOf = (m) => L(m.name, m.name_zh);
  const base = window.checkedForYou;
  let liveWorkflow = null;       // the run in progress, so message tags can show before the result arrives

  /* One entry per specialist on this chat, in the order the orchestrator agent chose them. */
  function team(w) {
    const chosen = (w.live && w.live.chosen) || [];
    const route = new Map(((w.routing && w.routing.specialists) || chosen).map((p) => [p.id, p]));
    const reports = new Map((w.specialists || []).map((s) => [s.id, s]));
    const order = [...new Set((chosen.length ? chosen : w.specialists || []).map((s) => s.id))];
    return order.map((id, i) => {
      const r = reports.get(id) || {}, p = route.get(id) || {}, c = chosen.find((x) => x.id === id) || {};
      const used = [...new Set((r.tool_results || []).map((t) => t.tool))];
      return { id, i, name: r.name || c.name || id, name_zh: r.name_zh || c.name_zh || r.name || c.name || id, issue: r.issue_type || '', tools: used,
        started: reports.has(id), done: w.live ? reports.has(id) && !r.partial : true, rule: (p.added_by || c.added_by) === 'fixed rule',
        evidence: p.evidence_ids || c.evidence_ids || [], words: p.words || c.words || [] };
    });
  }

  function strip(members) {
    const n = members.length;
    const c = typeof activeCase !== 'undefined' && activeCase ? activeCase : null;
    const category = c && !c.synthetic && !c.mcp_demo ? (c.subscene || c.scene) : '';
    const filed = category ? L(`The data files this chat under 1 category (${typeof label === 'function' ? label(category) : category}).`, `数据把这个会话归为 1 个类别（${category}）。`) : '';
    const found = n > 1
      ? L(`ClearReply found <b>${n} parts</b> → <b>${n} specialists</b> → <b>1 reply</b>`, `清答发现 <b>${n} 个部分</b> → <b>${n} 位专员</b> → <b>1 次回复</b>`)
      : L('<b>1 part</b> → <b>1 specialist</b> → <b>1 reply</b>', '<b>1 个部分</b> → <b>1 位专员</b> → <b>1 次回复</b>');
    const chips = members.map((m) => `<span class="ts-chip ts-c${m.i % 4}">${m.issue ? `<b>${safe(m.issue)}</b> · ` : ''}${safe(nameOf(m))}${m.rule ? ` <em>${L('fixed health rule', '固定健康规则')}</em>` : ''}</span>`).join('');
    return `<section class="ts-strip${n > 1 ? ' many' : ''}"><p>${safe(filed)} ${found}</p><div class="ts-chips">${chips}</div></section>`;
  }

  function lanes(w, members) {
    const stage = w.live ? w.live.stage : 'done';
    if (!members.length) {
      return `<section class="ts-lanes"><p class="ts-top busy">${L('Orchestrator agent is reading the chat and choosing specialists', '协调智能体正在阅读会话并挑选专员')}<i></i></p></section>`;
    }
    const n = members.length;
    const lane = (m) => {
      const state = m.done ? 'done' : 'busy';
      const status = m.done ? L(`done · ${m.tools.length} kind${m.tools.length === 1 ? '' : 's'} of record checked`, `完成 · 查询了 ${m.tools.length} 类记录`)
        : m.started ? L('checking records', '正在查询记录') : L('starting', '准备中');
      return `<div class="ts-lane ts-c${m.i % 4} ${state}"><b>${safe(nameOf(m))}</b><em>${status}${m.done ? '' : '<i></i>'}</em>
        ${m.issue ? `<p>${safe(m.issue)}</p>` : ''}<ul>${m.tools.map((t) => `<li>${safe(toolName(t))}</li>`).join('')}</ul></div>`;
    };
    const joined = stage === 'done' ? L('Combined into 1 analysis and 1 draft reply for staff to review', '汇总为 1 份分析和 1 条回复草稿，交给客服审核')
      : stage === 'combining' ? L('Combining the findings into one reply', '正在把各专员的结论汇总成一条回复') : L('Then: combined into one reply', '随后：汇总成一条回复');
    return `<section class="ts-lanes"><p class="ts-top">${L(`Orchestrator agent split this chat into ${n} part${n === 1 ? '' : 's'}`, `协调智能体把这个会话分成了 ${n} 个部分`)}${n > 1 ? ` · ${L('working at the same time', '同时处理')}` : ''}</p>
      <div class="ts-row">${members.map(lane).join('')}</div>
      <p class="ts-join ${stage === 'done' ? 'done' : stage === 'combining' ? 'busy' : 'wait'}">${joined}${stage === 'combining' ? '<i></i>' : ''}</p></section>`;
  }

  /* Tag each customer message with the specialist the orchestrator agent gave it to (two or more specialists only). */
  function paintTags() {
    document.querySelectorAll('#messages .ts-tag').forEach((x) => x.remove());
    const c = typeof activeCase !== 'undefined' && activeCase ? activeCase : null;
    if (!c || typeof aiByCase === 'undefined') return;
    const state = aiByCase.get(c.id);
    const w = state && state.status === 'success' && state.data && state.data.workflow ? state.data.workflow
      : state && state.status === 'loading' && liveWorkflow && liveWorkflow.caseId === c.id ? liveWorkflow.w : null;
    if (!w || w.id !== 'multi-agent-v2') return;
    const members = team(w);
    if (members.length < 2) return;
    const customer = [...document.querySelectorAll('#messages .message:not(.agent)')];
    members.forEach((m) => {
      const targets = new Set();
      m.evidence.forEach((id) => { const el = document.getElementById('message-' + id); if (el && !el.classList.contains('agent')) targets.add(el); });
      if (m.words.length) customer.forEach((el) => { const text = (el.querySelector('.bubble') || el).textContent; if (m.words.some((word) => text.includes(word))) targets.add(el); });
      targets.forEach((el) => {
        const meta = el.querySelector('.message-meta');
        if (meta) meta.insertAdjacentHTML('beforeend', `<em class="ts-tag ts-c${m.i % 4}" title="${safe(L('The orchestrator agent gave this message to this specialist', '协调智能体把这条消息交给了这位专员'))}">→ ${safe(nameOf(m))}</em>`);
      });
    });
  }

  window.checkedForYou = function (result) {
    const w = result && result.workflow;
    const rest = base.apply(this, arguments);
    if (!w || w.id !== 'multi-agent-v2') return rest;
    const members = team(w);
    if (w.live) {
      liveWorkflow = { caseId: typeof activeCase !== 'undefined' && activeCase ? activeCase.id : '', w };
      setTimeout(paintTags, 0);
      return lanes(w, members) + rest;
    }
    setTimeout(paintTags, 0);
    return (members.length ? strip(members) + (members.length > 1 ? lanes(w, members) : '') : '') + rest;
  };

  const box = document.getElementById('messages');
  if (box && window.MutationObserver) new MutationObserver(() => paintTags()).observe(box, { childList: true });   // the chat was redrawn
})();
