"""Reuse an unchanged workstation analysis instead of paying for the same Qwen run again.

Used only by the workstation UI routes. Official evaluation and comparison runs never
call this module, and the store lives outside evaluation/ and outside the web root.

A saved result is reused only when every input that could change the model's answer is
unchanged: the evidence visible at the cutoff (including image bytes and retrieved
knowledge), the prompts, the analysis pipeline code, the model name and the endpoint.
Any change produces a new fingerprint, so the old result is simply not found.
One exception: a specialist-team run stays usable when only the grown team changed, if it chose no grown
specialist and the chat is not one a grown specialist on the team was made for (same_but_for_grown_team).
"""
import hashlib
import json
import re
import threading
from datetime import datetime, timezone
from urllib.parse import urlparse

import backend
from knowledge import RAG_PROMPT, augment
from multimodal import attach_images

STORE = backend.ROOT / 'analysis-reuse'
DEMO_PACK = backend.ROOT / 'demo/saved-analyses'     # shipped example results, one per chat (see demo_pack)
SCHEMA = 'analysis-reuse-v1'
PIPELINE_FILES = ('backend.py', 'multimodal.py', 'knowledge.py', 'priority_definitions.py', 'quality_guardrails.py')
REUSE_MODES = {'off', 'prefer', 'fresh'}
_write_lock = threading.Lock()


def _digest(value):
    if isinstance(value, bytes):
        return hashlib.sha256(value).hexdigest()
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, default=str).encode('utf-8')).hexdigest()


def fingerprint(case_id, cutoff_message_id, image_mode, rag_enabled, dataset=None, review_enabled=True, workflow="single"):
    """Return (fingerprint, components). Builds the same inputs the model would see; makes no model call."""
    if workflow not in backend.WORKFLOWS:
        raise ValueError('Unknown workflow')
    if workflow != 'single':
        review_enabled = False
    prepared = backend.prepare_case(case_id, cutoff_message_id, dataset)
    prepared, image_parts, _ = attach_images(backend.ROOT, prepared, image_mode)
    prepared, retrieval = augment(backend.ROOT, prepared, rag_enabled, dataset)
    _, base_url, model = backend.qwen_config()
    components = {
        'schema': SCHEMA,
        'case_id': case_id,
        'cutoff_message_id': prepared['cutoff_message_id'],
        'image_mode': image_mode,
        'rag_enabled': bool(rag_enabled),
        'review_enabled': bool(review_enabled),
        'model': model,
        'endpoint_sha256': _digest(urlparse(base_url).netloc),
        'evidence_sha256': _digest(prepared),
        'images_sha256': _digest(image_parts),
        'retrieval_sha256': _digest(retrieval),
        'prompt_sha256': _digest(backend.system_prompt() + ('\n' + RAG_PROMPT if rag_enabled else '')),
        'pipeline_sha256': {name: _digest((backend.ROOT / 'scripts' / name).read_bytes()) for name in PIPELINE_FILES},
    }
    if workflow == 'multi-agent-v1':
        from agent_workflow import SPECIALISTS
        components['workflow'] = workflow
        components['specialists_sha256'] = _digest(SPECIALISTS)
        components['pipeline_sha256']['agent_workflow.py'] = _digest((backend.ROOT / 'scripts/agent_workflow.py').read_bytes())
    if workflow == 'multi-agent-v2':
        # Any change to a specialist's rules or knowledge, the policy and source files that knowledge resolves to,
        # the team code, tools or demo records makes a fresh run.
        components['workflow'] = workflow
        files = sorted((backend.ROOT / 'specialists').rglob('*.*')) + [backend.ROOT / p for p in (
            'demo/business_records.json', 'knowledge/sample_policy.json', 'knowledge/sources.json')] + [
            backend.ROOT / 'scripts' / n for n in ('specialist_team.py', 'specialist_tools_server.py', 'business_records.py', 'agent_workflow.py', 'prepared_actions.py', 'reply_memory.py', 'team_growth.py')]
        import team_growth
        components['grown_team_sha256'] = team_growth.digest()      # a specialist approved or removed is a different team
        components['specialist_team_sha256'] = {f.relative_to(backend.ROOT).as_posix(): _digest(f.read_bytes()) for f in files}
    return _digest(components), components


def _path(fp):
    if len(fp) != 64 or any(c not in '0123456789abcdef' for c in fp):
        raise ValueError('Invalid fingerprint')
    return STORE / (fp + '.json')


def lookup(fp):
    try:
        record = json.loads(_path(fp).read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None
    if record.get('schema') != SCHEMA or record.get('fingerprint') != fp or not isinstance(record.get('result'), dict):
        return None
    return record


def _without_grown_team(components):
    return _digest({k: v for k, v in components.items() if k != 'grown_team_sha256'})


def same_but_for_grown_team(components):
    """A saved specialist-team run whose inputs match in every way except which grown specialists were on the team
    (one approved or removed since). Used only when that run chose no grown specialist and this chat is not one a
    grown specialist now on the team was made for: those chats may be routed differently, so they get a fresh run.
    The newest such run, or None."""
    if components.get('workflow') != 'multi-agent-v2':
        return None
    import team_growth
    labels = {s.get('label') for s in team_growth.active()}
    with team_growth._db() as c:
        theirs = {r['case_id'] for r in c.execute('SELECT case_id, label FROM uncovered').fetchall() if r['label'] in labels}
    if components['case_id'] in theirs:
        return None
    base, best = _without_grown_team(components), None
    for path in STORE.glob('*.json'):
        try:
            record = json.loads(path.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            continue
        saved = record.get('components') or {}
        if (record.get('schema') != SCHEMA or saved.get('case_id') != components['case_id'] or not isinstance(record.get('result'), dict)
                or _without_grown_team(saved) != base):
            continue
        if any(s.get('grown') for s in (record['result'].get('workflow') or {}).get('specialists') or []):
            continue
        if best is None or record.get('saved_utc', '') > best.get('saved_utc', ''):
            best = record
    return best


def demo_pack(components):
    """The shipped example result for this chat (demo/saved-analyses/<case_id>.json), used only when no saved run of
    your own matches. It lets a visitor without an API key see the AI panel. Same workflow and cut-off only."""
    case_id = str(components.get('case_id') or '')
    if not re.fullmatch(r'[A-Za-z0-9-]{1,40}', case_id):
        return None
    try:
        record = json.loads((DEMO_PACK / f'{case_id}.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None
    theirs = record.get('components') or {}
    if (record.get('schema') != SCHEMA or not isinstance(record.get('result'), dict)
            or theirs.get('workflow') != components.get('workflow') or theirs.get('cutoff_message_id') != components.get('cutoff_message_id')):
        return None
    return record


def store(fp, components, result):
    record = {'schema': SCHEMA, 'fingerprint': fp, 'saved_utc': datetime.now(timezone.utc).isoformat(),
              'components': components, 'result': result}
    path = _path(fp)
    with _write_lock:
        STORE.mkdir(parents=True, exist_ok=True)
        temp = path.with_suffix('.tmp')
        temp.write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding='utf-8')
        temp.replace(path)
    return record


def _reused_response(record):
    result = dict(record['result'])
    usage = result.get('usage') or {}
    result['reuse'] = {'reused': True, 'fingerprint': record['fingerprint'][:12],
                       'saved_utc': record['saved_utc'], 'original_run_id': result.get('run_id'),
                       'original_total_tokens': usage.get('total_tokens'), 'new_tokens': 0}
    return result


def saved(case_id, cutoff_message_id, image_mode, rag_enabled, dataset=None, review_enabled=True, workflow="single"):
    """Free check used when a case is opened: the saved result if inputs are unchanged, else None."""
    fp, components = fingerprint(case_id, cutoff_message_id, image_mode, rag_enabled, dataset, review_enabled, workflow)
    record = lookup(fp) or same_but_for_grown_team(components) or demo_pack(components)
    return _reused_response(record) if record else None


def run(case_id, cutoff_message_id, image_mode, rag_enabled, dataset, analyse, reuse, review_enabled=True, workflow="single"):
    """reuse='prefer': return the saved result if unchanged, else analyse and save.
    reuse='fresh': always analyse, then replace the saved result. reuse='off': analyse only."""
    if reuse not in REUSE_MODES:
        raise ValueError('reuse must be off, prefer or fresh')
    if reuse == 'off':
        return analyse()
    fp, components = fingerprint(case_id, cutoff_message_id, image_mode, rag_enabled, dataset, review_enabled, workflow)
    if reuse == 'prefer':
        record = lookup(fp) or same_but_for_grown_team(components) or demo_pack(components)
        if record:
            return _reused_response(record)
    result = analyse()
    record = store(fp, components, result)
    result = dict(result)
    result['reuse'] = {'reused': False, 'fingerprint': fp[:12], 'saved_utc': record['saved_utc'], 'new_tokens': (result.get('usage') or {}).get('total_tokens')}
    return result
