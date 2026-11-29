"""Prepared actions for the specialist team (workflow multi-agent-v2).

A specialist may propose ONE action from its own short list in specialists/roster.json, for example a
refund investigation ticket. Code checks the proposal (allowed type, cited evidence the specialist could
see) and stores it. Staff review and edit it in the workstation; only their approval creates a ticket,
and that ticket is a mock saved in demo-runtime/ (gitignored). Nothing is sent to a real system, and the
model has no way to approve anything.
"""
import hashlib
import json
import os
import re
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# type: (name, 名称, team that would receive it, 接收团队)
ACTIONS = {
    'refund_investigation': ('Refund investigation ticket', '退款核查工单', 'Finance team', '财务团队'),
    'price_protection_review': ('Price-protection review', '价保复核申请', 'After-sales team', '售后团队'),
    'courier_enquiry': ('Courier enquiry', '快递查询', 'Logistics team', '物流团队'),
    'intercept_request': ('Intercept or address-change request', '拦截或改址申请', 'Logistics team', '物流团队'),
    'resend_request': ('Resend or exchange request', '补发或换货申请', 'Warehouse team', '仓库团队'),
    'return_authorisation': ('Return review request', '退货审核申请', 'After-sales team', '售后团队'),
    'safety_handoff': ('Hand-off to the product-safety team', '转交产品安全团队', 'Product-safety team', '产品安全团队'),
    'livestream_check': ('Livestream promise check', '直播承诺核查', 'Livestream operations', '直播运营团队'),
    'invoice_request': ('Invoice request', '发票申请', 'Finance team', '财务团队'),
}
SAFETY_SUMMARY = '客户在对话中提到可能的皮肤或健康不适。请产品安全团队核实并跟进；症状、时间和涉及的产品以案例记录中的客户原话为准。'
# A pregnancy or breastfeeding question is not a reaction: the hand-off must not say the customer reported discomfort.
SAFETY_ENQUIRY_SUMMARY = '客户咨询孕期或哺乳期能否使用该产品，对话中未提到任何不适。请产品安全团队提供可以对客户说明的使用信息；客服不作医疗判断，问题以案例记录中的客户原话为准。'


def _store():
    return Path(os.environ.get('CLEARREPLY_DEMO_STORE', ROOT / 'demo-runtime'))


@contextmanager
def _db():
    _store().mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(_store() / 'prepared_actions.sqlite', timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute('CREATE TABLE IF NOT EXISTS proposals (id TEXT PRIMARY KEY, case_id TEXT NOT NULL, body TEXT NOT NULL, ticket_id TEXT UNIQUE, approved_at TEXT)')
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def allowed_for(spec):
    return [a for a in spec.get('actions', []) if a in ACTIONS]


def prompt_block(spec):
    """Text for the specialist's instructions: the only actions it may propose."""
    allowed = allowed_for(spec)
    if not allowed:
        return 'Prepared actions: you have none. Always set proposed_action to null.'
    lines = '\n'.join(f'- {a}: {ACTIONS[a][0]} ({ACTIONS[a][1]}), for the {ACTIONS[a][2]}' for a in allowed)
    return ('Prepared actions you may propose (at most one, and only when the evidence supports it):\n' + lines +
            '\nA proposal is a request for staff to review, edit and approve. It is never a promise to the customer, '
            'and you must not say or imply that it has been submitted. If none fits, set proposed_action to null.')


def _clean_summary(text):
    text = re.sub(r'\s+', ' ', text if isinstance(text, str) else '').strip()
    return text if 10 <= len(text) <= 1500 else None


def _save(case_id, cutoff, spec, action, summary, evidence_ids, added_by):
    name, name_zh, team, team_zh = ACTIONS[action]
    identifier = hashlib.sha256('|'.join([case_id, str(cutoff), spec['id'], action, summary]).encode('utf-8')).hexdigest()[:20]
    body = {'proposal_id': identifier, 'case_id': case_id, 'specialist': spec['id'], 'type': action, 'name': name, 'name_zh': name_zh,
            'team': team, 'team_zh': team_zh, 'summary': summary, 'evidence_ids': evidence_ids, 'added_by': added_by,
            'synthetic': True, 'status': 'awaiting_staff_approval'}
    with _db() as c:
        c.execute('INSERT OR IGNORE INTO proposals(id, case_id, body) VALUES (?,?,?)', (identifier, case_id, json.dumps(body, ensure_ascii=False)))
    return body


def validate(raw, spec, visible_ids, case_id, cutoff):
    """Turn a specialist's proposed_action into a stored proposal, or None when it is absent or not allowed."""
    if not isinstance(raw, dict) or raw.get('type') not in allowed_for(spec):
        return None
    summary = _clean_summary(raw.get('summary'))
    if summary is None:
        return None
    cited = [i for i in raw.get('evidence_ids', []) if isinstance(i, str) and i in visible_ids] if isinstance(raw.get('evidence_ids'), list) else []
    return _save(case_id, cutoff, spec, raw['type'], summary, cited, 'specialist')


def safety_handoff(spec, evidence_ids, case_id, cutoff, enquiry=False):
    """Fixed rule: every health case gets a hand-off prepared for staff, even if the specialist proposed nothing."""
    return _save(case_id, cutoff, spec, 'safety_handoff', SAFETY_ENQUIRY_SUMMARY if enquiry else SAFETY_SUMMARY, list(evidence_ids), 'fixed rule')


def approve(proposal_id, summary, approved):
    """Staff approval creates the mock ticket. Repeating it returns the same ticket."""
    if approved is not True:
        raise ValueError('Staff approval is required')
    if not isinstance(proposal_id, str) or not re.fullmatch(r'[0-9a-f]{20}', proposal_id):
        raise ValueError('Unknown proposal')
    summary = _clean_summary(summary)
    if summary is None:
        raise ValueError('The details must contain 10 to 1500 characters')
    with _db() as c:
        c.execute('BEGIN IMMEDIATE')
        row = c.execute('SELECT * FROM proposals WHERE id=?', (proposal_id,)).fetchone()
        if not row:
            raise ValueError('Unknown proposal. Run a fresh analysis to prepare it again.')
        body = json.loads(row['body'])
        if row['ticket_id']:
            return {'synthetic': True, 'status': 'created', 'ticket_id': row['ticket_id'], 'reused': True, 'details': body}
        body.update(summary=summary, status='created')
        ticket = 'DEMO-ACT-' + secrets.token_hex(4).upper()
        c.execute('UPDATE proposals SET body=?, ticket_id=?, approved_at=? WHERE id=?',
                  (json.dumps(body, ensure_ascii=False), ticket, datetime.now(timezone.utc).isoformat(), proposal_id))
        return {'synthetic': True, 'status': 'created', 'ticket_id': ticket, 'reused': False, 'details': body}


def created_for_case(case_id):
    """Mock tickets already created for a case: {proposal_id: {ticket_id, summary}}."""
    with _db() as c:
        rows = c.execute('SELECT id, body, ticket_id FROM proposals WHERE case_id=? AND ticket_id IS NOT NULL', (str(case_id),)).fetchall()
    return {r['id']: {'ticket_id': r['ticket_id'], 'summary': json.loads(r['body'])['summary']} for r in rows}
