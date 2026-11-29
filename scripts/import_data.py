"""Read-only source import. Rebuild local SQLite and browser data deterministically."""
import argparse
import hashlib
import json
import sqlite3
from collections import Counter
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[1]


def build(source):
    source = Path(source).resolve()
    workbook = openpyxl.load_workbook(source, read_only=True, data_only=True)
    tables = {}
    for sheet in workbook:
        if sheet.title == '数据说明':
            continue
        rows = list(sheet.values)
        tables[sheet.title] = [dict(zip(rows[0], row), _sheet=sheet.title, _row=i)
                               for i, row in enumerate(rows[1:], 2) if any(v is not None for v in row)]
    messages = tables['聊天记录']
    orders = tables['订单']
    tickets = [r for name, rows in tables.items() if name not in ('聊天记录', '订单') for r in rows]
    issues = []
    for rows, key in [(messages, 'message_id'), (orders, '订单号'), (tickets, '工单号')]:
        counts = Counter(str(r[key]) for r in rows)
        for value, count in counts.items():
            if count > 1:
                issues.append({'kind': 'duplicate_id', 'detail': f'{key}: {value} ({count})'})
    by_order = {str(r['订单号']): r for r in orders}
    by_ticket = {str(r['工单号']): r for r in tickets}
    sessions = sorted({str(r['会话ID']) for r in messages})
    cases = []
    for sid in sessions:
        msgs = sorted([r for r in messages if str(r['会话ID']) == sid], key=lambda r: (r['发送时间'], r['消息序号']))
        order_ids = {str(r['关联订单号']) for r in msgs if r['关联订单号']}
        ticket_ids = {str(r['关联工单号']) for r in msgs if r['关联工单号']}
        linked_orders = [r for r in orders if str(r['会话ID']) == sid or str(r['订单号']) in order_ids]
        linked_tickets = [r for r in tickets if str(r['会话ID']) == sid or str(r['工单号']) in ticket_ids]
        warnings = []
        for ids, lookup, label in [(order_ids, by_order, '订单'), (ticket_ids, by_ticket, '工单')]:
            for rid in sorted(ids):
                if rid not in lookup:
                    warnings.append(f'关联{label} {rid} 未找到')
                elif str(lookup[rid]['会话ID']) != sid:
                    warnings.append(f'{label} {rid} 的会话ID与聊天不一致')
        for ticket in linked_tickets:
            if ticket['关联订单号'] and str(ticket['关联订单号']) not in {str(r['订单号']) for r in linked_orders}:
                warnings.append(f"工单 {ticket['工单号']} 的订单关联不一致")
        attachments = []
        for msg in msgs:
            if msg.get('image_path'):
                path = str(msg['image_path'])
                attachments.append({'path': path, 'available': False, 'sourceExists': (source.parent / path).is_file(),
                                    'time': msg['发送时间'], 'messageId': msg['message_id'], 'orderId': msg['关联订单号'],
                                    'ticketId': msg['关联工单号'], '_sheet': msg['_sheet'], '_row': msg['_row']})
        timeline = []
        for msg in msgs:
            timeline.append({'time': msg['发送时间'], 'kind': 'message', 'title': msg['角色'],
                             'detail': msg['message_text'], 'source': msg})
        for order in linked_orders:
            for field in ['下单时间', '付款时间', '发货时间']:
                if order.get(field):
                    timeline.append({'time': order[field], 'kind': 'order', 'title': field,
                                     'detail': order['商品名称'], 'source': order})
        for ticket in linked_tickets:
            for field in ['创建时间', '完成时间']:
                if ticket.get(field):
                    timeline.append({'time': ticket[field], 'kind': 'ticket', 'title': ticket['_sheet'] + ' · ' + field,
                                     'detail': ticket['工单号'], 'source': ticket})
        for warning in warnings:
            issues.append({'kind': 'link_warning', 'session': sid, 'detail': warning})
        cases.append({'id': sid, 'buyer': msgs[0]['买家昵称'], 'scene': msgs[0]['scene_major'],
                      'subscene': msgs[0]['scene_minor'], 'messages': msgs, 'orders': linked_orders,
                      'tickets': linked_tickets, 'attachments': attachments, 'warnings': warnings,
                      'timeline': sorted(timeline, key=lambda e: e['time'])})
    demos = []
    for scene, label in [('补发换货', 'Replacement'), ('退款打款', 'Refund'), ('不良反应', 'Adverse reaction')]:
        candidates = [c for c in cases if c['scene'] == scene and c['orders'] and c['tickets'] and not c['warnings']]
        candidates.sort(key=lambda c: (-len(c['attachments']), c['id']))
        if candidates:
            demos.append({'id': candidates[0]['id'], 'label': label})
    all_attachments = [a for c in cases for a in c['attachments']]
    report = {'sourceName': source.name, 'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
              'counts': {name: len(rows) for name, rows in tables.items()}, 'sessions': len(cases),
              'messages': len(messages), 'orders': len(orders), 'tickets': len(tickets),
              'attachments': len(all_attachments), 'missingAttachments': sum(not a['sourceExists'] for a in all_attachments),
              'issues': issues, 'demos': demos,
              'orphanOrders': [r['订单号'] for r in orders if str(r['会话ID']) not in sessions],
              'orphanTickets': [r['工单号'] for r in tickets if str(r['会话ID']) not in sessions]}
    (ROOT / 'data').mkdir(exist_ok=True)
    (ROOT / 'dist').mkdir(exist_ok=True)
    db = sqlite3.connect(ROOT / 'data' / 'workstation.sqlite')
    with db:
        db.execute('CREATE TABLE IF NOT EXISTS records (sheet TEXT, source_row INTEGER, session_id TEXT, record_id TEXT, payload TEXT, PRIMARY KEY(sheet, source_row))')
        db.execute('DELETE FROM records')
        for sheet, rows in tables.items():
            for row in rows:
                rid = row.get('message_id') or row.get('订单号') or row.get('工单号')
                db.execute('INSERT INTO records VALUES (?,?,?,?,?)', (sheet, row['_row'], str(row['会话ID']), str(rid), json.dumps(row, ensure_ascii=False)))
        db.execute('CREATE INDEX IF NOT EXISTS idx_records_session ON records(session_id)')
    db.close()
    (ROOT / 'data' / 'validation.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    (ROOT / 'dist' / 'data.json').write_text(json.dumps({'report': report, 'cases': cases}, ensure_ascii=False), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    import sys
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')   # Chinese output on any Windows console
    parser = argparse.ArgumentParser()
    parser.add_argument('source')
    build(parser.parse_args().source)
