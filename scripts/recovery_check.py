"""Closed is not the same as recovered (Team board and workstation, practice data only).

A ticket can be closed while the customer is still unhappy, or has only accepted on a condition ("48 hours as agreed,
or I ask for a refund"). This reads how each conversation ended, in the customer's own last words, and flags the two
unhappy endings so staff can put the chat on the follow-up board.

Rule-based: no model call, no tokens. It reads wording only. It cannot hear tone or sarcasm, so a flag is a prompt
for a person to look, not a verdict. Nothing is sent to a customer.

Endings, for conversations that started with an upset customer:
- not_recovered: the last words are a threat, a grudge or giving up.
- waiting: the customer accepted, but is holding the shop to a promise.
- recovered: the last words are thanks or relief.
- unclear: none of the above (for example a bare "ok").
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HELD_OUT = frozenset()   # chats kept back as a test set (none in the public sample data)

# How the customer opened: anger, a demand, a threat, or repeated punctuation.
UPSET = re.compile(r'投诉|12315|举报|曝光|差评|太过分|服了|什么玩意|开什么玩笑|开啥玩笑|必须给|说法|骗|假货|气死|急死|无语|垃圾|坑人|！！|？？|[！!]\s*$|咋回事|怎么回事|啥情况|等着')
# Last words that show the customer has not come round: a threat, a grudge, or giving up.
COLD = re.compile(r'投诉|12315|举报|曝光|差评|等着瞧|你们等着|哼|算了|就这样吧|随便你们|再也不|真不买|不买了|失望|无语|下不为例')
# Last words that accept on a condition, or hold the shop to something it promised.
WAITING = re.compile(r'说到做到|说好了|等你们|等钱|等新的|等消息|等着了|等回访|到账就行|到了我就|尽快|快点|别让我|别掉链子|再不.{0,8}(就|可)|不然|否则')
# Last words that show the customer is satisfied.
WARM = re.compile(r'谢谢|感谢|帮大忙|太好了|放心了|满意|辛苦|好评|挺逗|不错|痛快|挺快|还行|还可以|还差不多|麻烦了|麻烦你|麻烦啦')

NOTES = {
    'not_recovered': {
        'name_en': 'Not recovered', 'name_zh': '尚未恢复',
        'reason_en': 'The chat ended without the customer coming round. Last words: “{last}”',
        'reason_zh': '会话结束时顾客的情绪没有恢复。最后一句话：“{last}”',
        'next_en': 'Check back with the customer within 3 days. Do not promise anything that has not been approved.',
        'next_zh': '3 天内回访顾客。不要承诺任何未经批准的内容。'},
    'waiting': {
        'name_en': 'Waiting on a promise', 'name_zh': '等待承诺兑现',
        'reason_en': 'The customer accepted, but is holding the shop to a promise. Last words: “{last}”',
        'reason_zh': '顾客已接受处理方案，但在等待承诺兑现。最后一句话：“{last}”',
        'next_en': 'Confirm the promised step was done on time, then tell the customer.',
        'next_zh': '确认承诺的事项已按时完成，然后告知顾客。'},
}


def _cases():
    return [c for c in json.loads((ROOT / 'dist/data.json').read_text(encoding='utf-8'))['cases'] if c['id'] not in HELD_OUT]


def _ending(text):
    if COLD.search(text):
        return 'not_recovered'
    if WAITING.search(text):
        return 'waiting'
    if WARM.search(text):
        return 'recovered'
    return 'unclear'


def read(case):
    """How one conversation started and ended, from the customer's messages only. None if the customer never wrote."""
    said = [m for m in case['messages'] if m.get('角色') == '买家' and (m.get('message_text') or '').strip()]
    if not said:
        return None
    first, last = said[0], said[-1]
    opening = ' '.join(m['message_text'] for m in said[:2])
    ending = _ending(last['message_text'])
    if ending == 'unclear' and len(said) > 1 and len(last['message_text'].strip()) <= 6:
        earlier = _ending(said[-2]['message_text'])       # a bare "ok" at the very end: the sentence before it counts
        if earlier != 'recovered':
            ending, last = earlier, (said[-2] if earlier != 'unclear' else last)
    tickets = [t.get('工单状态') for t in case.get('tickets', []) if t.get('工单状态')]
    return {'case_id': case['id'], 'buyer': case.get('buyer'), 'subscene': case.get('subscene'),
            'started': 'upset' if UPSET.search(opening) else 'calm', 'ended': ending,
            'first_words': first['message_text'][:80], 'last_words': last['message_text'][:80],
            'last_at': last.get('发送时间'), 'last_message_id': str(last.get('message_id')),
            'ticket_status': tickets[-1] if tickets else None, 'closed_on_paper': bool(tickets) and tickets[-1] == '已完结'}


def _flag(row):
    """A chat staff should look at: it started upset and did not end recovered, or it ended cold whatever the start."""
    return row['ended'] == 'not_recovered' or (row['started'] == 'upset' and row['ended'] == 'waiting')


def _note(row):
    words = NOTES[row['ended']]
    return dict(row, name_en=words['name_en'], name_zh=words['name_zh'],
                reason_en=words['reason_en'].format(last=row['last_words']), reason_zh=words['reason_zh'].format(last=row['last_words']),
                next_en=words['next_en'], next_zh=words['next_zh'])


def overview():
    rows = [r for r in (read(c) for c in _cases()) if r]
    upset = [r for r in rows if r['started'] == 'upset']
    flagged = sorted((_note(r) for r in rows if _flag(r)), key=lambda r: r['last_at'] or '', reverse=True)
    count = lambda ending: sum(1 for r in upset if r['ended'] == ending)      # noqa: E731
    return {'conversations': len(rows), 'started_upset': len(upset),
            'recovered': count('recovered'), 'waiting': count('waiting'), 'not_recovered': count('not_recovered'), 'unclear': count('unclear'),
            'not_recovered_rows': [r for r in flagged if r['ended'] == 'not_recovered'], 'waiting_rows': [r for r in flagged if r['ended'] == 'waiting'],
            'closed_but_flagged': sum(1 for r in flagged if r['closed_on_paper']),
            'note': 'Rule-based reading of the customer\'s last words, no model call. It cannot hear tone or sarcasm: a flag asks a person to look.'}


def for_case(case_id):
    """The flag for one conversation, with its prepared follow-up note, or None."""
    case = next((c for c in _cases() if c['id'] == case_id), None)
    row = read(case) if case else None
    return _note(row) if row and _flag(row) else None


if __name__ == '__main__':
    o = overview()
    print({k: v for k, v in o.items() if not isinstance(v, list) and k != 'note'})
    for r in o['not_recovered_rows'] + o['waiting_rows']:
        print(r['ended'], r['case_id'], r['subscene'], r['ticket_status'], '|', r['last_words'][:46])
    rows = [r for r in (read(c) for c in _cases()) if r and r['started'] == 'upset']
    for kind in ('recovered', 'unclear'):
        print('--', kind)
        for r in rows:
            if r['ended'] == kind:
                print('  ', r['case_id'], r['subscene'], '|', r['last_words'][:46])
