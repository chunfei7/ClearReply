/* Follow-up island: a small always-visible summary of the follow-up board on the workstation.
   Read-only. Staff change statuses on followups.html; this only shows counts and opens cases. */
(() => {
  if (typeof staffPractice !== 'undefined' && staffPractice) return;
  const FI_STATUSES = ['needs_review', 'in_progress', 'resolved'];
  const fiStatus = (s) => ({ needs_review: L('Needs review', '待复核'), in_progress: L('In progress', '处理中'), resolved: L('Resolved', '已解决') })[s] || s;
  const fiLevel = (v) => (v ? (LANG === 'zh' ? ({ low: '低', medium: '中', high: '高' })[v] || v : v) : '—');
  const fiEsc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const MAX_PER_COLUMN = 4;

  let items = [];
  let suggestionCount = 0;
  let failed = false;
  let open = false; // always starts collapsed (4 Oct 2026); click to open

  const root = document.createElement('aside');
  root.id = 'fu-island';
  root.className = 'fu-island';
  root.setAttribute('aria-label', 'Follow-up board summary');
  document.body.appendChild(root);

  const overdue = (item) => item.status !== 'resolved' && item.commitments.some((c) => !c.done && c.due_date && c.due_date < today());
  const currentCaseId = () => (typeof activeCase !== 'undefined' && activeCase ? activeCase.id : null);

  function pill() {
    if (failed) return `<span class="fi-dot off"></span><span>${L('Follow-ups unavailable · restart the backend', '跟进看板不可用 · 请重启后端')}</span>`;
    const late = items.filter(overdue).length;
    const parts = [];
    if (late) parts.push(`<span class="fi-count late"><b>${late}</b> ${L('overdue', '已逾期')}</span>`);
    if (suggestionCount) parts.push(`<span class="fi-count suggest"><b>${suggestionCount}</b> ${L('AI suggestions', '条 AI 建议')}</span>`);
    return `<strong>${L('Follow-ups', '跟进')}</strong>${stackedBar()}${parts.join('')}`;
  }

  /* Red = still to review, yellow = in progress, green = resolved. */
  const COLOURS = { needs_review: '#e5484d', in_progress: '#f5b82e', resolved: '#3fa564' };
  const counts = () => Object.fromEntries(FI_STATUSES.map((s) => [s, items.filter((i) => i.status === s).length]));

  function stackedBar() {
    const c = counts();
    const total = FI_STATUSES.reduce((n, s) => n + c[s], 0);
    const label = FI_STATUSES.map((s) => `${fiStatus(s)} ${c[s]}`).join(' · ');
    const segments = total
      ? FI_STATUSES.filter((s) => c[s]).map((s) => `<span class="fi-seg ${s}" style="flex:${c[s]}">${c[s]}</span>`).join('')
      : `<span class="fi-seg none">${L('Empty', '暂无')}</span>`;
    return `<span class="fi-bar" role="img" aria-label="${fiEsc(label)}" title="${fiEsc(label)}">${segments}</span>`;
  }

  function miniCard(item) {
    const s = item.ai_suggestion || {};
    const here = item.case_id === currentCaseId();
    const late = overdue(item);
    return `<button type="button" class="fi-card${here ? ' here' : ''}${late ? ' late' : ''}" data-case="${fiEsc(item.case_id)}" title="${L('Open this case in the workstation', '在工作台打开此案例')}">
      <span class="fi-card-top"><b>${fiEsc(item.case_id)}</b>${s.priority ? `<em class="kb-tag ${fiEsc(s.priority)}">${L('P', '优先')} ${fiEsc(fiLevel(s.priority))}</em>` : ''}${late ? `<em class="fi-late">${L('Overdue', '逾期')}</em>` : ''}${here ? `<em class="fi-here">${L('Open now', '当前')}</em>` : ''}</span>
      <span class="fi-card-reason">${fiEsc((typeof fuReason === 'function' ? fuReason(item.reason || '') : (item.reason || '')).slice(0, 60))}</span>
      <span class="fi-card-owner">${fiEsc(item.owner || L('Unassigned', '未分配'))}</span>
    </button>`;
  }

  function panel() {
    if (failed) return `<p class="fi-empty">${L('The follow-up board needs the current backend. Restart it with python scripts/backend.py --port 8768, then press Ctrl + F5.', '跟进看板需要最新的后端。请运行 python scripts/backend.py --port 8768 重启，然后按 Ctrl + F5。')}</p>`;
    const cols = FI_STATUSES.map((status) => {
      const list = items.filter((i) => i.status === status)
        .sort((a, b) => Number(overdue(b)) - Number(overdue(a)) || String(b.updated_utc || '').localeCompare(String(a.updated_utc || '')));
      const shown = list.slice(0, MAX_PER_COLUMN).map(miniCard).join('') || `<p class="fi-empty">${L('Nothing here.', '暂无。')}</p>`;
      const more = list.length > MAX_PER_COLUMN ? `<a class="fi-more" href="followups.html">${L(`+${list.length - MAX_PER_COLUMN} more`, `还有 ${list.length - MAX_PER_COLUMN} 个`)}</a>` : '';
      return `<section class="fi-col ${status}"><h4>${fiStatus(status)} <span>${list.length}</span></h4>${shown}${more}</section>`;
    }).join('');
    return `<div class="fi-cols">${cols}</div>
      <p class="fi-foot">${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? L('Read-only summary. Move cases, add owners and commitments on the board.', '只读摘要。请在看板中移动案例、设置负责人和承诺。') : ''} <a href="followups.html">${L('Open full board →', '打开完整看板 →')}</a></p>`;
  }

  function render() {
    root.setAttribute('aria-label', L('Follow-up board summary', '跟进看板摘要'));
    root.classList.toggle('open', open);
    const below = pos && pos.fy < 0.5;
    root.innerHTML = `<button type="button" class="fi-pill" aria-expanded="${open}" aria-controls="fi-panel" title="${L('Click to open · drag to move · double-click to put it back', '点击展开 · 拖动可移动 · 双击恢复原位')}">${pill()}<span class="fi-chevron">${open === below ? '▴' : '▾'}</span></button>
      <div id="fi-panel" class="fi-panel"${open ? '' : ' hidden'}>${panel()}</div>`;
    place();
  }

  /* Dragging: the island's position is saved as a share of the window, so it survives resizing.
     In the top half of the window the panel opens downwards; in the bottom half it opens upwards. */
  let pos = (() => { try { const p = JSON.parse(localStorage.getItem('ss-fu-island-pos') || 'null'); return p && Number.isFinite(p.fx) && Number.isFinite(p.fy) ? p : null; } catch (_) { return null; } })();
  let drag = null;
  let suppressClick = false;

  function place() {
    if (!pos) { root.classList.remove('placed', 'below'); root.style.left = root.style.top = root.style.bottom = ''; return; }
    const pillEl = root.querySelector('.fi-pill');
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const below = pos.fy < 0.5;
    root.classList.add('placed');
    root.classList.toggle('below', below);
    const half = root.offsetWidth / 2;
    root.style.left = `${Math.min(Math.max(pos.fx * vw, half + 8), vw - half - 8)}px`;
    const pillHalf = (pillEl ? pillEl.offsetHeight : 40) / 2;
    if (below) {
      root.style.top = `${Math.min(Math.max(pos.fy * vh - pillHalf, 8), vh - pillHalf * 2 - 8)}px`;
      root.style.bottom = 'auto';
    } else {
      root.style.bottom = `${Math.min(Math.max(vh - pos.fy * vh - pillHalf, 8), vh - pillHalf * 2 - 8)}px`;
      root.style.top = 'auto';
    }
  }

  root.addEventListener('pointerdown', (event) => {
    const pillEl = event.target.closest('.fi-pill');
    if (!pillEl || event.button !== 0) return;
    const box = pillEl.getBoundingClientRect();
    drag = { x: event.clientX, y: event.clientY, cx: box.left + box.width / 2, cy: box.top + box.height / 2, moved: false, id: event.pointerId };
  });
  window.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    if (!drag.moved) { drag.moved = true; try { root.setPointerCapture(event.pointerId); } catch (_) {} root.classList.add('dragging'); }
    const wasBelow = pos ? pos.fy < 0.5 : false;
    pos = { fx: (drag.cx + dx) / window.innerWidth, fy: (drag.cy + dy) / window.innerHeight };
    if ((pos.fy < 0.5) !== wasBelow) render(); else place();
  });
  const endDrag = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (drag.moved) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0); // the click that ends a drag may land outside the bar
      root.classList.remove('dragging');
      try { localStorage.setItem('ss-fu-island-pos', JSON.stringify(pos)); } catch (_) {}
    }
    drag = null;
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  root.addEventListener('dblclick', (event) => {
    if (!event.target.closest('.fi-pill')) return;
    pos = null;
    try { localStorage.removeItem('ss-fu-island-pos'); } catch (_) {}
    render();
  });
  window.addEventListener('resize', place);

  async function refresh() {
    try {
      const response = await fetch('/api/followups', { cache: 'no-store' });
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      items = Array.isArray(data.items) ? data.items : [];
      suggestionCount = Array.isArray(data.suggestions) ? data.suggestions.length : 0;
      failed = false;
    } catch (_) {
      failed = true;
    }
    render();
  }

  root.addEventListener('click', (event) => {
    if (event.target.closest('.fi-pill')) {
      if (suppressClick) { suppressClick = false; return; }
      open = !open;
      try { localStorage.setItem('ss-fu-island', open ? 'open' : 'closed'); } catch (_) {}
      render();
      return;
    }
    const card = event.target.closest('[data-case]');
    if (card && typeof renderCase === 'function') {
      const id = card.dataset.case;
      if (typeof dataset !== 'undefined' && dataset && !dataset.cases.some((c) => c.id === id)) return;
      renderCase(id);
      window.openFollowupTab?.();
      render();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && open && root.contains(document.activeElement)) { open = false; render(); }
  });
  // Keep the "Open now" marker in step with the case being viewed.
  document.addEventListener('click', (event) => { if (event.target.closest('.case-button, .demos button')) setTimeout(render, 0); });
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  setInterval(refresh, 60000);
  onLangChange(render);
  window.refreshFollowupIsland = refresh;
  render();
  refresh();
})();
