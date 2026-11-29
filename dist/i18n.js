/* Interface language (中文 default, English optional). Only interface wording changes:
   messages, record values, AI output and staff notes are never altered. */
let LANG = (() => { try { return localStorage.getItem('ss-lang') === 'en' ? 'en' : 'zh'; } catch (_) { return 'zh'; } })();
const langListeners = [];

/* Staff view by default (5 Oct 2026): developer and evaluation items (elements with class dev-view-only) are hidden.
   Opening any page with ?dev=1 turns the developer view on in this browser (remembered); ?dev=0 turns it off.
   Interface only: nothing about the analysis changes. Elements with data-staff show that wording in the staff view. */
const DEV_VIEW = (() => {
  try {
    const asked = new URLSearchParams(location.search).get('dev');
    if (asked === '1' || asked === '0') localStorage.setItem('ss-dev-view', asked);
    return localStorage.getItem('ss-dev-view') === '1';
  } catch (_) { return false; }
})();
document.documentElement.classList.toggle('dev-view', DEV_VIEW);
if (!DEV_VIEW) document.querySelectorAll('[data-staff]').forEach((el) => { el.textContent = el.dataset.staff; if (el.dataset.staffZh !== undefined) el.dataset.zh = el.dataset.staffZh; });

function L(en, zh) { return LANG === 'zh' ? zh : en; }
function locale() { return LANG === 'zh' ? 'zh-CN' : 'en-AU'; }
function onLangChange(fn) { langListeners.push(fn); }

/* Known backend/data phrases shown in the interface (data values themselves are never translated). */
const ZH_TEXT = {
  'Records after the cutoff are intentionally excluded.': '分析时间点之后的记录已按设计排除。',
  'Workbook status fields are final snapshots and are excluded from replay.': '工作簿中的状态字段为最终快照，回放时已排除。',
  'Order fields are conservatively limited to purchase facts; ticket fields to creation identifiers because field-level history is unavailable.': '由于缺少字段级历史，订单字段仅保留购买事实，工单字段仅保留创建标识。',
  'Historical agent replies are examples, not approved company policy.': '历史客服回复仅为示例，并非经批准的公司政策。',
  'No approved policy or product-ingredient knowledge base is supplied yet.': '尚未提供经批准的政策或产品成分知识库。',
  'Human review: risk narrative may speculate about public feedback; verify against customer evidence.': '人工复核：风险描述可能在推测公开负面反馈，请对照客户证据核实。',
  'Human review: first-ever contact is not established by this dataset; only the supplied conversation is available.': '人工复核：本数据集无法证明这是首次联系，只能看到所提供的这段对话。',
  'Baseline retrieval off': '知识检索未开启',
  'Retrieval off for this result.': '本次结果未开启知识检索。',
  'Scoped source match': '已匹配到限定范围内的来源',
  'No verified market scope; no sources supplied.': '没有经核实的市场范围；未提供来源。',
  'Invalid knowledge date; no sources supplied.': '知识日期无效；未提供来源。',
  'No relevant, current source; retain the knowledge gap.': '没有相关且有效的来源，保留知识空缺。',
  'Fictional practice only. Analysis uses paid Qwen calls. No official evaluation.': '仅限虚构练习。分析会调用付费的 Qwen，不属于正式评估。',
  'Replacement': '补发换货', 'Refund': '退款', 'Adverse reaction': '不良反应',
  'Practice delivery': '练习：物流查询', 'Practice product': '练习：产品咨询', 'Independent practice': '独立练习', 'Practice store': '练习店铺',
  'low': '低', 'medium': '中', 'high': '高',
};
/* English display names for the workbook's Chinese service categories (display only; filtering uses the original value). */
const EN_DATA_LABELS = {"产品咨询": "Product enquiry", "订单服务": "Order service", "补发换货": "Replacement / exchange", "售后退货": "After-sales return", "物流异常": "Delivery problem", "退款打款": "Refund / payment", "不良反应": "Adverse reaction", "物流服务": "Delivery service", "其他服务": "Other service", "会员服务": "Membership service", "七天无理由退货": "7-day no-reason return", "仅退款疑似异常": "Refund-only request (possible irregularity)", "优惠与赠品咨询": "Discount and gift enquiry", "会员权益加赠补发": "Member gift resend", "使用不适退货": "Return after skin discomfort", "使用方法": "How to use", "保价申请被拒": "Price-protection request refused", "催发货": "Chasing dispatch", "包裹少件": "Item missing from parcel", "包裹破损": "Damaged parcel", "发票申请": "Invoice request", "售后期关闭过敏退款": "Allergy refund after after-sales period", "大促价保补差": "Sale price-protection top-up", "套装搭配推荐": "Gift set recommendation", "好评回访": "Review follow-up", "孕妇可用咨询": "Safe in pregnancy?", "少发正装": "Full-size item missing", "成分与肤质适配": "Ingredients and skin type", "拆封少件拒收": "Item missing on opening, refused", "拦截改址": "Intercept and change address", "显示签收未收到": "Shown as delivered, not received", "正品鉴别咨询": "Authenticity enquiry", "比价与决策": "Price comparison and choice", "泛红刺痒": "Redness and itching", "漏发赠品": "Gift not sent", "物流停滞疑似丢件": "Tracking stalled, possibly lost", "物流查询": "Tracking enquiry", "直播间承诺纠纷": "Livestream promise dispute", "破损换货": "Damaged item exchange", "积分兑换咨询": "Points redemption enquiry", "色号不合适退货": "Wrong shade return", "色号选择": "Shade choice", "质疑正品退货": "Return over authenticity doubt", "过敏就医": "Allergy, saw a doctor", "退款进度查询": "Refund progress enquiry", "退款迟迟不到账": "Refund not received", "退款金额少退补打": "Refund short-paid, top-up", "退货运费报销": "Return shipping reimbursement", "错发色号": "Wrong shade sent", "闷痘爆痘": "Breakouts", "预售尾款咨询": "Pre-sale balance enquiry"};
function label(text) {
  if (LANG === 'en' && typeof text === 'string' && EN_DATA_LABELS[text]) return EN_DATA_LABELS[text];
  return tx(text);
}

function tx(text) {
  if (LANG !== 'zh' || typeof text !== 'string') return text;
  if (ZH_TEXT[text]) return ZH_TEXT[text];
  if (text.startsWith('Only the attached scoped public summaries are available.')) return '仅提供所附的限定范围公开摘要；未提供经批准的店铺政策或完整产品目录。';
  return text;
}

/* Static page text: elements carry data-zh (and optionally data-zh-placeholder / data-zh-title / data-zh-aria). */
function applyStaticText(root = document) {
  root.querySelectorAll('[data-zh]').forEach((el) => {
    if (el.dataset.en === undefined) el.dataset.en = el.textContent;
    el.textContent = LANG === 'zh' ? el.dataset.zh : el.dataset.en;
  });
  for (const [attr, key] of [['placeholder', 'zhPlaceholder'], ['title', 'zhTitle'], ['aria-label', 'zhAria']]) {
    root.querySelectorAll(`[data-${key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}]`).forEach((el) => {
      const enKey = 'en' + key.slice(2);
      if (el.dataset[enKey] === undefined) el.dataset[enKey] = el.getAttribute(attr) || '';
      el.setAttribute(attr, LANG === 'zh' ? el.dataset[key] : el.dataset[enKey]);
    });
  }
  document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : 'en';
  document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === LANG)));
}

function setLang(lang) {
  LANG = lang === 'en' ? 'en' : 'zh';
  try { localStorage.setItem('ss-lang', LANG); } catch (_) {}
  applyStaticText();
  langListeners.forEach((fn) => fn());
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-lang]');
  if (button) setLang(button.dataset.lang);
});
document.addEventListener('DOMContentLoaded', () => applyStaticText());
