"""Local audit traces, outside static web root; credentials are never logged."""
import base64
import hashlib
import json
import subprocess
import time
import uuid
from datetime import datetime,timezone
from pathlib import Path


def sanitized(value):
    if isinstance(value,dict):
        return {k:sanitized(v) for k,v in value.items()}
    if isinstance(value,list):return [sanitized(v) for v in value]
    if isinstance(value,str) and value.startswith('data:image/'):
        raw=base64.b64decode(value.split(',',1)[1])
        return {'image_sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'pixels_omitted_from_log':True}
    return value


class RunTrace:
    def __init__(self,root,case_id,cutoff,image_mode,trace_directory=None):
        self.root=Path(root);self.started=time.monotonic()
        self.run_id=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-'+uuid.uuid4().hex[:10]
        self.path=(Path(trace_directory) if trace_directory else self.root/'evaluation/runs')/self.run_id/'trace.json'
        hashes={str(p.relative_to(self.root)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (self.root/'scripts').glob('*.py')}
        dataset=self.root/'dist/data.json'
        if dataset.exists(): hashes['dist/data.json']=hashlib.sha256(dataset.read_bytes()).hexdigest()
        for relative in ('evaluation/assets/image_manifest.json', 'evaluation/case_manifest.json'):
            path = self.root / relative
            if path.exists(): hashes[relative] = hashlib.sha256(path.read_bytes()).hexdigest()
        try:
            commit=subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],stderr=subprocess.DEVNULL,text=True,timeout=5).strip()
            dirty=bool(subprocess.check_output(['git','-C',str(root),'status','--porcelain'],stderr=subprocess.DEVNULL,text=True,timeout=5).strip())
        except (OSError,subprocess.SubprocessError):commit=None;dirty=None
        self.data={'run_id':self.run_id,'started_utc':datetime.now(timezone.utc).isoformat(),'case_id':case_id,'requested_cutoff':cutoff,'image_mode':image_mode,'git_commit':commit,'working_tree_dirty':dirty,'file_hashes':hashes,'status':'running','calls':[],'stages':{},'usage_complete':True}
        self.save()
    def save(self):
        self.path.parent.mkdir(parents=True,exist_ok=True)
        temp=self.path.with_suffix('.tmp');temp.write_text(json.dumps(self.data,ensure_ascii=False,indent=2),encoding='utf-8');temp.replace(self.path)
    def stage(self,name,value):
        self.data['stages'][name]=sanitized(value);self.save()
    def complete(self,client,**kwargs):
        call={'request':sanitized(kwargs),'status':'started'}
        self.data['calls'].append(call);self.save();start=time.monotonic()
        try:
            result=client.chat.completions.create(**kwargs)
            call.update(status='completed',response_id=getattr(result,'id',None),actual_model=getattr(result,'model',None),content=result.choices[0].message.content,finish_reason=getattr(result.choices[0],'finish_reason',None))
            usage=result.usage
            call['usage']={k:getattr(usage,k,None) for k in ('prompt_tokens','completion_tokens','total_tokens')}
            if any(v is None for v in call['usage'].values()):self.data['usage_complete']=False
            return result
        except Exception as exc:
            call.update(status='failed',error_type=type(exc).__name__,usage=None)
            self.data['usage_complete']=False
            raise
        finally:
            call['elapsed_seconds']=round(time.monotonic()-start,3);self.save()
    def finish(self,result=None,error=None):
        self.data.update(status='failed' if error else 'completed',elapsed_seconds=round(time.monotonic()-self.started,3))
        if error:self.data['error_type']=type(error).__name__
        if result is not None:self.data['stages']['final_response']=sanitized(result)
        self.data['known_usage']={k:sum((c.get('usage') or {}).get(k) or 0 for c in self.data['calls']) for k in ('prompt_tokens','completion_tokens','total_tokens')}
        self.save()
