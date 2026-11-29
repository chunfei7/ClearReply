/* Team graph for the Team board: the specialist team as a live graph you can drag, hover and zoom.
   Every dot is real data from /api/team-growth: the roster file, each specialist's tools, the questions still being
   counted, and the chats a grown specialist came from. Nothing here calls a model.
   No outside library: a small force layout written here, so the demo works offline. */
(function () {
  'use strict';
  const S = { old: new Map(), view: { x: 0, y: 0, k: 1 }, token: 0, raf: 0, alpha: 0, sig: '', hover: null, pinned: null, drag: null, pulse: null, api: null, watch: null };
  const BG = '#0d0d0d', GOLD = '#d8b46a';
  const FILL = { orch: '#ffffff', written: '#cfc8bb', grown: GOLD, tool: '#6f6a61', chat: '#8a8275' };
  const TEXT = { orch: '#ffffff', written: 'rgba(255,255,255,.86)', grown: '#ecd09a', draft: '#ecd09a', bud: '#b9b1a3', tool: '#a9a295', chat: '#a9a295' };
  const SANS = 'Inter,"Segoe UI","Microsoft YaHei",sans-serif', MONO = 'ui-monospace,Consolas,monospace';
  const still = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function build(growth, L) {
    const nodes = [], links = [], by = new Map(), near = new Map();
    const add = (n) => { if (!by.has(n.id)) { by.set(n.id, n); nodes.push(n); near.set(n.id, new Set()); } return by.get(n.id); };
    const link = (a, b, len, k, kind) => { links.push({ a: by.get(a), b: by.get(b), len, k, kind }); near.get(a).add(b); near.get(b).add(a); };
    add({ id: 'orch', kind: 'orch', name: L('Orchestrator agent', '协调智能体'), r: 11, charge: 2.6 });
    const specialist = (s, kind) => {
      add({ id: s.id, kind, name: L(s.name_en, s.name_zh), r: kind === 'written' ? 7 : 8.5, charge: 1.7, tools: s.tools || [], from: s.grown_from || [], label: s.label, near: 'generalist' });
      link('orch', s.id, 128, 0.05, kind === 'written' ? 'team' : kind);
      (s.tools || []).forEach((t) => { add({ id: 'tool:' + t, kind: 'tool', name: t, r: 3.6, charge: 1, near: s.id }); link(s.id, 'tool:' + t, 92, 0.03, 'tool'); });
    };
    (growth.team || []).forEach((s) => specialist(s, 'written'));
    growth.active.forEach((s) => specialist(s, 'grown'));
    growth.candidates.forEach((s) => specialist(s, 'draft'));
    const chats = (owner, ids, kind) => ids.forEach((c) => {
      if (by.has('chat:' + c)) return;
      add({ id: 'chat:' + c, kind: 'chat', name: c, r: 2.8, charge: 0.5, near: owner, counting: kind === 'bud' });
      link(owner, 'chat:' + c, 34, 0.12, kind);
    });
    [...growth.active.map((s) => [s, 'grown']), ...growth.candidates.map((s) => [s, 'draft'])].forEach(([s, kind]) => chats(s.id, s.grown_from || [], kind));
    growth.waiting.forEach((g) => {
      const id = 'bud:' + g.label;
      add({ id, kind: 'bud', name: g.label, r: 6, charge: 1.2, near: 'generalist', count: g.count, threshold: g.threshold });
      link(by.has('generalist') ? 'generalist' : 'orch', id, 78, 0.08, 'bud');
      chats(id, g.cases || [], 'bud');
    });
    return { nodes, links, by, near };
  }

  /* Keep every dot where it was. A new dot starts next to the dot it belongs to; a draft starts where its question was. */
  function place(g) {
    const fresh = S.old.size === 0;
    const ring = g.nodes.filter((n) => n.kind === 'written');
    const jitter = () => (Math.random() - 0.5) * 50;
    g.nodes.forEach((n) => {
      const was = S.old.get(n.id) || (n.label ? S.old.get('bud:' + n.label) : null);
      n.vx = 0; n.vy = 0;
      if (was) { n.x = was.x; n.y = was.y; return; }
      if (n.kind === 'orch') { n.x = 0; n.y = 0; return; }
      if (n.kind === 'written') { const a = (ring.indexOf(n) / ring.length) * Math.PI * 2 - Math.PI / 2; n.x = Math.cos(a) * 150; n.y = Math.sin(a) * 120; return; }
      const parent = g.by.get(n.near);
      n.x = (parent ? parent.x : 0) + jitter(); n.y = (parent ? parent.y : 0) + jitter();
    });
    return fresh;
  }

  function step(g, alpha) {
    const nodes = g.nodes, held = S.drag && S.drag.node;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      let dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
      if (d2 < 1) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 1; }
      const d = Math.sqrt(d2), f = Math.min(6, 1500 * a.charge * b.charge / d2) * alpha, fx = dx / d * f, fy = dy / d * f;
      a.vx -= fx; a.vy -= fy; b.vx += fx; b.vy += fy;
    }
    g.links.forEach((l) => {
      const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, d = Math.hypot(dx, dy) || 1, f = (d - l.len) * l.k * alpha, fx = dx / d * f, fy = dy / d * f;
      l.a.vx += fx; l.a.vy += fy; l.b.vx -= fx; l.b.vy -= fy;
    });
    nodes.forEach((n) => {
      if (n === held) { n.vx = 0; n.vy = 0; return; }
      n.vx = (n.vx - n.x * 0.010 * alpha) * 0.78; n.vy = (n.vy - n.y * 0.017 * alpha) * 0.78;
      n.x += n.vx; n.y += n.vy;
    });
  }

  function mount(canvas, info, growth, opts) {
    if (!canvas || !canvas.getContext) return;
    const L = opts.L, token = ++S.token;
    cancelAnimationFrame(S.raf); S.raf = 0;
    if (S.watch) S.watch.disconnect();
    const g = build(growth, L);
    const fresh = place(g);
    const sig = g.nodes.map((n) => n.id + ':' + n.kind).join('|');
    const changed = sig !== S.sig;
    S.sig = sig; S.old = g.by; S.hover = null; S.drag = null;
    S.pinned = S.pinned ? g.by.get(S.pinned.id) || null : null;
    const ctx = canvas.getContext('2d');
    let w = 0, hgt = 0, dpr = 1;
    const size = () => {
      const r = canvas.getBoundingClientRect();
      dpr = window.devicePixelRatio || 1; w = r.width; hgt = r.height;
      canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(hgt * dpr));
    };
    const fit = () => {
      if (!w || !hgt) return;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      g.nodes.forEach((n) => { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y); });
      const k = Math.max(0.4, Math.min(1.4, (w - 150) / Math.max(1, x1 - x0), (hgt - 110) / Math.max(1, y1 - y0)));
      S.view = { k, x: -((x0 + x1) / 2) * k, y: -((y0 + y1) / 2) * k - 8 };
    };
    size();
    if (fresh) { for (let i = 0; i < 280; i++) step(g, Math.max(0.08, 1 - i / 280)); fit(); S.alpha = still() ? 0 : 0.22; }
    else if (changed) {
      if (still()) { for (let i = 0; i < 200; i++) step(g, 0.5); S.alpha = 0; } else S.alpha = 0.9;
    }
    if (opts.pulse && g.by.has(opts.pulse) && !still()) S.pulse = { id: opts.pulse, t0: performance.now() };

    const focus = () => (S.drag && S.drag.node) || S.hover || S.pinned;
    const owners = (n) => [...g.near.get(n.id)].map((id) => g.by.get(id)).filter((x) => x.kind !== 'tool' && x.kind !== 'chat').map((x) => x.name);
    const describe = (n) => {
      if (!n) return L('Drag a dot to move it · drag the background to pan · Ctrl + scroll or the buttons to zoom · click a dot to keep it lit', '拖动圆点可移动 · 拖动背景可平移 · Ctrl + 滚轮或按钮可缩放 · 点击圆点可保持高亮');
      if (n.kind === 'orch') return L('Orchestrator agent: reads each chat and picks which specialists work on it.', '协调智能体：阅读每个会话，决定由哪些专员处理。');
      if (n.kind === 'written') return L(`${n.name}: written by the team · ${n.tools.length} tools: ${n.tools.join(', ')}`, `${n.name}：团队编写 · ${n.tools.length} 个工具：${n.tools.join('、')}`);
      if (n.kind === 'grown') return L(`${n.name}: grown from ${n.from.length} chats and approved by a manager · ${n.tools.length} tools: ${n.tools.join(', ')}`, `${n.name}：由 ${n.from.length} 个会话生成，经经理批准 · ${n.tools.length} 个工具：${n.tools.join('、')}`);
      if (n.kind === 'draft') return L(`${n.name}: drafted from ${n.from.length} chats · waiting for your approval`, `${n.name}：由 ${n.from.length} 个会话起草 · 待您批准`);
      if (n.kind === 'tool') return L(`Tool ${n.name}: used by ${owners(n).join(', ')}`, `工具 ${n.name}：使用者：${owners(n).join('、')}`);
      if (n.kind === 'bud') return L(`“${n.name}”: no specialist yet · ${n.count} of ${n.threshold} chats · the generalist answers these for now`, `“${n.name}”：暂无专员 · ${n.count}/${n.threshold} 个会话 · 目前由通用专员回答`);
      return n.counting ? L(`${n.name}: a chat the generalist answered because no specialist covered it · click to open`, `${n.name}：当时没有专员负责，由通用专员回答的会话 · 点击打开`)
        : L(`${n.name}: one of the chats this specialist grew from · click to open`, `${n.name}：生成这位专员的会话之一 · 点击打开`);
    };
    const say = () => { if (info) info.textContent = describe(focus()); };

    const draw = (now) => {
      const k = S.view.k, f = focus(), lit = f ? new Set([f.id, ...g.near.get(f.id)]) : null;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, hgt);
      ctx.translate(w / 2 + S.view.x, hgt / 2 + S.view.y); ctx.scale(k, k);
      g.links.forEach((l) => {
        const on = lit && (l.a === f || l.b === f), gold = l.kind === 'grown' || l.kind === 'draft';
        ctx.strokeStyle = lit ? (on ? 'rgba(216,180,106,.95)' : 'rgba(255,255,255,.04)') : gold ? 'rgba(216,180,106,.6)' : l.kind === 'team' ? 'rgba(255,255,255,.24)' : 'rgba(255,255,255,.11)';
        ctx.lineWidth = (on ? 1.7 : gold ? 1.3 : 1) / k;
        ctx.setLineDash(l.kind === 'draft' ? [5 / k, 4 / k] : l.kind === 'bud' ? [1.5 / k, 3.5 / k] : []);
        ctx.beginPath(); ctx.moveTo(l.a.x, l.a.y); ctx.lineTo(l.b.x, l.b.y); ctx.stroke();
      });
      ctx.setLineDash([]);
      if (S.pulse && g.by.has(S.pulse.id)) {
        const n = g.by.get(S.pulse.id), t = (now - S.pulse.t0) / 2800;
        for (let i = 0; i < 2; i++) {
          const phase = (t * 2.4 + i * 0.5) % 1;
          ctx.globalAlpha = Math.max(0, (1 - phase) * (1 - t) * 0.8); ctx.strokeStyle = GOLD; ctx.lineWidth = 1.6 / k;
          ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 4 + phase * 58, 0, 6.2832); ctx.stroke();
        }
      }
      g.nodes.forEach((n) => {
        const on = !lit || lit.has(n.id);
        ctx.globalAlpha = on ? 1 : 0.16;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 6.2832);
        if (n.kind === 'draft' || n.kind === 'bud') {
          ctx.fillStyle = BG; ctx.fill();
          ctx.setLineDash(n.kind === 'draft' ? [3, 2.5] : [1.2, 2.6]); ctx.lineWidth = 1.5; ctx.strokeStyle = n.kind === 'draft' ? GOLD : '#9a9082'; ctx.stroke(); ctx.setLineDash([]);
        } else {
          if (n.kind === 'grown') { ctx.shadowColor = GOLD; ctx.shadowBlur = 16; }
          ctx.fillStyle = FILL[n.kind]; ctx.fill(); ctx.shadowBlur = 0;
        }
        const small = n.kind === 'tool' || n.kind === 'chat';
        const show = n.kind === 'chat' ? n === f : !small || (lit && lit.has(n.id)) || (!lit && k >= 2.1);      // tool names: on hover, or when zoomed well in
        if (!show) return;
        const fs = (n.kind === 'orch' ? 14 : 12) / Math.sqrt(k);
        ctx.font = `${n.kind === 'orch' || n.kind === 'grown' ? 650 : 400} ${fs}px ${small ? MONO : SANS}`;
        ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 3 / Math.sqrt(k); ctx.strokeStyle = BG;
        ctx.strokeText(n.name, n.x, n.y + n.r + fs + 2);
        ctx.fillStyle = TEXT[n.kind]; ctx.fillText(n.name, n.x, n.y + n.r + fs + 2);
      });
      ctx.globalAlpha = 1;
    };

    const frame = (now) => {
      if (token !== S.token) return;
      const held = S.drag && S.drag.node;
      if (held) S.alpha = Math.max(S.alpha, 0.3);
      if (S.alpha > 0.02) { step(g, S.alpha); S.alpha *= 0.985; }
      if (S.pulse && now - S.pulse.t0 > 2800) S.pulse = null;
      draw(now);
      S.raf = S.alpha > 0.02 || held || S.pulse ? requestAnimationFrame(frame) : 0;
    };
    const kick = (a) => { if (a) S.alpha = Math.max(S.alpha, a); if (!S.raf) S.raf = requestAnimationFrame(frame); };
    const zoomAt = (factor, px, py) => {
      const k = Math.max(0.4, Math.min(3, S.view.k * factor)), ratio = k / S.view.k;
      S.view = { k, x: px - (px - S.view.x) * ratio, y: py - (py - S.view.y) * ratio };
      kick(0);
    };
    const local = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left - w / 2, y: e.clientY - r.top - hgt / 2 }; };
    const world = (e) => { const p = local(e); return { x: (p.x - S.view.x) / S.view.k, y: (p.y - S.view.y) / S.view.k }; };
    const pick = (p) => {
      let best = null, gap = Infinity;
      g.nodes.forEach((n) => { const d = Math.hypot(n.x - p.x, n.y - p.y) - n.r; if (d < 9 / S.view.k && d < gap) { gap = d; best = n; } });
      return best;
    };
    canvas.addEventListener('pointerdown', (e) => {
      const n = pick(world(e));
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* no capture: dragging still works inside the panel */ }
      S.hover = n;
      S.drag = { node: n, sx: e.clientX, sy: e.clientY, vx: S.view.x, vy: S.view.y, moved: false };
      canvas.style.cursor = 'grabbing'; say(); kick(0);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (S.drag) {
        const dx = e.clientX - S.drag.sx, dy = e.clientY - S.drag.sy;
        if (Math.hypot(dx, dy) > 4) S.drag.moved = true;
        if (S.drag.node) { if (S.drag.moved) { const p = world(e); S.drag.node.x = p.x; S.drag.node.y = p.y; kick(0.3); } }
        else { S.view.x = S.drag.vx + dx; S.view.y = S.drag.vy + dy; kick(0); }
        return;
      }
      const n = pick(world(e));
      if (n !== S.hover) { S.hover = n; canvas.style.cursor = n ? 'pointer' : 'grab'; say(); kick(0); }
    });
    const release = () => {
      const d = S.drag; S.drag = null; canvas.style.cursor = S.hover ? 'pointer' : 'grab';
      if (!d) return;
      if (!d.moved) {
        if (d.node && d.node.kind === 'chat' && opts.openChat) { opts.openChat(d.node.name); return; }
        S.pinned = d.node && d.node !== S.pinned ? d.node : null;
      }
      say(); kick(0);
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => { if (!S.drag && S.hover) { S.hover = null; say(); kick(0); } });
    canvas.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;      // plain scrolling still scrolls the page
      e.preventDefault();
      const p = local(e); zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, p.x, p.y);
    }, { passive: false });
    canvas.addEventListener('dblclick', () => { fit(); kick(0); });
    if (window.ResizeObserver) { S.watch = new ResizeObserver(() => { const before = w; size(); if (!before && w) fit(); kick(0); }); S.watch.observe(canvas); }
    S.api = { zoom: (factor) => zoomAt(factor, 0, 0), reset: () => { fit(); kick(0); } };
    say(); draw(performance.now()); kick(0);
  }

  window.TeamGraph = { mount, zoom: (factor) => S.api && S.api.zoom(factor), reset: () => S.api && S.api.reset() };
})();
