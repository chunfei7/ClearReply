/* Explicit, bounded translation: only the chat or advice selected by the user. */
(() => {
  const memory = new Map();
  const control = document.createElement('div');
  control.className = 'language-control';
  control.innerHTML = '<button id="translate-chat" title="English translation on demand · uses the Qwen API">Translate chat</button><button id="translate-advice" title="English translation on demand · uses the Qwen API">Translate advice</button><span id="translation-status" role="status"></span>';
  // Translation into English is only offered in the English interface; 中文 mode shows the original Chinese.
  const showControl = () => { control.hidden = typeof LANG !== 'undefined' && LANG === 'zh'; };
  showControl();
  if (typeof onLangChange === 'function') onLangChange(showControl);
  const menu = document.createElement('details');
  menu.className = 'translate-menu';
  menu.innerHTML = '<summary title="English translation on demand · uses the Qwen API">Translate ▾</summary>';
  menu.append(control);
  const showMenu = () => { menu.hidden = typeof LANG !== 'undefined' && LANG === 'zh'; };
  showMenu();
  if (typeof onLangChange === 'function') onLangChange(showMenu);
  (document.querySelector('.top-controls') || document.querySelector('.topbar')).append(menu);
  const status = control.querySelector('[role=status]');
  const panels = ['chat','advice'].map(kind => ({kind, button:document.getElementById('translate-'+kind), items:[], english:false, version:0}));
  let busy = false;
  function root(panel) {
    if (panel.kind === 'chat') return document.getElementById('messages');
    return typeof activeTab !== 'undefined' && activeTab === 'ai' && document.getElementById('ai-draft-reply') ? document.getElementById('context-body') : null;
  }
  function refresh() {
    for (const panel of panels) {
      if (panel.items.length && panel.items.some(item=>!item.node.isConnected)) {
        panel.items=[]; panel.english=false; panel.version++;
      }
      panel.button.disabled=busy || !root(panel);
      panel.button.textContent=panel.english ? 'Original '+panel.kind : 'Translate '+panel.kind;
    }
  }
  function capture(container) {
    const items=[], walker=document.createTreeWalker(container,NodeFilter.SHOW_TEXT);
    let node;
    while ((node=walker.nextNode())) {
      // Text hidden in the staff view (developer-only blocks) is not sent for translation.
      if(node.parentElement.closest('button,textarea,script,style,[data-human-review],.zh-label,html:not(.dev-view) .dev-view-only'))continue;
      if(/[\u3400-\u9fff]/.test(node.nodeValue))items.push({node,original:node.nodeValue,draft:false});
    }
    container.querySelectorAll('textarea:not([data-human-draft])').forEach(node=>{
      if(/[\u3400-\u9fff]/.test(node.value))items.push({node,original:node.value,draft:true});
    });
    return items;
  }
  function apply(panel) {
    for(const item of panel.items) {
      if(!item.node.isConnected)continue;
      const translated=memory.get(item.original.trim());
      const value=panel.english && translated!==undefined ? item.original.replace(item.original.trim(),()=>translated) : item.original;
      if(item.draft)item.node.value=panel.english && item.edited!==undefined ? item.edited : value;
      else item.node.nodeValue=value;
    }
  }
  async function toggle(panel) {
    if(busy)return;
    refresh();
    if(panel.english) {
      panel.items.filter(i=>i.draft).forEach(i=>i.edited=i.node.value);
      panel.english=false;apply(panel);refresh();return;
    }
    const container=root(panel);if(!container)return;
    if(!panel.items.length)panel.items=capture(container);
    // Capture edited original drafts before translating again.
    panel.items.filter(i=>i.draft).forEach(i=>{if(i.node.value!==i.original){i.original=i.node.value;delete i.edited;}});
    const items=panel.items, version=panel.version;
    const current=()=>panel.version===version && items.every(i=>i.node.isConnected) && root(panel)===container;
    const pending=[...new Set(items.map(i=>i.original.trim()).filter(t=>!memory.has(t)))];
    busy=true;refresh();status.textContent='Translating this '+panel.kind+'…';
    try {
      while(pending.length && current()) {
        const batch=[];let size=0;
        while(pending.length && batch.length<25 && (!batch.length || size+pending[0].length<=10000)) {
          const text=pending.shift();batch.push(text);size+=text.length;
        }
        const response=await fetch('/api/translate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({texts:batch})});
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw Error(result.error || 'Translation unavailable. Run the Python backend.');
        if(!Array.isArray(result.translations)||result.translations.length!==batch.length||result.translations.some(t=>typeof t!=='string'))throw Error('Incomplete translation response');
        batch.forEach((text,i)=>memory.set(text,result.translations[i]));
      }
      if(current()) {panel.english=true;apply(panel);status.textContent='This '+panel.kind+' translated · machine translation';}
      else status.textContent='Selection changed. Translate the new selection when needed.';
    } catch(error) {status.textContent='Translation failed: '+error.message+' Click Translate to retry.';}
    finally {busy=false;refresh();}
  }
  panels.forEach(panel=>panel.button.addEventListener('click',()=>toggle(panel)));
  // Renders only reset controls. They never trigger API requests.
  const observer=new MutationObserver(changes=>{if(changes.some(c=>!control.contains(c.target)))refresh();});
  observer.observe(document.body,{childList:true,subtree:true});
  refresh();
})();
