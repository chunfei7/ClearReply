/* Reply composer (2 Oct 2026; pinned to the bottom 4 Oct 2026, like the reply box in 千牛).
   The reply box always sits under the chat. When an analysis exists, a thin line in the chat marks the last message
   the AI could see; later messages below it already happened in the historical record. Approving the AI draft fills
   the box; agents can also paste or type. "Place in chat" only adds a local preview bubble at the analysis point in
   this browser: nothing is sent to any customer. */
(() => {
  if (typeof renderCase !== 'function') return;
  const T = (en, zh) => (typeof L === 'function' ? L(en, zh) : en);
  const safe = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const drafts = new Map(); // unsent composer text per case (memory only)
  /* What this script itself put in the box, so the agent's own typing is never replaced without warning (5 Oct 2026). */
  const ours = new Map();         // case id -> text this script last put in the box (AI draft or approved draft)
  const fromApproval = new Set(); // case ids whose box text came from an approved draft
  const boxIsOurs = () => { const area = document.getElementById('composer-text'); return !area || !area.value.trim() || area.value === ours.get(activeCase?.id); };
  const storeKey = (id) => `ss-placed-${id}`;
  const placed = (id) => { try { return JSON.parse(localStorage.getItem(storeKey(id)) || '[]'); } catch (_) { return []; } };
  const savePlaced = (id, list) => { try { localStorage.setItem(storeKey(id), JSON.stringify(list)); } catch (_) {} };
  const chat = document.getElementById('messages');

  function cutoffEl() {
    const cutoff = typeof aiByCase !== 'undefined' ? aiByCase.get(activeCase?.id)?.data?.cutoff_message_id : null;
    return cutoff ? document.getElementById(`message-${cutoff}`) : null;
  }

  function bubbles(id) {
    return placed(id).map((p, i) => `<article class="message agent placed-reply">
      <div class="message-meta"><strong>${T('You (agent)', '你（客服）')}</strong><time>${safe(new Date(p.at).toLocaleString(locale(), { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }))}</time><span class="placed-tag">${T('Placed · not sent', '已放入 · 未发送')}</span><button type="button" class="placed-remove" data-remove-placed="${i}" title="${T('Remove from this preview', '从预览中移除')}">×</button></div>
      <div class="bubble">${safe(p.text)}</div></article>`).join('');
  }

  /* In the chat: preview bubbles at the analysis point, then the cut-off line if later messages exist. */
  function decorate() {
    if (!chat || !activeCase || !chat.querySelector('.message')) return;
    chat.querySelectorAll('#placed-wrap, .cutoff-line').forEach((el) => el.remove());
    const last = [...chat.querySelectorAll('.message:not(.placed-reply)')].pop();
    const cut = cutoffEl();
    const later = cut && cut !== last;
    const wrap = document.createElement('div');
    wrap.id = 'placed-wrap';
    wrap.innerHTML = bubbles(activeCase.id);
    (cut || last).insertAdjacentElement('afterend', wrap);
    if (later) {
      const line = document.createElement('div');
      line.className = 'cutoff-line';
      line.setAttribute('role', 'separator');
      line.innerHTML = `<span>${((typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? T('AI analysed up to here · messages below came later in the record', 'AI 分析到此为止 · 以下消息在记录中发生于其后') : T('The AI read up to here', 'AI 读到这里'))}</span>`;
      wrap.insertAdjacentElement('afterend', line);
    }
    paintNote(later);
  }

  /* Under the chat: the reply box itself, kept for the whole session and switched per case. */
  let box = null;
  function mountBox() {
    if (box?.isConnected || !chat) return;
    box = document.createElement('div');
    box.id = 'composer-wrap';
    box.className = 'composer-wrap pinned';
    box.innerHTML = `<div class="composer">
        <button type="button" class="composer-btn" data-composer-insert>＋</button>
        <textarea id="composer-text" rows="1"></textarea>
        <button type="button" class="composer-send" data-composer-place>➤</button>
      </div>
      <p class="composer-note"></p>`;
    chat.insertAdjacentElement('afterend', box);
    const area = box.querySelector('#composer-text');
    const grow = () => { area.style.height = 'auto'; area.style.height = `${Math.min(area.scrollHeight, 140)}px`; };
    area.addEventListener('input', () => { if (box.dataset.case) drafts.set(box.dataset.case, area.value); grow(); });
    area.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); place(); } });
    box.grow = grow;
    paintLabels();
  }
  function paintLabels() {
    if (!box) return;
    const ins = box.querySelector('[data-composer-insert]');
    ins.title = T('Insert the AI draft reply', '插入 AI 回复草稿'); ins.setAttribute('aria-label', ins.title);
    const send = box.querySelector('[data-composer-place]');
    send.title = T('Place in chat (Ctrl+Enter) · preview only, not sent', '放入对话（Ctrl+Enter）· 仅预览，不会发送'); send.setAttribute('aria-label', T('Place in chat', '放入对话'));
    box.querySelector('#composer-text').placeholder = T('Type a message, paste one, or approve the AI draft…', '输入消息、粘贴，或批准 AI 草稿后自动填入…');
  }
  function paintNote(later) {
    const note = box?.querySelector('.composer-note');
    if (note) note.textContent = `${later ? ((typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? T('Your reply answers the chat up to the marked line. ', '你的回复针对标记线之前的对话。') : '') : ''}${T('Preview only · nothing is sent to the customer', '仅为预览 · 不会发送给客户')}`;
  }
  function switchCase() {
    mountBox();
    if (!box || !activeCase || box.dataset.case === activeCase.id) return;
    box.dataset.case = activeCase.id;
    const area = box.querySelector('#composer-text');
    area.value = drafts.get(activeCase.id) || '';
    box.grow();
  }

  function fill(text, focus = true, approved = false) {
    if (!activeCase) return;
    switchCase();
    drafts.set(activeCase.id, text);
    const area = document.getElementById('composer-text');
    if (!area) return;
    area.value = text;
    area.dispatchEvent(new Event('input'));
    ours.set(activeCase.id, area.value);
    if (approved) fromApproval.add(activeCase.id); else fromApproval.delete(activeCase.id);
    if (focus) area.focus({ preventScroll: true });
  }

  /* Approval removed (Undo approval, Reset, or the draft edited again): take the approved text back out of the box,
     unless the agent has changed it there. */
  function unfill() {
    const area = document.getElementById('composer-text');
    const id = activeCase?.id;
    if (!area || !fromApproval.has(id) || area.value !== ours.get(id)) return;
    area.value = '';
    drafts.delete(id); ours.delete(id); fromApproval.delete(id);
    box.grow();
  }

  function place() {
    const area = document.getElementById('composer-text');
    const text = area?.value.trim();
    if (!text || !activeCase) return;
    const id = activeCase.id;
    savePlaced(id, [...placed(id), { text, at: new Date().toISOString() }]);
    drafts.delete(id); ours.delete(id); fromApproval.delete(id);
    area.value = '';
    box.grow();
    decorate();
    document.querySelector('#placed-wrap .placed-reply:last-child')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.showToast?.(T('Placed in the chat preview · nothing was sent', '已放入对话预览 · 未发送任何内容'));
  }

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-composer-place]')) { place(); return; }
    if (event.target.closest('[data-composer-insert]')) {
      const draft = document.getElementById('ai-draft-reply')?.value || aiByCase.get(activeCase?.id)?.data?.analysis?.draft_reply;
      if (draft) fill(draft, true, !!document.querySelector('#ai-draft-reply.approved-draft'));
      else window.showToast?.(T('No AI draft yet · analyse the case first, or type your own reply', '还没有 AI 草稿 · 请先分析案例，或自己输入回复'));
      return;
    }
    const remove = event.target.closest('[data-remove-placed]');
    if (remove && activeCase) {
      const list = placed(activeCase.id);
      list.splice(Number(remove.dataset.removePlaced), 1);
      savePlaced(activeCase.id, list);
      decorate();
      return;
    }
    if (event.target.closest('#context-body [data-unapprove], #context-body [data-reset]')) unfill();
    // Approving the AI draft fills the reply box with the approved text, unless the agent's own typing is in it.
    if (event.target.closest('#context-body [data-approve]')) {
      setTimeout(() => {
        const text = document.getElementById('ai-draft-reply')?.value.trim();
        if (!text) return;
        if (boxIsOurs()) fill(text, false, true);
        else window.showToast?.(T('Approved · your own text in the reply box was kept (＋ replaces it)', '已批准 · 回复框里你输入的内容已保留（点 ＋ 可替换）'));
      }, 0);
    }
  });
  document.addEventListener('input', (event) => { if (event.target.id === 'ai-draft-reply') unfill(); });

  /* Re-apply whenever the chat is re-rendered (case switch, analysis finished, language change). */
  if (chat) new MutationObserver(() => { if (chat.querySelector('.message') && !chat.querySelector('#placed-wrap')) { switchCase(); decorate(); } }).observe(chat, { childList: true });
  if (typeof onLangChange === 'function') onLangChange(() => { paintLabels(); decorate(); });
  if (activeCase) { switchCase(); decorate(); }
})();
