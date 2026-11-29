// Everything the site shows and saves goes through the Python backend (port 8879).
import { toast } from 'sonner';
import { T, isDev, isEn } from './ui.js';

export const getJSON = (u) => fetch(u, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))));
/** POST JSON; shows the server's message when it refuses. Returns the answer, or null when it failed. */
export async function post(url, body, okText) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok && r.status !== 409) { toast.error(T('没有完成', 'That did not go through'), { description: isDev() ? String(d.error || r.status).slice(0, 200) : why(r.status, d.error) }); return null; }
    if (okText) toast.success(okText);
    return d;
  } catch (e) { toast.error(T('没有完成', 'That did not go through'), { description: isDev() ? String(e.message || e) : T('连不上服务，请检查网络后再试。', 'The service could not be reached. Check the connection and try again.') }); return null; }
}
// no API key set up yet: say so, instead of "try again later"
const NO_KEY = /DASHSCOPE_|\.env|placeholder in DASHSCOPE/;
const why = (status, error = '') => (NO_KEY.test(String(error)) ? T('还没有设置 AI Key：请在 .env 中填写阿里云百炼 API Key（见 SETUP.md）。没有产生费用。', 'No AI key is set up yet: add an Alibaba Cloud Model Studio API key to .env (see SETUP.md). Nothing was charged.')
  : status === 503 ? T('AI 服务现在不可用，没有产生费用。请稍后再试。', 'The AI service is not available right now and nothing was charged. Try again later.')
  : status === 404 ? T('找不到这条记录，可能已被别人处理。请刷新后再看。', 'That record was not found; someone may have handled it. Refresh and look again.')
  : status === 400 ? T('这一步缺少必要的内容，请检查后再试。', 'Something needed for this step is missing. Check and try again.')
  : T('请稍后再试。', 'Try again in a moment.'));

// staff view: record codes inside the AI's sentences are not shown; 审核详情 shows the sentence as the AI wrote it
export const plain = (s) => (isDev() ? String(s || '') : String(s || '')
  .replace(/[（(][^（()）]*(?:证据ID|DEMO-|KB-|\.PNM)[^（()）]*[)）]/g, '')
  .replace(/(?:证据ID\s*)?\b(?:DEMO-[A-Z]+-[\w-]+|KB-[A-Z]+-\d+|\d{8,}\.PNM)\b/g, '')
  .replace(/该?SKU\s*(?:[A-Z]{2}\d{5})?/g, '该商品').replace(/\s{2,}/g, ' ').trim());

export const level = (k) => ({ low: T('低', 'low'), medium: T('中', 'medium'), high: T('高', 'high') }[k] || k);
// every chat can be analysed except the ones held out for evaluation (evaluation/case_manifest.json); the backend refuses these too
export const HELD_OUT = new Set();     // chats kept back as a test set (none in the public sample data)

/* The warning rules are the real site's own file (risk-alerts.js), loaded as it is, so the trial shows exactly the
   same rule-based warnings. It only needs the site's text helper L(en, zh). */
let riskP;
export function loadRisk() {
  if (!riskP) riskP = new Promise((res) => {
    window.L = (en, zh) => (isEn() ? en : zh);
    // also the real site's promise wording (promiseHits) and customer-profile rules (profileFacts), as they are
    const one = (src) => new Promise((ok) => { const s = document.createElement('script'); s.src = src; s.onload = () => ok(true); s.onerror = () => ok(false); document.head.appendChild(s); });
    Promise.all(['/risk-alerts.js', '/promise-check.js', '/profile-card.js'].map(one)).then(() => res(true));
  });
  return riskP;
}
export function signals(c) { try { return window.riskSignals ? window.riskSignals(c) : []; } catch (_) { return []; } }
const RISK = {
  health: ['健康', 'Health', '只复述顾客原话；不诊断，不说是产品导致；记录症状和出现时间；建议停用并就医；转交负责团队。', 'Repeat only what the customer said; do not diagnose or say the product caused it; record symptoms and timing; advise stopping use and seeing a doctor; hand over to the responsible team.'],
  escalation: ['投诉', 'Complaint', '回复前先核实事实；不承诺具体补偿或方案；必要时请主管跟进。', 'Check the facts before replying; do not promise a specific remedy; involve a supervisor if needed.'],
  refund: ['退款核查', 'Refund check', '付款前先查看订单的退款和打款记录：退回总额不能超过顾客实付。不要指责顾客。', 'Before paying anything, open the refund and payment records: the total paid back must not exceed what the customer paid. Do not accuse the customer.'],
  emotion: ['情绪升级', 'Escalating', '第一句先回应顾客的情绪，再给出一个具体的下一步和回复时间。避免模板化用语。', 'Acknowledge the frustration in your first sentence, then give one concrete next step and when you will update them. Avoid template phrases.'],
  repeat: ['重复进线', 'Repeat contact', '先阅读之前的对话，避免让顾客重复说明。请确认确实是同一位顾客。', 'Read the earlier conversation first so the customer does not have to repeat themselves. Check it really is the same customer.'],
};
export const RISK_KINDS = Object.keys(RISK);
export const riskName = (k) => (RISK[k] ? T(RISK[k][0], RISK[k][1]) : k);
export const riskGuide = (k) => (RISK[k] ? T(RISK[k][2], RISK[k][3]) : '');
// red is kept for the two kinds that need a person at once; the rest are quiet
export const riskTone = (k) => (k === 'health' || k === 'escalation' ? 'high' : 'plain');

// English names for the fixed values in the competition data (categories, order and ticket states), for the EN view.
// Product names, places and people stay as they are in the data.
const NAMES = {
  不良反应: 'Adverse reaction', 产品咨询: 'Product enquiry', 会员服务: 'Membership', 其他服务: 'Other service', 售后退货: 'Returns', 物流异常: 'Delivery problem', 物流服务: 'Delivery', 补发换货: 'Resend or exchange', 订单服务: 'Orders', 退款打款: 'Refund payment',
  七天无理由退货: '7-day no-reason return', 仅退款疑似异常: 'Refund only, possibly abnormal', 优惠与赠品咨询: 'Offers and gifts', 会员权益加赠补发: 'Member bonus gift resend', 使用不适退货: 'Return after discomfort', 使用方法: 'How to use',
  保价申请被拒: 'Price-protection claim refused', 催发货: 'Asking for dispatch', 包裹少件: 'Item missing from parcel', 包裹破损: 'Parcel damaged', 发票申请: 'Invoice request', 售后期关闭过敏退款: 'Allergy refund after the after-sales period',
  大促价保补差: 'Sale price-protection difference', 套装搭配推荐: 'Set recommendation', 好评回访: 'Thank-you follow-up', 孕妇可用咨询: 'Pregnancy use enquiry', 少发正装: 'Full-size item missing', 成分与肤质适配: 'Ingredients and skin type',
  拆封少件拒收: 'Opened, item missing, refused', 拦截改址: 'Intercept and change address', 显示签收未收到: 'Marked delivered, not received', 正品鉴别咨询: 'Authenticity enquiry', 比价与决策: 'Comparing before buying', 泛红刺痒: 'Redness and itching',
  漏发赠品: 'Gift not packed', 物流停滞疑似丢件: 'Tracking stalled, possibly lost', 物流查询: 'Tracking enquiry', 直播间承诺纠纷: 'Live-stream promise dispute', 破损换货: 'Damaged, exchange', 积分兑换咨询: 'Points redemption',
  色号不合适退货: 'Return, shade does not suit', 色号选择: 'Choosing a shade', 质疑正品退货: 'Return, doubts authenticity', 过敏就医: 'Allergy, saw a doctor', 退款进度查询: 'Refund progress', 退款迟迟不到账: 'Refund not arriving',
  退款金额少退补打: 'Refund short, top-up', 退货运费报销: 'Return shipping refund', 错发色号: 'Wrong shade sent', 闷痘爆痘: 'Breakouts', 预售尾款咨询: 'Pre-sale balance enquiry',
  交易关闭: 'Closed', 交易成功: 'Completed', 已发货: 'Shipped', 待发货: 'Awaiting dispatch', '预售-交易成功': 'Pre-sale · completed', '预售-已发货': 'Pre-sale · shipped', '预售-待付尾款': 'Pre-sale · balance due',
  不良反应工单: 'Adverse reaction ticket', 售后退货工单: 'Return ticket', 物流工单: 'Delivery ticket', 线下打款工单: 'Offline payment ticket', 补发换货工单: 'Resend or exchange ticket',
  仓库处理: 'With the warehouse', 工单组处理: 'With the ticket team', 已完结: 'Closed', 进行中: 'In progress', 换货: 'Exchange', 补发: 'Resend', 是: 'Yes', 否: 'No',
  '换货-到手破损': 'Exchange · arrived damaged', '换货-错发色号': 'Exchange · wrong shade sent', '补发-会员权益加赠': 'Resend · member bonus gift', '补发-少发商品': 'Resend · item missing', '补发-漏发赠品': 'Resend · gift not packed', '补发-直播承诺赠品': 'Resend · gift promised in a live stream',
};
/** a fixed value from the data, in the current language */
export const D = (v) => (isEn() && NAMES[v] ? NAMES[v] : v);
/** "1 customer", "2 customers" */
export const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? '' : 's'}`;

export async function loadAll() {
  const [data, grow, wait, fu] = await Promise.all([getJSON('/data.json'), getJSON('/api/team-growth/cases').catch(() => ({ cases: [] })), getJSON('/api/followups/demo-cases').catch(() => ({ cases: [] })), getJSON('/api/followups').catch(() => ({ items: [], suggestions: [] })), loadRisk()]);
  const demo = [...(wait.cases || []), ...(grow.cases || [])].map((c) => ({ ...c, demo: true }));
  // the held-out chats are kept unseen for evaluation: they are not listed, counted or linked anywhere on the site
  const cases = [...demo, ...data.cases.filter((c) => !HELD_OUT.has(c.id))];
  try { window.riskUseCases?.(cases); } catch (_) {}
  return { cases, fu };
}
// the rule-made notes on how a chat ended are saved in the language the page was in; show them in the page's language
const ENDINGS = [
  [/^The customer accepted, but is holding the shop to a promise\. Last words: “([\s\S]*)”$/, /^顾客已接受处理方案，但在等待承诺兑现。最后一句话：“([\s\S]*)”$/,
    (w) => `顾客已接受处理方案，但在等待承诺兑现。最后一句话：“${w}”`, (w) => `The customer accepted, but is holding the shop to a promise. Last words: “${w}”`],
  [/^The chat ended without the customer coming round\. Last words: “([\s\S]*)”$/, /^会话结束时顾客的情绪没有恢复。最后一句话：“([\s\S]*)”$/,
    (w) => `会话结束时顾客的情绪没有恢复。最后一句话：“${w}”`, (w) => `The chat ended without the customer coming round. Last words: “${w}”`],
  [/^Waiting on a promise: the approved reply made the customer a promise\.?$/, /^等待承诺兑现：已批准的回复里向顾客做了承诺。$/,
    () => '等待承诺兑现：已批准的回复里向顾客做了承诺。', () => 'Waiting on a promise: the approved reply made the customer a promise.'],
];
function ending(s) {
  for (const [en, zh, toZh, toEn] of ENDINGS) {
    const m = s.match(isEn() ? zh : en);
    if (m) return isEn() ? toEn(m[1]) : toZh(m[1]);
  }
  return null;
}
// the rule-made next steps are saved in one language too
const NEXT = [['Check back with the customer within 3 days. Do not promise anything that has not been approved.', '3 天内回访顾客。不要承诺任何未经批准的内容。'],
  ['Confirm the promised step was done on time, then tell the customer.', '确认承诺的事项已按时完成，然后告知顾客。']];
export const fuNext = (s) => { const t = String(s || '').trim(), hit = NEXT.find(([en, zh]) => t === en || t === zh); return hit ? (isEn() ? hit[0] : hit[1]) : t; };
export const fuReason = (s) => ending(String(s || '')) ?? (isEn() ? String(s || '') : String(s || '').replace(/^Rule-based alert:\s*/i, isDev() ? '规则提示：' : '').replace(/\bemotion\b/g, '情绪升级').replace(/\bhealth\b/g, '健康').replace(/\bcomplaint\b/g, '投诉').replace(/\brefund check\b/g, '退款核查').replace(/\brepeat contact\b/g, '重复进线'));
export const fuStatus = (k) => ({ needs_review: T('待核查', 'To review'), in_progress: T('进行中', 'In progress'), resolved: T('已完成', 'Resolved') }[k] || k);
export const FU_KEYS = ['needs_review', 'in_progress', 'resolved'];
