"""Sample shop policy lines for staff, looked up by keyword in the customer's own messages.

The lines are a general industry reference written by the team (knowledge/sample_policy.json), never official
brand policy. They are shown to staff beside the draft and are never sent to Qwen: in the Gate 1 test of
4 October 2026 (evaluation/scoring/20261004-gate1-version2) Qwen turned a line into a promise to the customer.
A line the customer may be told carries a sentence written in advance, which staff can add to the reply after
checking that it applies. No embeddings, network access or model calls.
"""
import hashlib
import json
from datetime import date
from pathlib import Path

MAX_LINES = 3


def load(root):
    raw = (Path(root) / 'knowledge/sample_policy.json').read_bytes()
    return json.loads(raw.decode('utf-8')), hashlib.sha256(raw).hexdigest()


def lookup(root, customer_text, as_of, today=None):
    """Return (lines, audit): at most MAX_LINES lines whose keywords appear in the customer's messages."""
    data, digest = load(root)
    audit = {'version': data['version'], 'file_sha256': digest, 'label': data['label'], 'verified_on': data['verified_on']}
    try:
        cutoff = date.fromisoformat(str(as_of)[:10])
    except ValueError:
        audit['reason'] = 'Invalid case date; no policy lines shown.'
        return [], audit
    # Same 30-day rule as the catalogue: after review_by the lines are withheld until the sources are re-checked.
    if date.fromisoformat(data['review_by']) < max(today or date.today(), cutoff):
        audit['reason'] = 'Sample policy review date has passed; no policy lines shown until the sources are re-checked.'
        return [], audit
    text = customer_text.casefold()
    hits = []
    for line in data['lines']:
        # needs_any and not_any keep a line for its own situation: the allergy-return line only when a return is
        # raised, the sensitive-skin care line never when the customer reports a skin reaction.
        if line.get('needs_any') and not any(word.casefold() in text for word in line['needs_any']):
            continue
        if any(word.casefold() in text for word in line.get('not_any', [])):
            continue
        score = sum(1 for word in line['keywords'] if word.casefold() in text)
        if score:
            # Best match first; on a tie, a line the customer may be told comes before a staff-only one.
            hits.append((-score, not line['tell_customer'], line['id'], line))
    lines = [{'id': line['id'], 'topic': line['topic'], 'title': line['title'], 'text': line['text'],
              'tell_customer': line['tell_customer'], 'staff_note': line.get('staff_note') or '',
              # A wording reference for staff; the website does not add it to the draft. Empty for a staff-only line.
              'reply_sentence': line.get('reply_sentence') or '',
              'basis': [dict(data['pages'].get(key, {}), id=key) for key in line['basis']],
              'single_source': line['single_source']}
             for *_, line in sorted(hits, key=lambda hit: hit[:3])[:MAX_LINES]]
    audit['reason'] = 'Sample policy lines matched by keyword.' if lines else 'No matching policy line.'
    return lines, audit


def staff_lines(root, prepared, today=None):
    """What the staff panel shows for one case. Only what the customer wrote, up to the stopping point, is searched:
    an agent's message or a shop broadcast about gifts must not pull in a gift line."""
    customer = ' '.join(m.get('message_text', '') for m in prepared['messages'] if m.get('角色') == '买家')[:6000]
    lines, audit = lookup(root, customer, prepared['cutoff_time'], today)
    return {**audit, 'seen_by_ai': False, 'lines': lines}
