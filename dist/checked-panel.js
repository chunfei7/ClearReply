/* "Checked for you" panel (18 Nov 2026). Shows staff which business records the specialist team looked up
   for this case, what each lookup returned, and what still needs a person. Built only from the saved
   workflow result (tool_results, checks_needed): it makes no calls and decides nothing. */
(function () {
  const SYSTEMS = {
    get_refund_record: ['Refund system', '退款系统'],
    get_tracking: ['Logistics tracking', '物流跟踪'],
    get_fulfilment_record: ['Warehouse packing record', '仓库发货记录'],
    get_price_history: ['Price history', '价格记录'],
    get_stock: ['Stock', '库存'],
    get_related_products: ['Catalogue match for this customer', '按客户匹配的商品'],
    get_member_account: ['Membership account', '会员账户'],
    get_product_info: ['Product catalogue', '商品目录'],
    get_customer_history: ['Customer history', '客户历史'],
    lookup_policy: ['Shop policy', '店铺政策'],
    search_sources: ['Laws and guidance', '法规与指引'],
  };
  const REFUND_TYPE = { refund: ['Refund', '退款'], return: ['Return', '退货'], price_protection: ['Price protection', '价保'], shipping_fee_claim: ['Return shipping-fee claim', '退货运费报销'], refund_only_request: ['Refund-only request', '仅退款申请'], after_sales_window: ['After-sales window', '售后期'] };
  const STATUS = { submitted: ['submitted', '已提交'], pending: ['pending', '处理中'], pending_investigation: ['pending investigation', '待核查'], approved: ['approved', '已批准'], approved_processing: ['approved, payout not recorded', '已批准，尚无打款记录'], paid_to_original_method: ['paid out to the original method', '已原路打款'], no_claim_found: ['no claim found', '未找到申请'], under_review: ['under review', '审核中'], under_merchant_review: ['waiting for a merchant decision', '待商家处理'], parcel_refused_in_transit_back: ['refused, on its way back', '已拒收，退回途中'], rejected: ['rejected', '已拒绝'], closed: ['closed', '已关闭'], completed: ['completed', '已完成'] };
  /* Fixed limit notes written by the demo business system (scripts/business_records.py). */
  const LIMITS_ZH = {
    'Shows recorded statuses only. It does not show money arriving in the customer account, the cause of a delay, or a future date.': '仅显示已记录的状态，不代表款项已到账，也不说明延迟原因或未来日期。',
    'Courier events only. A signed status does not prove the customer received the parcel.': '仅为快递节点。显示已签收不代表客户确实收到包裹。',
    'Shows what the warehouse scanned at packing. It does not show what the customer received or who is at fault.': '仅显示仓库打包时扫描的内容，不代表客户实际收到的情况，也不说明责任归属。',
    'Listed prices only. It does not show coupons the customer used, the price-protection terms on the page, or whether a claim qualifies.': '仅为标价记录，不包含客户使用的优惠券、页面上的价保条款，也不说明申请是否符合条件。',
    'A demo snapshot. Stock is not reserved, and it does not mean a resend has been approved.': '模拟库存快照。库存未预留，也不代表已批准补发。',
    'Matched by routine step, category, purchase history and stock only. The catalogue has no ingredient or skin-suitability data, so this is not skin advice. Demo records.': '仅按使用步骤、品类、购买记录和库存匹配。商品目录没有成分或肤质适用信息，因此这不是护肤建议。模拟记录。',
    'Demo account. Benefits listed are demo rules, not L’Oréal membership terms.': '模拟账户。所列权益为模拟规则，不是欧莱雅会员条款。',
  };
  const e = (v) => (typeof esc === 'function' ? esc(v) : String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));
  const tail = (id) => { const s = String(id || ''); return s.length > 6 ? '…' + s.slice(-6) : s; };
  const word = (map, key) => (map[key] ? L(map[key][0], map[key][1]) : String(key ?? ''));
  const args = (raw) => { try { return typeof raw === 'string' ? JSON.parse(raw || '{}') : raw || {}; } catch (_) { return {}; } };

  /* One lookup -> {found, lines, ids}. Only fields the record actually holds are shown. */
  function facts(tool, r, a) {
    const ids = [];
    const push = (id) => { if (id && !ids.includes(id)) ids.push(id); };
    let lines = [];
    let found = r.found !== false;
    if (r.text !== undefined && r.found === undefined) return { found: false, lines: [L('The lookup did not return a usable record', '查询未返回可用记录')], ids };
    if (tool === 'get_refund_record') {
      lines = (r.records || []).map((x) => { push(x.evidence_id); return `${word(REFUND_TYPE, x.type)} · ${word(STATUS, x.status)}${x.refund_amount != null ? ` · ¥${x.refund_amount}` : ''} · ${L('recorded', '记录于')} ${x.recorded_at || '—'}`; });
      if (!lines.length) { found = false; lines = [`${L('No refund record for order', '未找到该订单的退款记录：')} ${tail(r.order_id || a.order_id)}`]; }
    } else if (tool === 'get_tracking') {
      push(r.evidence_id);
      const last = (r.events || []).slice(-1)[0];
      lines = found && last ? [`${r.carrier || ''} ${tail(r.waybill)} · ${L('latest', '最新')}: ${last.status}${last.location ? ` · ${last.location}` : ''}${last.signed_by ? ` · ${L('signed by', '签收人')} ${last.signed_by}` : ''} · ${last.at}${r.hours_since_last_event != null ? ` · ${L('no update for', '已')} ${r.hours_since_last_event} ${L('hours at the analysis point', '小时无更新（截至分析时间点）')}` : ''}`] : [`${L('No tracking record for order', '未找到该订单的物流记录：')} ${tail(r.order_id || a.order_id)}`];
      found = found && !!last;
    } else if (tool === 'get_fulfilment_record') {
      push(r.evidence_id);
      if (found) {
        lines = [`${r.warehouse || ''}${r.warehouse_city ? ` (${r.warehouse_city})` : ''} · ${L('packed', '打包于')} ${r.packed_at} · ${r.dispatch_weight_g} g`];
        (r.lines || []).forEach((x) => {
          const short = Number(x.scanned) < Number(x.ordered);
          lines.push(`${x.line === 'gift' ? L('Gift', '赠品') : L('Item', '商品')}: ${x.name} · ${L('scanned', '已扫描')} ${x.scanned}/${x.ordered}${short ? ` ← ${L('fewer than ordered', '少于订单数量')}` : ''}${x.batch_code ? ` · ${L('batch', '批号')} ${x.batch_code} · ${L('best before', '有效期至')} ${x.best_before}` : ''}${x.scan_check && /differs/.test(x.scan_check) ? ` ← ${L('scanned SKU differs from the order', '扫描的货号与订单不一致')}` : ''}`);
        });
        (r.notes || []).forEach((n) => lines.push(n));
      } else lines = [`${L('No packing record for order', '未找到该订单的发货记录：')} ${tail(r.order_id || a.order_id)}`];
    } else if (tool === 'get_price_history') {
      push(r.evidence_id);
      lines = found ? (r.points || []).map((x) => `¥${x.price} · ${x.at} · ${L(x.reason, /Promotion/.test(x.reason) ? '促销价（模拟记录）' : '下单时的标价')}`) : [`${L('No price record for order', '未找到该订单的价格记录：')} ${tail(r.order_id || a.order_id)}`];
      if (found && r.difference_per_unit > 0) lines.push(`${L('Difference', '差价')}: ¥${r.difference_per_unit} ${L('per unit', '每件')} × ${r.quantity || 1}`);
    } else if (tool === 'get_stock') {
      (r.items || []).forEach((x) => push(x.evidence_id));
      lines = found ? (r.items || []).map((x) => `${x.name} · ${L('available', '可用')} ${x.total_available}${(x.warehouses || []).some((w) => w && w.warehouse) ? ` (${x.warehouses.filter((w) => w && w.warehouse).map((w) => `${w.warehouse} ${w.available}`).join('、')})` : ''}`) : [`${L('No stock record for', '未找到库存记录：')} ${a.sku_or_name || r.query || ''}`];
    } else if (tool === 'get_related_products') {
      const BASIS = { 'Used together with the product on this order': '可与本订单商品搭配使用', 'Used together with a product this customer ordered before': '可与客户以前买过的商品搭配使用', 'Same category as the product on this order': '与本订单商品同品类', 'A category this customer has ordered before': '客户以前买过的品类' };
      (r.products || []).forEach((x) => push(x.evidence_id));
      lines = found ? (r.products || []).map((x) => `${x.name} · ¥${x.list_price} · ${L('in stock', '有货')} ${x.stock.available} · ${L(x.basis, BASIS[x.basis] || x.basis)}${x.goes_with ? ` (${x.goes_with})` : ''}`) : [L('No in-stock product matches this customer', '没有与该客户匹配的有货商品')];
    } else if (tool === 'get_member_account') {
      push(r.evidence_id);
      lines = found ? [`${r.tier || '—'} · ${L('points', '积分')} ${r.points ?? '—'}${(r.benefits || []).length ? ` · ${L('benefits', '权益')}: ${r.benefits.join('、')}` : ''}`] : [L('No member account found', '未找到会员账户')];
      const pp = found && r.purchase_profile;
      if (pp && pp.orders) lines.push(`${L('Ordered before', '此前订单')}: ${pp.orders} · ¥${pp.total_paid} · ${Object.entries(pp.categories || {}).map(([k, v]) => `${k} ${v}`).join('、')} · ${L('real dataset, matched by nickname and city', '真实数据，按昵称和城市匹配')}`);
    } else if (tool === 'get_product_info') {
      lines = (r.products || []).map((p) => { push(p.evidence_id); return `${p.name}${p.list_price != null ? ` · ¥${p.list_price}` : ''}${p.ingredients ? '' : ` · ${L('no ingredient list on record', '记录中没有成分表')}`}${(p.same_line || []).length ? ` · ${L('same line', '同系列')}: ${p.same_line.length}` : ''}`; });
      if (!lines.length) { found = false; lines = [`${L('No catalogue entry for', '商品目录中未找到：')} ${a.sku_or_name || r.query || ''}`]; }
    } else if (tool === 'get_customer_history') {
      const c = r.conversations || [];
      c.forEach((x) => push(x.evidence_id));
      found = c.length > 0;
      lines = found ? [`${c.length} ${L('earlier conversation(s), latest', '次更早的会话，最近一次')} ${c.map((x) => x.last_contact || '').sort().slice(-1)[0]} · ${L('same masked nickname and city: confirm it is the same customer', '按脱敏昵称和城市匹配，请确认是同一位客户')}`] : [L('No earlier conversations found for this customer', '未找到该客户更早的会话')];
    } else {
      const rows = r.lines || r.sources || [];
      rows.forEach((x) => push(x.evidence_id));
      found = rows.length > 0;
      lines = found ? [rows.map((x) => x.title).join('；')] : [`${L('Nothing found for', '未找到相关内容：')} ${a.query || ''}`];
    }
    return { found, lines, ids };
  }

  /* Prepared actions (18 Nov 2026): what a specialist prepared for staff to approve. Approval creates a mock
     ticket through the backend; nothing is sent to a real system and the AI cannot approve anything. */
  const acts = new Map();   // proposal_id -> { summary, busy, receipt, error }
  const loaded = new Set(); // cases whose already-created mock tickets have been fetched
  function actionState(a) {
    if (!acts.has(a.proposal_id)) acts.set(a.proposal_id, { summary: a.summary, busy: false, receipt: null, error: '' });
    return acts.get(a.proposal_id);
  }
  function actionCards(specialists, caseId) {
    const list = specialists.filter((s) => s.prepared_action).map((s) => ({ a: s.prepared_action, who: L(s.name, s.name_zh) }));
    if (!list.length) return '';
    if (caseId && !loaded.has(caseId)) {
      loaded.add(caseId);
      fetch(`/api/prepared-actions?case_id=${encodeURIComponent(caseId)}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
        let changed = false;
        Object.entries((d && d.created) || {}).forEach(([id, t]) => { acts.set(id, { summary: t.summary, busy: false, receipt: t, error: '' }); changed = true; });
        if (changed && typeof renderContext === 'function') renderContext();
      }).catch(() => {});
    }
    return `<h5>${L('Prepared for your approval', '已为您准备，待您批准')} <small>${list.length}</small></h5>${list.map(({ a, who }) => {
      const st = actionState(a);
      const done = !!st.receipt;
      return `<div class="cfy-action${done ? ' done' : ''}" data-cfy-proposal="${e(a.proposal_id)}">
        <p class="cfy-action-head"><strong>${e(L(a.name, a.name_zh))}</strong> → ${e(L(a.team, a.team_zh))} <em class="cfy-demo">${L('mock ticket', '模拟工单')}</em></p>
        <p class="cfy-action-by">${a.added_by === 'fixed rule' ? L('Prepared by a fixed safety rule', '由固定安全规则准备') : `${L('Prepared by', '准备：')} ${e(who)}`}${(a.evidence_ids || []).length ? ` · ${L('based on', '依据')} ${a.evidence_ids.map((id) => `<code>${e(id)}</code>`).join(' ')}` : ''}</p>
        <label class="sr-only" for="cfy-s-${e(a.proposal_id)}">${L('Details to submit', '提交内容')}</label>
        <textarea id="cfy-s-${e(a.proposal_id)}" data-cfy-summary rows="3" maxlength="1500" ${done || st.busy ? 'disabled' : ''}>${e(st.summary)}</textarea>
        <button type="button" data-cfy-approve ${done || st.busy ? 'disabled' : ''}>${done ? L('Mock ticket created', '模拟工单已创建') : st.busy ? L('Creating…', '正在创建…') : L('Approve and create mock ticket', '批准并创建模拟工单')}</button>
        <p class="cfy-action-status" role="status">${e(done ? `${L('Created', '已创建')}: ${st.receipt.ticket_id}` : st.error || L('Prepared only. Nothing has been created or sent, and the customer has not been told.', '仅为准备，尚未创建或发送，也未告知客户。'))}</p>
      </div>`;
    }).join('')}`;
  }
  /* Follow-up suggestion (19 Nov 2026): a product staff may mention once the problem is solved. It is never in the
     draft unless staff press the button, which adds or removes one prepared sentence. No model call. */
  const draftBox = () => document.getElementById('ai-draft-reply');
  function followUps(specialists) {
    const list = specialists.filter((s) => s.follow_up).map((s) => ({ f: s.follow_up, who: L(s.name, s.name_zh) }));
    if (!list.length) return '';
    return `<h5>${L('After this is resolved', '问题解决之后')} <small>${L('optional', '可选')}</small></h5>${list.map(({ f, who }) => {
      const box = draftBox();
      const added = !!box && box.value.includes(f.reply_sentence);
      return `<div class="cfy-follow${added ? ' added' : ''}">
        <p class="cfy-action-head"><strong>${e(f.name)}</strong> · ¥${e(f.list_price)} · ${L('in stock', '有货')} ${e(f.available)} <em class="cfy-demo">${L('demo record', '模拟记录')}</em></p>
        ${f.reason ? `<p class="cfy-action-by">${e(f.reason)}</p>` : ''}
        <p class="cfy-follow-line">“${e(f.reply_sentence)}”</p>
        ${f.standard_wording ? `<p class="cfy-action-by">${L('Standard wording: the specialist’s own sentence described what the product does or who it suits, so it was not used.', '此为标准用语：专员原句描述了产品功效或适用人群，因此未采用。')}</p>` : ''}
        <button type="button" data-cfy-follow="${e(f.reply_sentence)}">${added ? L('Remove from the reply', '从回复中移除') : L('Add to the reply', '加入回复')}</button>
        <p class="cfy-action-status" role="status">${added ? L('Added to the end of the draft. Check it reads well before you approve.', '已加到草稿末尾，批准前请确认语句通顺。') : L('Not in the draft. Add it only when the customer is satisfied.', '草稿中没有这句话。请在客户满意后再添加。')} · ${L('Suggested by', '建议：')} ${e(who)} · ${(f.evidence_ids || []).map((id) => `<code>${e(id)}</code>`).join(' ')}</p>
      </div>`;
    }).join('')}`;
  }
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-cfy-follow]');
    const box = draftBox();
    if (!button || !box) return;
    const sentence = button.dataset.cfyFollow;
    box.value = box.value.includes(sentence) ? box.value.replace(sentence, '').replace(/\n{3,}/g, '\n\n').trimEnd() : `${box.value.trimEnd()}\n\n${sentence}`;
    box.dispatchEvent(new Event('input', { bubbles: true })); // the review controls save the draft and clear any approval
    const card = button.closest('.cfy-follow');
    const added = box.value.includes(sentence);
    card.classList.toggle('added', added);
    button.textContent = added ? L('Remove from the reply', '从回复中移除') : L('Add to the reply', '加入回复');
    card.querySelector('.cfy-action-status').textContent = added ? L('Added to the end of the draft. Check it reads well before you approve.', '已加到草稿末尾，批准前请确认语句通顺。') : L('Removed from the draft.', '已从草稿中移除。');
  });
  document.addEventListener('input', (event) => {
    if (!event.target.matches('[data-cfy-summary]')) return;
    const st = acts.get(event.target.closest('[data-cfy-proposal]').dataset.cfyProposal);
    if (st && !st.receipt) st.summary = event.target.value;
  });
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-cfy-approve]');
    if (!button || button.disabled) return;
    const id = button.closest('[data-cfy-proposal]').dataset.cfyProposal;
    const st = acts.get(id);
    if (!st || st.busy || st.receipt) return;
    const redraw = () => { if (typeof renderContext === 'function') renderContext(); };
    if (st.summary.trim().length < 10) { st.error = L('Please enter at least 10 characters.', '请至少输入10个字符。'); redraw(); return; }
    st.busy = true; st.error = ''; redraw();
    try {
      const response = await fetch('/api/prepared-actions/approve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ proposal_id: id, summary: st.summary, approved: true }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'failed');
      st.receipt = { ticket_id: body.result.ticket_id, summary: body.result.details.summary };
      st.summary = st.receipt.summary;
    } catch (error) { st.error = `${L('Not created', '未创建')}: ${error.message}`; }
    finally { st.busy = false; redraw(); }
  });

  /* Fact tiles (18 Nov 2026): the headline facts from the lookups, shown as a strip under the case header so staff
     see them without opening the AI tab. Same data as the rows below; record values only, no AI wording. */
  /* Courier statuses in plain words for the English view (the Chinese view shows the courier's own wording). */
  const COURIER = [[/快递柜/, 'Left in a parcel locker'], [/签收/, 'Delivered and signed for'], [/派送/, 'Out for delivery'], [/到达中转站/, 'Arrived at a transit hub'], [/离开中转站/, 'Left a transit hub'], [/运输/, 'In transit'], [/揽收/, 'Picked up by the courier']];
  const courier = (status) => L((COURIER.find(([re]) => re.test(status)) || [null, status])[1], status);
  const day = (value) => String(value || '').slice(0, 10);
  /* Dates as staff say them: "2 May" / "5月2日". */
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const nice = (value) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || '')); return m ? L(`${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`, `${Number(m[2])}月${Number(m[3])}日`) : ''; };
  /* Each tile is one plain sentence a new agent can read without knowing the system's terms. */
  function tiles(specialists) {
    const out = [];
    const seen = new Set();
    const add = (key, label, value, note, warn, demo) => { if (!seen.has(key)) { seen.add(key); out.push({ key, label, value, note, warn, demo }); } };
    specialists.forEach((s) => (s.tool_results || []).forEach((t) => {
      const r = t.result || {};
      if (r.found === false || (r.text !== undefined && r.found === undefined)) {
        if (t.tool === 'get_refund_record') add('refund', '', L('No refund has been recorded for this order', '该订单没有任何退款记录'), L('Nothing in the refund system', '退款系统中没有记录'), false, r.synthetic);
        return;
      }
      if (t.tool === 'get_refund_record') {
        const x = (r.records || []).slice(-1)[0];
        if (!x) return;
        const on = nice(x.recorded_at);
        const less = x.status === 'paid_to_original_method' && x.amount != null && x.paid_amount != null && Number(x.amount) < Number(x.paid_amount);
        let value;
        if (x.status === 'paid_to_original_method') value = less ? L(`¥${x.amount} was refunded on ${on}, less than the ¥${x.paid_amount} paid`, `${on}已退款 ¥${x.amount}，少于实付的 ¥${x.paid_amount}`) : L(`¥${x.amount} was refunded on ${on}`, `${on}已退款 ¥${x.amount}`);
        else if (x.type === 'price_protection') value = x.status === 'rejected' ? L(`Price-drop refund claim was rejected on ${on}`, `保价（降价补差）申请于${on}被拒绝`) : L(`Price-drop refund claim is under review since ${on}`, `保价（降价补差）申请自${on}起审核中`);
        else if (x.type === 'shipping_fee_claim') value = L('No return shipping-fee claim has been made', '没有退货运费报销申请');
        else if (x.type === 'after_sales_window') value = L(`The after-sales period closed on ${on}; no refund was requested`, `售后期已于${on}关闭，没有退款申请`);
        else if (x.type === 'refund_only_request') value = L(`Refund-without-return request is waiting for a decision since ${on}`, `仅退款申请自${on}起等待处理`);
        else if (x.type === 'return') value = L(`The parcel was refused and is on its way back (${on})`, `包裹已拒收，正在退回途中（${on}）`);
        else if (x.status === 'approved_processing' || x.status === 'approved') value = L(`Refund of ¥${x.amount} was approved on ${on} but not yet paid out`, `¥${x.amount} 退款已于${on}批准，尚未打款`);
        else value = L(`Refund ${word(STATUS, x.status)} on ${on}`, `退款${word(STATUS, x.status)}（${on}）`);
        add('refund', '', value, `${word(REFUND_TYPE, x.type)} · ${word(STATUS, x.status)} · ${x.recorded_at}${x.status === 'paid_to_original_method' ? ` · ${L('arrival in the customer account is not recorded', '是否到账没有记录')}` : ''}`, less || ['rejected', 'closed', 'no_claim_found'].includes(x.status), r.synthetic);
      } else if (t.tool === 'get_tracking') {
        const last = (r.events || []).slice(-1)[0];
        if (!last) return;
        const on = nice(last.at);
        const place = last.location || '';
        const quiet = r.hours_since_last_event;
        let value;
        if (/快递柜/.test(last.status)) value = L(`Left in a parcel locker in ${place} on ${on}, not handed to the customer`, `${on}放入${place}的快递柜，未当面交给客户`);
        else if (/签收/.test(last.status)) value = last.signed_by === '收件人本人' ? L(`Delivered in ${place} on ${on}, signed by the customer`, `${on}在${place}送达，收件人本人签收`) : L(`Delivered in ${place} on ${on}`, `${on}在${place}送达并签收`);
        else if (/派送/.test(last.status)) value = L(`Out for delivery in ${place} since ${on}`, `${on}起在${place}派送中`);
        else value = quiet >= 24 ? L(`Stuck in transit at ${place}: no update for ${Math.round(quiet)} hours`, `停在${place}，已 ${Math.round(quiet)} 小时没有更新`) : L(`In transit, last seen at ${place} on ${on}`, `运输中，${on}到达${place}`);
        add('parcel', '', value, `${r.carrier || ''} ${r.waybill || ''} · ${last.status} · ${last.at}`, quiet >= 24 || /快递柜/.test(last.status), r.synthetic);
      } else if (t.tool === 'get_fulfilment_record') {
        const all = r.lines || [];
        const short = all.find((x) => Number(x.scanned) < Number(x.ordered));
        const wrong = all.find((x) => /differs/.test(x.scan_check || ''));
        const count = all.filter((x) => x.line === 'item').reduce((n, x) => n + Number(x.scanned || 0), 0);
        const gift = all.some((x) => x.line === 'gift');
        let value;
        if (short && short.line === 'gift') value = L(`The warehouse did not put the free gift in the parcel (${short.name})`, `仓库没有把赠品放进包裹（${short.name}）`);
        else if (short) value = L(`The warehouse packed only ${short.scanned} of the ${short.ordered} ordered`, `仓库只打包了 ${short.ordered} 件中的 ${short.scanned} 件`);
        else if (wrong) value = L('The warehouse scanned a different product from the one ordered', '仓库扫描的商品与订单不一致');
        else value = gift ? L(`The warehouse packed ${count === 1 ? 'the item' : `all ${count} items`} and the free gift`, `仓库已打包全部 ${count} 件商品和赠品`) : L(`The warehouse packed ${count === 1 ? 'the item ordered' : `all ${count} items ordered`}`, `仓库已打包订单中的全部 ${count} 件商品`);
        add('packed', '', value, `${r.warehouse || ''} · ${r.packed_at} · ${all.map((x) => `${x.name} ${x.scanned}/${x.ordered}`).join('；')}`, !!(short || wrong), r.synthetic);
        const item = all.find((x) => x.batch_code);
        if (item) add('batch', '', L(`Product batch ${item.batch_code}, best before ${item.best_before}`, `产品批号 ${item.batch_code}，有效期至 ${item.best_before}`), L('For the product-safety team or an authenticity check', '供产品安全团队或正品核查使用'), false, r.synthetic);
      } else if (t.tool === 'get_price_history') {
        const drop = Number(r.difference_per_unit) > 0;
        const lastPoint = (r.points || []).slice(-1)[0] || {};
        add('price', '', drop ? L(`The listed price fell from ¥${r.price_at_order} to ¥${r.latest_price} on ${nice(lastPoint.at)}, after the order`, `标价在下单后于${nice(lastPoint.at)}从 ¥${r.price_at_order} 降到 ¥${r.latest_price}`) : L(`The listed price has stayed at ¥${r.price_at_order} since the order`, `下单以来标价一直是 ¥${r.price_at_order}`),
          drop ? `${L('Difference', '差价')} ¥${r.difference_per_unit} × ${r.quantity || 1}` : '', drop, r.synthetic);
      } else if (t.tool === 'get_stock') {
        const x = (r.items || [])[0];
        if (!x) return;
        const best = x.warehouses.slice().sort((p, q) => q.available - p.available)[0];
        add('stock', '', x.total_available > 0 ? L(`${x.total_available} in stock for a resend (${x.name})`, `可补发库存 ${x.total_available} 件（${x.name}）`) : L(`Out of stock, so a resend is not possible now (${x.name})`, `目前缺货，暂时无法补发（${x.name}）`),
          `${best.warehouse} ${best.available}`, x.total_available === 0, r.synthetic);
      } else if (t.tool === 'get_member_account') {
        const pp = r.purchase_profile || {};
        add('member', '', pp.orders ? L(`${r.tier} with ${pp.orders} order${pp.orders === 1 ? '' : 's'} so far, ¥${pp.total_paid} spent`, `${r.tier}，至今 ${pp.orders} 笔订单，共消费 ¥${pp.total_paid}`) : L(`${r.tier}, no earlier orders found`, `${r.tier}，未找到更早的订单`), `${r.points ?? '—'} ${L('points', '积分')}`, false, r.synthetic);
      } else if (t.tool === 'get_customer_history') {
        const n = (r.conversations || []).length;
        if (n) add('history', '', L(`Contacted the shop ${n === 1 ? 'once' : `${n} times`} before this chat`, `在本次会话之前联系过店铺 ${n} 次`), L('Matched by nickname and city: confirm it is the same person', '按昵称和城市匹配，请确认是同一人'), true, false);
      }
    }));
    return out;
  }
  function paintFacts() {
    const anchor = document.querySelector('.conversation .history-note');
    if (!anchor || typeof activeCase === 'undefined') return;
    let strip = document.getElementById('fact-strip');
    const state = activeCase && typeof aiByCase !== 'undefined' ? aiByCase.get(activeCase.id) : null;
    let specialists = null;
    let running = false;
    if (state && state.status === 'success' && state.data && state.data.workflow && state.data.workflow.id === 'multi-agent-v2') specialists = state.data.workflow.specialists || [];
    else if (state && state.status === 'loading' && last && activeCase && last.case_id === activeCase.id && ['specialists', 'combining'].includes(last.stage)) { specialists = last.specialists || []; running = true; }
    const list = specialists ? tiles(specialists) : [];
    if (!list.length) { if (strip) strip.remove(); return; }
    if (!strip) { strip = document.createElement('section'); strip.id = 'fact-strip'; strip.className = 'fact-strip'; anchor.insertAdjacentElement('afterend', strip); }
    // Compact by design: at most four tiles, anything needing attention first; the full detail is one hover away
    // and in the "Checked for you" panel.
    const SHORT = { refund: ['Money', '款项'], price: ['Price', '价格'], parcel: ['Delivery', '配送'], packed: ['Packing', '打包'], stock: ['Stock', '库存'], member: ['Customer', '客户'], history: ['History', '历史'], batch: ['Batch', '批号'] };
    const rank = Object.keys(SHORT);
    list.sort((a, b) => (b.warn - a.warn) || (rank.indexOf(a.key) - rank.indexOf(b.key)));
    const shown = list.slice(0, 4);
    const html = `<p class="fact-strip-title">${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? L('From the business systems', '业务系统查询结果') : L('Checked for you', '已为您查到')}${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) && list.some((t) => t.demo) ? ` · ${L('demo records', '模拟记录')}` : ''}${running ? ` · ${L('still checking…', '仍在核查…')}` : ''}${list.length > shown.length ? ` · ${L(`${list.length - shown.length} more in AI Assist`, `另有 ${list.length - shown.length} 项见 AI 助手`)}` : ''}</p><div class="fact-tiles">${shown.map((t) => `<div class="fact-tile${t.warn ? ' warn' : ''}" title="${e(t.note)}"><span>${e(L(SHORT[t.key][0], SHORT[t.key][1]))}</span><strong>${e(t.value)}</strong></div>`).join('')}</div>`;
    strip.setAttribute('aria-label', L('Facts from the business systems', '业务系统查询结果'));
    if (strip.dataset.key !== html) { strip.dataset.key = html; strip.innerHTML = html; }
  }
  if (typeof renderContext === 'function') {
    const drawContext = renderContext;
    window.renderContext = renderContext = function () { const out = drawContext.apply(this, arguments); try { paintFacts(); } catch (_) { /* the strip is optional */ } return out; };
  }
  if (typeof onLangChange === 'function') onLangChange(() => { const s = document.getElementById('fact-strip'); if (s) s.dataset.key = ''; paintFacts(); });

  /* Learning loop (18 Nov 2026): an approved reply is saved on the backend so later drafts for similar cases can
     follow how staff worded it, and so the Team board can count what staff keep changing. Practice data only. */
  window.clearReplyLearn = function (what, caseId, result, aiDraft, approvedReply) {
    if (!result || typeof result.run_id !== 'string' || String(caseId).startsWith('WALKTHROUGH_')) return;
    // The optional product sentence is not part of the answer to the problem. It is left out of what the system learns
    // from, so it neither counts as an edit nor teaches later drafts to recommend products.
    ((result.workflow && result.workflow.specialists) || []).forEach((sp) => {
      if (sp.follow_up && sp.follow_up.reply_sentence) approvedReply = String(approvedReply || '').replace(sp.follow_up.reply_sentence, '').trimEnd();
    });
    const body = what === 'approve'
      ? { case_id: caseId, run_id: result.run_id, cutoff_message_id: result.cutoff_message_id || null, workflow: (result.workflow && result.workflow.id) || 'single',
          specialists: ((result.workflow && result.workflow.specialists) || []).map((s) => s.id), ai_draft: aiDraft, approved_reply: approvedReply,
          example_ids: ((result.learning && result.learning.examples) || []).map((x) => x.memory_id) }
      : { case_id: caseId, run_id: result.run_id };
    fetch(`/api/reply-memory/${what === 'approve' ? 'approve' : 'forget'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
  };

  window.checkedForYou = function (result) {
    const w = result && result.workflow;
    if (!w || w.id !== 'multi-agent-v2') return '';
    const specialists = w.specialists || [];
    const rows = [];
    const seen = new Set();
    specialists.forEach((s) => (s.tool_results || []).forEach((t) => {
      const a = args(t.arguments);
      const key = t.tool + '|' + JSON.stringify(a);
      if (seen.has(key)) return; // two specialists ran the same lookup: show it once
      seen.add(key);
      rows.push({ tool: t.tool, who: L(s.name, s.name_zh), r: t.result || {}, ...facts(t.tool, t.result || {}, a) });
    }));
    const todo = [...new Set(specialists.flatMap((s) => s.checks_needed || []).map((x) => String(x).trim()).filter(Boolean))];
    const live = w.live || null; // set while the analysis is still running (see the poller below)
    const done = new Set(specialists.filter((s) => !s.partial).map((s) => s.id)); // partial: lookups back, report still being written
    const team = live
      ? (live.chosen || []).map((c) => `${e(L(c.name, c.name_zh))} <em class="cfy-step ${done.has(c.id) ? 'done' : 'busy'}">${done.has(c.id) ? L('finished', '已完成') : L('checking…', '核查中…')}</em>`).join('、')
      : specialists.map((s) => e(L(s.name, s.name_zh))).join('、');
    const systems = new Set(rows.map((r) => r.tool)).size;
    const list = rows.map((r) => `<li class="${r.found ? 'found' : 'none'}" title="${L('Checked by', '核查：')} ${e(r.who)}"><span class="cfy-state">${r.found ? L('Found', '已查到') : L('No record', '无记录')}</span><div><strong>${e(word(SYSTEMS, r.tool))}</strong>${r.r.synthetic ? ` <em class="cfy-demo">${L('demo record', '模拟记录')}</em>` : ''}${r.lines.map((x) => `<p>${e(x)}</p>`).join('')}${r.ids.length ? `<p class="cfy-ids">${L('Record', '记录')}: ${r.ids.map((id) => `<code>${e(id)}</code>`).join(' ')}</p>` : ''}${r.r.limits ? `<p class="cfy-limit">${L('Limit', '局限')}: ${e(L(r.r.limits, LIMITS_ZH[r.r.limits] || r.r.limits))}</p>` : ''}</div></li>`).join('');
    const older = specialists.some((s) => (s.tools_called || []).length) && !rows.length;
    return `<section class="checked-for-you" aria-label="${L('Checked for you', '已为您核查')}">
      <h4>${live ? L('Checked so far', '目前已核查') : L('Checked for you', '已为您核查')}<small>${rows.length} ${L('lookups in', '次查询，涉及')} ${systems} ${L('systems', '个系统')}${result.elapsed_seconds ? ` · ${e(result.elapsed_seconds)}${L('s', ' 秒')}` : ''}</small></h4>
      <p class="cfy-team">${L('Specialists on this case', '本案例的专员')}: ${team || '—'}</p>
      ${rows.length ? `<ul class="cfy-list">${list}</ul>` : `<p class="cfy-empty">${live ? (live.stage === 'routing' ? L('The orchestrator is choosing the specialists for this case…', '协调智能体正在为本案例选择专员…') : live.stage === 'combining' ? L('No system lookups were needed. Combining the findings…', '无需查询业务系统，正在汇总结论…') : L('Waiting for the first specialist to finish…', '等待第一位专员完成…')) : older ? L('This saved result was made before lookups were recorded. Run a fresh analysis to see them.', '此已保存结果生成时尚未记录查询明细。重新运行分析即可查看。') : L('No system lookups were needed for this case.', '本案例不需要查询业务系统。')}</p>`}
      ${todo.length ? `<h5>${L('Still needs you', '仍需您确认')} <small>${todo.length}</small></h5><ul class="cfy-todo">${todo.map((x) => `<li>${e(x)}</li>`).join('')}</ul>` : ''}
      ${live ? '' : actionCards(specialists, result.case_id)}
      ${live ? '' : followUps(specialists)}
      ${!live && result.learning && (result.learning.examples || []).length ? `<p class="cfy-learned">${L('This draft was written knowing what staff changed in similar cases', '撰写本草稿时参考了客服在相似案例中的修改')}: ${result.learning.examples.map((x) => `<code>${e(x.case_id)}</code>`).join(' ')}. ${((result.learning.corrections || {}).staff_removed || []).length ? `${L('Told to avoid', '避免的说法')}: ${result.learning.corrections.staff_removed.map((x) => `“${e(x)}”`).join(' ')}. ` : ''}${((result.learning.corrections || {}).staff_added || []).length ? `${L('Told staff tend to add', '客服常补充')}: ${result.learning.corrections.staff_added.map((x) => `“${e(x)}”`).join(' ')}. ` : ''}${L('No earlier reply was copied: every fact and the wording come from this case. When you approve, how much you changed is recorded against these corrections.', '没有照搬任何过往回复：事实和措辞都来自本案例。您批准后，改动量会记入这些修改的效果。')}</p>` : ''}
      ${live && rows.length ? `<p class="cfy-live-note">${live.stage === 'combining' ? L('All specialists have finished. Combining their findings and running rule checks; the analysis and draft follow.', '所有专员已完成。正在汇总结论并做规则检查，随后显示分析和草稿。') : L('You can read these while the other specialists finish.', '其他专员完成前，您可以先看这些结果。')}</p>` : ''}
      <p class="cfy-foot">${L('The specialists only read records and prepare actions. Nothing is changed, sent or approved without you.', '专员只读取记录并准备处理动作；未经您批准，不会修改、发送或批准任何内容。')}</p>
    </section>`;
  };

  /* Live view (18 Nov 2026): while a specialist-team analysis runs, poll the backend's in-memory progress and
     show each specialist's lookups as soon as that specialist finishes. Free and read-only; it starts nothing. */
  let last = null;
  function paintLive() {
    const box = document.querySelector('.ai-progress[data-started]');
    if (!box || !last || typeof activeCase === 'undefined' || !activeCase || activeCase.id !== last.case_id) return;
    if (!['routing', 'specialists', 'combining'].includes(last.stage)) return;
    if (last.started * 1000 < Number(box.dataset.started) - 5000) return; // progress left over from an earlier run
    window.clearReplyLiveStage = last.stage;
    paintFacts();
    let slot = box.parentElement.querySelector('.cfy-live');
    if (!slot) { slot = document.createElement('div'); slot.className = 'cfy-live'; box.insertAdjacentElement('afterend', slot); }
    const html = window.checkedForYou({ workflow: { id: 'multi-agent-v2', specialists: last.specialists || [], live: { stage: last.stage, chosen: last.chosen || [] } } });
    if (slot.dataset.key !== html) { slot.dataset.key = html; slot.innerHTML = html; }
  }
  if (typeof workflowId !== 'undefined' && workflowId === 'multi-agent-v2') {
    setInterval(async () => {
      if (!document.querySelector('.ai-progress[data-started]') || typeof activeCase === 'undefined' || !activeCase) { last = null; window.clearReplyLiveStage = undefined; return; }
      try {
        const r = await fetch(`/api/analysis-progress?case_id=${encodeURIComponent(activeCase.id)}`, { cache: 'no-store' });
        if (r.ok) last = await r.json();
      } catch (_) { /* the progress view is optional; the analysis itself is unaffected */ }
      paintLive();
    }, 1500);
    if (typeof onLangChange === 'function') onLangChange(() => { const s = document.querySelector('.cfy-live'); if (s) s.dataset.key = ''; paintLive(); });
  }
})();
