"""One complaint, many customers (Team board, practice data only).

When two customers report the same kind of problem with the same batch or the same product, ClearReply raises it for
staff, lists the other customers who received it, and prepares messages for staff to approve or dismiss.

Rule-based: no model call, no tokens. Nothing is ever sent: the staff member's decision is only recorded.

What is real and what is not:
- The complaints are hackathon conversations. The kind of problem is read from the customer's own words.
- Product and order come from the hackathon order data.
- Batch codes come from the demo business system (synthetic).
- "Other buyers" are customers in the hackathon data plus sample buyers from demo/batch_register.json
  (synthetic, always labelled as samples).

Two reports do not prove a fault. A signal says "possible pattern, check first"; a person decides what happens next.
"""
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

import business_records

ROOT = Path(__file__).resolve().parents[1]
THRESHOLD = 2            # reports of one kind on one batch or product before staff are told
HELD_OUT = frozenset()   # chats kept back as a test set (none in the public sample data)
SHOP = '清答示例美妆店'

PATTERNS = {
    'reaction': {
        'by': 'batch',
        'wording': re.compile(r'过敏|红肿|刺痛|刺痒|泛红|发红|又红|变红|疹|好痒|很痒|有点痒|闷痘|爆痘|长痘|冒痘|痘痘|烂脸|脱皮|灼热|火辣|脸肿|肿了|皮炎'),
        # A question before buying ("can sensitive skin use it?") is not a report.
        'not': re.compile(r'能用(吗|吧|么|不)|可以用(吗|吧|么)|适合.{0,6}(吗|么)|会不会'),
        'name_en': 'Skin reaction', 'name_zh': '皮肤不适',
        'check_en': 'The quality team checks this batch before anyone is contacted.',
        'check_zh': '先由质量团队核查该批次，再联系顾客。',
        'others_zh': '您好，我们发现您购买的{product}所在批次可能存在问题。如果使用后有任何不适，请先停用并联系我们，我们会马上为您处理。',
        'others_en': 'Hello, we have found a possible problem with the batch your {product} came from. If you feel any discomfort after using it, please stop and contact us, and we will help straight away.',
        'thanks_zh': '您好，感谢您的反馈。因为您的提醒，我们核查了该批次，并主动联系了其他购买的顾客。',
        'thanks_en': 'Hello, thank you for telling us. Because of your report, we checked that batch and contacted the other buyers.',
    },
    'wrong_shade': {
        'by': 'product',
        'wording': re.compile(r'色号(不对|错|发错|不符)|(发错|错发).{0,8}(色|号)|(买|拍|订|选|要)的.{0,16}(发来|发成|发了|发的|寄来|收到).{0,10}(#\d|色号|色)'),
        'name_en': 'Wrong shade sent', 'name_zh': '错发色号',
        'check_en': 'The warehouse checks the shelf and label for this shade.',
        'check_zh': '请让仓库核查该色号的货位和标签。',
        'others_zh': '您好，近期有顾客收到的{product}色号与订单不符。收到后请先核对色号再拆封；如有不符，请联系我们，我们会为您免费更换。',
        'others_en': 'Hello, some customers recently received a different shade of {product} from the one they ordered. Please check the shade before opening it; if it is wrong, contact us and we will exchange it free of charge.',
        'thanks_zh': '您好，感谢您的反馈。因为您的提醒，我们核查了该色号的发货，并提醒了其他购买的顾客。',
        'thanks_en': 'Hello, thank you for telling us. Because of your report, we checked how this shade is shipped and warned the other buyers.',
    },
    'missing_item': {
        'by': 'product',
        'wording': re.compile(r'(少|漏|没)(发|给|有|送|收到).{0,10}(赠品|小样|礼品|面膜|正装|一个|一支|一瓶)|(赠品|小样|礼品|加赠礼).{0,24}(没有|没给|没收到|没发|少了|漏了|没看到|没见)'
                              r'|少发|漏发|(里面|包裹里|箱子里|盒子里).{0,8}(少了|没有|只有)|只收到一'),
        'name_en': 'Item or gift missing', 'name_zh': '少发漏发',
        'check_en': 'The warehouse checks how this product and its gifts are packed.',
        'check_zh': '请让仓库核查该商品及赠品的打包流程。',
        'others_zh': '您好，近期有{product}的订单出现少发或赠品漏发的情况。请您核对包裹；如有缺少，请联系我们，我们会为您补发。',
        'others_en': 'Hello, some recent orders of {product} arrived with an item or gift missing. Please check your parcel; if anything is missing, contact us and we will send it.',
        'thanks_zh': '您好，感谢您的反馈。因为您的提醒，我们核查了该商品的打包，并提醒了其他购买的顾客。',
        'thanks_en': 'Hello, thank you for telling us. Because of your report, we checked how this product is packed and warned the other buyers.',
    },
}


def _store():
    return Path(os.environ.get('CLEARREPLY_PATTERN_STORE', ROOT / 'pattern-watch'))


def _decisions():
    path = _store() / 'decisions.json'
    return json.loads(path.read_text(encoding='utf-8')) if path.is_file() else {}


def _register():
    """Sample buyers per batch (synthetic). Missing file: no sample buyers, only customers in the data."""
    path = ROOT / 'demo/batch_register.json'
    return json.loads(path.read_text(encoding='utf-8')).get('batches', {}) if path.is_file() else {}


def _cases():
    return [c for c in json.loads((ROOT / 'dist/data.json').read_text(encoding='utf-8'))['cases'] if c['id'] not in HELD_OUT]


def _report(case, wording, skip=None):
    """The customer's first message that reports this kind of problem: (time, text), or None."""
    for m in case['messages']:
        text = m.get('message_text') or ''
        if m.get('角色') == '买家' and wording.search(text) and not (skip and skip.search(text)):
            return m.get('发送时间'), text[:80]
    return None


def _batches(case_id):
    """(sku, product name, batch code) for the items packed for this conversation's orders (demo business system)."""
    return [(l.get('sku'), l['name'], l['batch_code']) for f in business_records.demo().get('fulfilment', [])
            if f['case_id'] == case_id for l in f['lines'] if l.get('batch_code')]


def _products(case):
    return [(o.get('商品货号'), o.get('商品名称'), None) for o in case.get('orders', []) if o.get('商品货号')]


def signals():
    """Every batch or product with THRESHOLD or more reports of one kind, newest first."""
    cases, register, decisions = _cases(), _register(), _decisions()
    holders = {'batch': {}, 'product': {}}       # who received each batch / bought each product, in the data
    for c in cases:
        for sku, name, code in _batches(c['id']):
            holders['batch'].setdefault((sku, code), {'name': name, 'cases': []})['cases'].append(c)
        for sku, name, _ in _products(c):
            holders['product'].setdefault((sku, None), {'name': name, 'cases': []})['cases'].append(c)
    out = []
    for kind, p in PATTERNS.items():
        for key, held in holders[p['by']].items():
            reports = []
            for c in held['cases']:
                hit = _report(c, p['wording'], p.get('not'))
                if hit and not any(r['case_id'] == c['id'] for r in reports):
                    reports.append({'case_id': c['id'], 'buyer': c.get('buyer'), 'at': hit[0], 'said': hit[1]})
            if len(reports) < THRESHOLD:
                continue
            reports.sort(key=lambda r: r['at'] or '')
            told = {r['case_id'] for r in reports}
            quiet = [{'case_id': c['id'], 'buyer': c.get('buyer')} for c in held['cases'] if c['id'] not in told]
            quiet = list({q['case_id']: q for q in quiet}.values())
            samples = register.get(key[1], []) if p['by'] == 'batch' else []
            sid = f"{kind}:{key[0]}:{key[1] or 'all'}"
            product = held['name']
            out.append({
                'id': sid, 'kind': kind, 'by': p['by'], 'name_en': p['name_en'], 'name_zh': p['name_zh'],
                'product': product, 'sku': key[0], 'batch_code': key[1], 'batch_is_synthetic': p['by'] == 'batch',
                'threshold': THRESHOLD, 'reports': reports, 'raised_at': reports[THRESHOLD - 1]['at'],
                'others_in_data': quiet, 'sample_buyers': len(samples), 'sample_preview': samples[:6],
                'check_en': p['check_en'], 'check_zh': p['check_zh'],
                'messages': {'others_zh': p['others_zh'].format(product=product), 'others_en': p['others_en'].format(product=product),
                             'thanks_zh': p['thanks_zh'], 'thanks_en': p['thanks_en']},
                'decision': decisions.get(sid)})
    out.sort(key=lambda s: s['raised_at'] or '', reverse=True)
    return out


def overview():
    found = signals()
    return {'threshold': THRESHOLD, 'signals': found, 'open': sum(1 for s in found if not s['decision']),
            'note': 'Rule-based, no model call. Complaints are hackathon conversations; batch codes and sample buyers are synthetic demo records. Nothing is sent.'}


def for_case(case_id):
    """Signals this conversation is part of, for the workstation: as a reporter or as another buyer."""
    out = []
    for s in signals():
        role = 'reporter' if any(r['case_id'] == case_id for r in s['reports']) else 'other' if any(o['case_id'] == case_id for o in s['others_in_data']) else None
        if role:
            out.append(dict(s, role=role))
    return out


def decide(signal_id, action):
    """approve: staff approved the prepared messages (nothing is sent). dismiss: not a pattern. reopen: clear the decision."""
    if action not in ('approve', 'dismiss', 'reopen') or not any(s['id'] == signal_id for s in signals()):
        raise ValueError('Unknown request')
    decisions = _decisions()
    if action == 'reopen':
        decisions.pop(signal_id, None)
    else:
        decisions[signal_id] = {'status': 'approved' if action == 'approve' else 'dismissed', 'at': datetime.now(timezone.utc).isoformat()}
    _store().mkdir(parents=True, exist_ok=True)
    (_store() / 'decisions.json').write_text(json.dumps(decisions, ensure_ascii=False, indent=1), encoding='utf-8')
    return {'id': signal_id, 'decision': decisions.get(signal_id)}


if __name__ == '__main__':
    for s in signals():
        print(s['raised_at'], s['kind'], s['product'][:24], s['batch_code'] or '(any batch)', '| reports', [(r['case_id'], r['said'][:26]) for r in s['reports']],
              '| quiet in data', len(s['others_in_data']), '| samples', s['sample_buyers'])
