"""Write demo/business_records.json: synthetic refund, tracking, packing, member and catalogue records.

The hackathon dataset has chats, orders and tickets but no refund system, courier tracking, member
accounts or product catalogue. The specialist team needs those to show tool use, so this script makes
clearly labelled DEMO records keyed to the real order numbers. It is deterministic: the same dataset
always gives the same file. Records are shaped by each case's scenario label, which the analysis model
never sees directly, so these records are for the experimental workflow only, never official evaluation.

Run: python scripts/generate_demo_records.py
"""
import hashlib
import json
import re
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'demo/business_records.json'
FMT = '%Y-%m-%d %H:%M:%S'


def _t(value):
    try:
        return datetime.strptime(str(value), FMT)
    except (TypeError, ValueError):
        return None


def _s(value):
    return value.strftime(FMT)


def _n(text, mod):
    return int(hashlib.sha256(text.encode('utf-8')).hexdigest(), 16) % mod


def buyer_key(nickname, city):
    return f"{nickname or ''}|{city or ''}"


CATEGORIES = [
    (('洗发', '护发', '发膜', '染发'), '护发'),
    (('口红', '唇', '粉底', '气垫', '眼影', '睫毛', '腮红', '遮瑕', '眉'), '彩妆'),
    (('防晒',), '防晒'),
    (('香水',), '香水'),
    (('面霜', '精华', '乳', '水', '洁面', '面膜', '眼霜', '霜'), '护肤'),
]


def category(name):
    for words, label in CATEGORIES:
        if any(w in (name or '') for w in words):
            return label
    return '其他'


def refund_records(case, order, first):
    sub, oid, paid = case['subscene'], str(order['订单号']), order.get('实付金额(元)') or 0
    base = {'order_id': oid, 'case_id': case['id'], 'currency': 'CNY', 'paid_amount': paid}
    def rec(n, kind, status, at, **extra):
        return dict(base, evidence_id=f'DEMO-REF-{case["id"]}-{n}', type=kind, status=status, recorded_at=_s(at), **extra)
    if sub == '退款进度查询':
        return [rec(1, 'refund', 'submitted', first - timedelta(days=3), amount=paid),
                rec(2, 'refund', 'approved_processing', first - timedelta(days=2), amount=paid,
                    note='Approved in the demo refund system; payout not yet recorded.')]
    if sub == '退款迟迟不到账':
        return [rec(1, 'refund', 'approved', first - timedelta(days=7), amount=paid),
                rec(2, 'refund', 'paid_to_original_method', first - timedelta(days=6), amount=paid,
                    note='Payout sent to the original payment method; arrival in the customer account is not recorded.')]
    if sub == '退款金额少退补打':
        part = round(paid * 0.85, 2)
        return [rec(1, 'refund', 'paid_to_original_method', first - timedelta(days=2), amount=part,
                    note=f'Refunded amount {part} is lower than the paid amount {paid}; the reason is not recorded.')]
    if sub == '退货运费报销':
        return [rec(1, 'refund', 'paid_to_original_method', first - timedelta(days=3), amount=paid),
                rec(2, 'shipping_fee_claim', 'no_claim_found', first - timedelta(days=3),
                    note='No return shipping-fee claim exists in the demo system.')]
    if sub == '大促价保补差':
        return [rec(1, 'price_protection', 'under_review', first - timedelta(days=1),
                    note='Application received; difference amount not yet calculated.')]
    if sub == '保价申请被拒':
        return [rec(1, 'price_protection', 'rejected', first - timedelta(days=1),
                    note='Rejected in the demo system; the rejection reason is not recorded.')]
    if sub == '仅退款疑似异常':
        return [rec(1, 'refund_only_request', 'under_merchant_review', first - timedelta(days=1), amount=paid,
                    note='Refund-only request waiting for a merchant decision.')]
    if sub == '拆封少件拒收':
        return [rec(1, 'return', 'parcel_refused_in_transit_back', first - timedelta(days=1),
                    note='Parcel refused at delivery; return to warehouse in progress.')]
    if sub == '售后期关闭过敏退款':
        ordered = _t(order.get('下单时间')) or first - timedelta(days=30)
        return [rec(1, 'after_sales_window', 'closed', ordered + timedelta(days=15),
                    note='The demo after-sales window closed; no refund request exists.')]
    return []


# Fictional warehouses for the fictional test store.
WAREHOUSES = [('华东一仓', '上海市'), ('华南一仓', '广州市'), ('华北一仓', '天津市')]


def warehouse(order):
    return WAREHOUSES[_n(str(order['订单号']) + 'w', len(WAREHOUSES))]


def fulfilment(case, order):
    """Warehouse packing record: what was scanned into the parcel, with batch codes. Added 18 Nov 2026 so that
    lookups return facts the chat and the order do not hold. Shaped by the scenario label like the other records."""
    shipped = _t(order.get('发货时间'))
    if not shipped:
        return None
    sub, oid = case['subscene'], str(order['订单号'])
    try:
        quantity = max(1, int(order.get('数量') or 1))
    except (TypeError, ValueError):
        quantity = 1
    # A product is made in batches, so orders of one SKU share a batch code (19 Nov 2026: two batches per SKU; before,
    # every order had its own code and a batch could never be traced across customers).
    lot = f"{order.get('商品货号') or order.get('商品名称')}|{_n(oid, 2)}"
    made = datetime(2026, 3, 1) - timedelta(days=_n(lot + 'b', 240))
    item = {'line': 'item', 'sku': order.get('商品货号'), 'name': order.get('商品名称'), 'ordered': quantity, 'scanned': quantity,
            'scan_check': 'Scanned SKU matches the order line.',
            'batch_code': f"{made:%y%m}{'ABCDEFGH'[_n(lot, 8)]}{_n(lot + 'c', 90) + 10}",
            'made_on': made.strftime('%Y-%m-%d'), 'best_before': (made + timedelta(days=3 * 365)).strftime('%Y-%m-%d')}
    lines, notes = [item], []
    gift = order.get('赠品')
    if gift:
        lines.append({'line': 'gift', 'name': gift, 'ordered': 1, 'scanned': 0 if sub == '漏发赠品' else 1})
    elif sub == '漏发赠品':
        notes.append('No gift line exists on this order in the demo warehouse system.')
    if sub == '少发正装' and quantity > 1:
        item['scanned'] = quantity - 1
    if sub == '错发色号':
        item['scan_check'] = 'Scanned SKU differs from the order line; the scanned SKU is not recorded.'
    if sub == '会员权益加赠补发':
        notes.append('No member bonus line was on this order when it was packed.')
    name, city = warehouse(order)
    return {'evidence_id': f'DEMO-FUL-{oid}', 'order_id': oid, 'case_id': case['id'], 'warehouse': name, 'warehouse_city': city,
            'packed_at': _s(shipped - timedelta(hours=3)), 'dispatch_weight_g': 180 + _n(oid + 'g', 700), 'lines': lines, 'notes': notes}


PRICE_CASES = {'大促价保补差', '保价申请被拒', '比价与决策'}


def price_points(case, order, first):
    """Listed price of a SKU over time (added 18 Nov 2026). One point at the order; in price-protection and
    price-comparison scenarios a later promotion price, dated before the customer wrote in."""
    sku, unit, placed = order.get('商品货号'), order.get('单价(元)'), _t(order.get('下单时间'))
    if not sku or not unit or not placed:
        return []
    rows = [{'sku': sku, 'at': _s(placed), 'price': unit, 'reason': 'Listed price when this order was placed'}]
    if case['subscene'] in PRICE_CASES:
        drop = max(5, round(unit * (8 + _n(sku + 'd', 10)) / 100))
        when = max(placed + timedelta(hours=6), first - timedelta(days=1))
        if when < first:
            rows.append({'sku': sku, 'at': _s(when), 'price': unit - drop, 'reason': 'Promotion price (demo record)'})
    return rows


# Catalogue detail (19 Nov 2026). The dataset's orders name only 20 products, too few to suggest anything useful.
# Each product now has a routine step, the steps it is normally used with, and tags taken from its own name;
# EXTRA_CATALOGUE adds fictional products that no order contains. No ingredient, efficacy or skin-suitability
# claims are invented: a tag only repeats a word already in the product name.
STEPS = [(('礼盒', '双支装', '三件套'), '礼盒'), (('卸妆',), '卸妆'), (('粉底', '气垫', '遮瑕'), '底妆'), (('妆前',), '妆前'), (('定妆', '散粉'), '定妆'),
         (('腮红',), '腮红'), (('护唇',), '唇部护理'), (('唇釉', '口红'), '唇妆'), (('眼影', '睫毛', '眼线'), '眼妆'), (('眉',), '眉妆'),
         (('美妆蛋', '粉底刷', '化妆棉'), '美妆工具'), (('晒后',), '晒后'), (('防晒',), '防晒'), (('洗发',), '洗发'), (('护发素',), '护发素'),
         (('发膜',), '发膜'), (('护发精油', '免洗护发'), '护发精油'), (('头皮',), '头皮护理'), (('造型',), '造型'), (('香水',), '香水'),
         (('洁面', '去角质'), '洁面'), (('眼霜',), '眼霜'), (('面膜', '泥膜'), '面膜'), (('精华水', '爽肤水'), '爽肤水'), (('精华',), '精华'),
         (('乳液',), '乳液'), (('面霜', '修护霜'), '面霜'), (('身体乳', '护手霜'), '身体护理'), (('喷雾',), '喷雾')]
PAIRS = {'底妆': ['妆前', '定妆', '卸妆', '美妆工具'], '妆前': ['底妆', '定妆'], '定妆': ['底妆'], '腮红': ['底妆', '美妆工具'],
         '唇妆': ['唇部护理', '卸妆'], '眼妆': ['卸妆', '眉妆'], '眉妆': ['眼妆'], '洗发': ['护发素', '发膜', '护发精油'],
         '护发素': ['洗发', '发膜'], '发膜': ['洗发', '护发精油'], '护发精油': ['洗发', '发膜'], '洁面': ['爽肤水', '卸妆'], '卸妆': ['洁面'],
         '爽肤水': ['精华', '面霜'], '精华': ['面霜', '眼霜', '爽肤水'], '乳液': ['精华', '防晒'], '面霜': ['精华', '眼霜', '防晒'],
         '眼霜': ['精华', '面霜'], '面膜': ['精华', '面霜'], '防晒': ['卸妆', '晒后'], '喷雾': ['面霜', '面膜']}
TAGS = ('控油', '保湿', '修护', '舒缓', '滋养', '清爽', '轻透', '持妆', '持久', '防水', '温和', '水润', '紧致', '蓬松', '丰盈', '柔雾', '净透', '轻薄')
EXTRA_CATALOGUE = [
    ('CR34001', '示例持妆妆前乳30ml', '彩妆', 189), ('CR34002', '示例柔焦定妆散粉8g', '彩妆', 199), ('CR34003', '示例持久定妆喷雾100ml', '彩妆', 159),
    ('CR34004', '示例无痕遮瑕液6ml #01浅肤色', '彩妆', 149), ('CR34005', '示例水润气垫粉底13g #N02自然色', '彩妆', 289),
    ('CR34006', '示例柔雾腮红5g #02蜜桃粉', '彩妆', 139), ('CR34007', '示例纤长防水睫毛膏8ml', '彩妆', 149),
    ('CR34008', '示例极细防水眼线液笔 #01黑色', '彩妆', 109), ('CR34009', '示例润泽口红3.5g #03豆沙色', '彩妆', 199),
    ('CR34010', '示例滋润护唇膏4g', '彩妆', 79), ('CR34011', '示例美妆蛋(2只装)', '彩妆', 49), ('CR34012', '示例粉底刷', '彩妆', 89),
    ('CR24001', '示例净透卸妆油150ml', '护肤', 168), ('CR24002', '示例眼唇卸妆液100ml', '护肤', 98), ('CR24003', '示例保湿爽肤水200ml', '护肤', 189),
    ('CR24004', '示例舒缓修护精华水150ml', '护肤', 219), ('CR24005', '示例玻尿酸保湿精华30ml', '护肤', 329), ('CR24006', '示例清爽控油乳液100ml', '护肤', 199),
    ('CR24007', '示例水润保湿面霜50ml', '护肤', 259), ('CR24008', '示例紧致抗皱眼霜15ml', '护肤', 359), ('CR24009', '示例清洁泥膜100g', '护肤', 149),
    ('CR24010', '示例保湿睡眠面膜80ml', '护肤', 179), ('CR24011', '示例温和去角质啫喱100ml', '护肤', 129), ('CR24012', '示例身体乳250ml', '护肤', 119),
    ('CR24013', '示例护手霜50ml', '护肤', 59), ('CR25001', '示例清爽防晒乳SPF50+ 50ml', '防晒', 169), ('CR25002', '示例轻薄防晒喷雾SPF30 120ml', '防晒', 139),
    ('CR25003', '示例晒后舒缓凝胶150ml', '防晒', 99), ('CR46001', '示例丰盈蓬松洗发水500ml', '护发', 129), ('CR46002', '示例修护滋养洗发水500ml', '护发', 139),
    ('CR46003', '示例轻盈护发素500ml', '护发', 129), ('CR46004', '示例修护滋养护发素500ml', '护发', 139), ('CR46005', '示例头皮净化磨砂膏200g', '护发', 159),
    ('CR46006', '示例免洗护发喷雾150ml', '护发', 109), ('CR46007', '示例蓬松造型喷雾120ml', '护发', 99), ('CR50001', '示例白茶淡香水30ml', '香水', 399),
    ('CR50002', '示例柑橘淡香水30ml', '香水', 399), ('CR60001', '示例旅行洗护三件套(洗发水50ml+护发素50ml+发膜30ml)', '护发', 89),
    ('CR60002', '示例彩妆入门礼盒(唇釉+眼影盘+眉笔)', '彩妆', 329), ('CR60003', '示例化妆棉(100片)', '其他', 29)]


def step(name):
    for words, label in STEPS:
        if any(w in (name or '') for w in words):
            return label
    return '其他'


def catalogue_entry(sku, name, kind, price, ordered):
    size = re.search(r'\d+(?:\.\d+)?\s?(?:ml|g|mL|G)', name)
    use = step(name)
    return {'evidence_id': f'DEMO-PROD-{sku}', 'sku': sku, 'name': name, 'category': kind, 'step': use,
            'used_with_steps': PAIRS.get(use, []), 'tags': [t for t in TAGS if t in name],
            'size': size.group(0) if size else None, 'list_price': price, 'ingredients': None, 'in_dataset_orders': ordered,
            'note': 'Sample catalogue for the fictional demo shop. Ingredient lists, efficacy and suitability claims are not provided; '
                    'tags repeat words in the product name.' + ('' if ordered else ' Added for the demo: no order in the dataset contains it.')}


def stock_level(name, sku=None):
    """Sellable units per fictional warehouse for a product or gift (added 18 Nov 2026). About one in six is out of stock."""
    key = sku or name
    if not key:
        return None
    empty = _n(key + 's', 6) == 0
    return {'evidence_id': f'DEMO-STK-{_n(key, 10**6):06d}', 'sku': sku, 'name': name,
            'warehouses': [{'warehouse': w, 'city': c, 'available': 0 if empty else _n(key + w, 60)} for w, c in WAREHOUSES]}


def tracking(case, order):
    shipped = _t(order.get('发货时间'))
    if not shipped:
        return None
    sub = case['subscene']
    events = [('已揽收', shipped + timedelta(hours=2)), ('运输中', shipped + timedelta(hours=20))]
    if sub == '物流停滞疑似丢件':
        events.append(('运输中（到达中转站）', shipped + timedelta(hours=30)))
    elif sub == '拦截改址':
        events.append(('运输中（离开中转站）', shipped + timedelta(hours=30)))
    elif sub == '显示签收未收到':
        events += [('派送中', shipped + timedelta(days=2)), ('已签收（快递柜代收）', shipped + timedelta(days=2, hours=6))]
    else:
        events += [('派送中', shipped + timedelta(days=2)), ('已签收', shipped + timedelta(days=2, hours=6))]
    return {'evidence_id': f'DEMO-TRK-{order["订单号"]}', 'order_id': str(order['订单号']), 'case_id': case['id'],
            'carrier': order.get('快递公司'), 'waybill': order.get('物流单号'),
            'events': [_event(s, t, order) for s, t in events]}


def _event(status, at, order):
    event = {'status': status, 'at': _s(at), 'location': _place(status, order)}
    if '签收' in status:
        # Who the courier recorded as signing. A locker drop is not a hand-over to the customer.
        event['signed_by'] = '快递柜' if '快递柜' in status else '收件人本人'
    return event


def _place(status, order):
    """Where a courier event was scanned: the dispatch city, a transit hub, or the delivery city."""
    origin, destination = warehouse(order)[1], order.get('收货市') or '收货城市'
    if status.startswith('已揽收'):
        return origin
    if status.startswith('运输中'):
        return f'{order.get("收货省") or destination}转运中心'
    return destination


def build(dataset):
    refunds, tracks, members, products, packed, prices, stock = [], [], {}, {}, [], {}, {}
    for case in dataset['cases']:
        times = [_t(m.get('发送时间')) for m in case['messages']]
        first = min((t for t in times if t), default=None)
        if first is None:
            continue
        for order in case['orders']:
            refunds += refund_records(case, order, first)
            track = tracking(case, order)
            if track:
                tracks.append(track)
            record = fulfilment(case, order)
            if record:
                packed.append(record)
            for point in price_points(case, order, first):
                prices.setdefault((point['sku'], point['at']), point)
            for name, code in ((order.get('商品名称'), order.get('商品货号')), (order.get('赠品'), None)):
                if name and name not in stock:
                    stock[name] = stock_level(name, code)
            sku = order.get('商品货号') or order.get('商品名称')
            if sku and sku not in products:
                name = order.get('商品名称') or ''
                products[sku] = catalogue_entry(sku, name, category(name), order.get('单价(元)'), True)
        city = case['orders'][0].get('收货市') if case['orders'] else None
        key = buyer_key(case['buyer'], city)
        if key not in members:
            tier = ['普通会员', '银卡会员', '金卡会员'][_n(key, 3)]
            # Opening state. Everything that changes later is a dated entry, so a lookup can replay the
            # account as of any cutoff instead of showing state created by a later conversation.
            members[key] = {'evidence_id': f'DEMO-MEM-{_n(key, 10**8):08d}', 'buyer': case['buyer'], 'city': city,
                            'opening_tier': tier, 'opening_points': _n(key + 'p', 4800) + 200, 'benefits': [],
                            'opened_at': _s(first - timedelta(days=30)), 'history': [], 'tier_changes': []}
        member = members[key]
        member['opened_at'] = min(member['opened_at'], _s(first - timedelta(days=30)))
        if case['subscene'] == '积分兑换咨询':
            member['history'].append({'at': _s(first - timedelta(days=5)), 'change': -500,
                                      'reason': 'Points redeemed for a coupon (demo record)'})
        if case['subscene'] == '会员权益加赠补发':
            member['tier_changes'].append({'at': _s(first - timedelta(days=1)), 'tier': '金卡会员',
                                           'benefits': ['Demo rule: one deluxe sample added to each order for gold members while stock lasts']})
    for sku, name, kind, price in EXTRA_CATALOGUE:
        if sku not in products:
            products[sku] = catalogue_entry(sku, name, kind, price, False)
            stock.setdefault(name, stock_level(name, sku))
    return {'synthetic': True, 'version': 'business-demo-v5',
            'notice': 'Synthetic records for the ClearReply specialist demo. Not L’Oréal systems, records or policy.',
            'refunds': refunds, 'tracking': tracks, 'members': list(members.values()),
            'products': list(products.values()), 'fulfilment': packed,
            'prices': sorted(prices.values(), key=lambda p: (p['sku'], p['at'])), 'stock': list(stock.values())}


def main():
    dataset = json.loads((ROOT / 'dist/data.json').read_text(encoding='utf-8'))
    data = build(dataset)
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f"Wrote {OUT.relative_to(ROOT)}: {len(data['refunds'])} refund, {len(data['tracking'])} tracking, "
          f"{len(data['members'])} member, {len(data['products'])} product, {len(data['fulfilment'])} packing, {len(data['prices'])} price and {len(data['stock'])} stock records")


if __name__ == '__main__':
    import sys
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')   # Chinese output on any Windows console
    main()
