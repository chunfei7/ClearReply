"""Local synthetic business store. Approval is persisted by the host, never granted by MCP."""
import json
from contextlib import contextmanager
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
STORE = Path(os.environ.get('CLEARREPLY_DEMO_STORE', ROOT / 'demo-runtime'))
SCENARIOS = {'delayed', 'missing', 'unavailable', 'ticket_failure'}

def fixture():
    return json.loads((ROOT / 'demo/refunds.json').read_text(encoding='utf-8'))

def stamp():
    return datetime.now(timezone.utc).isoformat()

@contextmanager
def db():
    STORE.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(STORE / 'tickets.sqlite', timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute('CREATE TABLE IF NOT EXISTS proposals (id TEXT PRIMARY KEY, body TEXT NOT NULL, approved_at TEXT, ticket_id TEXT UNIQUE)')
    conn.execute('CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, proposal_id TEXT UNIQUE, body TEXT NOT NULL, created_at TEXT NOT NULL)')
    conn.commit()
    try:
        with conn:
            yield conn
    finally:
        conn.close()

def get_refund_status(order_id, as_of, scenario='delayed'):
    if scenario not in SCENARIOS: raise ValueError('Unknown demo scenario')
    f=fixture()
    cutoff=datetime.fromisoformat(as_of)
    if cutoff.tzinfo is None or cutoff > datetime.fromisoformat(f['cutoff']):
        raise ValueError('Cutoff must be timezone-aware and no later than the demo replay point')
    if scenario=='unavailable': raise RuntimeError('Simulated refund service unavailable; no status established')
    rows=[] if scenario=='missing' else [x for x in f['events'] if x['order_id']==order_id and datetime.fromisoformat(x['recorded_at'])<=cutoff]
    return {'synthetic':True,'as_of':as_of,'order_id':order_id,'found':bool(rows),'record':max(rows,key=lambda x:x['recorded_at']) if rows else None,'source':'ClearReply mock refund system'}

def proposal(order_id, summary, scenario, run_id):
    if order_id!=fixture()['order_id'] or scenario not in SCENARIOS: raise ValueError('Unknown synthetic order or scenario')
    if not isinstance(summary,str) or not 10<=len(summary.strip())<=1500: raise ValueError('Ticket summary must contain 10–1500 characters')
    identifier=secrets.token_urlsafe(24)
    body={'order_id':order_id,'summary':summary.strip(),'scenario':scenario,'run_id':run_id,'synthetic':True,'action':'create_investigation_ticket'}
    with db() as c: c.execute('INSERT INTO proposals(id,body) VALUES (?,?)',(identifier,json.dumps(body,ensure_ascii=False)))
    return {'proposal_id':identifier,**body,'status':'awaiting_staff_approval'}

def approve(identifier, summary):
    if not isinstance(summary,str) or not 10<=len(summary.strip())<=1500: raise ValueError('Ticket summary must contain 10–1500 characters')
    with db() as c:
        c.execute('BEGIN IMMEDIATE')
        row=c.execute('SELECT * FROM proposals WHERE id=?',(identifier,)).fetchone()
        if not row: raise ValueError('Unknown proposal')
        body=json.loads(row['body'])
        if row['approved_at'] and body['summary']!=summary.strip():
            raise ValueError('Approved details are locked; prepare a new proposal to change them')
        body['summary']=summary.strip()
        c.execute('UPDATE proposals SET body=?,approved_at=COALESCE(approved_at,?) WHERE id=?',(json.dumps(body,ensure_ascii=False),stamp(),identifier))
    return body

def create_investigation_ticket(proposal_id):
    with db() as c:
        c.execute('BEGIN IMMEDIATE')
        row=c.execute('SELECT * FROM proposals WHERE id=?',(proposal_id,)).fetchone()
        if not row or not row['approved_at']: raise ValueError('Staff approval required; the MCP tool cannot grant approval')
        body=json.loads(row['body'])
        if row['ticket_id']:
            return {'synthetic':True,'status':'created','ticket_id':row['ticket_id'],'reused':True,'details':body}
        if body['scenario']=='ticket_failure': raise RuntimeError('Simulated ticket service failure: no ticket created')
        ticket='DEMO-TICKET-'+secrets.token_hex(5).upper()
        c.execute('INSERT INTO tickets VALUES (?,?,?,?)',(ticket,proposal_id,row['body'],stamp()))
        c.execute('UPDATE proposals SET ticket_id=? WHERE id=?',(ticket,proposal_id))
        return {'synthetic':True,'status':'created','ticket_id':ticket,'reused':False,'details':body}
