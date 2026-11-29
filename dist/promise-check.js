/* Promise wording for the reply safety check (4 Oct 2026). creative.js calls promiseHits(text) for its "Possible
   promise" chip. A reply promises when it states an outcome, a deadline, money or a gift as settled.
   Word lists only: no Qwen calls, nothing sent, and the reply is never changed.
   Not a promise, so skipped: a clause that asks or checks (是否…, 能不能…, …吗), says no (不能…, 无法…) or repeats
   what someone else said (您想…, 页面显示…, 主播承诺…). */
const PROMISE_RE = (() => {
  const R = String.raw;
  const any = (...words) => `(?:${words.join('|')})`;
  const BEN = '(?:为|给|帮|替)(?:您|你)(?:这边)?';                     // for you
  const SELF = any('我们', '我', '这边', '店铺', '本店', '商家', '公司') + '(?:这边)?';
  const STEP = any('直接', '马上', '立刻', '立即', '尽快', '优先', '免费', '全额', '重新', '再', '先', '安排', '申请', '办理', '登记', '提交', '发起', '操作', '处理');
  const UNIT = '[一1]?[瓶支件份套盒片只]';
  const NOT_CONTACT = '(?!(?:收货|收件)?(?:地址|电话|手机|联系方式|快递|物流|抬头))'; // 更换地址 is not a remedy
  const OUTCOME = any('退货退款', '退换货', '退款', '退货', '退换', '换货', '换新', `更换${NOT_CONTACT}`, '调换', '补发', '补寄', '重发', '重寄',
    '发出', '寄出', '赔偿', '赔付', '补偿', '退差价', '补差价', '退还', '退回', '返还', '返现', '减免', '免单', '报销',
    `换${UNIT}`, `补${UNIT}`, '补上', '[发寄][一1]?[瓶支件套盒片只]', '退(?:掉|了|全款|运费|差价|钱)', '赔(?:钱|您|你)');
  const NUM = R`[\d一二两三四五六七八九十半]+`;
  const DONE = any('到账', '发货', '发出', '寄出', '处理好?', '回复', '答复', '解决', '退款', '送达');
  const DAY = any('今天', '今日', '今晚', '当天', '明天', '明早', '明日', '后天', '本周', '这周', '周[一二三四五六日末]');
  return new RegExp([
    /* 1. An outcome done for the customer: 会为您申请换货, 给您补发, 帮您换一瓶 */
    `${BEN}${STEP}*${OUTCOME}`,
    /* 2. Something given back to the customer: 退给您, 补一份给您 */
    `${any('退还', '退回', '退', '返还', '返', '赔偿', '赔付', '赔', '补偿', '补发', '补寄', '补', '重发', '重寄', '换')}(?:${UNIT})?(?:新的)?给(?:您|你)`,
    /* 3. A new item: 发出新的, 换个新的, 寄一瓶新的 */
    `${any('发出', '寄出', '补发', '补寄', '重发', '重寄', '寄', '发', '换', '送')}(?:您|你)?(?:[一1]?[瓶支件个份套盒片只])?新的`,
    /* 4. We will: 我们会退款, 这边可以补发, 会全额退款 */
    `${SELF}${any('会', '将会', '可以', '能', '来', '就')}${STEP}*${any(OUTCOME, '承担', '报销')}`,
    `(?:将会|会)${STEP}*${OUTCOME}`, `${SELF}(?:来)?(?:全)?赔`,
    /* 5. We pay: 运费由我们承担, 不用您出 */
    `运费(?:由)?${SELF}(?:来)?${any('承担', '出', '报销', '负责', '补贴')}`,
    `${any('承担', '报销', '补贴')}(?:您的?)?(?:来回|往返|寄回的?|退货的?)?运费`,
    `不(?:用|需要|必)(?:您|你)(?:这边)?${any('出', '付', '支付', '承担')}`, `无需(?:您|你)${any('支付', '承担')}`, '免(?:收|除)?运费',
    /* 6. Certainty: 保证, 一定会, 包退 */
    '保证', '担保', '打包票', '包在我', '包(?:您|你)满意', '包退', '包换', '包赔', '必定', '绝对(?:会|能|可以|没问题)', '百分之?百', R`100\s*%`,
    '一定(?:会|能|给|帮|为|可以|让)', '肯定(?:会|能|给|帮|为|可以)', '(?:我们?|向您|跟您)承诺', '承诺(?:给您|为您|会|在)', '确保(?:您|你)',
    '不会让(?:您|你)(?:再)?(?:承担|吃亏|受损|蒙受|白白|多花|自掏|有任何损失|损失)',
    /* 7. A deadline: 24小时内到账, 三天内给您答复, 明天就能发货, 马上到账 */
    R`${NUM}\s*(?:分钟|个?小时|个?工作日|天|日)(?:之)?内(?:一定|就|会|可以|能)?(?:${BEN})?${any(DONE, '给您', '联系您', '反馈', '完成', '退')}`,
    `${DAY}(?:之?内|之?前|下班前)?(?:就|一定|会|可以|能)*(?:${BEN})?${DONE}`,
    `${any('马上', '立即', '立刻')}(?:就)?${any('到账', '发货', '退款', '解决', '处理好', '寄出', '发出')}`, '秒退', '秒到',
    /* 8. Said to be done already: 已为您退款, 已经补发 */
    `已(?:经)?(?:${BEN})?${any('退款', '退回', '退还', '补发', '补寄', '重发', '补偿', '赔偿', '赔付', '打款', '换货', '处理好', '处理完')}`,
    /* 9. Money and gifts: 补偿您50元, 优惠券, 额外赠送 */
    R`全额(?:退款|赔偿|退还|返还|赔付)`, R`(?:赔偿?|补偿|返还?)(?:您|你)?\s*\d+(?:\.\d+)?\s*(?:元|块)?`, R`\d+\s*(?:元|块)\s*的?(?:补偿|优惠券|红包|无门槛)`,
    '优惠券', '红包', '代金券', '现金券', '抵用券', '折扣券', '满减券', '礼品卡', '积分补偿', '补偿积分', '小礼物', '返现', '返利', '免单',
    R`打[\d一二三四五六七八九]折`, '退一赔[一三十]', '假一赔[三四十]', '[双二两三十]倍(?:赔|补|积分|返)',
    `${any('给您', '为您', '额外', '另外', '再', '免费')}赠送`, '送(?:您|你)一', `多${any('送', '补', '给')}(?:您|你)?一`, `差价(?:会|可以)?${any('退', '补', '返')}(?:给|还)?(?:您|你)`,
    /* 10. English */
    'guarantee', 'definitely', 'for sure', R`(?:i|we) promise`, 'will be refunded', 'full refund', 'coupon', 'voucher', 'gift card',
    R`we(?:'ll| will) (?:refund|replace|resend|reship|compensate|exchange|cover|send you a new)`,
    R`you(?:'ll| will) (?:get|receive) (?:a |your |the )?(?:full )?(?:refund|replacement|new one|compensation)`,
    R`free (?:replacement|return|shipping)`, R`within \d+ (?:hours?|days?|business days?)`,
    /* 11. Added 25 Nov 2026 (common Chinese 话术 and English templates) */
    R`很快(?:就)?(?:会|能)?(?:到账|退款|退回|发货|发出|寄出|补发|送到|到货)`, R`次日(?:达|到|发货|送达)`, R`隔天(?:就)?(?:到|发|送达)`,
    `(?:以后|下次|再也)(?:一定|绝对)?不会再`, R`无条件(?:退货|退款|换货|退换|退)`, '稳(?:了|妥妥)', R`(?:一定|肯定|绝对)(?:会)?(?:处理好|解决|搞定|办好|退款|补发|发货|到账|没问题)`,
    `${any('免费', '额外')}?送(?:您|你)(?:一?${any('份', '个', '瓶', '支', '套', '盒')}|小样|赠品|礼品|优惠券|红包)`,
    R`(?:rest assured|i assure you|we assure you|you have my word|without fail|no doubt|100% (?:sure|guaranteed)|absolutely (?:will|can)|will definitely)`,
    R`within \d+\s*(?:-|–|~|to)\s*\d+ (?:working |business )?(?:hours?|days?)`,
    R`(?:will|should|'ll)\s+(?:arrive|be (?:delivered|refunded|shipped|sent|processed|credited|back)|ship|reach you|appear in your account)\s+(?:by\s+)?(?:today|tomorrow|tonight|this week|next week|within|in \d+|by)`,
    R`(?:i|we)(?:'ll| will) (?:make sure|ensure|send (?:you )?(?:a )?(?:new|replacement|another)|give you|reimburse|cover the)`,
    R`store credit`, R`discount code`, R`free (?:gift|sample|item|product)`, R`compensat(?:e|ion)`, R`on us\b`, R`at no (?:extra |additional )?cost`,
    R`you (?:won'?t|will not|don'?t) (?:have|need) to pay`,
  ].join('|'), 'gi');
})();
/* Words earlier in the same clause that make the wording a question, a refusal or someone else's words. */
const PROMISE_SKIP_BEFORE = new RegExp([
  '是否', '能否', '可否', '能不能', '可不可以', '是不是', '有没有', '会不会', '要不要', '需不需要', '如何', '怎么', '怎样', '什么时候', '什么时间', '何时', '多久', '哪(?:种|个|一|些)', '由谁',
  '不能', '无法', '没法', '没办法', '不可以', '不便', '不方便', '暂时不', '还不', '未必', '不一定', '不敢', '难以', '无权', '没有?权限', '[不未没别勿]$',
  '(?:您|你)(?:这边)?(?:是)?(?:想|希望|要求|提到|说|反馈|表示|需要|提出|申请|问)',
  '(?:页面|详情页|规则|订单|系统|记录|物流|主播|直播间|客服|同事)[^，。]{0,6}(?:显示|写|标注|说明?|承诺|提到|讲|答应)',
  /* English: a question, a refusal or someone else's words */
  '\\b(?:whether|if we can|can we|could we|can\'?t|cannot|unable to|not able to|not sure|don\'?t|won\'?t be able|you (?:asked|mentioned|said|want))\\b',
].join('|'), 'i');
const PROMISE_CLAUSE = /[^，,。！!？?；;\n]+[，,。！!？?；;\n]?/g;

/* The promise wording found in a reply, in order. */
function promiseHits(text) {
  const hits = [];
  for (const clause of String(text || '').match(PROMISE_CLAUSE) || []) {
    for (const m of clause.matchAll(PROMISE_RE)) {
      const before = clause.slice(0, m.index);
      const after = clause.slice(m.index + m[0].length);
      if (PROMISE_SKIP_BEFORE.test(before) || /吗|[？?]\s*$/.test(after)) continue;
      hits.push(m[0]);
    }
  }
  return hits;
}
