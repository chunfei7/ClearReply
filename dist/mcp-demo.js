const el=id=>document.getElementById(id);
let current=null, busy=false;
async function post(path,body){
 const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await response.json();if(!response.ok)throw new Error(data.error||'Request failed');return data;
}
function controls(){el('preview').disabled=busy;el('live').disabled=busy;el('scenario').disabled=busy;el('approve').disabled=busy||!current||!el('consent').checked;}
async function run(paid){
 if(busy)return;
 if(paid&&!confirm('Use up to two paid Qwen calls on this fictional scenario? No ticket will be created until you approve.'))return;
 busy=true;current=null;el('result').hidden=true;controls();el('status').textContent='Running: connecting to the local MCP tool server. Please wait…';
 try{
 const data=await post('/api/mcp-demo/run',{scenario:el('scenario').value,confirm_paid:paid});
 current=data;el('route').textContent=`Orchestrator → ${data.routing.agent} → MCP refund lookup → staff review`;
 el('mode').textContent=(paid?'LIVE QWEN: ':'SCRIPTED PREVIEW (not AI reasoning): ')+data.routing.reason;
 el('evidence').textContent=JSON.stringify(data.tool_call,null,2);el('draft').value=data.draft_reply;
 el('audit').textContent=JSON.stringify(data.guardrails,null,2);el('summary').value=data.proposal.summary;
 el('summary').disabled=false;el('consent').checked=false;el('ticket').textContent='';el('receipt').textContent='Awaiting approval. No ticket has been created for this proposal.';
 el('usage').textContent=`${data.model_calls} model calls · ${data.usage.total_tokens} tokens${data.usage_complete?'':' (known usage only)'} · ${data.elapsed_seconds}s · run ${data.run_id}`;
 el('result').hidden=false;el('status').textContent='Evidence retrieved. Review the reply and ticket details; nothing has been executed.';
 }catch(error){el('status').textContent='Run failed: '+error.message+' No ticket was created.';}
 finally{busy=false;controls();}
}
el('preview').addEventListener('click',()=>run(false));el('live').addEventListener('click',()=>run(true));
el('consent').addEventListener('change',controls);
el('summary').addEventListener('input',()=>{el('consent').checked=false;controls();});
el('scenario').addEventListener('change',()=>{current=null;el('result').hidden=true;controls();});
el('approve').addEventListener('click',async()=>{
 if(busy||!current||!el('consent').checked)return;
 busy=true;controls();el('summary').disabled=true;el('receipt').textContent='Approval recorded locally; waiting for the MCP tool receipt. Creation is not yet confirmed.';
 try{
 const data=await post('/api/mcp-demo/approve',{proposal_id:current.proposal.proposal_id,summary:el('summary').value,approved:true});
 el('receipt').textContent=`Created successfully in the MOCK system: ${data.result.ticket_id}${data.result.reused?' (existing receipt; no duplicate created)':''}. No refund issued.`;
 el('ticket').textContent=JSON.stringify(data,null,2);el('consent').checked=false;
 }catch(error){el('receipt').textContent='Creation not confirmed: '+error.message+' Approval alone does not mean success. Retrying the same approved proposal cannot create a duplicate.';}
 finally{busy=false;controls();}
});
