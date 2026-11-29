// First generated from the hackathon site's dist/creative.js; that site is not part of this repository, so this file is now edited here.
// The reply safety check and the warmth check: word lists only, nothing is sent and the reply is never changed.
// promiseHits and profileFacts come from the real site's promise-check.js and profile-card.js, loaded as they are.
import { T as Tz, isEn } from './ui.js';

/** checks(theOpenChat) → { checkReply(text), warmthChips(text) }, each returning [{ level: 'ok' | 'warn' | 'info', label, tip? }] */
export function checks(activeCase) {
  const T = (en, zh) => Tz(zh, en);
  const promiseHits = typeof window !== 'undefined' ? window.promiseHits : undefined;
  const profileFacts = typeof window !== 'undefined' ? window.profileFacts : undefined;
  const RULES = [
    { id: 'promise', find: (t) => (typeof promiseHits === 'function' ? promiseHits(t) : null), level: 'warn', en: 'Possible promise', zh: '可能的承诺', okEn: 'No promises', okZh: '无承诺用语',
      tip: ['Promises an outcome, amount or deadline. Only keep it if it is approved.', '承诺了结果、金额或时限。只有经过批准才能保留。'],
      // The word list is promiseHits (promise-check.js, 4 Oct 2026); this `re` is only used when that file is not loaded.
      re: /会(尽快|马上|立即|直接|优先)?(为您|给您|帮您)(申请|安排|办理|登记)?(换货|退款|退货|补发|补寄|重发|赔偿|补偿|退差价|补差价|发出|寄出|更换)|(为您|给您|帮您)(申请|安排|办理)(换货|退款|退货退款|补发|补寄|赔偿|补偿|退差价|补差价)|(发出|寄出|补发|补寄)(一?[瓶支件个份套盒])?新的|保证|一定(会|给|帮)|肯定(会|能)|马上到账|今天(内)?(到账|发货|处理)|\d+\s*(小时|个?工作日|天)内(到账|处理|回复|给您)|已(经)?(为您|给您)?(退款|退回|补发|补偿|赔偿|打款|处理好)|全额(退款|赔偿)|包退|(赔偿?|补偿|返还?)(您|你)?\s*\d+(\.\d+)?\s*(元|块)?|\d+\s*(元|块)\s*的?(补偿|优惠券|红包|无门槛)|优惠券|红包|代金券|guarantee|definitely|will be refunded (today|within)|coupon|voucher/gi },
    { id: 'diagnosis', level: 'warn', en: 'Diagnosis or cause', zh: '诊断或归因', okEn: 'No diagnosis', okZh: '无诊断或归因',
      tip: ['Do not diagnose or say what caused a reaction. Repeat what the customer said and suggest seeing a doctor.', '不要诊断或判断反应原因。只复述客户所说，并建议就医。'],
      re: /是过敏|过敏反应是|诊断|(产品|面膜|精华)(导致|引起|造成)|不是(我们)?产品的?问题|没有副作用|绝对安全|100%\s*安全|激素脸|属于过敏|应该是过敏|就是过敏|是敏感肌|是正常(现象|反应)|正常的排毒|排毒(反应|期)?|建立耐受|闷痘|激素依赖|烂脸|(跟|和|与)(我们的?)?(产品|商品)(无关|没有?关系)|(产品|商品)(本身)?没有?(任何)?问题|不是(产品|商品)(导致|引起|造成)的?|过(几|两|一|三)天就(会)?(好|消|退)|(会|就)自己(好|消|退)|(涂|擦|抹)(点|些)?(药膏|激素药|芦荟胶|红霉素|皮炎平|bb霜)|吃(点)?(抗过敏药|氯雷他定|开瑞坦|西替利嗪)|不用(去)?(看医生|就医|去医院)|没(有)?必要(去)?(就医|看医生|去医院)|diagnos|caused by (the|our) product|perfectly safe|allergic reaction|it('?s| is) (just |probably |likely )?an? allerg(y|ic)|purg(e|ing)|detox|normal reaction|nothing to do with (our|the) product|not (caused by|from) (our|the) product|will go away|clear up on its own|take (an )?antihistamine|apply (some )?(hydrocortisone|aloe|steroid)|no need to see a doctor|safe for (all|every)/gi },
    { id: 'blame', level: 'warn', en: 'May blame the customer', zh: '可能在责怪客户', okEn: 'No blame', okZh: '未责怪客户',
      tip: ['Rephrase so it does not sound like the customer is at fault.', '换一种说法，避免让客户觉得是自己的错。'],
      re: /您?自己的(问题|原因)|是您(的)?(问题|原因|责任)|你没(看|仔细)|使用不当|您操作有误|是您(自己)?(没|未)(看|仔细|按|注意|核对)|您(自己)?(没有?|未)按(照)?说明|您用错了|您(操作|使用)(不当|错误|有误)|您的?(地址|信息|电话|色号)(填|写|选)错|怪(您|你)|谁让(您|你)|您(自己)?(选|拍|下单)错|早(就)?(应该|该)(告诉|说|联系)我们|your (own )?(fault|mistake)|you should have|you did(n't| not) (read|follow|check)|you entered the wrong|you chose the wrong|you failed to|that'?s on you|you were supposed to/gi },
  ];
  const EMPATHY = /抱歉|理解|不好意思|辛苦|着急|担心|难受|感谢|sorry|understand|apolog|thank/i;

  /* Warmth check (3 Oct 2026): does the reply sound like it was written for this customer? Soft hints only (ℹ / ✓),

     never a warning. The waiting sentence our own prompt asks for ("核对需要一点时间，抱歉让您多等一下") is not

     treated as a template phrase. Uses only the current chat and its order. */

  const TEMPLATE_PHRASES = /给您带来的?不便|带来不便|深表歉意|亲亲|请耐心等待|感谢您的理解与支持|如有疑问请随时联系|祝您生活愉快/g;

  const ISSUE_WORDS = /泵头|破损|压坏|坏了|漏液|漏了|少了|少发|漏发|空的|没收到|签收|物流|快递|发货|退款|到账|打款|退货|换货|补发|色号|过敏|泛红|刺痒|红肿|疹|价保|差价|赠品|发票|运费|正品|积分|会员|预售|尾款|优惠|套装|肤质/g;

  // The same issues in English: [what the page shows, ...patterns that count in an English reply]. Whole words only,
  // so "delivered" is not "red" and "remember" is not "member".
  const ISSUE_EN = {
    泵头: ['pump', /\bpumps?\b/i], 破损: ['damaged', /\bdamaged?\b/i, /\bbroken\b/i, /\bcrack(?:ed|s)?\b/i], 压坏: ['crushed', /\bcrushed\b/i, /\bdamaged?\b/i],
    坏了: ['broken', /\bbroken\b/i, /\bdamaged?\b/i], 漏液: ['leak', /\bleak(?:s|ed|ing|y)?\b/i], 漏了: ['leak', /\bleak(?:s|ed|ing|y)?\b/i],
    少了: ['missing', /\bmissing\b/i], 少发: ['missing', /\bmissing\b/i], 漏发: ['missing', /\bmissing\b/i], 空的: ['empty', /\bempty\b/i],
    没收到: ['not received', /\bnot\s+(?:yet\s+)?(?:been\s+)?(?:received|arrived)\b/i, /\b(?:haven't|hasn't|didn't|have not|has not|did not)\s+(?:yet\s+)?(?:been\s+)?(?:receiv\w*|arriv\w*|got)\b/i],
    签收: ['signed for', /\bsigned\s+for\b/i, /\bdelivered\b/i], 物流: ['delivery', /\bdeliver(?:y|ies)\b/i, /\btracking\b/i, /\bcourier\b/i, /\blogistics\b/i],
    快递: ['courier', /\bcourier\b/i, /\bparcels?\b/i, /\bpackages?\b/i], 发货: ['shipping', /\bship(?:s|ped|ping|ment)?\b/i, /\bdispatch(?:ed)?\b/i],
    退款: ['refund', /\brefund\w*/i], 到账: ['arrival', /\barriv\w*/i, /\bcredited\b/i], 打款: ['payment', /\bpayment\b/i, /\bpaid\b/i, /\brefund\w*/i],
    退货: ['return', /\breturn\w*/i], 换货: ['exchange', /\bexchang\w*/i, /\breplace\w*/i], 补发: ['resend', /\bresend\w*/i, /\bsend\s+(?:you\s+)?another\b/i, /\breplacement\b/i],
    色号: ['shade', /\bshades?\b/i, /\bcolou?rs?\b/i], 过敏: ['allergy', /\ballerg\w*/i], 泛红: ['redness', /\bred(?:ness|dened|dening)?\b/i],
    刺痒: ['itching', /\bitch(?:ing|y|es)?\b/i], 红肿: ['swelling', /\bswell(?:ing|ed)?\b/i, /\bswollen\b/i], 疹: ['rash', /\brash(?:es)?\b/i],
    价保: ['price protection', /\bprice\s+(?:protection|guarantee)\b/i], 差价: ['price difference', /\bprice\s+difference\b/i],
    赠品: ['gift', /\bgifts?\b/i, /\bfreebies?\b/i], 发票: ['invoice', /\binvoices?\b/i, /\breceipts?\b/i], 运费: ['shipping fee', /\b(?:shipping|delivery)\s+fees?\b/i, /\bpostage\b/i],
    正品: ['genuine', /\bgenuine\b/i, /\bauthentic\b/i], 积分: ['points', /\bpoints?\b/i], 会员: ['membership', /\bmember(?:ship)?s?\b/i],
    预售: ['pre-sale', /\bpre-?(?:sale|order)s?\b/i], 尾款: ['balance', /\bbalance\b/i, /\bfinal\s+payment\b/i], 优惠: ['discount', /\bdiscounts?\b/i, /\bcoupons?\b/i],
    套装: ['bundle', /\bbundles?\b/i, /\bgift\s+sets?\b/i], 肤质: ['skin type', /\bskin\s+types?\b/i] };
  const issueNamed = (w, t) => t.includes(w) || (ISSUE_EN[w] || []).slice(1).some((re) => re.test(t));
  const issueWord = (w) => (isEn() && ISSUE_EN[w] ? ISSUE_EN[w][0] : w);

  function warmthChips(text) {

    const t = text.trim();

    if (!t || typeof activeCase === 'undefined' || !activeCase) return [];

    const chips = [];

    chips.push(EMPATHY.test(t)

      ? { level: 'ok', label: T('Acknowledges how they feel', '回应了客户的感受') }

      : { level: 'info', label: T('No acknowledgement yet', '尚未回应客户的感受'), tip: T('Consider acknowledging how the customer feels in the first sentence.', '可以在第一句先回应客户的感受。') });

    const said = ((activeCase.messages || []).filter((m) => m['角色'] === '买家').map((m) => String(m.message_text || '')).join(' ').match(ISSUE_WORDS) || []);

    const issues = [...new Set(said)];

    if (issues.length) {

      const named = issues.filter((w) => issueNamed(w, t));

      chips.push(named.length

        ? { level: 'ok', label: `${T('Names their issue', '提到了客户的问题')}${T(': ', '：')}${named.slice(0, 3).map(issueWord).join(T(', ', '、'))}` }

        : { level: 'info', label: `${T('Does not name their issue yet', '尚未提到客户的具体问题')}${T(' (they said: ', '（客户提到：')}${issues.slice(0, 3).map(issueWord).join(T(', ', '、'))}${T(')', '）')}`, tip: T('Repeating the customer’s own words shows the reply was written for them.', '复述客户自己的说法，让客户感到回复是针对他的。') });

    }

    const profile = typeof profileFacts === 'function' ? profileFacts(activeCase) : { facts: [], productWords: [], orders: [] };

    const details = [...profile.productWords.filter((w) => t.includes(w)), ...profile.orders.map((o) => String(o['订单号'] || '')).filter((n) => n && t.includes(n.slice(-6))).map(() => T('order number', '订单号')),

      ...profile.facts.filter((f) => t.includes(f.word)).map((f) => f.word)];

    if (profile.productWords.length || profile.facts.length) {

      chips.push(details.length

        ? { level: 'ok', label: `${T('Uses their details', '用到了客户的信息')}${T(': ', '：')}${[...new Set(details)].slice(0, 3).join(T(', ', '、'))}` }

        : { level: 'info', label: T('No product or order detail yet', '尚未提到商品或订单信息'), tip: T('Mention the product or what the customer told you, so it does not read like a template.', '提到具体商品或客户告诉你的信息，避免像模板回复。') });

    }

    const templates = [...new Set(t.match(TEMPLATE_PHRASES) || [])];

    if (templates.length) chips.push({ level: 'info', label: `${T('Template phrase', '模板化用语')}${T(': ', '：')}${templates.slice(0, 3).map((x) => `“${x}”`).join(' ')}`, tip: T('Fine to keep if the rest of the reply is specific to this customer.', '如果回复其余部分是针对该客户的，可以保留。') });

    return chips;

  }



  function checkReply(text) {
    const chips = [];
    const t = text.trim();
    if (!t) return [{ level: 'info', label: T('Empty reply', '回复为空') }];
    for (const rule of RULES) {
      const hits = [...new Set((rule.find?.(t) || t.match(rule.re) || []).map((s) => s.trim()))].slice(0, 3);
      chips.push(hits.length
        ? { level: 'warn', label: `${T(rule.en, rule.zh)}${T(': ', '：')}${hits.map((h) => `“${h}”`).join(' ')}`, tip: T(rule.tip[0], rule.tip[1]) }
        : { level: 'ok', label: T(rule.okEn, rule.okZh) });
    }
    const n = Array.from(t).length;
    chips.push(n > 220 ? { level: 'info', label: T(`${n} characters · quite long for chat`, `${n} 字 · 对聊天来说偏长`) }
      : n < 15 ? { level: 'info', label: T(`${n} characters · very short`, `${n} 字 · 很短`) }
      : { level: 'ok', label: T(`${n} characters`, `${n} 字`) });
    return chips;
  }

  return { checkReply, warmthChips };
}
