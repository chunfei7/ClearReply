"""Check a reply the staff member is typing against the records, before it is sent.

The word-list reply check (react/src/lib/replycheck.js) only reads the words. This reads the facts: the refund
record, the courier events, the packing record, and the order, tracking and resend details of the orders in the
conversation, as `case_clock.facts` gives them. Fixed rules, no model call, read-only. It never changes the reply and
never blocks it: each finding is a warning the staff member can act on or override.

Chinese and English replies are both read. The wording lists below were widened on 25 Nov 2026 from common
e-commerce customer-service phrasings (Chinese 话术 collections and English refund and shipping templates).

`check(text, records, customer_text)` returns a list of findings:
    {'id', 'level': 'warn' | 'info', 'zh', 'en', 'said', 'evidence_id'}
"""
import re

REFUND_STATUS = {'approved': ('已通过审核，尚未打款', 'approved, not paid out yet'),
                 'paid_to_original_method': ('已原路打款，到账情况没有记录', 'paid out to the original method; arrival is not recorded'),
                 'rejected': ('已被拒绝', 'rejected'), 'requested': ('已提交，审核中', 'requested, under review'),
                 'processing': ('处理中', 'being processed')}

I = re.IGNORECASE


def _any(*parts):
    return re.compile('|'.join(parts), I)


# --- 1 · the refund ---------------------------------------------------------------------------------------------
# The money is said to be in the customer's account (the records only ever show it sent, never arrived)
SAYS_ARRIVED = _any(
    r'(?:已经?|现在已|都已|均已|已全部)(?:到账|退到|退回到|返还到|打到|转到|存入|入账|到您的?(?:账户|卡|银行卡|支付宝|微信|余额|账上))',
    r'到账了|已到账|已经到账|入账了|已入账|钱(?:已经?|都)?(?:到|回到|退到)(?:您的?)?(?:账户|卡|支付宝|微信|余额|账上|手上)?了',
    r'已到您的?(?:账户|卡|银行卡|支付宝|微信|余额)|(?:款|钱)(?:已经?)?(?:原路)?(?:退回|退到|到)(?:到)?(?:您的?)?(?:银行卡|信用卡|卡|账户|支付宝|微信|余额)(?:上|里)?了?',
    r'退款(?:已经?)?(?:成功|完成|到账|已到)|已(?:经)?退款成功|退款已完成',
    r'(?:您|你)(?:应该)?已经?收到(?:了)?(?:这笔)?(?:退款|钱|款项|退回的钱)|(?:您|你)收到了(?:这笔)?(?:退款|钱|款项)',
    r'\b(?:refund|money|payment|amount|funds?)\s+(?:has|have|had)\s+(?:already\s+)?(?:arrived|been\s+credited|reached\s+your|landed\s+in\s+your)',
    r'\b(?:is|are)\s+(?:already\s+|now\s+)?(?:in|back\s+in)\s+your\s+(?:account|card|wallet|bank|balance)',
    r'\b(?:refund|money|payment|amount|funds?)\s+(?:has|have)\s+(?:been\s+)?(?:received|completed|credited|deposited)',
    r'\byou(?:\'ve|\s+have)\s+(?:already\s+)?(?:received|got|gotten)\s+(?:the\s+|your\s+)?(?:refund|money|payment|funds?)',
    r'\brefund(?:ed)?\s+(?:was|is)\s+(?:successful|completed|complete|done)\b|\bsuccessfully\s+refunded\b',
    r'\bcredited\s+(?:back\s+)?(?:to|into)\s+your\s+(?:account|card|wallet|balance)\b',
    r'\b(?:arrived|landed|reached\s+you)\s+(?:in|into|on)\s+your\s+(?:bank\s+)?(?:account|card|wallet|balance|alipay|wechat)\b')

# The refund (or price protection / compensation) is said to be approved or granted
SAYS_REFUND_YES = _any(
    r'(?:已经?|会|可以|这边|我们)(?:为您|给您|帮您)?(?:通过|批准|同意|办理|安排|受理|审核通过)(?:了)?(?:您的)?(?:退款|补差|价保|退差价|补偿|退货退款|仅退款)',
    r'(?:退款|价保|补差|退差价|仅退款|退货退款)(?:申请)?(?:已经?)?(?:审核)?(?:通过|批准|同意|受理)(?:了)?',
    r'同意(?:您的?)?(?:退款|退货|补差|价保)|(?:退款|价保)(?:申请)?已(?:经)?(?:为您)?处理(?:好|完)',
    r'\b(?:refund|price\s+protection|compensation|claim)\s+(?:request\s+)?(?:has\s+been\s+|was\s+|is\s+)?(?:approved|accepted|granted|confirmed)\b',
    r'\bwe(?:\'ve|\s+have)\s+(?:approved|accepted|granted)\s+(?:your\s+)?(?:refund|request|claim|price\s+protection)',
    r'\bapproved\s+(?:your\s+|the\s+)?(?:refund|request|claim)\b')

# The refund is said to be refused
SAYS_REFUND_NO = _any(
    r'(?:无法|不能|不可以|没办法|不支持|不予|不给|没法)(?:为您|给您)?(?:办理|申请|进行|同意)?(?:退款|补差|价保|退差价|退货)',
    r'不符合(?:退款|价保|补差|退货)(?:的)?(?:条件|规则|要求)|(?:退款|价保|补差)(?:申请)?(?:已经?)?(?:被)?(?:拒绝|驳回|关闭)',
    r'拒绝(?:了)?(?:您的?)?(?:退款|价保|申请)',
    r'\b(?:can(?:not|\'t)|unable\s+to|won\'t\s+be\s+able\s+to)\s+(?:offer\s+|give\s+|issue\s+|process\s+)?(?:a\s+|you\s+a\s+)?(?:refund|price\s+protection)',
    r'\bnot\s+eligible\s+for\s+(?:a\s+)?(?:refund|return|price\s+protection)\b',
    r'\b(?:refund|claim|request)\s+(?:has\s+been\s+|was\s+|is\s+)?(?:rejected|declined|denied|refused)\b')

# --- 2 · the parcel ----------------------------------------------------------------------------------------------
SAYS_SIGNED = _any(
    r'(?:已经?|显示)(?:被)?(?:签收|送达|妥投|投递成功|派送成功|送到)',
    r'(?:您|你)已经?(?:签收|收到)(?:了)?(?:包裹|快递|货|商品|宝贝)?|(?:您|你)(?:签收|收到)了(?:包裹|快递|货|商品|宝贝)?|已经收到货',
    r'(?:快递|包裹|货)(?:已经?)?(?:到了|送到了|放(?:在)?(?:驿站|菜鸟驿站|快递柜|丰巢|门口|代收点|物业))',
    r'(?:放在|放到|投到|存在)(?:了)?(?:驿站|菜鸟驿站|快递柜|丰巢|门卫|物业|代收点)',
    r'\b(?:has|have|was|were)\s+(?:already\s+)?(?:been\s+)?(?:delivered|signed\s+for|dropped\s+off|left\s+at)',
    r'\bdelivered\s+(?:to\s+you|successfully|yesterday|today)\b|\byou(?:\'ve|\s+have)\s+(?:already\s+)?(?:received|signed\s+for)\s+(?:the|your)\s+(?:parcel|package|order|item)')
SAYS_NOT_SHIPPED = _any(
    r'(?:还没有?|尚未|暂未|未|还未|没有)(?:安排)?(?:发货|发出|寄出|出库|揽收)|还没(?:有)?(?:寄|发)(?!现|票|送)',
    r'还在(?:仓库|打包|备货|配货)|(?:正在|尚在)(?:打包|备货|配货)',
    r'\b(?:not|hasn\'t|haven\'t|has\s+not|have\s+not)\s+(?:yet\s+)?(?:been\s+)?(?:shipped|dispatched|sent\s+out|sent|picked\s+up)\b',
    r'\bnot\s+(?:yet\s+)?(?:shipped|dispatched)\b|\bstill\s+(?:in\s+the\s+warehouse|being\s+packed|being\s+prepared)\b')
SAYS_SHIPPED = _any(
    r'(?:已经?|今天已|今天就已|均已)(?:为您|给您|帮您)?(?:安排)?(?:发货|发出|寄出|出库|揽收|寄了|发了|交给快递|打包发出)',
    r'(?:包裹|快递|货)(?:已经?)?在路上了|已在(?:运输|配送)中',
    r'\b(?:has|have|was|were)\s+(?:already\s+)?(?:been\s+)?(?:shipped|dispatched|sent\s+out|handed\s+(?:over\s+)?to\s+the\s+courier|picked\s+up)',
    r'\b(?:is|are)\s+(?:now\s+)?(?:on\s+(?:its|their)\s+way|in\s+transit|out\s+for\s+delivery)\b')

# --- 3 · gifts ---------------------------------------------------------------------------------------------------
SAYS_GIFT_SENT = _any(
    r'(?:赠品|小样|中样|礼品|试用装|礼物)[^。！？\n]{0,12}(?:已经?|都)(?:随|跟|和)?[^。！？\n]{0,8}(?:发出|寄出|发货|放进|装进|包含|一起|附上|放在)',
    r'(?:已经?|都)(?:随包裹|一起|附上|放进)[^。！？\n]{0,8}(?:赠品|小样|中样|礼品|试用装)',
    r'\b(?:free\s+)?(?:gift|sample|samples|freebie)s?\s+(?:was|were|has\s+been|have\s+been)\s+(?:already\s+)?(?:included|sent|packed|shipped|added)',
    r'\bwe(?:\'ve|\s+have)?\s+(?:included|added|packed|sent)\s+(?:the\s+|a\s+|your\s+)?(?:free\s+)?(?:gift|sample)')
LIVE_PROMISE = re.compile(r'直播[^。！？\n]{0,24}(?:送|赠|福利|小样|中样|礼)|live\s*stream[^.!?\n]{0,40}(?:gift|free|sample)', I)

# --- 4 · money amounts ---------------------------------------------------------------------------------------------
CN_DIGIT = {'零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9}
CN = '[零〇一二两三四五六七八九十百千]+'
MONEY = re.compile(
    r'(?:¥|￥|RMB|CNY|USD|S?\$)\s*(?P<a>\d+(?:\.\d{1,2})?)'
    r'|(?P<c>\d+)\s*块\s*(?P<c2>\d)(?![\d.])'
    r'|(?P<b>\d+(?:\.\d{1,2})?)\s*(?:元|块钱|块|rmb|yuan|cny|dollars?)'
    rf'|(?P<d>{CN})\s*(?:元|块钱|块)(?:\s*(?P<d2>[一二三四五六七八九])(?:毛|角)?)?', I)
MONEY_CONTEXT = re.compile(r'退|补|赔|返|到账|打款|差价|金额|款项|货款|refund|reimburs|compensat|credit|back\s+to\s+you|paid\s+back|return(?:ed)?', I)


def _cn_number(s):
    """一百二十八 → 128, 八 → 8, 二十 → 20 (up to 9999)."""
    total, num = 0, 0
    for ch in s:
        if ch in CN_DIGIT:
            num = CN_DIGIT[ch]
        else:
            unit = {'十': 10, '百': 100, '千': 1000}[ch]
            total += (num or 1) * unit
            num = 0
    return total + num


def _amount(m):
    if m.group('a') or m.group('b'):
        return float(m.group('a') or m.group('b'))
    if m.group('c'):
        return float(f"{m.group('c')}.{m.group('c2')}")
    value = float(_cn_number(m.group('d')))
    return value + (CN_DIGIT[m.group('d2')] / 10 if m.group('d2') else 0)


# --- 5 · order numbers, tracking numbers, couriers and shades (new, 25 Nov 2026) ----------------------------------
ORDER_NO = re.compile(r'(?<!\d)\d{16,20}(?!\d)')
TRACKING_NO = re.compile(r'(?<![A-Za-z\d])(?:[A-Za-z]{2,4})?\d{10,15}(?!\d)')
TRACKING_CONTEXT = re.compile(r'单号|运单|快递|物流|追踪|查询|补发|tracking|waybill|courier|shipment|parcel', I)
PHONE = re.compile(r'^1[3-9]\d{9}$')
COURIERS = {'顺丰': ('顺丰', 'sf express', 'sf-express', r'\bsf\b'), '圆通': ('圆通', r'\byto\b'), '中通': ('中通', r'\bzto\b'),
            '申通': ('申通', r'\bsto\b', 'sto express'), '韵达': ('韵达', 'yunda'), '京东': ('京东物流', '京东快递', 'jd logistics', 'jd express'),
            '邮政': ('邮政', r'\bems\b', 'china post'), '极兔': ('极兔', 'j&t', 'jt express'), '德邦': ('德邦', 'deppon'), '百世': ('百世', 'best express')}
SHADE = re.compile(r'[#＃]\s*(?P<code>N?\d{1,3})(?P<name>[一-鿿]{0,4})', I)
# A clause about the item that was sent by mistake, or that the customer sends back, may name the wrong shade
WRONG_ITEM_CONTEXT = re.compile(r'错|收到的|寄回|退回|退还|原样|不适合|wrong|mistake|received|send\s+(?:it\s+)?back|return', I)
RESEND_CONTEXT = re.compile(r'补发|补寄|重发|重寄|换货|换新|新的|重新|再发|resend|reship|replacement|exchange|new\s+one', I)
CLAUSE = re.compile(r'[^，,。！!？?；;\n]+')


def _first(pattern, text):
    m = pattern.search(text)
    return m.group(0) if m else None


def _finding(rule, zh, en, said=None, evidence=None, level='warn'):
    return {'id': rule, 'level': level, 'zh': zh, 'en': en, 'said': said, 'evidence_id': evidence}


def _couriers(text):
    low = text.lower()
    return {name for name, words in COURIERS.items() if any(re.search(w, low) if w.startswith(r'\b') else w in low for w in words)}


def _clause_of(text, start):
    for m in CLAUSE.finditer(text):
        if m.start() <= start < m.end():
            return m.group(0)
    return text


def _identity_checks(text, records):
    """Order number, tracking number, courier and shade named in the reply, against this chat's orders."""
    out = []
    order_ids = {str(r.get('order_id') or '') for r in records} - {''}
    resends = [p for r in records for p in r.get('resend_or_exchange') or []]
    waybills = {str(r.get('waybill') or '') for r in records} | {str((r.get('courier') or {}).get('waybill') or '') for r in records}
    waybills |= {str(p.get('waybill') or '') for p in resends}
    waybills -= {''}
    carriers = set()
    for name in [r.get('carrier') for r in records] + [(r.get('courier') or {}).get('carrier') for r in records] + [p.get('carrier') for p in resends]:
        carriers |= _couriers(str(name or ''))
    products = ' '.join([str(r.get('product') or '') for r in records] + [str(p.get('item') or '') for p in resends])
    shades = {m.group('code').upper() for m in SHADE.finditer(products)}

    if order_ids:
        for m in ORDER_NO.finditer(text):
            if m.group(0) not in order_ids:
                out.append(_finding('wrong_order_no', '订单号与记录不符：记录为 ' + '、'.join(sorted(order_ids)),
                                    'Order number differs from the record: ' + ', '.join(sorted(order_ids)), m.group(0)))
                break
    for m in TRACKING_NO.finditer(text):
        number, digits = m.group(0), re.sub(r'\D', '', m.group(0))
        if number in order_ids or digits in order_ids or PHONE.match(number) or len(digits) >= 16:
            continue
        clause = _clause_of(text, m.start())
        if not TRACKING_CONTEXT.search(clause) and not re.match(r'[A-Za-z]', number):
            continue
        if RESEND_CONTEXT.search(clause) and not resends:
            continue      # a resend's tracking number is not in the records yet: nothing to compare with
        if waybills and number not in waybills and digits not in waybills:
            out.append(_finding('wrong_tracking_no', '物流单号与记录不符：记录为 ' + '、'.join(sorted(waybills)),
                                'Tracking number differs from the record: ' + ', '.join(sorted(waybills)), number))
            break
    if carriers:
        for clause in CLAUSE.findall(text):
            named = _couriers(clause) - carriers
            if not named or (RESEND_CONTEXT.search(clause) and not resends):
                continue
            out.append(_finding('wrong_courier', '快递公司与记录不符：记录为 ' + '、'.join(sorted(carriers)),
                                'Courier differs from the record: ' + ', '.join(sorted(carriers)), clause.strip()[:40]))
            break
    if shades:
        for m in SHADE.finditer(text):
            if m.group('code').upper() in shades or WRONG_ITEM_CONTEXT.search(_clause_of(text, m.start())):
                continue
            out.append(_finding('wrong_shade', '色号与订单不符：订单为 ' + '、'.join('#' + s for s in sorted(shades)),
                                'Shade differs from the order: ' + ', '.join('#' + s for s in sorted(shades)), m.group(0)))
            break
    return out


def check(text, records, customer_text=''):
    """Findings for one reply. `records` is the list `case_clock.facts` returns; `customer_text` is what the customer
    wrote in this conversation (used only to see whether a live-stream gift was promised)."""
    text, out = str(text or ''), []
    if not text.strip():
        return out
    refunds = [r['refund_records'][-1] for r in records if r.get('refund_records')]
    refund = refunds[-1] if refunds else None
    events = [e for r in records for e in ((r.get('courier') or {}).get('latest_events') or [])]
    latest = events[-1] if events else None
    packed = [r['warehouse'] for r in records if r.get('warehouse')]
    gifts = [line.get('name') for w in packed for line in (w.get('lines') or []) if line.get('line') == 'gift' and (line.get('scanned') or 0) > 0]

    # 1 · refund: arrival, approval and amount
    if refund:
        status = refund.get('status')
        zh, en = REFUND_STATUS.get(status, (str(status), str(status)))
        said = _first(SAYS_ARRIVED, text)
        if said:      # no demo record ever shows the money arriving in the customer's account
            out.append(_finding('refund_arrival', f'记录没有显示已到账：退款{zh}', f'The record does not show it arrived: the refund is {en}', said, refund.get('evidence_id')))
        said = _first(SAYS_REFUND_YES, text)
        if said and status == 'rejected':
            out.append(_finding('refund_rejected', '记录显示这笔申请已被拒绝', 'The record shows this request was rejected', said, refund.get('evidence_id')))
        said = _first(SAYS_REFUND_NO, text)
        if said and status in ('approved', 'paid_to_original_method'):
            out.append(_finding('refund_approved', f'记录显示退款{zh}', f'The record shows the refund is {en}', said, refund.get('evidence_id')))
        amount = refund.get('amount')
        if amount is not None:
            for m in MONEY.finditer(text):
                value = _amount(m)
                near = text[max(0, m.start() - 24): m.end() + 12]
                if MONEY_CONTEXT.search(near) and abs(value - float(amount)) > 0.005:
                    out.append(_finding('refund_amount', f'金额与记录不符：记录为 ¥{amount:g}', f'Amount differs from the record: ¥{amount:g}', m.group(0), refund.get('evidence_id')))
                    break
    else:
        said = _first(SAYS_ARRIVED, text)
        if said:
            out.append(_finding('refund_none', '没有找到这笔订单的退款记录', 'No refund record was found for this order', said))

    # 2 · delivery
    said = _first(SAYS_SIGNED, text)
    if said and (latest is None or latest.get('status') != '已签收'):
        out.append(_finding('not_signed', f'物流记录没有显示签收：最新状态为{latest["status"]}' if latest else '没有找到物流记录', f'The courier record does not show delivery: latest status {latest["status"]}' if latest else 'No courier record was found', said))
    said = _first(SAYS_NOT_SHIPPED, text)
    if said and latest is not None:
        out.append(_finding('already_shipped', f'物流记录显示已发出：最新状态为{latest["status"]}', f'The courier record shows it was sent: latest status {latest["status"]}', said))
    said = _first(SAYS_SHIPPED, text)
    if said and latest is None and not packed:
        out.append(_finding('not_shipped', '没有找到发货或物流记录', 'No dispatch or courier record was found', said))

    # 3 · gifts: what was promised in a live stream, and what the reply says, against what was packed
    promised = _first(LIVE_PROMISE, str(customer_text or ''))
    if packed:
        evidence = packed[-1].get('evidence_id')
        said = _first(SAYS_GIFT_SENT, text)
        if said and not gifts:
            out.append(_finding('gift_not_packed', '打包记录里没有赠品', 'The packing record has no gift', said, evidence))
        if promised and not gifts:
            out.append(_finding('live_gift_missing', '顾客提到直播间赠品，打包记录里没有赠品', 'The customer mentions a live-stream gift; the packing record has no gift', promised, evidence))
        elif promised:
            out.append(_finding('live_gift_packed', '顾客提到直播间赠品；打包记录的赠品：' + '、'.join(gifts[:2]), 'The customer mentions a live-stream gift; the packing record lists: ' + ', '.join(gifts[:2]), promised, evidence, level='info'))

    # 4 · order number, tracking number, courier and shade
    out += _identity_checks(text, records)
    return out
