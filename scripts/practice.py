"""Fixed independent practice case; no competition case selection or global patches."""
import json
import threading
import time
from functools import partial
from datetime import datetime, timezone
import backend
import comparator

_lock = threading.Lock()


def fixture(scenario='delivery'):
    if scenario == 'au_product':
        return {'cases': [{'id': 'PRACTICE_AU_PRODUCT_01',
            'knowledge_scope': {'market': 'AU', 'brand': 'loreal_paris', 'product_id': 'au-revitalift-filler-cleanser'},
            'messages': [{'message_id': 'practice-au-m1', '发送时间': '2026-09-29 12:00:00', '角色': '买家',
                          'message_text': '我在澳大利亚，想问 L’Oréal Paris Revitalift Filler Smoothing Cleanser 是否含香精？请先核实产品信息。'}],
            'orders': [], 'tickets': [], 'attachments': []}]}
    if scenario != 'delivery':
        raise ValueError('Unknown practice scenario')
    return {'cases': [{'id': 'PRACTICE_ONLY_DELIVERY_01', 'messages': [
        {'message_id': 'practice-m1', '发送时间': '2026-09-20 10:00:00', '角色': '买家', 'message_text': '你好，我的订单一直没有物流更新，我已经等了好几天了，有点着急。能帮我查一下吗？', '关联订单号': 'PRACTICE-ORDER-01'},
        {'message_id': 'practice-m2', '发送时间': '2026-09-20 10:01:00', '角色': '买家', 'message_text': '订单号是PRACTICE-ORDER-01。我还没收到包裹，也没有收到快递公司的通知。'}],
        'orders': [{'订单号': 'PRACTICE-ORDER-01', '下单时间': '2026-09-16 09:00:00', '商品名称': '测试洁面产品', '数量': 1, '实付金额(元)': 88}], 'tickets': [], 'attachments': []}]}


def compare(scenario='delivery', rag_enabled=False):
    data = fixture(scenario)
    if type(rag_enabled) is not bool: raise ValueError('rag_enabled must be a boolean')
    case = data['cases'][0]
    cutoff = case['messages'][-1]['message_id']
    if not _lock.acquire(blocking=False):
        raise RuntimeError('A practice comparison is already running. Please wait.')
    try:
        results = {}
        traces = {}
        for label, fn in [('comparator', comparator.analyse_comparator), ('full_system', partial(backend.analyse_case, review_enabled=backend.WEBSITE_REVIEW))]:
            start = time.monotonic()
            try:
                result = fn(case['id'], cutoff, 'text', dataset=data, rag_enabled=rag_enabled)
                trace = json.loads((backend.ROOT/'evaluation/runs'/result['run_id']/'trace.json').read_text(encoding='utf-8'))
                traces[label] = trace
                results[label] = {'result': result, 'calls': len(trace['calls']), 'usage': trace['known_usage'], 'usage_complete': trace['usage_complete']}
            except Exception as exc:
                # Do not expose provider error bodies or credentials to the browser.
                results[label] = {'error': type(exc).__name__ + ': request failed; check local API settings and traces. Usage may be unknown.'}
            results[label]['elapsed_seconds'] = round(time.monotonic()-start, 2)
        same = None
        if len(traces) == 2:
            a = traces['comparator']['calls'][0]['request']
            b = traces['full_system']['calls'][0]['request']
            same = a['messages'][1] == b['messages'][1] and all(a[k] == b[k] for k in ('model', 'temperature', 'max_tokens', 'response_format'))
        return {'results': results, 'same_evidence_and_first_pass_settings': same,
                'scenario': scenario, 'rag_enabled': rag_enabled, 'completed_utc': datetime.now(timezone.utc).isoformat(),
                'note': 'One sequential text-only practice run. Not an official score or accuracy benchmark.'}
    finally:
        _lock.release()
