"""Learning from staff corrections (specialist team, practice runs only).

Every reply a staff member approves is saved with the AI draft it started from. It is a loop, not a folder:
1. Use: when a new case resembles earlier ones, the combine step is told what staff CHANGED there: the phrases they
   removed from the draft and the phrases they added, with names, numbers, amounts and dates blanked. It is never
   shown a finished reply to imitate (changed 19 Nov 2026: a whole reply was copied almost word for word, which
   made drafts less personal and left nothing new to learn from).
2. Measure: when the new draft is approved, how much staff had to change it is recorded against every earlier case
   whose corrections that draft was given, and whether the draft repeated a phrase staff had already removed.
3. Adjust: corrections whose drafts need little editing are preferred next time; those whose drafts keep needing
   heavy edits stop being sent. Staff can also stop or restore one by hand on the Team board.
A reply approved without any change teaches nothing and is never sent. Nothing here changes a rule or the model.

Stored in reply-memory/ (gitignored): it holds conversation text. Single-agent and official runs never read it.
"""
import difflib
import hashlib
import json
import os
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAX_TEXT = 4000
# An example is offered when exactly the same specialists handled both cases, or when they share a specialist AND the
# customers' wording overlaps this much. On the development conversations, same-topic messages score about 0.11 to 0.14
# and other topics below 0.09.
MIN_WORDING = 0.10
MIN_USES = 2          # results count towards ranking only after this many approved drafts used the example
RETIRE_USES = 3       # ... and can retire it only after this many
DEFAULT_BASELINE = 20  # percent of a draft staff change, assumed until drafts written without examples exist
# An added phrase is passed on only as a kind of content to consider. One that promises or offers something is never passed on.
# Deliberately broad (widened 19 Nov 2026: 我们会全额退款给您, 明天给您答复, 给您重新发货 and 运费由我们承担 got through):
# any mention of a remedy, of goods being sent, of who pays, of a guarantee or of a time limit keeps the phrase out,
# even when it is only a check (为您核实退款进度). Losing a harmless phrase costs little; passing on a promise does not.
RISKY = re.compile(
    r'退|赔|补偿|补发|补寄|补差|换货|更换'                                     # a remedy: refund, return, resend, exchange, compensation
    r'|重新发|重发|再发|再寄|寄出|寄给|发货|发出'                               # goods being sent
    r'|运费|邮费|承担|报销|包邮|负责|到账'                                      # who pays, money arriving
    r'|免费|赠|优惠|券|保证|确保|一定|肯定|承诺|绝不|不会让您'                   # offers and guarantees
    r'|今天|今日|今晚|明天|明早|后天|当天|本周|下周|小时|分钟|工作日'            # a time limit
    r'|[0-9一二两三四五六七八九十]+\s*个?(?:天|日)|天内'
    r'|［金额］|［编号］|［日期］')                                              # something specific to one customer
CLAUSE = re.compile(r'[^，。！？；,;!?\n]+')


def _store():
    return Path(os.environ.get('CLEARREPLY_MEMORY_STORE', ROOT / 'reply-memory'))


@contextmanager
def _db():
    _store().mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(_store() / 'approved_replies.sqlite', timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute('CREATE TABLE IF NOT EXISTS approved (id TEXT PRIMARY KEY, case_id TEXT NOT NULL, body TEXT NOT NULL, approved_at TEXT NOT NULL)')
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def blank_specifics(text):
    """Keep the wording, drop what belongs to one customer: greeting name, order and waybill numbers, amounts, dates."""
    text = re.sub(r'^[^，。！？\n]{1,12}?(?:您好|你好)', '您好', text.strip())
    text = re.sub(r'[A-Za-z]{0,3}\d{8,}', '［编号］', text)
    text = re.sub(r'[¥￥]\s?\d+(?:\.\d+)?|\d+(?:\.\d+)?\s?元', '［金额］', text)
    text = re.sub(r'\d{4}[-年/]\d{1,2}[-月/]\d{1,2}日?|\d{1,2}月\d{1,2}日', '［日期］', text)
    return text


def _clauses(text):
    return [c.strip() for c in CLAUSE.findall(blank_specifics(text)) if len(c.strip()) >= 4]


def _grams(text):
    chars = re.sub(r'[^一-鿿]', '', text or '')
    return set(chars) | {chars[i:i + 2] for i in range(len(chars) - 1)}


def similarity(a, b):
    """Share of Chinese characters and character pairs two texts have in common (0 to 1). Short customer
    messages rarely share whole phrases, so single characters count too."""
    x, y = _grams(a), _grams(b)
    return round(len(x & y) / len(x | y), 3) if x and y else 0.0


def score(text, specialists, row):
    """How alike two cases are: handled by the same specialists, and worded alike by the customer."""
    mine, theirs = set(specialists or []), set(row['specialists'])
    team = len(mine & theirs) / len(mine | theirs) if mine and theirs else 0.0
    return round(0.6 * team + 0.4 * min(1.0, 4 * similarity(text, row['customer_text'])), 3)


def _key(case_id, run_id):
    return hashlib.sha256(f'{case_id}|{run_id}'.encode('utf-8')).hexdigest()[:20]


def remember(case_id, run_id, workflow, customer_text, specialists, ai_draft, approved_reply, example_ids=None):
    """Save one approved reply, and which examples its draft was shown. Approving the same run again replaces the record."""
    for name, value in (('ai_draft', ai_draft), ('approved_reply', approved_reply)):
        if not isinstance(value, str) or not value.strip() or len(value) > MAX_TEXT:
            raise ValueError(f'{name} must be 1 to {MAX_TEXT} characters')
    if not re.fullmatch(r'[A-Za-z0-9-]{1,40}', str(case_id)) or not re.fullmatch(r'[A-Za-z0-9-]{1,80}', str(run_id)):
        raise ValueError('Unknown case or run')
    before, after = _clauses(ai_draft), _clauses(approved_reply)
    identifier = _key(case_id, run_id)
    used = [m for m in (example_ids or []) if isinstance(m, str) and re.fullmatch(r'[0-9a-f]{20}', m) and m != identifier][:5]
    with _db() as c:
        row = c.execute('SELECT body FROM approved WHERE id=?', (identifier,)).fetchone()
        retired = bool(row and json.loads(row['body']).get('retired'))
        body = {'memory_id': identifier, 'case_id': case_id, 'run_id': run_id, 'workflow': str(workflow)[:40],
                'customer_text': str(customer_text or '')[:MAX_TEXT], 'specialists': [str(s)[:40] for s in (specialists or [])][:12],
                'ai_draft': ai_draft.strip(), 'approved_reply': approved_reply.strip(), 'pattern': blank_specifics(approved_reply),
                'edit_percent': round(100 * (1 - difflib.SequenceMatcher(None, ai_draft.strip(), approved_reply.strip()).ratio())),
                'removed': [x for x in before if x not in after][:20], 'added': [x for x in after if x not in before][:20],
                'example_ids': used, 'retired': retired, 'repeated': []}
        # Did this draft repeat a phrase that staff had removed in a case whose corrections it was given?
        for memory_id in used:
            source = c.execute('SELECT body FROM approved WHERE id=?', (memory_id,)).fetchone()
            if source:
                body['repeated'] += [x for x in json.loads(source['body']).get('removed', []) if x in before and x not in body['repeated']]
        c.execute('INSERT OR REPLACE INTO approved(id, case_id, body, approved_at) VALUES (?,?,?,?)',
                  (identifier, case_id, json.dumps(body, ensure_ascii=False), datetime.now(timezone.utc).isoformat()))
    return {'memory_id': identifier, 'edit_percent': body['edit_percent'], 'removed': len(body['removed']), 'added': len(body['added']),
            'examples_credited': len(used)}


def forget(case_id, run_id):
    with _db() as c:
        return {'forgotten': c.execute('DELETE FROM approved WHERE id=?', (_key(case_id, run_id),)).rowcount > 0}


def retire(memory_id, retired):
    """Staff stop (or restore) an example by hand. The approved reply itself stays on record."""
    if not isinstance(memory_id, str) or not re.fullmatch(r'[0-9a-f]{20}', memory_id) or type(retired) is not bool:
        raise ValueError('Unknown example')
    with _db() as c:
        row = c.execute('SELECT body FROM approved WHERE id=?', (memory_id,)).fetchone()
        if not row:
            raise ValueError('Unknown example')
        body = dict(json.loads(row['body']), retired=retired)
        c.execute('UPDATE approved SET body=? WHERE id=?', (json.dumps(body, ensure_ascii=False), memory_id))
    return {'memory_id': memory_id, 'retired': retired}


def _rows():
    with _db() as c:
        return [dict(json.loads(r['body']), approved_at=r['approved_at']) for r in c.execute('SELECT body, approved_at FROM approved ORDER BY approved_at')]


def _average(values):
    return round(sum(values) / len(values)) if values else None


def _results(rows):
    """For each example: how much staff changed every approved draft that was shown it."""
    out = {}
    for row in rows:
        for memory_id in set(row.get('example_ids') or []):
            out.setdefault(memory_id, []).append(row['edit_percent'])
    return out


def _baseline(rows):
    plain = _average([r['edit_percent'] for r in rows if not r.get('example_ids')])
    return DEFAULT_BASELINE if plain is None else plain


def _status(row, outcomes, baseline):
    """new: too few results to judge. active: in use. retired_by_results: its drafts kept needing heavy edits."""
    if row.get('retired'):
        return 'retired_by_staff'
    if len(outcomes) >= RETIRE_USES and _average(outcomes) >= max(baseline + 10, 35):
        return 'retired_by_results'
    return 'active' if len(outcomes) >= MIN_USES else 'new'


def _safe_added(row):
    return [x for x in row.get('added', []) if not RISKY.search(x)]


def corrections(sources, limit=6):
    """What staff changed across the chosen earlier cases, most frequent first, for the combine step."""
    def merged(key):
        count = {}
        for source in sources:
            for phrase in source[key]:
                count[phrase] = count.get(phrase, 0) + 1
        return [phrase for phrase, _ in sorted(count.items(), key=lambda item: -item[1])][:limit]
    return {'staff_removed': merged('removed'), 'staff_added': merged('added')}


def similar(case_id, customer_text, specialists, limit=3):
    """Earlier cases whose staff corrections apply to this one: those that fit, best results first."""
    rows = _rows()
    results, baseline, wanted, scored = _results(rows), _baseline(rows), set(specialists or []), []
    for row in rows:
        theirs = set(row['specialists'])
        if row['case_id'] == case_id or not wanted or not (row['removed'] or _safe_added(row)):
            continue          # the same case, or a reply approved unchanged: nothing to learn from it
        if not (wanted == theirs or (wanted & theirs and similarity(customer_text, row['customer_text']) >= MIN_WORDING)):
            continue
        outcomes = results.get(row['memory_id'], [])
        status = _status(row, outcomes, baseline)
        if status.startswith('retired'):
            continue
        fit = score(customer_text, specialists, row)
        # Results move an example up or down by at most 0.3: 10 points less editing than usual is worth +0.1.
        earned = max(-0.3, min(0.3, (baseline - _average(outcomes)) / 100)) if status == 'active' else 0.0
        scored.append((round(fit + earned, 3), row, fit, outcomes, status))
    scored.sort(key=lambda item: item[1]['approved_at'], reverse=True)   # newer first when otherwise equal
    scored.sort(key=lambda item: -item[0])
    # First place goes to the best example with a track record; the rest are open, so a new example gets tried too.
    proven = next((item for item in scored if item[4] == 'active'), None)
    if proven:
        scored = [proven] + [item for item in scored if item is not proven]
    return [{'memory_id': r['memory_id'], 'case_id': r['case_id'], 'similarity': fit, 'rank_score': value, 'edit_percent': r['edit_percent'],
             'times_used': len(outcomes), 'result_edit_percent': _average(outcomes), 'removed': r['removed'][:4], 'added': _safe_added(r)[:4]}
            for value, r, fit, outcomes, _ in scored[:limit]]


def insights():
    """Numbers for the Team board: how much staff edit drafts, how each example is doing, and what staff keep changing."""
    rows = _rows()
    results, baseline = _results(rows), _baseline(rows)
    def counted(key):
        seen = {}
        for r in rows:
            for clause in set(r[key]):
                entry = seen.setdefault(clause, {'text': clause, 'count': 0, 'cases': []})
                entry['count'] += 1
                entry['cases'].append(r['case_id'])
        return sorted(seen.values(), key=lambda e: (-e['count'], e['text']))[:8]
    with_examples = [r for r in rows if r.get('example_ids')]
    repeats = [r for r in with_examples if r.get('repeated')]
    without = [r for r in rows if not r.get('example_ids')]
    examples = [{'memory_id': r['memory_id'], 'case_id': r['case_id'], 'specialists': r['specialists'], 'approved_at': r['approved_at'],
                 'times_used': len(results.get(r['memory_id'], [])), 'result_edit_percent': _average(results.get(r['memory_id'], [])),
                 'status': _status(r, results.get(r['memory_id'], []), baseline),
                 'removed': len(r['removed']), 'added': len(_safe_added(r))} for r in rows if r['removed'] or _safe_added(r)]
    examples.sort(key=lambda e: (-e['times_used'], e['case_id']))
    return {'approved': len(rows), 'average_edit_percent': _average([r['edit_percent'] for r in rows]),
            'baseline_edit_percent': baseline, 'baseline_is_default': not without,
            'with_examples': {'count': len(with_examples), 'average_edit_percent': _average([r['edit_percent'] for r in with_examples])},
            'without_examples': {'count': len(without), 'average_edit_percent': _average([r['edit_percent'] for r in without])},
            'history': [{'case_id': r['case_id'], 'approved_at': r['approved_at'], 'edit_percent': r['edit_percent'],
                         'examples_used': len(r.get('example_ids') or []), 'workflow': r['workflow']} for r in rows[-20:]],
            'repeated_a_removed_phrase': {'drafts': len(with_examples), 'repeated': len(repeats)},
            'examples': examples[:30], 'rules': {'min_uses': MIN_USES, 'retire_uses': RETIRE_USES, 'retire_at_percent': max(baseline + 10, 35)},
            'removed_by_staff': counted('removed'), 'added_by_staff': counted('added'),
            'note': 'Counts only. A person decides whether a recurring correction becomes a rule.'}
