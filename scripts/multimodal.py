"""Frozen, local image bindings; no arbitrary URLs or files from API callers."""
import base64
import copy
import hashlib
import json
from pathlib import Path


def image_part(raw, mime):
    return {'type':'image_url','image_url':{'url':f'data:{mime};base64,'+base64.b64encode(raw).decode('ascii')}}


def evidence_content(text, images):
    if not images:
        return text
    return [{'type':'text','text':text}, *images]


def attach_images(root, prepared, mode='mapped'):
    if mode not in ('text','mapped'):
        raise ValueError('image_mode must be text or mapped')
    prepared=copy.deepcopy(prepared)
    for attachment in prepared['attachments']:
        attachment.update(available=False, filename='attachment', note='No image pixels supplied in this request; do not infer contents.')
    if mode=='text':
        return prepared, [], []
    root=Path(root)
    manifest=root/'evaluation/assets/image_manifest.json'
    if not manifest.exists():
        return prepared, [], []
    mappings=json.loads(manifest.read_text(encoding='utf-8-sig'))['images']
    visible={a['evidence_id']:a for a in prepared['attachments']}
    selected=[r for r in mappings if r.get('case_id')==prepared['case_id'] and r.get('message_id') in visible]
    if len(selected)>4:
        raise ValueError('Maximum four mapped images per case')
    parts=[];audit=[];seen=set()
    base=(root/'evaluation/assets').resolve()
    for row in selected:
        key=row['message_id']
        if key in seen:
            raise ValueError('Duplicate image binding for message')
        seen.add(key)
        if row.get('status')!='frozen' or not isinstance(row.get('synthetic'),bool):
            raise ValueError('Visible image needs a frozen manifest and explicit synthetic flag')
        if row.get('synthetic') and not row.get('permission_reference'):
            raise ValueError('Synthetic image requires organiser permission reference')
        path=(base/row['file']).resolve()
        if not path.is_relative_to(base) or not path.is_file():
            raise ValueError('Image must be an existing file inside evaluation/assets')
        if path.stat().st_size>5*1024*1024:
            raise ValueError('Image exceeds local five-MB limit')
        raw=path.read_bytes()
        mime='image/png' if raw.startswith(b'\x89PNG\r\n\x1a\n') else 'image/jpeg' if raw.startswith(b'\xff\xd8\xff') else None
        if mime is None:
            raise ValueError('Only PNG/JPEG image payloads are supported')
        digest=hashlib.sha256(raw).hexdigest()
        if digest!=row.get('sha256'):
            raise ValueError('Frozen image hash mismatch')
        # Qwen sees every image as the customer's own photo; the synthetic flag stays in the manifest and run audit.
        visible[key].update(available=True, note='Image pixels supplied: the photo the customer sent. It shows only what is visible; it does not establish causation or eligibility.')
        parts.extend([{'type':'text','text':'Image for evidence_id '+key}, image_part(raw,mime)])
        audit.append({'message_id':key,'file':str(path.relative_to(root.resolve())),'sha256':digest,'mime':mime,'bytes':len(raw),'synthetic':row['synthetic']})
    return prepared,parts,audit
