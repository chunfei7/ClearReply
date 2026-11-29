/* Risk alerts (Step 21; four warning types from the brief added 3 Oct 2026). Rule-based signals from the records
   shown on screen, not an AI judgement. They only point at what the customer wrote or what a record shows: no
   diagnosis, no prediction, no accusation, no remedy. Customer messages only, so an agent's own wording never
   triggers an alert. Rules were written on the development and other non-held-out cases only.
   Types: health · complaint / public escalation (舆情投诉) · refund check (重复退款) · emotion escalating (情绪升级)
   · repeat contact (重复进线). */
const RISK_RULES = {
  health: [
    /过敏/, /红肿/, /刺痛/, /瘙痒/, /发痒/, /起疹/, /疹子/, /灼烧/, /烧灼/, /脱皮/, /长痘/, /爆痘/, /烂脸/,
    /不适(?!合|用)/, /就医/, /医院/, /皮肤科/, /眼睛(?:疼|痛|红)/,
  ],
  escalation: [/投诉/, /12315/, /消协/, /消费者协会/, /曝光/, /媒体/, /律师/, /起诉/, /举报/, /工商/],
};
const RISK_EMOTION_STRONG = /搞什么|离谱|无语|气死|急死|生气|失望|太差|太过分|垃圾|骗人|忽悠|踢皮球|什么态度|说话不算|不靠谱|别让我催|到底|怎么还|还要等|一直没|都.{0,4}(?:天|礼拜|星期|周)了|！{2,}|!{2,}/g;
const RISK_EMOTION_URGE = /急|尽快|快点|赶紧|马上|催|等着用/;
const RISK_REPEAT_TEXT = /(?:上次|之前|前几天|昨天).{0,8}(?:问|找|联系|说|反馈|咨询)|又来|第[二三四两]次|好几次|说了.{0,4}遍|问了.{0,4}[次遍]|一直没人|还是没有?(?:解决|处理|回复|到)/;
const RISK_REFUND_GOT = /(?:退款|钱|款).{0,4}(?:到账了|到了|收到了|退回来了)|已经退|退了.{0,6}(?:块|元)|已退/;
const RISK_REFUND_TOPUP = /补差|补打|少退|少了.{0,6}(?:块|元)|差价|运费.{0,4}报销|报销.{0,4}运费|价保/;
const RISK_REFUND_ONLY = /仅退款|不退货/;
const RISK_REFUND_ANY = /退款|打款|退钱|补差|仅退款/;
const RISK_REFUND_SHEETS = new Set(['售后退货工单', '线下打款工单']);
const RISK_REPEAT_DAYS = 14;

/* Display names: [short en, short zh, long en, long zh]. Order = sort priority. */
const RISK_KINDS = {
  health: ['Health', '健康', 'Health alert', '健康提示'],
  escalation: ['Complaint', '投诉', 'Complaint / public escalation', '投诉 / 舆情升级'],
  refund: ['Refund check', '退款核查', 'Refund check', '退款核查'],
  emotion: ['Emotion', '情绪升级', 'Emotion escalating', '情绪升级'],
  repeat: ['Repeat contact', '重复进线', 'Repeat contact', '重复进线'],
};
const RISK_ORDER = Object.keys(RISK_KINDS);
function riskKindLabel(kind, long = false) { const k = RISK_KINDS[kind] || [kind, kind, kind, kind]; return long ? L(k[2], k[3]) : L(k[0], k[1]); }
/* Short lowercase name used inside saved follow-up reasons ("Rule-based alert: health / refund check · …"). */
function riskReasonKind(kind) { const k = RISK_KINDS[kind] || [kind, kind]; return L(k[0].toLowerCase(), k[1]); }
function riskRank(signals) { return Math.min(...signals.map((s) => RISK_ORDER.indexOf(s.kind)).filter((i) => i >= 0), 99); }

/* All cases, for repeat-contact matching. Pages that load data.json themselves call riskUseCases(cases). */
let RISK_CASES = null;
const RISK_CACHE = new Map();
function riskUseCases(cases) { RISK_CASES = Array.isArray(cases) ? cases : null; RISK_CACHE.clear(); }
function riskAllCases() {
  if (RISK_CASES) return RISK_CASES;
  try { if (typeof dataset !== 'undefined' && dataset && Array.isArray(dataset.cases)) return dataset.cases; } catch (_) {}
  return [];
}
const riskFirstTime = (c) => ((c && c.messages) || []).map((m) => String(m['发送时间'] || '')).filter(Boolean).sort()[0] || '';
const riskCities = (c) => new Set(((c && c.orders) || []).map((o) => `${o['收货省'] || ''}|${o['收货市'] || ''}`).filter((x) => x !== '|'));
const riskCustomerText = (c) => ((c && c.messages) || []).filter((m) => m['角色'] === '买家').map((m) => String(m.message_text || '')).join(' ');

/* Earlier conversations that are probably the same customer: same nickname AND same delivery city, within 14 days
   before this one. Nicknames are masked in the data, so this is a hint, never proof. */
function riskEarlierContacts(c) {
  const first = riskFirstTime(c);
  const cities = riskCities(c);
  if (!first || !cities.size) return [];
  return riskAllCases().filter((o) => {
    if (o.id === c.id || o.buyer !== c.buyer) return false;
    const f = riskFirstTime(o);
    if (!f || f >= first) return false;
    const days = (Date.parse(first.replace(' ', 'T')) - Date.parse(f.replace(' ', 'T'))) / 86400000;
    if (!(days >= 0 && days <= RISK_REPEAT_DAYS)) return false;
    return [...riskCities(o)].some((x) => cities.has(x));
  }).map((o) => ({ id: o.id, days: Math.round((Date.parse(first.replace(' ', 'T')) - Date.parse(riskFirstTime(o).replace(' ', 'T'))) / 86400000), refund: RISK_REFUND_ANY.test(riskCustomerText(o)) }));
}

function riskSignals(c) {
  if (!c) return [];
  if (c.id && RISK_CACHE.has(c.id)) return RISK_CACHE.get(c.id);
  const make = () => ({ words: new Set(), messages: [], records: [], notes: [] });
  const found = { health: make(), escalation: make(), refund: make(), emotion: make(), repeat: make() };
  const customer = (c.messages || []).filter((m) => m['角色'] === '买家');

  // Health and complaint keywords (unchanged rules).
  for (const m of customer) {
    const text = String(m.message_text || '');
    for (const kind of Object.keys(RISK_RULES)) {
      const hits = RISK_RULES[kind].map((re) => (text.match(re) || [])[0]).filter(Boolean);
      if (hits.length) { hits.forEach((w) => found[kind].words.add(w)); found[kind].messages.push(m); }
    }
  }
  for (const t of c.tickets || []) {
    if (t._sheet === '不良反应工单') found.health.records.push({ id: t['工单号'] || '', label: ['Adverse reaction ticket', '不良反应工单'] });
    if (t['客诉加急'] === '是') found.escalation.records.push({ id: t['工单号'] || '', label: ['Ticket marked complaint escalated', '工单标记“客诉加急”'] });
  }

  // Emotion escalating: strong wording, or the customer chasing in two or more messages.
  const urging = customer.filter((m) => RISK_EMOTION_URGE.test(String(m.message_text || '')));
  const strong = customer.map((m, i) => ({ m, i, w: String(m.message_text || '').match(RISK_EMOTION_STRONG) || [] })).filter((x) => x.w.length);
  if (strong.length || urging.length >= 2) {
    const e = found.emotion;
    strong.forEach((x) => { x.w.forEach((w) => e.words.add(w)); e.messages.push(x.m); });
    if (urging.length >= 2) {
      urging.forEach((m) => { if (!e.messages.includes(m)) e.messages.push(m); });
      e.notes.push([`Customer chased in ${urging.length} messages`, `客户在 ${urging.length} 条消息中催促`]);
    }
    if (strong.length && strong[0].i > 0) e.notes.push(['Calmer at first, stronger wording later', '开始较平静，后面措辞变强']);
    e.messages.sort((a, b) => customer.indexOf(a) - customer.indexOf(b));
  }

  // Repeat contact: the customer says they contacted before, or an earlier conversation probably from the same customer.
  for (const m of customer) {
    const hit = String(m.message_text || '').match(RISK_REPEAT_TEXT);
    if (hit) { found.repeat.words.add(hit[0]); found.repeat.messages.push(m); }
  }
  const earlier = riskEarlierContacts(c);
  earlier.forEach((o) => found.repeat.notes.push([`Same nickname and delivery city, ${o.days ? `${o.days} day(s) earlier` : 'earlier the same day'}: ${o.id} (a hint, not proof it is the same person)`, `同一昵称和收货城市，${o.days ? `${o.days} 天前` : '当天更早'}：${o.id}（仅为提示，不能证明是同一人）`]));

  // Refund check: a refund paid more than one way, a refund-only request, or a refund asked about again.
  const text = riskCustomerText(c);
  const sheets = (c.tickets || []).filter((t) => RISK_REFUND_SHEETS.has(t._sheet));
  const r = found.refund;
  const byOrder = {};
  sheets.forEach((t) => { const k = t['关联订单号'] || '?'; (byOrder[k] = byOrder[k] || []).push(t); });
  Object.values(byOrder).filter((ts) => ts.length > 1).forEach((ts) => {
    r.notes.push([`${ts.length} refund or payment tickets for the same order`, `同一订单有 ${ts.length} 张退款或打款工单`]);
    ts.forEach((t) => r.records.push({ id: t['工单号'] || '', label: [t._sheet === '线下打款工单' ? 'Manual payment ticket' : 'After-sales return ticket', t._sheet] }));
  });
  const got = text.match(RISK_REFUND_GOT);
  const topup = text.match(RISK_REFUND_TOPUP);
  const routeTicket = sheets.find((t) => t._sheet === '售后退货工单');
  const manualTicket = sheets.find((t) => t._sheet === '线下打款工单');
  if ((got || routeTicket) && (topup || manualTicket) && !r.notes.length) {
    r.notes.push(['Refunded one way and a top-up or manual payment asked for: check the total paid back does not exceed what the customer paid', '已有一种退款方式，又申请补差或线下打款：请核对退回总额不超过客户实付']);
    [got && got[0], topup && topup[0]].filter(Boolean).forEach((w) => r.words.add(w));
    [routeTicket, manualTicket].filter(Boolean).forEach((t) => r.records.push({ id: t['工单号'] || '', label: [t._sheet === '线下打款工单' ? 'Manual payment ticket' : 'After-sales return ticket', t._sheet] }));
  }
  const only = text.match(RISK_REFUND_ONLY);
  if (only) { r.words.add(only[0]); r.notes.push(['Refund without returning the item requested: follow the after-sales rule and check with a supervisor', '要求仅退款不退货：按售后规则处理，并与主管确认']); }
  if (RISK_REFUND_ANY.test(text) && earlier.some((o) => o.refund)) {
    r.notes.push([`Refund also raised in an earlier conversation (${earlier.filter((o) => o.refund).map((o) => o.id).join(', ')}): check it was not already paid`, `之前的对话（${earlier.filter((o) => o.refund).map((o) => o.id).join('、')}）也提到退款：请核对是否已退过`]);
  }
  if (r.words.size) customer.filter((m) => [...r.words].some((w) => String(m.message_text || '').includes(w))).forEach((m) => r.messages.push(m));

  const out = Object.entries(found)
    .filter(([, f]) => f.words.size || f.records.length || f.notes.length)
    .map(([kind, f]) => ({ kind, words: [...f.words], messages: f.messages, records: f.records, notes: f.notes }));
  if (c.id) RISK_CACHE.set(c.id, out);
  return out;
}

function riskBadges(c) {
  return riskSignals(c)
    .map((s) => `<em class="risk-badge ${s.kind}" title="${L("Rule-based alert from the records, not AI", "基于记录的规则提示，非 AI 判断")}">${riskKindLabel(s.kind)}</em>`)
    .join("");
}

const RISK_GUIDES = {
  health: ["Health case steps: repeat only what the customer said; do not diagnose or say the product caused it; record symptoms and timing; advise stopping use and seeing a doctor; hand over to the responsible team.",
    "健康案例步骤：只复述客户原话；不诊断，不说是产品导致；记录症状和出现时间；建议停用并就医；转交负责团队。"],
  escalation: ["Handle first: check the facts before replying; do not promise a specific remedy; involve a supervisor if needed.",
    "优先处理：回复前先核实事实；不承诺具体补偿或方案；必要时请主管跟进。"],
  refund: ["Before paying anything, open the order's refund and payment records: the total paid back must not exceed what the customer paid. Refund-only requests follow the after-sales rule. Do not accuse the customer.",
    "付款前先查看订单的退款和打款记录：退回总额不能超过客户实付。仅退款申请按售后规则处理。不要指责客户。"],
  emotion: ["Acknowledge the frustration in your first sentence, give one concrete next step and when you will update them. Avoid template phrases.",
    "第一句先回应客户的情绪，再给出一个具体的下一步和回复时间。避免模板化用语。"],
  repeat: ["Read the earlier conversation first (see “Other chats with this nickname” in the Customer tab) so the customer does not have to repeat themselves. Check it really is the same customer.",
    "先阅读之前的对话（见“客户与风险”标签中的“同一昵称的其他会话”），避免让客户重复说明。请确认确实是同一位客户。"],
};

function riskAlertHtml(c) {
  const signals = riskSignals(c);
  if (!signals.length) return "";
  const safe = (v) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const rows = signals.map((s) => {
    const words = s.words.length
      ? `${L("Customer wrote", "客户提到")} ${s.words.map((w) => `“${safe(w)}”`).join(" ")}`
      : "";
    const links = s.messages.slice(0, 4).map((m) => `<button type="button" class="risk-jump" data-message="${safe(m.message_id)}">${L("message", "消息")} ${safe(m["消息序号"] ?? m.message_id)}</button>`).join("");
    const records = s.records.map((r) => `${L(r.label[0], r.label[1])}${r.id ? ` ${safe(r.id)}` : ""}`).join(" · ");
    const notes = (s.notes || []).map((n) => safe(L(n[0], n[1]))).join(" · ");
    const guide = RISK_GUIDES[s.kind] || RISK_GUIDES.escalation;
    return `<div class="risk-alert ${s.kind}" role="note">
      <strong>${riskKindLabel(s.kind, true)}</strong>
      <span>${[words, notes, records].filter(Boolean).join(" · ")} ${links}</span>
      <details><summary>${L("What to do", "处理步骤")}</summary><small>${L(guide[0], guide[1])}</small></details>
    </div>`;
  }).join("");
  return `<div class="risk-alerts">${rows}<p class="risk-note">${L("Rule-based alerts from the records shown, not an AI judgement.", "以上为基于页面记录的规则提示，不是 AI 判断。")}</p></div>`;
}

/* AI-side alert: shown at the top of an analysis when Qwen rates risk or priority high. */
function aiRiskAlert(a) {
  const risk = ((a && a.potential_risk) || {}).level;
  const priority = ((a && a.service_priority) || {}).level;
  if (risk !== "high" && priority !== "high") return "";
  const parts = [];
  if (risk === "high") parts.push(L("risk high", "风险 高"));
  if (priority === "high") parts.push(L("priority high", "优先级 高"));
  return `<section class="ai-risk-alert" role="note"><strong>${L("AI suggests", "AI 建议")}: ${parts.join(" · ")}</strong>
    <span>${L("Suggested urgency, not a deadline. Consider tracking this case so it is not forgotten.", "这是建议的紧急程度，不是期限。建议加入跟进看板，避免遗漏。")}</span>
    <span><button type="button" class="track-followup">${L("Track follow-up", "加入跟进")}</button> <span class="track-status" role="status"></span></span></section>`;
}

document.addEventListener("click", (event) => {
  const jump = event.target.closest(".risk-jump");
  if (!jump) return;
  const el = document.getElementById(`message-${jump.dataset.message}`);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("risk-flash");
  setTimeout(() => el.classList.remove("risk-flash"), 1600);
});

/* Reason saved when a case is tracked from a rule-based alert (shown in the current language by fuReason). */
function riskReason(signals) {
  const tail = signals.flatMap((x) => x.words).slice(0, 4).join('、') || signals.flatMap((x) => x.records.map((r) => L(r.label[0], r.label[1]))).join('、');
  return `${L('Rule-based alert', '规则提示')}: ${signals.map((x) => riskReasonKind(x.kind)).join(' / ')}${tail ? ` · ${tail}` : ''}`;
}
