"""Verify export fidelity against the preserved database and cross-record links."""
import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
data = json.loads((ROOT / 'dist/data.json').read_text(encoding='utf-8'))
db = sqlite3.connect(ROOT / 'data/workstation.sqlite')
raw = {(sheet, row): json.loads(payload) for sheet, row, payload in db.execute('SELECT sheet,source_row,payload FROM records')}
assert len(raw) == 1191
assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
seen_messages = set()
for case in data['cases']:
    assert case['messages'] == sorted(case['messages'], key=lambda m:(m['发送时间'],m['消息序号']))
    assert case['timeline'] == sorted(case['timeline'], key=lambda e:e['time'])
    for record in case['messages'] + case['orders'] + case['tickets']:
        assert raw[(record['_sheet'], record['_row'])] == record, 'Source data changed in export'
        assert record['会话ID'] == case['id'], 'Cross-session record leak'
    for message in case['messages']:
        assert isinstance(message['message_id'], str)
        assert message['message_id'] not in seen_messages
        seen_messages.add(message['message_id'])
        if message['关联订单号']:
            assert isinstance(message['关联订单号'], str), 'Order ID must remain text'
            assert message['关联订单号'] in {o['订单号'] for o in case['orders']}
        if message['关联工单号']:
            assert message['关联工单号'] in {t['工单号'] for t in case['tickets']}
    for event in case['timeline']:
        record = event['source']
        assert raw[(record['_sheet'], record['_row'])] == record
assert len(seen_messages) == 998
assert len(data['cases']) == 138
for demo in data['report']['demos']:
    case = next(c for c in data['cases'] if c['id'] == demo['id'])
    assert case['orders'] and case['tickets'] and not case['warnings']
assert data['report']['missingAttachments'] == 29
assert not data['report']['issues']
print('PASS: SQLite integrity; 1,191 source rows; 998 unique messages; all case links, IDs, source evidence and timeline ordering; three demo cases; missing-image reporting.')
