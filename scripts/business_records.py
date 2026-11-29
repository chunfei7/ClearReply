"""Read-only lookups behind the specialist team's MCP tools.

Real data: customer history (other conversations in dist/data.json), the sample shop policy and the
curated public sources. Synthetic data: refund, tracking, packing, member and catalogue records in
demo/business_records.json. Every lookup is bound to one case and its cutoff: an order from another
case is refused, and nothing recorded after the cutoff is returned. No function changes any record.
"""
import json
import re
from datetime import date, datetime
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FMT = '%Y-%m-%d %H:%M:%S'
MAX_HITS = 3


def _t(value):
    try:
        return datetime.strptime(str(value)[:19], FMT)
    except (TypeError, ValueError):
        return None


@lru_cache(maxsize=None)
def _json(relative):
    return json.loads((ROOT / relative).read_text(encoding='utf-8'))


@lru_cache(maxsize=None)
def dataset():
    """The hackathon conversations plus the growth-demo sample conversations (demo/growth_cases.json)."""
    data = dict(_json('dist/data.json'))
    if (ROOT / 'demo/growth_cases.json').is_file():
        data['cases'] = data['cases'] + _json('demo/growth_cases.json')['cases']
    if (ROOT / WAIT_SAMPLES).is_file():
        data['cases'] = data['cases'] + _json(WAIT_SAMPLES)['cases']
    return data


WAIT_SAMPLES = 'demo/wait_cases.json'     # the live follow-up demo: two sample conversations and their records


def demo():
    data = dict(_json('demo/business_records.json'))      # a copy: the cached file must not grow on every call
    if (ROOT / WAIT_SAMPLES).is_file():
        for kind, rows in _json(WAIT_SAMPLES).get('records', {}).items():
            data[kind] = data.get(kind, []) + rows
    return data


def _case(case_id):
    case = next((c for c in dataset()['cases'] if c['id'] == case_id), None)
    if case is None:
        raise ValueError('Unknown case')
    return case


def _cutoff(cutoff):
    value = _t(cutoff)
    if value is None:
        raise ValueError('Cutoff must be YYYY-MM-DD HH:MM:SS')
    return value


def visible_orders(case_id, cutoff):
    limit = _cutoff(cutoff)
    return [o for o in _case(case_id)['orders'] if (_t(o.get('下单时间')) or datetime.max) <= limit]


def _order(case_id, cutoff, order_id):
    order = next((o for o in visible_orders(case_id, cutoff) if str(o['订单号']) == str(order_id)), None)
    if order is None:
        raise ValueError('That order is not linked to this conversation at the cutoff')
    return order


def _synthetic(payload):
    return dict(payload, synthetic=True, source='ClearReply demo business system (synthetic)')


def get_refund_record(case_id, cutoff, order_id):
    order = _order(case_id, cutoff, order_id)
    limit = _cutoff(cutoff)
    rows = [r for r in demo()['refunds'] if r['order_id'] == str(order['订单号']) and _t(r['recorded_at']) <= limit]
    return _synthetic({'order_id': str(order['订单号']), 'found': bool(rows), 'records': rows,
                       'limits': 'Shows recorded statuses only. It does not show money arriving in the customer account, the cause of a delay, or a future date.'})


def get_tracking(case_id, cutoff, order_id):
    order = _order(case_id, cutoff, order_id)
    limit = _cutoff(cutoff)
    row = next((r for r in demo()['tracking'] if r['order_id'] == str(order['订单号'])), None)
    if row is None:
        return _synthetic({'order_id': str(order['订单号']), 'found': False,
                           'note': 'No shipment recorded for this order at the cutoff.'})
    events = [e for e in row['events'] if _t(e['at']) <= limit]
    # Hours with no courier update, as of the cutoff. Left empty once the parcel shows as signed.
    quiet = round((limit - _t(events[-1]['at'])).total_seconds() / 3600, 1) if events and '签收' not in events[-1]['status'] else None
    return _synthetic(dict({k: row[k] for k in ('evidence_id', 'order_id', 'carrier', 'waybill')},
                           found=True, events=events, hours_since_last_event=quiet,
                           limits='Courier events only. A signed status does not prove the customer received the parcel.'))


def get_fulfilment_record(case_id, cutoff, order_id):
    """Warehouse packing record for an order in this conversation: lines scanned, batch codes, dispatch weight."""
    order = _order(case_id, cutoff, order_id)
    row = next((r for r in demo().get('fulfilment', []) if r['order_id'] == str(order['订单号'])), None)
    if row is None or _t(row['packed_at']) > _cutoff(cutoff):
        return _synthetic({'order_id': str(order['订单号']), 'found': False, 'note': 'No packing record for this order at the cutoff.'})
    return _synthetic(dict({k: v for k, v in row.items() if k != 'case_id'}, found=True,
                           limits='Shows what the warehouse scanned at packing. It does not show what the customer received or who is at fault.'))


def get_price_history(case_id, cutoff, order_id):
    """Listed price of the ordered product from the order date to the cutoff."""
    order = _order(case_id, cutoff, order_id)
    limit, sku = _cutoff(cutoff), order.get('商品货号')
    placed = _t(order.get('下单时间'))
    if not sku or placed is None or not order.get('单价(元)'):
        return _synthetic({'order_id': str(order['订单号']), 'found': False, 'note': 'No price record for this product at the cutoff.'})
    # This order's own price, then any later listed-price change for the product up to the cutoff.
    later = [p for p in demo().get('prices', []) if p['sku'] == sku and p['price'] != order['单价(元)'] and placed < _t(p['at']) <= limit]
    points = [{'at': order['下单时间'], 'price': order['单价(元)'], 'reason': 'Listed price when this order was placed'}] + sorted(later, key=lambda p: p['at'])
    if not points:
        return _synthetic({'order_id': str(order['订单号']), 'found': False, 'note': 'No price record for this product at the cutoff.'})
    paid, latest = points[0]['price'], points[-1]['price']
    return _synthetic({'evidence_id': f'DEMO-PRC-{sku}', 'order_id': str(order['订单号']), 'sku': sku, 'name': order.get('商品名称'),
                       'quantity': order.get('数量'), 'price_at_order': paid, 'latest_price': latest, 'difference_per_unit': round(paid - latest, 2),
                       'points': [{k: p[k] for k in ('at', 'price', 'reason')} for p in points], 'found': True,
                       'limits': 'Listed prices only. It does not show coupons the customer used, the price-protection terms on the page, or whether a claim qualifies.'})


def get_stock(case_id, cutoff, sku_or_name):
    """Sellable stock of a product or gift named in this conversation's orders, per warehouse."""
    text = str(sku_or_name or '').strip()
    if not text:
        raise ValueError('Give a SKU or product name')
    known = set()
    for o in visible_orders(case_id, cutoff):
        known |= {str(o.get('商品货号') or ''), str(o.get('商品名称') or ''), str(o.get('赠品') or '')}
    known.discard('')
    if not any(text == k or text in k or k in text for k in known):
        raise ValueError('Stock can be checked only for products or gifts on this conversation\'s orders')
    rows = [s for s in demo().get('stock', []) if text == (s.get('sku') or '') or text in s['name'] or s['name'] in text]
    if not rows:
        return _synthetic({'query': text, 'found': False})
    out = [dict(s, total_available=sum(w['available'] for w in s['warehouses'])) for s in rows[:MAX_HITS]]
    return _synthetic({'query': text, 'found': True, 'items': out, 'as_of': str(cutoff)[:19],
                       'limits': 'A demo snapshot. Stock is not reserved, and it does not mean a resend has been approved.'})


def _purchase_profile(case, city, limit):
    """What this nickname and city ordered before the cutoff, from the real dataset (all conversations)."""
    category = {p['name']: p['category'] for p in demo()['products']}
    orders = {}
    for other in dataset()['cases']:
        if other['buyer'] != case['buyer'] or not other['orders'] or other['orders'][0].get('收货市') != city:
            continue
        for o in other['orders']:
            placed = _t(o.get('下单时间'))
            if placed and placed <= limit:
                orders[str(o['订单号'])] = o
    rows = sorted(orders.values(), key=lambda o: o['下单时间'])
    kinds = {}
    for o in rows:
        kind = category.get(o.get('商品名称'), '其他')
        kinds[kind] = kinds.get(kind, 0) + 1
    return {'orders': len(rows), 'total_paid': round(sum(o.get('实付金额(元)') or 0 for o in rows), 2), 'categories': kinds,
            'last_order_at': rows[-1]['下单时间'] if rows else None, 'recent_products': [o.get('商品名称') for o in rows[-5:]],
            'source': 'Hackathon dataset orders (real), matched by masked nickname and city: confirm it is the same customer.'}


RELATED_LIMITS = ('Matched by routine step, category, purchase history and stock only. The catalogue has no ingredient or skin-suitability data, '
                  'so this is not skin advice. Demo records.')


def get_related_products(case_id, cutoff):
    """In-stock catalogue products this customer has not ordered, for staff to mention once the issue is resolved."""
    case = _case(case_id)
    orders = visible_orders(case_id, cutoff)
    city = case['orders'][0].get('收货市') if case['orders'] else None
    profile = _purchase_profile(case, city, _cutoff(cutoff))
    line = lambda name: str(name or '').split('#')[0].strip()
    bought = {line(n) for n in profile['recent_products']} | {line(o.get('商品名称')) for o in orders}
    category = {p['name']: p['category'] for p in demo()['products']}
    this_order = {category.get(o.get('商品名称')) for o in orders} - {None}
    # What goes with what: each catalogue product lists the routine steps it is normally used with.
    by_name = {p['name']: p for p in demo()['products']}
    on_order = [by_name[o.get('商品名称')] for o in orders if o.get('商品名称') in by_name]
    before = [by_name[n] for n in profile['recent_products'] if n in by_name and by_name[n] not in on_order]
    owned_steps = {p.get('step') for p in on_order + before}
    stock = {s.get('sku'): s for s in demo().get('stock', []) if s.get('sku')}
    out = []
    for p in demo()['products']:
        row = stock.get(p['sku'])
        available = sum(w['available'] for w in row['warehouses']) if row else 0
        # Another shade of something already bought, a presale item or an out-of-stock item is not a suggestion.
        if line(p['name']) in bought or '预售' in p['name'] or available <= 0:
            continue
        if p.get('step') in owned_steps or p.get('step') == '礼盒':
            continue          # they already have a product for this step; sets overlap with what they own
        partner = next((q for q in on_order if p.get('step') in q.get('used_with_steps', [])), None)
        earlier = next((q for q in before if p.get('step') in q.get('used_with_steps', [])), None)
        if partner:
            basis, rank = 'Used together with the product on this order', 0
        elif earlier:
            basis, rank = 'Used together with a product this customer ordered before', 1
        elif p['category'] in this_order:
            basis, rank = 'Same category as the product on this order', 2
        elif profile['categories'].get(p['category']):
            basis, rank = 'A category this customer has ordered before', 3
        else:
            continue
        goes_with = (partner or earlier or {}).get('name')
        out.append((rank, (partner or earlier or p).get('used_with_steps', [p.get('step')]).index(p.get('step')) if (partner or earlier) else 0, p['list_price'], p['sku'],
                    {'evidence_id': p['evidence_id'], 'sku': p['sku'], 'name': p['name'], 'category': p['category'], 'step': p.get('step'),
                     'tags': p.get('tags', []), 'list_price': p['list_price'], 'basis': basis, 'goes_with': goes_with,
                     'stock': {'evidence_id': row['evidence_id'], 'available': available}}))
    products = [item[-1] for item in sorted(out, key=lambda item: item[:4])[:3]]
    return _synthetic({'kind': 'related_products', 'found': bool(products), 'products': products, 'as_of': str(cutoff)[:19],
                       'customer': {'orders_before': profile['orders'], 'categories': profile['categories'], 'recent_products': profile['recent_products']},
                       'limits': RELATED_LIMITS})


def operations_index(exclude=()):
    """For the Team board: which warehouse packed each conversation's order and which product batches went out.
    Read-only, synthetic demo records, no model call. Cases in `exclude` are left out."""
    out = {}
    for record in demo().get('fulfilment', []):
        if record['case_id'] in exclude:
            continue
        entry = out.setdefault(record['case_id'], {'warehouses': [], 'batches': []})
        if record['warehouse'] not in entry['warehouses']:
            entry['warehouses'].append(record['warehouse'])
        entry['batches'] += [{'sku': l.get('sku'), 'name': l['name'], 'batch_code': l['batch_code'], 'made_on': l.get('made_on')}
                             for l in record['lines'] if l.get('batch_code')]
    return {'synthetic': True, 'source': 'ClearReply demo business system (synthetic)', 'by_case': out}


def get_member_account(case_id, cutoff):
    case = _case(case_id)
    city = case['orders'][0].get('收货市') if case['orders'] else None
    row = next((m for m in demo()['members'] if m['buyer'] == case['buyer'] and m['city'] == city), None)
    if row is None:
        return _synthetic({'found': False})
    limit = _cutoff(cutoff)
    if _t(row['opened_at']) > limit:
        return _synthetic({'found': False, 'note': 'No member account existed at the cutoff.'})
    # Replay the account as of the cutoff: later point changes and tier upgrades stay hidden.
    history = sorted((h for h in row['history'] if _t(h['at']) <= limit), key=lambda h: h['at'])
    tier, benefits = row['opening_tier'], list(row['benefits'])
    for change in sorted(row['tier_changes'], key=lambda c: c['at']):
        if _t(change['at']) <= limit:
            tier, benefits = change['tier'], change.get('benefits', benefits)
    out = {'evidence_id': row['evidence_id'], 'buyer': row['buyer'], 'city': row['city'], 'as_of': str(cutoff)[:19],
           'tier': tier, 'benefits': benefits, 'points': row['opening_points'] + sum(h['change'] for h in history),
           'history': history, 'purchase_profile': _purchase_profile(case, city, limit)}
    return _synthetic(dict(out, found=True, limits='Demo account. Benefits listed are demo rules, not L’Oréal membership terms.'))


SET_WORDS = re.compile(r'套装|套组|套盒|套餐|礼盒|礼包|礼品装|件套|组合装')     # how customers ask for a set


def get_product_info(case_id, cutoff, sku_or_name):
    text = str(sku_or_name or '').strip()
    if not text:
        raise ValueError('Give a SKU or product name')
    products = demo()['products']
    hits = [p for p in products if text == p['sku'] or text in p['name'] or p['name'] in text]
    if not hits:
        # Not a SKU or a name: read it as a kind of product. A word for a set means the gift sets; otherwise the most
        # specific thing the text names wins (a catalogue step such as 面膜, then a tag such as 控油, then a category).
        if SET_WORDS.search(text):
            hits = [p for p in products if p.get('step') == '礼盒']
            named = [p for p in hits if p['category'] in text]          # 护肤套装: the skincare sets, when there are any
            hits = named or hits
        for field in ('step', 'tags', 'category'):
            if not hits:
                hits = [p for p in products if any(word and word in text for word in ([p.get(field)] if field != 'tags' else p.get('tags', [])))]
    if not hits:
        return _synthetic({'query': text, 'found': False, 'products': [], 'catalogue_categories': sorted({p['category'] for p in products}),
                           'hint': 'Nothing in the sample catalogue matches. Search by SKU, product name, category or product type. '
                                   'Searching again with a similar word will not find more: record this as a finding.'})
    out = []
    for p in hits[:MAX_HITS]:
        # Other shades or sizes of the same line in the sample catalogue, so shade questions have real options.
        line = p['name'].split('#')[0].strip()
        same = [q['name'] for q in demo()['products'] if q['sku'] != p['sku'] and '#' in p['name'] and q['name'].split('#')[0].strip() == line]
        out.append(dict(p, same_line=same[:6]))
    return _synthetic({'query': text, 'found': bool(out), 'products': out, 'total_matches': len(hits)})


def get_customer_history(case_id, cutoff):
    """Earlier conversations by the same masked nickname and delivery city. Real dataset records."""
    case = _case(case_id)
    limit = _cutoff(cutoff)
    city = case['orders'][0].get('收货市') if case['orders'] else None
    found = []
    for other in dataset()['cases']:
        if other['id'] == case_id or other['buyer'] != case['buyer']:
            continue
        other_city = other['orders'][0].get('收货市') if other['orders'] else None
        if city and other_city and city != other_city:
            continue
        messages = [m for m in other['messages'] if (_t(m.get('发送时间')) or datetime.max) < limit]
        if not messages:
            continue
        found.append({'evidence_id': f'HIST-{other["id"]}', 'case_id': other['id'],
                      'first_contact': messages[0]['发送时间'], 'last_contact': messages[-1]['发送时间'],
                      'customer_said': [m['message_text'][:120] for m in messages if m.get('角色') == '买家'][:3],
                      'orders': [{'product': o.get('商品名称'), 'paid': o.get('实付金额(元)'), 'ordered': o.get('下单时间')}
                                 for o in other['orders'] if (_t(o.get('下单时间')) or datetime.max) < limit],
                      'tickets': [{'type': t.get('问题类型'), 'created': t.get('创建时间')}
                                  for t in other['tickets'] if (_t(t.get('创建时间')) or datetime.max) < limit]})
    return {'synthetic': False, 'source': 'Hackathon dataset conversations',
            'match_rule': 'Same masked nickname and delivery city. A masked nickname can belong to a different person: confirm before relying on it.',
            'found': bool(found), 'conversations': found[:5]}


def _overdue(review_by):
    try:
        return date.fromisoformat(review_by) < date.today()
    except (TypeError, ValueError):
        return True


def lookup_policy(query):
    data = _json('knowledge/sample_policy.json')
    words = str(query or '')
    scored = []
    for line in data['lines']:
        score = sum(1 for k in line.get('keywords', []) if k in words) + (2 if line['topic'] in words or line['title'] in words else 0)
        if score:
            scored.append((score, line))
    scored.sort(key=lambda pair: (-pair[0], pair[1]['id']))
    return {'synthetic': False, 'source': 'Team sample shop policy (行业通用参考, not L’Oréal official policy)',
            'review_overdue': _overdue(data.get('review_by')),
            'lines': [{'evidence_id': l['id'], 'topic': l['topic'], 'title': l['title'], 'text': l['text'],
                       'tell_customer': l['tell_customer'], 'staff_note': l.get('staff_note', '')}
                      for _, l in scored[:MAX_HITS]]}


def search_sources(query):
    data = _json('knowledge/sources.json')
    words = str(query or '').casefold()
    scored = []
    for row in data['sources']:
        score = sum(1 for k in row.get('keywords', []) if k.casefold() in words)
        if score and row.get('status') == 'curated_public':
            scored.append((score, row))
    scored.sort(key=lambda pair: (-pair[0], pair[1]['id']))
    return {'synthetic': False, 'source': 'Curated public sources (knowledge/sources.json)',
            'sources': [{'evidence_id': r['id'], 'title': r['title'], 'kind': r['kind'], 'market': r['market'],
                         'summary': r['summary'], 'limitations': r['limitations'],
                         'review_overdue': _overdue(r.get('review_by')),
                         'scope_note': ('Official page for a real Australian product; it says nothing about the test store\'s products.'
                                        if r['kind'] == 'product' else 'General rule or guidance; it does not decide this case.')}
                        for _, r in scored[:MAX_HITS]]}


TOOLS = {
    'get_refund_record': get_refund_record,
    'get_tracking': get_tracking,
    'get_fulfilment_record': get_fulfilment_record,
    'get_price_history': get_price_history,
    'get_stock': get_stock,
    'get_related_products': get_related_products,
    'get_member_account': get_member_account,
    'get_product_info': get_product_info,
    'get_customer_history': get_customer_history,
    'lookup_policy': lookup_policy,
    'search_sources': search_sources,
}
