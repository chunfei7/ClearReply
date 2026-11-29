/* Automatic MCP investigation is bound to DEMO-MCP-REFUND, never official cases. */
(() => {
  const T=(en,zh)=>typeof L==='function'?L(en,zh):en;
  const edits=new Map();
  const original=renderContext;
  window.renderContext=renderContext=function(){
    const result=original.apply(this,arguments);
    if(!activeCase?.mcp_demo)return result;
    const header=document.getElementById('case-header');
    if(header&&!header.querySelector('.mcp-case-note')){
      const note=document.createElement('p');note.className='mcp-case-note';
      note.textContent=T('Synthetic connected case · Analyse automatically checks the refund system and prepares a ticket. Only ticket creation needs approval.','模拟业务关联案例 · 点击分析即可自动查询退款并准备工单，仅创建工单需要人工批准。');header.append(note);
    }
    if(activeTab!=='ai')return result;
    const body=document.getElementById('context-body');
    const snapshot=aiByCase.get(activeCase.id);
    if(snapshot?.status==='loading'){
      const notice=document.createElement('p');notice.className='mcp-case-note';
      notice.textContent=T('Working automatically: route → MCP refund lookup → evidence checks → reply and ticket preparation.','正在自动执行：路由 → MCP退款查询 → 证据检查 → 回复与工单准备。');body.prepend(notice);return result;
    }
    const data=snapshot?.data;if(snapshot?.status!=='success'||!data?.mcp_demo)return result;
    const demo=data.mcp_demo, key=data.run_id;
    if(!edits.has(key))edits.set(key,{summary:demo.proposal.summary,busy:false,locked:false,receipt:null,error:''});
    const state=edits.get(key),record=demo.tool_call.result.record;
    const card=document.createElement('section');card.className='mcp-action-card';card.dataset.mcpRun=key;
    card.innerHTML=`<h3>${T('Investigation prepared','已准备调查处理')}</h3>
      <p><strong>${esc(record?.status==='pending_investigation'?T('Refund investigation pending','退款待调查'):T('No matching refund record','未找到退款记录'))}</strong></p>
      <p>${T('Checked automatically: this demo case’s refund record. Cause and arrival time remain unknown. Review the reply below, then approve the prepared ticket if appropriate.','已自动查询本模拟案例的退款记录。原因和到账时间仍未知。请审核下方回复，并在确认后批准已准备的工单。')}</p>
      <details><summary>${T('What ClearReply checked','清答核实了什么')}</summary><pre>${esc(JSON.stringify(demo.tool_call,null,2))}</pre></details>
      <label for="mcp-ticket-summary">${T('Prepared investigation ticket — edit if needed','已准备调查工单，可按需修改')}</label>
      <textarea id="mcp-ticket-summary" data-mcp-summary rows="4" maxlength="1500" ${state.locked?'disabled':''}>${esc(state.summary)}</textarea>
      <button type="button" data-mcp-approve ${state.busy||state.receipt?'disabled':''}>${state.receipt?T('Ticket created','工单已创建'):state.busy?T('Creating…','正在创建…'):state.locked?T('Retry approved ticket','重试已批准的工单'):T('Approve and create mock ticket','批准并创建模拟工单')}</button>
      <p role="status">${esc(state.receipt?T('Created successfully: ','创建成功：')+state.receipt.ticket_id:state.error||T('Prepared only. No ticket has been created. No refund will be issued.','仅已准备，尚未创建工单，不会执行退款。'))}</p>
      <small>${T('Synthetic demo records and mock ticket only. Approval does not send the reply.','仅使用模拟记录及工单，批准操作不会发送回复。')}</small>`;
    body.prepend(card);return result;
  };
  document.addEventListener('input',event=>{
    if(!event.target.matches('[data-mcp-summary]'))return;
    const key=event.target.closest('[data-mcp-run]').dataset.mcpRun;
    const state=edits.get(key);if(state&&!state.locked)state.summary=event.target.value;
  });
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-mcp-approve]');if(!button||button.disabled)return;
    const key=button.closest('[data-mcp-run]').dataset.mcpRun;
    const data=aiByCase.get(activeCase?.id)?.data,state=edits.get(key);
    if(!activeCase?.mcp_demo||data?.run_id!==key||!state||state.busy)return;
    if(state.summary.trim().length<10){state.error=T('Please enter at least 10 characters.','请至少输入10个字符。');renderContext();return;}
    state.busy=true;state.locked=true;state.error=T('Approved; waiting for the tool receipt.','已批准，正在等待工具返回执行结果。');renderContext();
    try{
      const response=await fetch('/api/mcp-demo/approve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({proposal_id:data.mcp_demo.proposal.proposal_id,summary:state.summary,approved:true})});
      const receipt=await response.json();if(!response.ok)throw new Error(receipt.error||'Ticket creation failed');
      state.receipt=receipt.result;state.error='';
    }catch(error){state.error=T('Creation not confirmed: ','尚未确认创建成功：')+error.message;}
    finally{state.busy=false;if(aiByCase.get(activeCase?.id)?.data?.run_id===key)renderContext();}
  });
})();
