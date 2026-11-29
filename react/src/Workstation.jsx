/* 工作台 — the chat screen: chat list, chat, AI panel.
   One job leads: check the AI's draft and accept it. The list says which chat is next, the chat opens on the newest
   message, and the draft, its checks and the approve button are one object. */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Boxes, Check, ChevronDown, Copy, HeartCrack, Loader2, PackageCheck, RotateCcw, Search, Send, Tag, Truck, Users } from 'lucide-react';
import { Badge, Button, Card, Fold, FoldContent, FoldTrigger, ScrollArea, Tabs, TabsContent, TabsList, TabsTrigger, Tip, cn } from './components/ui/parts.jsx';
import { D, HELD_OUT, plural, fuReason, fuStatus, getJSON, level, plain, post, riskGuide, riskName, riskTone, signals } from './lib/data.js';
import { T, addReview, isDev, isEn, removeReview } from './lib/ui.js';
import { FollowCard } from './FollowTab.jsx';
import { EnglishOf } from './lib/english.jsx';
import { Folds, Live, REPLAY_MS, Replay, ReplyCheck, SentTo, Split, tagInk, tagsFor } from './Checked.jsx';

const IMAGE_CASES = new Set();   // chats with customer photos to preview (none in the public sample data)
const replayed = new Set();     // chats whose saved analysis has already played its replay since the page loaded
import { headline } from './lib/checked.js';

// what staff ticked and typed for each chat, kept while the page is open, so switching chats loses nothing
const WORK = new Map();
const last = (c) => String(c.messages.at(-1)?.['发送时间'] || c.lastTime || '');
const lastSaid = (c) => [...c.messages].reverse().find((m) => m['角色'] === '买家')?.message_text || c.messages.at(-1)?.message_text || '';
const B = (zh, en) => (isEn() && en ? en : zh);                 // a record that carries both languages
const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;

// progress updates recorded on this chat's follow-up: shown at the end of the chat as messages from the shop
const sentFor = (fu, id) => (fu?.items || []).filter((x) => x.case_id === id).flatMap((x) => [
  ...(x.customer_updates || []).map((u) => ({ agent: true, label: u.entered_by === 'automatic' ? T('自动同步进展', 'Automatic update') : T('进展同步', 'Progress update'), text: u.text, at: u.records_as_of })),
  ...(x.checkin ? [{ agent: true, label: T('回访', 'Check-in'), text: x.checkin.text, at: x.checkin.records_as_of }] : []),
  ...(x.checkin?.reply ? [{ agent: false, text: x.checkin.reply.text, at: x.checkin.records_as_of }] : []),
]);
// demo only: an approved cross-chat alert appears in the chats it went to (README, "Demo-only features"): the reminder
// for the other buyers, the thank-you for the customers who reported it, at the time staff approved it
const localTime = (iso) => { const d = new Date(iso), p = (n) => String(n).padStart(2, '0'); return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const noticesFor = (patterns) => patterns.filter((s) => s.decision?.status === 'approved' && s.messages).map((s) => (s.role === 'reporter'
  ? { agent: true, label: T('感谢反馈', 'Thank-you'), text: B(s.messages.thanks_zh, s.messages.thanks_en), at: localTime(s.decision.at) }
  : { agent: true, label: T('同一问题提醒', 'Heads-up'), text: B(s.messages.others_zh, s.messages.others_en), at: localTime(s.decision.at) }));

export default function Workstation({ cases, fu, id, onOpen, onNav, reloadFu }) {
  useEffect(() => { const t = setInterval(() => reloadFu?.(), 5000); return () => clearInterval(t); }, [reloadFu]);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('all');
  const [scene, setScene] = useState('');
  const scenes = useMemo(() => [...new Set(cases.filter((c) => !c.demo).map((c) => c.scene).filter(Boolean))], [cases]);
  const [ai, setAi] = useState({ state: 'idle' });
  const [extra, setExtra] = useState({ images: {}, patterns: [], flag: null });
  const [reply, setReply] = useState('');
  const [approved, setApproved] = useState(null);           // the chat whose draft was just approved, for 撤销
  const [pane, setPane] = useState('chat');                    // phones show one section at a time
  const rows = useRef({});
  const active = useMemo(() => cases.find((c) => c.id === id) || cases[0], [cases, id]);
  const onBoard = useMemo(() => new Set((fu.items || []).filter((x) => x.status !== 'resolved').map((x) => x.case_id)), [fu]);
  const risky = useMemo(() => new Set(cases.filter((c) => signals(c).length).map((c) => c.id)), [cases]);
  const can = (c) => !HELD_OUT.has(c.id);
  // 可分析 is a reviewer's word: staff get three filters
  const TABS = [['all', T('全部', 'All'), cases.length], ['risk', T('需留意', 'Attention'), risky.size], ['follow', T('跟进中', 'Following'), onBoard.size], ...(isDev() ? [['dev', T('可分析', 'Can analyse'), cases.filter(can).length]] : [])];
  const view = TABS.some((t) => t[0] === tab) ? tab : 'all';
  // a chat that just got a progress update comes first, newest update on top; then real chats, then sample chats
  const replied = useMemo(() => {
    const m = new Map();
    for (const x of fu?.items || []) {
      const u = (x.customer_updates || []).slice(-1)[0], k = x.checkin, r = k?.reply;
      const ev = [r && { at: r.at, tag: T('顾客回复', 'Customer replied'), text: r.text, time: k.records_as_of }, k && { at: k.sent_utc, tag: T('已发送回访', 'Check-in sent'), text: k.text, time: k.records_as_of }, u && { at: u.approved_utc, tag: T('已同步进展', 'Update added'), text: u.text, time: u.records_as_of }]
        .filter(Boolean).map((e) => ({ ...e, at: new Date(e.at || 0).getTime() })).sort((a, b) => b.at - a.at)[0];
      if (ev && ev.at >= (m.get(x.case_id)?.at || 0)) m.set(x.case_id, ev);
    }
    return m;
  }, [fu, isEn()]);
  const rank = (c) => (String(c.id).startsWith('DEMO-WAIT') ? 0 : c.demo ? 2 : 1);
  const shown = useMemo(() => cases.filter((c) => (view === 'all' || (view === 'risk' && risky.has(c.id)) || (view === 'follow' && onBoard.has(c.id)) || (view === 'dev' && can(c)))
    && (!scene || c.scene === scene)
    && (!q || [c.buyer, c.id, c.subscene, c.messages[0]?.message_text].join(' ').toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => ((replied.get(b.id)?.at || 0) - (replied.get(a.id)?.at || 0)) || (rank(a) - rank(b))), [cases, q, scene, view, risky, onBoard, replied]);

  const loadExtra = (cid, off = () => false) => Promise.all([IMAGE_CASES.has(cid) ? getJSON(`/api/case-images?case_id=${cid}`).catch(() => ({})) : {}, getJSON(`/api/patterns/case?case_id=${cid}`).catch(() => ({})), getJSON(`/api/recovery/case?case_id=${cid}`).catch(() => ({}))])
    .then(([im, pt, rc]) => { if (!off()) setExtra({ images: Object.fromEntries((im.images || []).map((i) => [i.message_id, i.url])), patterns: pt.signals || [], flag: rc.flag || null }); });
  useEffect(() => {
    if (!active) return;
    setAi({ state: 'loading' }); setReply(''); setApproved(null); setExtra({ images: {}, patterns: [], flag: null });
    let off = false; const cid = encodeURIComponent(active.id);
    if (!can(active)) setAi({ state: 'none' });
    // demo only: a saved analysis appears after a short replay of its steps (README, "Demo-only features")
    else getJSON(`/api/saved-analysis?case_id=${cid}&workflow=multi-agent-v2`).then((r) => {
      if (off) return;
      if (!r.available) { setAi({ state: 'none' }); return; }
      if (replayed.has(active.id)) { setAi({ state: 'ready', result: r.result }); return; }   // replay once per chat until the page reloads
      replayed.add(active.id);
      setAi({ state: 'replay', team: r.result.workflow?.specialists || [] });
      setTimeout(() => { if (!off) setAi({ state: 'ready', result: r.result }); }, REPLAY_MS);
    }).catch(() => { if (!off) setAi({ state: 'none' }); });
    loadExtra(active.id, () => off);
    rows.current[active.id]?.scrollIntoView({ block: 'nearest' });           // the open chat is always in view in the list
    return () => { off = true; };
  }, [active?.id]);

  // J / K: next / previous chat in the list as it is filtered now
  useEffect(() => {
    const onKey = (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase(); if (k !== 'j' && k !== 'k') return;
      const i = shown.findIndex((c) => c.id === active.id), n = shown[i + (k === 'j' ? 1 : -1)];
      if (n) { e.preventDefault(); onOpen(n.id); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [shown, active?.id]);

  // 分析案例: a saved result is free; a new one is one paid AI call, so it asks first
  async function run(fresh) {
    setPane('ai'); setAi((a) => ({ ...a, state: 'running', failed: false }));
    const r = await post('/api/analyse-case', { case_id: active.id, workflow: 'multi-agent-v2', reuse: fresh ? 'fresh' : 'prefer', log: 'practice', rag_enabled: false });
    const res = r && (r.result || r);
    if (res && res.analysis) { setAi({ state: 'ready', result: res }); toast.success(res.reuse?.reused ? T('已载入保存的分析（未产生费用）', 'Saved analysis loaded (no cost)') : T('分析完成', 'Analysis finished')); }
    else setAi((a) => ({ state: a.result ? 'ready' : 'none', result: a.result, failed: true }));
  }
  function analyse(fresh) {
    toast(fresh ? T('重新分析会调用一次付费的 AI', 'Analysing again makes one paid AI call') : T('没有保存的结果时，会调用一次付费的 AI', 'With no saved result, this makes one paid AI call'),
      { description: T('大约 30,000 个 token，会计入 AI 用量。', 'About 30,000 tokens, charged to the AI account.'), action: { label: T('开始', 'Start'), onClick: () => run(fresh) } });
  }
  async function approve(text) {
    setReply(text); setPane('chat');
    const r = ai.result; addReview(active.id, r?.analysis?.draft_reply, text);
    const ok = await post('/api/reply-memory/approve', { case_id: active.id, run_id: r?.run_id, cutoff_message_id: r?.cutoff_message_id || null, workflow: r?.workflow?.id || 'single', specialists: (r?.workflow?.specialists || []).map((s) => s.id), ai_draft: r?.analysis?.draft_reply, approved_reply: text, example_ids: (r?.learning?.examples || []).map((x) => x.memory_id) });
    if (ok) { setApproved(active.id); toast.success(T('草稿已填入回复框，尚未发送', 'Draft placed in the reply box, not sent'), { duration: 8000, action: { label: T('撤销', 'Undo'), onClick: () => undo(active.id, r?.run_id) } }); }
    // a promise in the approved reply is kept on this customer's follow-up card, so someone checks it was kept (fixed rules, no AI call)
    const promises = ok && typeof window.promiseHits === 'function' ? [...new Set((window.promiseHits(text) || []).map((s) => s.trim()).filter(Boolean))].slice(0, 5) : [];
    if (promises.length) {
      const kept = await fetch('/api/followups/promises', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ case_id: active.id, promises }) }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (kept?.added?.length) { reloadFu(); toast(T(`已把 ${kept.added.length} 条承诺记到跟进看板`, `${plural(kept.added.length, 'promise')} added to the follow-up board`), { description: kept.added.map((a) => `“${a.text}”${a.due_date ? T(` · ${a.due_date} 前`, ` · due ${a.due_date}`) : ''}`).join(' '), duration: 8000 }); }
    }
  }
  async function undo(cid, runId) {
    if (await post('/api/reply-memory/forget', { case_id: cid, run_id: runId }, T('已撤销批准', 'Approval undone'))) { removeReview(cid); setApproved(null); if (cid === active.id) setReply(''); }
  }
  const decide = async (sid, action) => {
    const s = extra.patterns.find((x) => x.id === sid), n = s?.others_in_data?.length ?? 0, m = s?.reports?.length ?? 0;
    if (await post('/api/patterns/decide', { id: sid, action }, action === 'approve' ? T(`已发送：提醒 ${n} 位顾客，感谢 ${m} 位顾客`, `Sent: a reminder to ${plural(n, 'customer')}, a thank-you to ${plural(m, 'customer')}`) : action === 'dismiss' ? T('已忽略', 'Dismissed') : T('已撤销', 'Undone'))) loadExtra(active.id);
  };
  const track = async (body, ok) => { if (await post('/api/followups/create', body, ok || T(`${body.case_id} 已加入跟进看板`, `${body.case_id} added to the follow-up board`))) reloadFu(); };
  const moveFu = async (fid, status, note) => { if (await post('/api/followups/update', { id: fid, status, ...(note ? { closing_note: note } : {}) }, T(`已移到${fuStatus(status)}`, `Moved to ${fuStatus(status)}`))) reloadFu(); };
  const saveFu = async (body, ok) => { if (await post('/api/followups/update', body, ok)) reloadFu(); };
  const hints = extra.patterns.filter((s) => !s.decision).length + (extra.flag ? 1 : 0);        // the bars above the chat, so the panel can agree with them

  return (
    <>
      <a href="#chat" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-20 focus:z-50 focus:rounded-md focus:bg-night focus:px-4 focus:py-2 focus:text-white">{T('跳到对话', 'Skip to the chat')}</a>
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[230px_minmax(0,1fr)_320px] lg:grid-cols-[250px_minmax(0,1fr)_360px] xl:grid-cols-[285px_minmax(0,1fr)_430px]">
        <aside className={cn('min-h-0 flex-col border-r border-line bg-card', pane === 'inbox' ? 'flex' : 'hidden md:flex')}>
          <div className="flex items-baseline justify-between px-4 pt-5 pb-3"><h1 className="font-display text-2xl">{T('会话', 'Conversations')}</h1><Tip label={T('快捷键：J / K 切换下一个 / 上一个', 'Keys: J / K for the next / previous chat')}><span className="text-sm tabular-nums text-faint">{shown.length}</span></Tip></div>
          <div role="group" aria-label={T('筛选会话', 'Filter conversations')} className="mx-4 mb-3 flex flex-wrap gap-1 rounded-lg bg-soft p-1">
            {TABS.map(([k, t, n]) => (
              <button key={k} aria-pressed={view === k} onClick={() => setTab(k)} className={cn('tap flex-1 whitespace-nowrap rounded-md px-1 py-1.5 text-sm text-mute transition-colors', view === k && 'bg-card font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,.08)]')}>
                {t} <span className="tabular-nums">{n}</span>
              </button>
            ))}
          </div>
          <label className="relative mx-4 mb-3 block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('搜索姓名、案例', 'Search name, case')} aria-label={T('搜索姓名、案例', 'Search name, case')} className="h-10 w-full rounded-md border border-[#8f8778] bg-card pl-9 pr-3 text-sm placeholder:text-faint" />
          </label>
          <select value={scene} onChange={(e) => setScene(e.target.value)} aria-label={T('服务类别', 'Service category')} className="mx-4 mb-3 h-10 rounded-md border border-[#8f8778] bg-card px-2.5 text-sm">
            <option value="">{T('全部类别', 'All categories')}</option>
            {scenes.map((x) => <option key={x} value={x}>{D(x)} ({cases.filter((c) => c.scene === x).length})</option>)}
          </select>
          <ScrollArea className="min-h-0 flex-1">
            <ul className="px-2 pb-4">
              {shown.map((c) => {
                const sig = signals(c), on = c.id === active.id;
                return (
                  <li key={c.id} ref={(el) => { rows.current[c.id] = el; }}>
                    <button onClick={() => { onOpen(c.id); setPane('chat'); }} aria-current={on || undefined}
                      className={cn('flex w-full gap-3 rounded-md px-3 py-2.5 text-left transition-colors hover:bg-[#faf8f4]', on && 'bg-[#f3eee5] shadow-[inset_3px_0_0_#b08d57]')}>
                      <Avatar who={c.buyer} className="mt-0.5 h-[34px] w-[34px] text-base" />
                      <span className="block min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2"><b className="truncate text-base font-semibold">{c.buyer}</b><time className="flex-none text-xs tabular-nums text-faint">{String(replied.get(c.id)?.time || last(c)).slice(5, 16)}</time></span>
                      <span className="mt-0.5 block truncate text-sm text-mute">{replied.has(c.id) ? <><span className="font-semibold text-ok">{replied.get(c.id).tag} · </span>{replied.get(c.id).text}</> : lastSaid(c)}</span>
                      <span className="mt-1.5 flex items-center gap-1.5 text-xs text-faint">
                        {sig.slice(0, 2).map((s) => <Badge key={s.kind} tone={riskTone(s.kind)} className="px-2 py-0 text-xs">{riskName(s.kind)}</Badge>)}
                        {onBoard.has(c.id) && <Badge tone="gold" className="px-2 py-0 text-xs">{T('跟进中', 'Following')}</Badge>}
                        <span className="ml-auto truncate">{c.demo ? T('示例', 'Sample') : D(c.subscene)}{isDev() ? ` · ${c.id}` : ''}</span>
                      </span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {shown.length === 0 && <li className="px-3 py-8 text-center text-sm text-faint">{T('没有符合条件的会话。换一个筛选或清空搜索。', 'No conversations match. Try another filter or clear the search.')}</li>}
            </ul>
          </ScrollArea>
        </aside>
        <main id="chat" tabIndex={-1} className={cn('min-h-0 min-w-0 flex-col outline-none', pane === 'chat' ? 'flex' : 'hidden md:flex')}>
          <Chat c={active} toBoard={() => onNav('follow')} follow={(fu?.items || []).find((x) => x.case_id === active.id && x.status !== 'resolved')} sent={[...sentFor(fu, active.id), ...noticesFor(extra.patterns)]} openCase={onOpen} extra={extra} ai={ai} can={can(active)} reply={reply} setReply={setReply} onAnalyse={analyse} onAi={() => setPane('ai')} decide={decide} tracked={onBoard.has(active.id)}
            track={() => track({ case_id: active.id, reason: B(extra.flag.reason_zh, extra.flag.reason_en), next_action: B(extra.flag.next_zh, extra.flag.next_en), evidence_ids: [extra.flag.last_message_id] })} />
        </main>
        <aside className={cn('min-h-0 flex-col border-l border-line bg-card', pane === 'ai' ? 'flex' : 'hidden md:flex')}>
          <Assist key={active.id} c={active} ai={ai} can={can(active)} hints={hints} cases={cases} fu={fu} onOpen={onOpen} onNav={onNav} onApprove={approve} approved={approved === active.id} onUndo={() => undo(active.id, ai.result?.run_id)} moveFu={moveFu} saveFu={saveFu}
            track={(reason) => track({ case_id: active.id, reason, owner: '' })} />
        </aside>
      </div>
      <nav className="grid h-14 flex-none grid-cols-3 border-t border-edge bg-card md:hidden" aria-label={T('分区', 'Sections')}>
        {[['inbox', T('会话', 'Chats')], ['chat', T('对话', 'Chat')], ['ai', T('决策辅助', 'Assist')]].map(([k, t]) => (
          <button key={k} onClick={() => setPane(k)} aria-pressed={pane === k} className={cn('border-t-[3px] border-transparent text-sm font-semibold text-mute', pane === k && 'border-gold text-ink')}>{t}</button>
        ))}
      </nav>
    </>
  );
}

const FACT_ICON = { stock: Boxes, parcel: Truck, packed: PackageCheck, batch: Tag };

// one line under the chat header; says 收起 once it is open
function Banner({ icon: Icon, title, line, children }) {
  const [open, setOpen] = useState(false);
  return (
    <Fold open={open} onOpenChange={setOpen} className="border-b border-[#ecd9ae] bg-[#fffaf0]">
      <div className="flex items-start gap-3 px-6 py-2.5">
        <Icon className="mt-1 h-4 w-4 flex-none text-goldink" />
        <p className={cn('min-w-0 flex-1 text-sm leading-6', !open && 'line-clamp-2')}><b className="font-semibold">{title}</b><span className="text-mute"> · {line}</span></p>
        <FoldTrigger asChild><Button size="sm" className="flex-none">{open ? T('收起', 'Close') : T('查看', 'View')}<ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} /></Button></FoldTrigger>
      </div>
      <FoldContent><div className="px-6 pb-4 pl-13 text-sm leading-6">{children}</div></FoldContent>
    </Fold>
  );
}

function Chat({ c, follow, toBoard, sent = [], openCase, extra, ai, can, reply, setReply, onAnalyse, onAi, decide, track, tracked }) {
  const end = useRef(null), box = useRef(null);
  // this chat's open follow-up: time until the customer is due an update, or that the customer has not recovered
  const [tick, setTick] = useState(() => Date.now());
  const readAt = useMemo(() => Date.now(), [follow]);
  useEffect(() => { if (!follow?.clock) return undefined; const t = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(t); }, [!!follow?.clock]);
  // once the wait reaches zero it stays there until the update is recorded, so the strip does not flip at each refresh
  const zeroAt = useRef(null), zeroKey = follow ? `${follow.id}:${follow.clock?.updates_recorded ?? 0}` : '';
  // each refresh restates the time left a fraction of a second differently; the end time is kept unless it really moved
  const endAt = useRef({ key: '', at: 0 });
  if (follow?.clock) { const at = readAt + follow.clock.minutes_left * 60000; if (endAt.current.key !== zeroKey || Math.abs(at - endAt.current.at) > 2500) endAt.current = { key: zeroKey, at }; }
  const rawLeft = follow?.clock ? Math.max(0, (endAt.current.at - tick) / 1000) : null;
  if (rawLeft != null && rawLeft < 1) zeroAt.current = zeroKey; else if (rawLeft != null && rawLeft >= 15) zeroAt.current = null;
  const waitLeft = rawLeft == null ? null : rawLeft < 1 || (zeroAt.current === zeroKey && rawLeft < 15) ? 0 : rawLeft;
  const upset = follow && ((follow.recovery_hold && !follow.recovery_hold.released_utc) || follow.recovery_flag);
  // calm, but holding the shop to a promise: shown as waiting, not as an unhappy customer (same rule as the board)
  const promised = upset && !(follow.recovery_hold && !follow.recovery_hold.released_utc) && follow.recovery_flag?.ended === 'waiting';
  const mmss = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);
  const o = c.orders?.[0], team = ai.result?.workflow?.specialists || [], has = !!ai.result, hl = has ? headline(team) : { shown: [], more: 0 }, fx = hl.shown, busy = ai.state === 'running';
  const tags = useMemo(() => tagsFor(ai.result?.workflow, c.messages), [ai.result?.run_id, c.id, isEn()]);
  const cut = ai.result?.cutoff_message_id, cutIdx = cut ? c.messages.findIndex((m) => m.message_id === cut) : -1;
  const [showFacts, setShowFacts] = useState(() => typeof window === 'undefined' || window.innerWidth >= 768);
  // open on the newest message, and stay there while the photo and the records strip arrive
  const toEnd = () => end.current?.scrollIntoView({ block: 'end' });
  useEffect(() => { toEnd(); const t = setTimeout(toEnd, 80); return () => clearTimeout(t); }, [c.id, fx.length, sent.length, Object.keys(extra.images).length]);
  useEffect(() => { if (reply) { box.current?.focus(); end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); } }, [reply]);
  return (
    <>
      <div className="flex items-center justify-between gap-4 border-b border-line bg-card px-6 py-3">
        <div className="min-w-0">
          <h2 className="flex items-baseline gap-3 whitespace-nowrap text-xl font-semibold">{c.buyer}<span className="truncate text-sm font-normal text-faint">{c.demo ? T('示例', 'Sample') : D(c.subscene)}</span></h2>
          <p className="mt-0.5 truncate text-sm text-faint">{isDev() ? `${c.id} · ` : ''}{T(`${c.messages.length} 条消息`, `${c.messages.length} messages`)}{o ? ` · ${o['商品名称']} · ¥${o['实付金额(元)']} · ${o['订单状态']}` : ''}</p>
        </div>
        <div className="flex flex-none items-center gap-2">
          {can && <Button variant={has ? 'outline' : 'primary'} disabled={busy} onClick={() => onAnalyse(has)}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : has ? <RotateCcw className="h-4 w-4" /> : null}{busy ? T('分析中…', 'Analysing…') : has ? T('重新分析', 'Analyse again') : T('分析案例', 'Analyse')}</Button>}
        </div>
      </div>
      {fx.length > 0 && (
        <div className="border-b border-line bg-card px-6 py-2.5">
          <button onClick={() => setShowFacts(!showFacts)} aria-expanded={showFacts} className="flex w-full items-center justify-between text-left text-sm text-faint md:pointer-events-none">
            <span>{isDev() ? T('业务系统查询结果 · 模拟记录', 'From the business systems · demo records') : T('已为您查到', 'Checked for you')}{!showFacts && ` · ${T(`${fx.length} 项`, `${fx.length} items`)}`}{hl.more > 0 && ` · ${T(`另有 ${hl.more} 项在“已核查的记录”里`, `${hl.more} more under “Records checked”`)}`}</span>
            <ChevronDown className={cn('h-4 w-4 transition-transform md:hidden', showFacts && 'rotate-180')} />
          </button>
          {showFacts && (
            <dl className="mt-2 grid grid-cols-2 gap-y-3 lg:grid-cols-4">
              {fx.map((t, i) => { const Icon = FACT_ICON[t.key] || Tag; return <div key={t.key} className={cn('min-w-0 pr-5', i % 2 === 1 && 'border-l border-line pl-5', i % 2 === 0 && i > 0 && 'lg:border-l lg:border-line lg:pl-5')} title={t.note || undefined}><dt className="flex items-center gap-1.5 text-sm text-faint"><Icon className="h-4 w-4 text-gold" />{t.label}</dt><dd className={cn('m-0 mt-0.5 text-sm font-semibold leading-6', t.warn && 'text-goldink')}>{t.value}</dd></div>; })}
            </dl>
          )}
        </div>
      )}
      {extra.patterns.slice(0, 1).map((s) => (
        <Banner key={s.id} icon={AlertTriangle} title={T('同一问题，多位顾客', 'One problem, several customers')} line={`${B(s.name_zh, s.name_en)} · ${T(`${s.reports?.length ?? 0} 位顾客反映`, plural(s.reports?.length ?? 0, 'customer'))} · ${s.product}`}>
          <p className="text-mute">{B(s.check_zh, s.check_en)}</p>
          {s.messages?.others_zh && <><p className="mt-3 text-faint">{T(`给其他 ${s.others_in_data?.length ?? ''} 位买过这件商品的顾客的提醒：`, `Reminder for the ${plural(s.others_in_data?.length ?? 0, 'other customer')} who bought this product:`)}</p><p className="mt-1 border-l border-gold pl-3">{B(s.messages.others_zh, s.messages.others_en)}</p></>}
          {isDev() && <p className="mt-2 text-xs text-faint">{s.id} · {T('规则提示，未调用 AI', 'rule-based, no AI call')}</p>}
          {s.decision?.status !== 'dismissed' && <SentTo s={s} onOpen={openCase} />}
          {s.decision ? <p className="mt-3 flex items-center gap-2"><Badge tone={s.decision.status === 'approved' ? 'low' : 'plain'}>{s.decision.status === 'approved' ? T('已发送', 'Sent') : T('已忽略', 'Dismissed')}</Badge><Button size="sm" variant="ghost" onClick={() => decide(s.id, 'reopen')}>{T('撤销', 'Undo')}</Button></p>
            : <div className="mt-3 flex flex-wrap items-center gap-2"><Button variant="primary" size="sm" onClick={() => decide(s.id, 'approve')}><Check className="h-4 w-4" />{T('批准这条提醒', 'Approve this reminder')}</Button><Button size="sm" onClick={() => decide(s.id, 'dismiss')}>{T('忽略', 'Dismiss')}</Button></div>}
        </Banner>
      ))}
      {extra.flag && (
        <Banner icon={HeartCrack} title={extra.flag.closed_on_paper ? (extra.flag.ended === 'waiting' ? T('工单已完结，顾客仍在等待承诺兑现', 'Ticket closed, customer still waiting on a promise') : T('工单已完结，顾客尚未恢复', 'Ticket closed, customer not recovered')) : B(extra.flag.name_zh, extra.flag.name_en)} line={T(`最后一句：“${extra.flag.last_words}”`, `Last words: “${extra.flag.last_words}”`)}>
          <p className="text-mute">{B(extra.flag.reason_zh, extra.flag.reason_en)}</p><p className="mt-1">{B(extra.flag.next_zh, extra.flag.next_en)}</p>
          <div className="mt-3">{tracked ? <Badge tone="gold">{T('已在跟进看板上', 'On the follow-up board')}</Badge> : <Button variant="primary" size="sm" onClick={track}>{T('加入跟进看板', 'Add to follow-up board')}</Button>}</div>
        </Banner>
      )}
      {follow && (upset || waitLeft != null) && (
        <p role="status" className={cn('flex flex-wrap items-center gap-x-3 border-b border-line px-6 py-2 text-sm', promised ? 'bg-[#fff1d6] text-goldink' : upset ? 'bg-badbg text-bad' : 'bg-[#faf8f4] text-mute')}>
          {promised
            ? <><b className="font-semibold">{T('等待承诺兑现', 'Waiting on a promise')}</b><span>{follow.checkin && !follow.checkin.reply ? <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" />{T('已发送回访，等待顾客回复', 'Check-in sent, waiting for the customer’s reply')}</span> : T('客服不能结案：承诺兑现、顾客确认后由系统结案', 'Staff cannot close this: the system closes it once the promise is kept and the customer confirms')}</span></>
          : upset
            ? <><b className="font-semibold">{T('顾客尚未恢复', 'The customer has not recovered')}</b><span>{follow.checkin && !follow.checkin.reply ? <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" />{T('已发送回访，等待顾客回复', 'Check-in sent, waiting for the customer’s reply')}</span> : T('客服不能结案：顾客回复满意后由系统结案', 'Staff cannot close this: the system closes it when the customer replies satisfied')}</span></>
            : follow.pending_update ? <><b className="font-semibold text-goldink">{T('给顾客的进展草稿待批准', 'An update for the customer is waiting for approval')}</b><button type="button" onClick={toBoard} className="tap rounded-md font-semibold text-ink underline underline-offset-2 hover:text-goldink">{T('去跟进看板批准', 'Approve it on the follow-up board')}</button></>
              : waitLeft <= 0 ? <><b className="font-semibold text-goldink">{T('该向顾客同步进展了', 'The customer is due an update')}</b><button type="button" onClick={toBoard} className="tap rounded-md font-semibold text-ink underline underline-offset-2 hover:text-goldink">{T('去跟进看板处理', 'Handle it on the follow-up board')}</button></>
                : <><span>{T('距下次向顾客同步进展', 'Next update to the customer in')}</span><b className="font-semibold tabular-nums text-ink">{mmss(waitLeft)}</b><span className="text-faint">{T('顾客看不到这个时间', 'the customer never sees this timer')}</span></>}
        </p>
      )}
      <ScrollArea className="min-h-0 flex-1">
        <div className="px-6 py-5">
          {c.messages.map((m, i) => {
            const agent = m['角色'] !== '买家', img = extra.images[m.message_id], at = String(m['发送时间'] || ''), day = at.slice(0, 10), newDay = day !== String(c.messages[i - 1]?.['发送时间'] || '').slice(0, 10);
            return (
              <Fragment key={m.message_id || i}>
                {newDay && day && <p className="mb-4 mt-1 text-center text-sm tabular-nums text-faint">{day}</p>}
                <div id={`m-${m.message_id}`} className={cn('relative mb-4 max-w-[86%]', agent ? 'ml-auto pr-12' : 'pl-12')}>
                  <Avatar who={agent ? T('客', 'A') : c.buyer} agent={agent} className={cn('absolute top-7 h-8 w-8 text-sm', agent ? 'right-0' : 'left-0')} />
                  <p className={cn('mb-1 text-sm text-faint', agent && 'text-right')}><span className="mr-2 text-mute">{agent ? T('客服', 'Agent') : c.buyer}</span><time className="tabular-nums">{isDev() ? at.slice(11) : at.slice(11, 16)}</time>{isDev() && m.message_id ? ` · ${m.message_id}` : ''}{(tags[m.message_id] || []).map((g) => <span key={g.name} title={T('AI 经理把这条消息交给了这位 AI 专员', 'The AI manager gave this message to this AI specialist')} className={cn('ml-2 font-semibold', tagInk(g.i))}>→ {g.name}</span>)}</p>
                  <div className={cn('w-fit rounded-lg border px-4 py-2.5 text-base leading-7', agent ? 'ml-auto rounded-tr-none border-[#ddd5c7] bg-[#ece7dd]' : 'rounded-tl-none border-line bg-card')}>
                    {m.message_text}
                    {img && <img src={img} onLoad={toEnd} alt={T('顾客发来的照片', 'Photo from the customer')} className="mt-3 max-h-64 rounded-md outline outline-1 -outline-offset-1 outline-black/10" />}
                  </div>
                </div>
                {i === cutIdx && i < c.messages.length - 1 && <p className="mb-4 flex items-center gap-3 text-sm text-faint"><span className="h-px flex-1 bg-edge" />{isDev() ? T('AI 分析到此为止 · 以下消息在记录中发生于其后', 'AI analysed up to here · messages below came later in the record') : T('AI 读到这里', 'The AI read up to here')}<span className="h-px flex-1 bg-edge" /></p>}
              </Fragment>
            );
          })}
          {sent.map((u, i) => (
            <div key={`sent${i}`} className={cn('relative mb-4 max-w-[86%]', u.agent ? 'ml-auto pr-12' : 'pl-12')}>
              <Avatar who={u.agent ? T('客', 'A') : c.buyer} agent={u.agent} className={cn('absolute top-7 h-8 w-8 text-sm', u.agent ? 'right-0' : 'left-0')} />
              <p className={cn('mb-1 text-sm text-faint', u.agent && 'text-right')}>{u.label && <span className="mr-2 font-semibold text-ok">{u.label}</span>}<span className="mr-2 text-mute">{u.agent ? T('客服', 'Agent') : c.buyer}</span><time className="tabular-nums">{String(u.at || '').slice(11, 16)}</time></p>
              <div className={cn('w-fit rounded-lg border px-4 py-2.5 text-base leading-7', u.agent ? 'ml-auto rounded-tr-none border-[#ddd5c7] bg-[#ece7dd]' : 'rounded-tl-none border-line bg-card')}>{u.text}</div>
            </div>
          ))}
          <div ref={end} />
        </div>
      </ScrollArea>
      <div className="border-t border-line bg-card px-6 py-3">
        <div className="flex items-end gap-3 rounded-lg border border-[#8f8778] bg-card p-2 transition-shadow has-[textarea:focus]:border-ink has-[textarea:focus]:shadow-[0_0_0_1px_#161616]">
          <textarea ref={box} rows={reply ? 4 : 1} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={T('输入回复，或批准 AI 草稿', 'Type a reply, or approve the AI draft')} aria-label={T('回复', 'Reply')} className="in-frame min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-base leading-7 placeholder:text-faint" />
          <Tip label={T('仅为预览 · 不会发送给客户', 'Preview only · nothing is sent to the customer')}><Button size="icon" className="rounded-full" disabled={!reply.trim()} onClick={() => toast(T('仅为预览 · 不会发送给客户', 'Preview only · nothing is sent to the customer'))} aria-label={T('发送（仅预览）', 'Send (preview only)')}><Send className="h-4 w-4" /></Button></Tip>
        </div>
      </div>
    </>
  );
}

/** The round initial beside a name: the customer's first character, or 客 for the agent. */
function Avatar({ who, agent, className }) {
  return <span aria-hidden="true" className={cn('grid flex-none place-items-center rounded-full font-bold', agent ? 'bg-ink text-gold' : 'bg-[linear-gradient(135deg,#f1ebe1,#e3d6c1)] text-[#5c4a2c]', className)}>{Array.from(String(who || '?'))[0]}</span>;
}

function Assist({ c, ai, can, hints, cases, fu, onOpen, onNav, onApprove, approved, onUndo, track, moveFu, saveFu }) {
  const r = ai.result, a = r?.analysis, team = r?.workflow?.specialists || [], sig = signals(c), has = !!a;
  const key = `${c.id}|${r?.run_id || ''}`, kept = WORK.get(key);
  const [draft, setDraftRaw] = useState(kept?.draft ?? a?.draft_reply ?? '');
  const [ticks, setTicksRaw] = useState(kept?.ticks ?? []);
  const keep = (patch) => WORK.set(key, { draft, ticks, ...WORK.get(key), ...patch });
  const setDraft = (v) => { setDraftRaw(v); keep({ draft: v }); };
  const toggle = (i) => { const v = ticks.includes(i) ? ticks.filter((x) => x !== i) : [...ticks, i]; setTicksRaw(v); keep({ ticks: v }); };
  useEffect(() => { const k = WORK.get(key); setDraftRaw(k?.draft ?? a?.draft_reply ?? ''); setTicksRaw(k?.ticks ?? []); }, [key]);
  const checks = team.flatMap((s) => s.checks_needed || []).map(plain), left = checks.length - ticks.filter((i) => i < checks.length).length;
  const mine = (fu.items || []).filter((x) => x.case_id === c.id), openItem = mine.find((x) => x.status !== 'resolved');
  const others = cases.filter((x) => x.buyer === c.buyer && x.id !== c.id);
  const warn = sig.length + hints;
  const said = useMemo(() => { try { return window.profileFacts ? window.profileFacts(c).facts : []; } catch (_) { return []; } }, [c.id]);
  return (
    <>
      <div className="px-6 pt-5 pb-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl">{T('决策辅助', 'Decision support')}</h2>
          {team.length > 0 && (
            <Fold>
              <FoldTrigger className="group tap flex items-center gap-1 rounded-md text-sm text-mute hover:text-ink"><Users className="h-4 w-4" />{T('由 ', 'Analysed by ')}<b className="font-semibold text-ink">{T(`${team.length} 位 AI 专员`, `${team.length} AI specialist${team.length > 1 ? 's' : ''}`)}</b>{T('分析', '')}<ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" /></FoldTrigger>
              <FoldContent className="basis-full"><ul className="mt-2 rounded-md bg-[#faf8f4] p-3 text-sm">{team.map((s) => <li key={s.id}><b className="font-semibold">{B(s.name_zh, s.name)}</b><span className="text-mute"> · {s.issue_type}</span>{isDev() && <span className="block text-xs text-faint">{(s.tools_called || []).map((t) => t.tool).join(' · ')}</span>}</li>)}</ul></FoldContent>
            </Fold>
          )}
        </div>
        {/* one line: how urgent, what was flagged, what it is about */}
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {has && <Badge tone={a.service_priority.level}>{T('优先级', 'Priority')} {level(a.service_priority.level)}</Badge>}
          {sig.map((s) => <Badge key={s.kind} tone={riskTone(s.kind)}>{riskName(s.kind)}</Badge>)}
          {has ? <span className="text-mute">{a.intent.label}</span>
            : <span className="text-faint">{ai.state === 'loading' ? T('读取中…', 'Loading…') : ai.state === 'running' || ai.state === 'replay' ? T('AI 分析中…', 'Analysing…') : warn ? T('尚未进行 AI 分析', 'Not analysed yet') : T('暂无预警 · 尚未进行 AI 分析', 'No warnings · not analysed yet')}</span>}
        </p>
      </div>
      <Tabs defaultValue={has || ai.state === 'running' || ai.state === 'replay' ? 'ai' : 'customer'} key={has ? 'y' : ai.state === 'running' ? 'r' : ai.state === 'replay' ? 'p' : ai.state === 'loading' ? 'l' : 'n'} className="flex min-h-0 flex-1 flex-col">
        <TabsList className="gap-5 overflow-x-auto">
          <TabsTrigger value="ai" className="whitespace-nowrap">{T('AI 助手', 'AI assistant')}</TabsTrigger>
          <TabsTrigger value="customer" className="whitespace-nowrap">{T('客户与风险', 'Customer & risk')}{warn > 0 && <span aria-label={T(`${warn} 条提示`, `${warn} alerts`)} className="ml-1.5 inline-grid h-5 min-w-5 place-items-center rounded-full bg-bad px-1 text-xs font-semibold tabular-nums text-white">{warn}</span>}</TabsTrigger>
          <TabsTrigger value="follow" className="whitespace-nowrap">{T('跟进', 'Follow-up')}{openItem && <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-bad"><span className="sr-only">{T('有未完成的跟进', 'open follow-up')}</span></span>}</TabsTrigger>
          <TabsTrigger value="records" className="whitespace-nowrap">{T('记录', 'Records')} <span className="tabular-nums">{c.tickets?.length || 0}</span></TabsTrigger>
        </TabsList>
        <ScrollArea className="min-h-0 flex-1">
          <TabsContent value="ai" className="space-y-4 p-6">
            {ai.state === 'loading' && [72, 160].map((h) => <div key={h} className="animate-pulse rounded-lg bg-soft" style={{ height: h }} />)}
            {ai.state === 'running' && <Live caseId={c.id} />}
            {ai.state === 'replay' && <Replay team={ai.team} />}
            {ai.failed && <p role="alert" className="rounded-lg bg-warnbg p-4 leading-7 text-warn">{T('这次分析没有完成，没有产生费用。请稍后再试，或联系管理员检查 AI 服务。', 'The analysis did not finish and nothing was charged. Try again later, or ask an admin to check the AI service.')}</p>}
            {ai.state === 'none' && !ai.failed && <p className="rounded-lg bg-[#faf8f4] p-4 leading-7 text-mute">{can ? T('这个对话还没有 AI 分析。点对话上方的“分析案例”开始。', 'This chat has no AI analysis yet. Use “Analyse” above the chat to start.') : T('这个对话留作评测，不在这里做 AI 分析。顾客的订单和风险提示在“客户与风险”里。', 'This chat is kept for evaluation and is not analysed here. The order and any warnings are under “Customer & risk”.')}</p>}
            {has && <>
              {/* the checks below say the same thing point by point, so the summary shows only when there are none, or to reviewers */}
              {(checks.length === 0 || isDev()) && <p className="text-base font-semibold leading-7">{plain(a.outstanding_issue)}</p>}
              <Split w={r.workflow} category={c.demo ? '' : D(c.subscene || c.scene)} />
              {/* the draft, what to check, and the approval are one object */}
              <section className="rounded-lg border border-ink bg-card has-[textarea:focus]:shadow-[0_0_0_1px_#161616]">
                <label htmlFor="draft" className="block px-4 pt-3 text-sm text-faint">{T('回复草稿，可以直接修改', 'Reply draft, edit it freely')}</label>
                <textarea id="draft" rows={7} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); onApprove(draft); } }}
                  className="in-frame block w-full resize-y bg-transparent px-4 py-2 text-base leading-7" />
                <EnglishOf text={draft} className="px-4 pb-2" />
                {checks.length > 0 && (
                  <fieldset className="border-t border-line px-4 pb-2 pt-3">
                    <legend className="sr-only">{T('批准前请核对', 'Check before approving')}</legend>
                    <p className="mb-1 flex items-center justify-between text-sm font-semibold" aria-hidden="true">{T('批准前请核对', 'Check before approving')}<span className={cn('font-normal tabular-nums', left ? 'text-goldink' : 'text-ok')}>{T(`已核对 ${checks.length - left}/${checks.length}`, `${checks.length - left} of ${checks.length} checked`)}</span></p>
                    <ul className="-mx-2">{checks.map((t, i) => <Check1 key={i} text={t} on={ticks.includes(i)} onToggle={() => toggle(i)} />)}</ul>
                  </fieldset>
                )}
                <ReplyCheck text={draft} chat={c} />
              </section>
              <Folds result={r} chat={c} draft={draft} setDraft={setDraft} />
              {isDev() && (
                <section className="rounded-lg bg-[#faf8f4] p-4 text-sm">
                  <h3 className="mb-3 font-semibold">{T('审核详情', 'Reviewer details')}</h3>
                  <dl className="grid grid-cols-[104px_1fr] gap-y-2">
                    {[[T('模型', 'Model'), r.model], [T('运行编号', 'Run'), r.run_id], [T('用量', 'Usage'), r.usage ? T(`输入 ${r.usage.input_tokens} · 输出 ${r.usage.output_tokens} · 共 ${r.usage.total_tokens} token`, `${r.usage.input_tokens} in · ${r.usage.output_tokens} out · ${r.usage.total_tokens} tokens`) : '—'], [T('耗时', 'Time'), `${r.elapsed_seconds ?? '—'} s`], [T('结果', 'Result'), r.reuse?.reused ? T('已保存的结果（本次 0 token）', 'saved result (0 new tokens)') : T('新的分析', 'new analysis')], [T('工作流', 'Workflow'), `${r.workflow?.id} · ${T(`${r.workflow?.calls} 次调用`, `${r.workflow?.calls} calls`)}`], [T('分析截至', 'Cut-off'), r.cutoff_time]].map(([k, v]) => <Row key={k} k={k} v={String(v ?? '—')} />)}
                  </dl>
                  {(r.data_limitations || []).length > 0 && <Fold><FoldTrigger className="group mt-3 flex items-center gap-1 font-semibold hover:text-goldink">{T('数据限制', 'Data limitations')}<ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" /></FoldTrigger><FoldContent><ul className="mt-2 list-disc space-y-1 pl-5 text-mute">{r.data_limitations.map((x, i) => <li key={i}>{x}</li>)}</ul></FoldContent></Fold>}
                </section>
              )}
              <div className="sticky bottom-0 z-10 -mx-6 -mb-6 border-t border-line bg-card px-6 pb-4 pt-3">
                <div className="flex flex-wrap gap-2">
                  <Button variant={left ? 'outline' : 'primary'} className={cn(left && 'border-ink')} onClick={() => onApprove(draft)}><Check className="h-4 w-4" />{left ? T(`批准（还有 ${left} 项未核对）`, `Approve (${left} not checked)`) : T('批准草稿', 'Approve draft')}</Button>
                  <Button onClick={() => navigator.clipboard?.writeText(draft).then(() => toast(T('已复制回复', 'Reply copied')), () => toast.error(T('复制失败', 'Copy failed')))}><Copy className="h-4 w-4" />{T('复制', 'Copy')}</Button>
                  {draft !== a.draft_reply && <Button variant="ghost" onClick={() => setDraft(a.draft_reply)}><RotateCcw className="h-4 w-4" />{T('恢复原稿', 'Reset')}</Button>}
                </div>
                {approved
                  ? <p role="status" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ok"><span className="flex items-center gap-1.5"><Check className="h-4 w-4" />{T('已批准，草稿在回复框里，尚未发送。', 'Approved. The draft is in the reply box and has not been sent.')}</span><button onClick={onUndo} className="tap font-semibold text-ink underline underline-offset-4 hover:text-goldink">{T('撤销', 'Undo')}</button></p>
                  : <p className="mt-2 text-sm leading-6 text-faint">{T('批准后，草稿会填入回复框，不会发送给顾客。', 'Approving places the draft in the reply box. Nothing is sent to the customer.')}</p>}
              </div>
            </>}
          </TabsContent>
          <TabsContent value="customer" className="space-y-6 p-6">
            <section>
              <h3 className="mb-2 font-semibold">{T('风险预警', 'Risk warnings')}</h3>
              {hints > 0 && <p className="mb-3 rounded-md bg-[#fffaf0] px-3 py-2 text-sm leading-6 text-goldink">{T(`对话上方还有 ${hints} 条提示。`, `${hints} more alert${hints > 1 ? 's' : ''} above the chat.`)}</p>}
              {warn === 0 && <p className="text-sm text-faint">{T('暂无预警', 'No warnings')}</p>}
              <ul className="divide-y divide-line">
                {sig.map((s) => (
                  <li key={s.kind} className="py-3 first:pt-0">
                    <p className="font-semibold">{riskName(s.kind)}</p>
                    {s.words.length > 0 && <p className="mt-1 text-sm text-mute">{T('顾客提到：', 'Customer said: ')}{s.words.slice(0, 5).map((w) => <mark key={w} className="mx-0.5 rounded-sm bg-warnbg px-1 text-warn">{w}</mark>)}</p>}
                    {s.records.map((x, i) => <p key={i} className="mt-1 text-sm text-mute">{Array.isArray(x.label) ? B(x.label[1], x.label[0]) : x.label}</p>)}
                    <Fold><FoldTrigger className="group tap mt-1 flex items-center gap-1 text-sm text-goldink hover:underline">{T('处理步骤', 'What to do')}<ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" /></FoldTrigger><FoldContent><p className="mt-2 rounded-md bg-[#faf8f4] p-3 text-sm leading-6">{riskGuide(s.kind)}</p></FoldContent></Fold>
                  </li>
                ))}
              </ul>
              {has && <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-mute">{T('AI 的判断：', 'The AI’s reading: ')}<Badge tone={a.emotion.intensity}>{T('情绪', 'Emotion')} {level(a.emotion.intensity)}</Badge><Badge tone={a.potential_risk.level}>{T('风险', 'Risk')} {level(a.potential_risk.level)}</Badge></p>}
              {isDev() && <p className="mt-3 text-xs text-faint">{T('基于记录的规则提示，非 AI 判断', 'Rule-based alerts from the records, not an AI judgement')}</p>}
            </section>
            <section className="border-t border-line pt-5">
              <h3 className="mb-2 font-semibold">{T('订单', 'Orders')}</h3>
              {(c.orders || []).map((o) => <p key={o['订单号']} className="mb-2 text-sm leading-6 last:mb-0"><b className="font-semibold">{o['商品名称']}</b> · ¥{o['实付金额(元)']} · {D(o['订单状态'])}<span className="block text-faint">{T(`${String(o['下单时间']).slice(0, 10)} 下单`, `ordered ${String(o['下单时间']).slice(0, 10)}`)} · {o['收货省']}{o['收货市']}{o['赠品'] ? ` · ${T('赠品', 'gift')} ${o['赠品']}` : ''}{isDev() ? ` · ${o['订单号']}` : ''}</span></p>)}
              {(c.orders || []).length === 0 && <p className="text-sm text-faint">{T('没有关联订单', 'No linked order')}</p>}
            </section>
            {said.length > 0 && (
              <section className="border-t border-line pt-5">
                <h3 className="mb-2 font-semibold">{T('顾客自己说的', 'In the customer’s own words')}</h3>
                <ul className="space-y-2 text-sm leading-6">{said.map((f) => <li key={f.key}><b className="font-semibold">{B(f.label[1], f.label[0])}</b> <span className="text-mute">“{f.quote}”</span></li>)}</ul>
                {isDev() && <p className="mt-2 text-xs text-faint">{T('仅根据本次对话及其关联订单；此处内容不会发送给 AI。', 'From this chat and its order only; nothing here is sent to the AI.')}</p>}
              </section>
            )}
            {others.length > 0 && (
              <section className="border-t border-line pt-5">
                <h3 className="mb-1 font-semibold">{T('同一昵称的其他会话', 'Other chats with this nickname')}</h3>
                <ul className="-mx-2">{others.map((x) => <li key={x.id}><button onClick={() => onOpen(x.id)} className="tap flex w-full items-center justify-between rounded-md px-2 text-left text-sm hover:bg-[#faf8f4]"><span>{x.subscene}{isDev() ? ` · ${x.id}` : ''}</span><span className="tabular-nums text-faint">{last(x).slice(5, 10)}</span></button></li>)}</ul>
              </section>
            )}
          </TabsContent>
          <TabsContent value="follow" className="space-y-4 p-6">
            {mine.length === 0 && <p className="rounded-lg bg-[#faf8f4] p-4 leading-7 text-mute">{T('这个对话不在跟进看板上。需要回访或等待承诺兑现时，可以加入。', 'This chat is not on the follow-up board. Add it when you need to call back or wait on a promise.')}</p>}
            {mine.map((x) => <FollowCard key={x.id} x={x} moveFu={moveFu} saveFu={saveFu} />)}
            <div className="flex gap-2">
              {!openItem && <Button onClick={() => track(sig.length ? T(`规则提示：${sig.map((s) => riskName(s.kind)).join(' / ')}`, `Rule-based alert: ${sig.map((s) => riskName(s.kind).toLowerCase()).join(' / ')}`) : T('客服手动加入', 'Added by staff'))}>{mine.length ? T('再建一条跟进', 'Add another follow-up') : T('加入跟进看板', 'Add to follow-up board')}</Button>}
              <Button variant="ghost" onClick={() => onNav('follow')}>{T('打开看板', 'Open the board')}</Button>
            </div>
          </TabsContent>
          <TabsContent value="records" className="space-y-4 p-6">
            {(c.tickets || []).length === 0 && <p className="rounded-lg bg-[#faf8f4] p-4 leading-7 text-mute">{T('这个对话没有工单。', 'This chat has no ticket.')}</p>}
            {(c.tickets || []).map((t) => (
              <Card key={t['工单号']}>
                <div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-semibold">{D(t._sheet)}</h3><Badge tone={t['工单状态'] === '已完结' ? 'low' : 'medium'}>{D(t['工单状态'])}</Badge></div>
                <dl className="grid grid-cols-[88px_1fr] gap-y-2 text-sm">{[[T('原因', 'Reason'), D(t['售后原因'] || t['工单类型'])], [T('商品', 'Product'), t['发出商品名称'] || t['商品名称']], [T('创建', 'Created'), String(t['创建时间'] || '').slice(0, 16)], [T('加急', 'Urgent'), D(t['客诉加急'])], ...(isDev() ? [[T('工单号', 'Ticket'), t['工单号']]] : [])].filter(([, v]) => v).map(([k, v]) => <Row key={k} k={k} v={v} />)}</dl>
              </Card>
            ))}
            {/* the chat itself is in the middle column, so the timeline lists only orders and tickets */}
            {(c.timeline || []).some((e) => e.kind !== 'message') && (
              <section>
                <h3 className="mb-3 font-semibold">{T('订单与工单时间线', 'Order and ticket timeline')}</h3>
                <ol className="border-l border-edge pl-4">{(c.timeline || []).filter((e) => e.kind !== 'message').map((e, i) => <li key={i} className="relative pb-4 last:pb-0"><span className="absolute -left-[20.5px] top-2 h-2 w-2 rounded-full bg-gold" /><time className="text-sm tabular-nums text-faint">{String(e.time).slice(0, 16)}</time><p className="text-sm">{e.title}{e.detail ? <span className="text-mute"> · {String(e.detail).slice(0, 40)}</span> : null}</p></li>)}</ol>
              </section>
            )}
          </TabsContent>
        </ScrollArea>
      </Tabs>
    </>
  );
}

const Row = ({ k, v }) => (<><dt className="text-faint">{k}</dt><dd className="m-0 break-words">{v}</dd></>);

function Check1({ text, on, onToggle }) {
  return (
    <li>
      <button type="button" role="checkbox" aria-checked={on} onClick={onToggle} className="flex w-full items-start gap-3 rounded-md p-2 text-left text-sm leading-6 hover:bg-[#faf8f4]">
        <span className={cn('mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-sm border transition-colors', on ? 'border-ok bg-ok text-white' : 'border-[#8f8778] bg-card')}>{on && <Check className="h-3.5 w-3.5" />}</span>
        <span className={cn('transition-colors', on && 'text-mute')}>{text}</span>
      </button>
    </li>
  );
}
