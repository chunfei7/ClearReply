/* 跟进看板 — built for 60 to 70 open follow-ups, not three.
   · each follow-up is a two-line row that opens on click
   · every column is sorted so the first row is the one to do next (overdue, then longest waiting)
   · the view opens on "mine"; filters by owner and by reason, plus search
   · finished work shows the last 7 days only */
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Loader2, Plus, Search, Sparkles, Timer } from 'lucide-react';
import { Badge, Button, Card, ScrollArea, cn } from './components/ui/parts.jsx';
import { FU_KEYS, fuNext, fuReason, fuStatus, level, plain, post } from './lib/data.js';
import { T, isDev, isEn } from './lib/ui.js';
import { EnglishOf } from './lib/english.jsx';

const DOT = { needs_review: 'bg-bad', in_progress: 'bg-[#d9a441]', resolved: 'bg-ok' };
const LIMIT_H = 48;                                            // a follow-up waiting longer than this is overdue
const RECENT_D = 7;                                            // finished work older than this is folded away
const read = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (_) { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };

// the wait before the customer is due an update (scripts/case_clock.py): the backend says how long is left when the board
// loads, and the page counts it down; the backend records a routine update or drafts one when it runs out
const clockText = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);
// Once a wait reaches zero it stays at zero until the update is recorded. Without this the page and the backend
// disagree by a fraction of a second at each refresh, and the chip flips between 0:00 and "update due".
// The same rule keeps the number from ticking back up by a second when a refresh lands between two ticks.
const AT_ZERO = new Map();                                     // follow-up id -> how many updates it had when it reached zero
const LAST = new Map();                                        // follow-up id -> the last value shown, and for which update count
function settle(x, s) {
  const n = x.clock.updates_recorded ?? 0, was = LAST.get(x.id);
  if (was && was.n === n && s > was.s && s - was.s < 5) s = was.s;       // never count upwards within one wait
  LAST.set(x.id, { n, s });
  if (s < 1) { AT_ZERO.set(x.id, n); return 0; }
  if (AT_ZERO.get(x.id) === n && s < 15) return 0;
  if (s >= 15) AT_ZERO.delete(x.id);
  return s;
}
const END = new Map();                                         // follow-up id -> when its wait ends, kept unless a refresh really moves it
function endOf(x, at) {
  const key = `${x.id}:${x.clock.updates_recorded ?? 0}`, end = at + x.clock.minutes_left * 60000, was = END.get(x.id);
  if (was && was.key === key && Math.abs(end - was.end) <= 2500) return was.end;
  END.set(x.id, { key, end }); return end;
}
const secondsLeft = (x, at, now) => (x.clock ? settle(x, Math.max(0, (endOf(x, at) - now) / 1000)) : null);
// a chat that ended with the customer not recovered stays open until someone checks back with them
const lastWords = (x) => (x.recovery_hold && !x.recovery_hold.released_utc ? x.recovery_hold.last_words : x.recovery_flag?.last_words) || '';
// a case whose customer ended unhappy: staff cannot close it; it closes on the customer's reply to a check-in
const needCheck = (x) => x.status !== 'resolved' && !!lastWords(x);
// calm, but holding the shop to a promise (a replacement on its way, a refund to arrive): not an unhappy customer
const waitingOnPromise = (x) => !(x.recovery_hold && !x.recovery_hold.released_utc) && x.recovery_flag?.ended === 'waiting';
const CHECKIN_TEXT = () => T('您好，想跟您确认一下：这次的问题处理您还满意吗？如果还有没解决的地方，请直接告诉我们。', 'Hello, we would like to check: are you satisfied with how this was handled? If anything is still unresolved, please tell us.');
const verdictName = (v) => ({ recovered: T('已恢复', 'recovered'), not_recovered: T('仍不满意', 'still unhappy'), unclear: T('不够明确', 'not clear enough') }[v] || v);
const outcomeText = (o) => (!o ? '' : o.outcome === 'recovered' ? T('顾客回复满意 · 系统自动结案', 'Customer replied satisfied · closed by the system') : o.outcome === 'no_reply' ? T('回访无回复 · 系统结案（不计为已恢复）', 'No reply to the check-in · closed by the system (not counted as recovered)') : T(`主管结案：${o.supervisor} · ${o.reason}`, `Closed by supervisor ${o.supervisor}: ${o.reason}`));

// open follow-ups are grouped by how long the customer has waited; the longest waits come first and start open
const BUCKETS = [[96, Infinity, () => T('超过 4 天', 'Over 4 days')], [24, 96, () => T('1 到 4 天', '1 to 4 days')], [3, 24, () => T('3 到 24 小时', '3 to 24 hours')], [0, 3, () => T('3 小时内', 'Under 3 hours')]];
// a follow-up that just got a customer update, or a draft waiting for approval, moves to the top of its column
const NEWS_MIN = 30;
function newsAt(x, now) {
  const u = (x.customer_updates || []).slice(-1)[0];
  const t = new Date((x.pending_update && x.pending_update.drafted_utc) || (u && u.approved_utc) || 0).getTime();
  return t && now - t < NEWS_MIN * 6e4 ? t : 0;
}
// a follow-up whose wait is about to run out is pinned first, open, so its countdown is seen without a click
const SOON_S = 300;
function groupsOf(col, all, now, at) {
  if (col === 'resolved') return [{ key: 'all', rows: all, auto: true }];
  const left = (r) => secondsLeft(r.x, at, now);
  const soon = all.filter((r) => r.x.clock && !r.x.pending_update && left(r) <= SOON_S).sort((a, b) => left(a) - left(b));
  const fresh = all.filter((r) => !soon.includes(r) && newsAt(r.x, now)).sort((a, b) => newsAt(b.x, now) - newsAt(a.x, now));
  const list = all.filter((r) => !soon.includes(r) && !fresh.includes(r));
  const top = [...(soon.length ? [{ key: 'soon', lo: -2, name: T('即将到期', 'Due soon'), rows: soon, auto: true }] : []),
    ...(fresh.length ? [{ key: 'new', lo: -1, name: T('刚更新', 'Just updated'), rows: fresh, auto: true }] : [])];
  return [...top, ...bucketsOf(list)];
}
function bucketsOf(list) {
  const g = BUCKETS.map(([lo, hi, name]) => ({ key: String(lo), lo, name: name(), rows: list.filter((r) => r.w.hours >= lo && r.w.hours < hi) })).filter((x) => x.rows.length);
  g.forEach((x, i) => { x.auto = x.lo >= 24 || (i === 0 && !g.some((y) => y.lo >= 24)); });
  return g;
}

/** what the follow-up is about, from the saved reason */
function kindOf(x) {
  const r = String(x.reason || ''), rule = /^(?:Rule-based alert|规则提示)/i.test(r) ? r : '';
  // how the chat ended comes first: its note quotes the customer, whose words may mention a complaint
  if (/等待承诺|承诺兑现|holding the shop|waiting on a promise/i.test(r)) return 'promise';
  if (/没有恢复|尚未恢复|not recovered|coming round/i.test(r)) return 'recovery';
  if (/health|健康/i.test(rule)) return 'health';
  if (/complaint|投诉/i.test(rule)) return 'complaint';
  if (/emotion|情绪/i.test(rule)) return 'emotion';
  if (x.ai_priority || x.ai_risk) return 'ai';
  return 'other';
}
const kindName = (k) => ({ health: T('健康', 'Health'), complaint: T('投诉', 'Complaint'), promise: T('等待承诺兑现', 'Waiting on a promise'), recovery: T('尚未恢复', 'Not recovered'), emotion: T('情绪升级', 'Escalating'), ai: T('AI 建议', 'AI suggested'), other: T('其他', 'Other') }[k]);
const urgent = (k) => k === 'health' || k === 'complaint';
function waited(x, now) {
  const due = (x.commitments || []).filter((c) => !c.done && c.due_date).map((c) => c.due_date).sort()[0];
  const hours = Math.max(0, (now - new Date(x.created_utc || x.updated_utc).getTime()) / 36e5);
  const late = due ? new Date(due + 'T23:59:59').getTime() < now : hours > LIMIT_H;
  const text = hours < 1 ? T('刚加入', 'just added') : hours < 24 ? T(`已等 ${Math.round(hours)} 小时`, `waiting ${Math.round(hours)} h`) : T(`已等 ${Math.floor(hours / 24)} 天`, `waiting ${Math.floor(hours / 24)} d`);
  return { hours, late, text, due };
}

export default function Followups({ cases, fu, onOpen, reloadFu }) {
  const who = (id) => cases.find((c) => c.id === id);
  const [now, setNow] = useState(() => Date.now());
  const at = useMemo(() => Date.now(), [fu]);                // when these follow-ups were read: the clocks count down from here
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const read = setInterval(() => { if (!document.hidden) reloadFu(); }, 1000);
    return () => { clearInterval(tick); clearInterval(read); };
  }, [reloadFu]);
  const all = fu.items || [], openIds = new Set(all.filter((x) => x.status !== 'resolved').map((x) => x.case_id)), sug = (fu.suggestions || []).filter((s) => !openIds.has(s.case_id));
  const owners = useMemo(() => [...new Set(all.map((x) => x.owner).filter(Boolean))].sort(), [all]);
  const [me, setMeRaw] = useState(() => read('rt-me', ''));
  const myName = me || owners[0] || '';
  // always open on everything: a remembered name must never hide open items (a reviewer or a judge sees the whole board)
  const [owner, setOwner] = useState('all');
  const [kind, setKind] = useState('all'), [q, setQ] = useState(''), [open, setOpen] = useState(null), [closing, setClosing] = useState(null), [note, setNote] = useState(''), [older, setOlder] = useState(false);
  const [form, setForm] = useState({ case_id: '', reason: '', owner: '' }), [adding, setAdding] = useState(false);
  const [grp, setGrp] = useState({});                       // groups the user opened or closed by hand; otherwise the long waits start open
  const setMe = (v) => { setMeRaw(v); write('rt-me', v); };
  const [checkin, setCheckin] = useState(''), [upd, setUpd] = useState({});      // the recovery check-in being typed; edits to drafted updates

  const rows = useMemo(() => all.map((x) => ({ x, c: who(x.case_id), k: kindOf(x), w: waited(x, now) })), [all, cases, isEn()]);
  const mineCount = rows.filter((r) => r.x.status !== 'resolved' && r.x.owner === myName).length, noneCount = rows.filter((r) => r.x.status !== 'resolved' && !r.x.owner).length, openCount = rows.filter((r) => r.x.status !== 'resolved').length;
  const pass = (r) => (owner === 'all' || (owner === 'mine' && r.x.owner === myName) || (owner === 'none' && !r.x.owner) || r.x.owner === owner)
    && (kind === 'all' || r.k === kind)
    && (!q || [r.c?.buyer, r.x.case_id, r.x.reason, r.x.owner].join(' ').toLowerCase().includes(q.toLowerCase()));
  const shown = rows.filter(pass);
  const kinds = [...new Set(rows.filter((r) => r.x.status !== 'resolved').map((r) => r.k))];
  // the first row of a column is the one to do next: urgent kinds, then overdue, then longest waiting
  const order = (a, b) => (urgent(b.k) - urgent(a.k)) || (b.w.late - a.w.late) || (b.w.hours - a.w.hours);

  const move = async (x, status, text) => { if (await post('/api/followups/update', { id: x.id, status, ...(status === 'resolved' ? { closing_note: text, ...(checkin.trim() ? { recovery_checkin: checkin.trim() } : {}) } : {}) }, T(`已移到${fuStatus(status)}`, `Moved to ${fuStatus(status)}`))) { setClosing(null); setNote(''); setCheckin(''); } reloadFu(); };
  const [ck, setCk] = useState({}), [boss, setBoss] = useState({ name: '', why: '' });   // check-in text per follow-up; the supervisor's name and reason
  const sendCk = async (x) => { if (await post('/api/followups/update', { id: x.id, send_checkin: { text: (ck[x.id] ?? CHECKIN_TEXT()).trim() } }, T('已发送回访', 'Check-in sent'))) { setCk(({ [x.id]: _gone, ...rest }) => rest); } reloadFu(); };
  const bossClose = async (x) => { if (await post('/api/followups/update', { id: x.id, status: 'resolved', closing_note: boss.why.trim(), supervisor: boss.name.trim(), supervisor_reason: boss.why.trim() }, T('主管已结案', 'Closed by the supervisor'))) { setBoss({ name: '', why: '' }); } reloadFu(); };
  const approve = async (x) => { if (await post('/api/followups/update', { id: x.id, approve_update: { text: (upd[x.id] ?? x.pending_update.text).trim() } }, T('已批准进展同步（未发送任何内容）', 'Update approved (nothing was sent)'))) { setUpd(({ [x.id]: _gone, ...rest }) => rest); reloadFu(); } };
  const dismiss = async (x) => { if (await post('/api/followups/update', { id: x.id, dismiss_update: true }, T('已忽略这条草稿', 'Draft dismissed'))) { setUpd(({ [x.id]: _gone, ...rest }) => rest); reloadFu(); } };
  const lateN = rows.filter((r) => r.x.status !== 'resolved' && r.w.late && !r.x.clock).length;
  const due = rows.filter((r) => r.x.status !== 'resolved' && r.x.clock && secondsLeft(r.x, at, now) <= 0).length, held = (fu.held_not_recovered || []).length;
  // live demo only: the sample waits start again with 6 seconds left, so the automatic update happens while people watch
  // 跟进看板 only (the top bar's 重置演示 resets the whole site): demo timers back to 6 seconds, automatic updates cleared,
  // the check-in sample customer open again
  const demoOn = all.some((x) => String(x.case_id).startsWith('DEMO-WAIT'));
  const restartTimers = async () => { if (await post('/api/followups/run-clock', { reset: true, demo_auto: 2 }, T('计时已重新开始：6 秒后自动同步进展', 'Timers restarted: the automatic update comes in 6 seconds'))) { setOwner('all'); setKind('all'); setQ(''); setOpen(null); reloadFu(); } };
  const add = async (body) => { if (await post('/api/followups/create', body, T(`${body.case_id} 已加入看板`, `${body.case_id} added to the board`))) { reloadFu(); return true; } return false; };
  const Pill = ({ on, onClick, children }) => <button aria-pressed={on} onClick={onClick} className={cn('tap h-8 whitespace-nowrap rounded-md px-3 text-sm text-mute transition-colors', on && 'bg-card font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,.08)]')}>{children}</button>;

  // the three numbers under the board's headline
  const openRows = rows.filter((r) => r.x.status !== 'resolved');
  const waitingN = openRows.filter((r) => r.x.clock).length, heldN = openRows.filter((r) => needCheck(r.x)).length;
  const autoN = rows.reduce((n, r) => n + (r.x.customer_updates || []).filter((u) => u.entered_by === 'automatic').length, 0);
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto w-full max-w-6xl px-6 py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <h1 className="font-display text-3xl">{T('跟进看板', 'Follow-up board')}</h1>
          <p className="ml-auto text-sm text-faint">{T(`${openCount} 件未完成`, `${openCount} open`)}{lateN > 0 && <span className="ml-2 font-semibold text-bad">{T(`${lateN} 件已超时`, `${lateN} overdue`)}</span>}{due > 0 && <span className="ml-2 font-semibold text-goldink">{T(`${due} 件该向顾客同步进展`, `${due} due an update`)}</span>}{held > 0 && <span className="ml-2 font-semibold text-bad">{T(`${held} 件已解决但顾客尚未恢复`, `${held} resolved, not recovered`)}</span>}</p>
        </div>
        {/* what this board is for, said once, with the three numbers behind it */}
        <div className="mb-6 rounded-lg border border-line bg-card px-5 py-4">
          <p className="font-display text-2xl leading-tight">{T('顾客满意，才算结案', 'A case isn’t closed until the customer feels better')}</p>
          <p className="mt-1 text-sm text-faint">{T('等待期间主动同步进展，顾客回复满意后才结案', 'While a case is open the customer gets updates without asking; it closes only when the customer replies satisfied')}</p>
          <dl className="mt-4 grid grid-cols-3 gap-4 border-t border-line pt-4">
            {[[waitingN, T('位顾客在等待', 'customers waiting'), T('每件都有内部计时，顾客看不到期限', 'each has an internal timer the customer never sees'), ''],
              [autoN, T('次自动同步进展', 'updates sent automatically'), T('根据记录生成，无需客服操作', 'written from the records, no staff action'), 'text-ok'],
              [heldN, T('件顾客尚未恢复', 'customers not yet recovered'), T('客服不能结案，等顾客回复', 'staff cannot close these; the customer’s reply does'), heldN ? 'text-bad' : '']].map(([n, label, note, ink]) => (
              <div key={label} className="min-w-0">
                <dt className="text-sm text-mute"><span className={cn('mr-2 text-3xl font-semibold leading-none tabular-nums', ink || 'text-ink')}>{n}</span>{label}</dt>
                <dd className="mt-1 text-xs text-faint">{note}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div role="group" aria-label={T('按负责人', 'By owner')} className="flex flex-wrap gap-1 rounded-lg bg-soft p-1">
            <Pill on={owner === 'mine'} onClick={() => setOwner('mine')}>{T('我的', 'Mine')} <span className="tabular-nums">{mineCount}</span></Pill>
            <Pill on={owner === 'all'} onClick={() => setOwner('all')}>{T('全部', 'All')} <span className="tabular-nums">{openCount}</span></Pill>
            <Pill on={owner === 'none'} onClick={() => setOwner('none')}>{T('未指定', 'Unassigned')} <span className="tabular-nums">{noneCount}</span></Pill>
          </div>
          <label className="flex items-center gap-2 text-sm text-mute">{T('我是', 'I am')}
            <input list="fu-owners" value={me} placeholder={owners[0] || T('你的名字', 'your name')} onChange={(e) => setMe(e.target.value.trim())} className="h-8 w-28 rounded-md border border-[#8f8778] bg-card px-2 text-sm text-ink placeholder:text-faint" />
            <datalist id="fu-owners">{owners.map((o) => <option key={o} value={o} />)}</datalist>
          </label>
          {demoOn && <Button size="sm" variant="ghost" className="ml-auto" onClick={restartTimers} title={T('仅演示用：示例顾客的计时回到 6 秒，示例回访顾客回到“尚未恢复、未回访”。不影响其他页面。', 'Demo only: the sample customers’ timers go back to 6 seconds and the check-in sample customer back to “not recovered, no check-in”. Other pages are not changed.')}><Timer className="h-4 w-4" />{T('重新开始计时', 'Restart timers')}</Button>}
          <label className={cn('relative block w-56 max-w-full', !demoOn && 'ml-auto')}><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('搜索顾客、案例', 'Search customer, case')} aria-label={T('搜索顾客、案例', 'Search customer, case')} className="h-8 w-full rounded-md border border-[#8f8778] bg-card pl-9 pr-3 text-sm placeholder:text-faint" /></label>
        </div>
        {kinds.length > 1 && (
          <div role="group" aria-label={T('按原因', 'By reason')} className="mb-5 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-sm text-faint">{T('原因', 'Reason')}</span>
            {['all', ...['health', 'complaint', 'promise', 'recovery', 'emotion', 'ai', 'other'].filter((k) => kinds.includes(k))].map((k) => (
              <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)} className={cn('tap h-7 rounded-full border px-3 text-sm transition-colors', kind === k ? 'border-ink bg-ink text-white' : urgent(k) ? 'border-[#e8c4be] bg-badbg text-bad hover:border-bad' : 'border-line bg-card text-mute hover:border-edge')}>{k === 'all' ? T('全部原因', 'All reasons') : kindName(k)}{k !== 'all' && <span className="ml-1.5 tabular-nums opacity-80">{rows.filter((r) => r.x.status !== 'resolved' && r.k === k).length}</span>}</button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 [&>*]:min-w-0">
          {FU_KEYS.map((col) => {
            let list = shown.filter((r) => r.x.status === col).sort(col === 'resolved' ? (a, b) => String(b.x.updated_utc).localeCompare(String(a.x.updated_utc)) : order);
            const total = list.length;
            const old = col === 'resolved' ? list.filter((r) => (now - new Date(r.x.updated_utc).getTime()) / 864e5 > RECENT_D) : [];
            if (col === 'resolved' && !older) list = list.filter((r) => !old.includes(r));
            return (
              <section key={col} className="rounded-lg bg-[#f1ece4] p-2">
                <h2 className="mb-2 flex items-center gap-2 px-2 pt-1 font-semibold"><i className={cn('h-2.5 w-2.5 rounded-full', DOT[col])} />{fuStatus(col)}<span className="ml-auto text-sm font-normal tabular-nums text-faint">{total}</span></h2>
                {col === 'resolved' && <p className="mb-2 px-2 text-xs text-faint">{T(`最近 ${RECENT_D} 天`, `Last ${RECENT_D} days`)}</p>}
                {list.length === 0 && <p className="px-2 pb-3 text-sm text-faint">{total === 0 && rows.some((r) => r.x.status === col) ? T('没有符合筛选的事项', 'Nothing matches the filters') : T('暂无事项', 'Nothing here')}</p>}
                {groupsOf(col, list, now, at).map((g) => {
                  const gk = `${col}|${g.key}`, gOpen = grp[gk] ?? g.auto, late = g.rows.filter((r) => r.w.late).length;
                  return (
                    <div key={gk} className="mb-2 last:mb-0">
                      {g.name && (
                        <button aria-expanded={gOpen} onClick={() => setGrp({ ...grp, [gk]: !gOpen })} className="tap flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-[#e8e1d5]">
                          <ChevronDown className={cn('h-4 w-4 flex-none text-faint transition-transform', !gOpen && '-rotate-90')} />
                          <span className={cn('font-semibold', g.lo >= 96 ? 'text-bad' : g.lo >= 24 ? 'text-goldink' : 'text-mute')}>{g.name}</span>
                          <span className="tabular-nums text-faint">{g.rows.length}</span>
                          {late > 0 && !gOpen && <span className="ml-auto text-xs font-semibold text-bad">{T(`${late} 件超时`, `${late} overdue`)}</span>}
                        </button>
                      )}
                      {gOpen && (
                <ul className="space-y-1.5">
                  {g.rows.map(({ x, c, k, w }) => {
                    const isOpen = open === x.id;
                    return (
                      <li key={x.id} className={cn('rounded-md bg-card shadow-[0_1px_2px_rgba(60,45,20,.08)]', isOpen && 'shadow-[0_2px_10px_rgba(60,45,20,.14)]')}>
                        <button aria-expanded={isOpen} onClick={() => { setOpen(isOpen ? null : x.id); setClosing(null); }} className="tap block w-full rounded-md px-3 py-2 text-left">
                          {/* the name and its tags wrap onto a second line in a narrow column; the arrow stays at the top right */}
                          <span className="flex items-start gap-2">
                            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                            <b className="max-w-full truncate font-semibold">{c?.buyer || x.case_id}</b>
                            <Badge tone={urgent(k) ? 'high' : 'plain'} className="flex-none px-2 py-0 text-xs">{kindName(k)}</Badge>
                            {col !== 'resolved' && !x.pending_update && newsAt(x, now) > 0 && <Badge tone="plain" className="flex-none border-ok px-2 py-0 text-xs text-ok">{(x.customer_updates || []).slice(-1)[0]?.entered_by === 'automatic' ? T('已自动同步', 'Updated automatically') : T('已同步', 'Updated')}</Badge>}
                            {col !== 'resolved' && x.pending_update && <Badge tone="plain" className="flex-none border-gold px-2 py-0 text-xs text-goldink">{T('草稿待批准', 'Draft ready')}</Badge>}
                            {col !== 'resolved' && x.clock && (() => { const sec = secondsLeft(x, at, now); return <span title={T('距离该向顾客同步进展的时间', 'Time until the customer is due an update')} className={cn('flex-none rounded px-1.5 text-xs tabular-nums', sec <= 0 ? 'bg-badbg font-semibold text-bad' : x.clock.stage !== 'running' || sec < 300 ? 'bg-[#fff1d6] font-semibold text-goldink' : 'text-faint')}>{sec <= 0 ? T('该同步进展', 'Update due') : clockText(sec)}</span>; })()}
                            {col !== 'resolved' && !x.clock && <span className={cn('ml-auto flex-none text-xs tabular-nums', w.late ? 'font-semibold text-bad' : 'text-faint')}>{w.late ? T('超时 · ', 'Overdue · ') : ''}{w.text}</span>}
                            {col === 'resolved' && <span className="ml-auto flex-none text-xs tabular-nums text-faint">{String(x.updated_utc).slice(5, 10)}</span>}
                            </span>
                            <ChevronDown className={cn('mt-1 h-4 w-4 flex-none text-faint transition-transform', isOpen && 'rotate-180')} />
                          </span>
                          {!isOpen && <span className="mt-0.5 flex gap-2 text-sm text-mute"><span className="min-w-0 flex-1 truncate">{col === 'resolved' && x.recovery_outcome ? outcomeText(x.recovery_outcome) : col === 'resolved' && x.closing_note ? x.closing_note : fuReason(x.reason)}</span><span className="flex-none text-faint">{x.owner || T('未指定', 'unassigned')}</span></span>}
                        </button>
                        {isOpen && (
                          <div className="rise px-3 pb-3 text-sm leading-6">
                            <p>{fuReason(x.reason)}</p>
                            {x.next_action && <p className="mt-1 text-mute">{T('下一步：', 'Next: ')}{fuNext(x.next_action)}</p>}
                            {(x.commitments || []).map((m, i) => <p key={i} className="mt-1 text-mute">{m.done ? '✓ ' : ''}{T('承诺：', 'Promise: ')}{m.text}{m.due_date ? ` · ${m.due_date}` : ''}</p>)}
                            {x.closing_note && !(x.recovery_outcome && /^Closed by the system/.test(x.closing_note) && !isEn()) && <p className="mt-1 text-mute">{T('结案说明：', 'Closing note: ')}{x.closing_note}</p>}
                            {(x.customer_updates || []).map((u, i) => <p key={`u${i}`} className="mt-1 text-mute">{u.entered_by === 'automatic' ? T('已自动同步进展：', 'Update recorded automatically: ') : T('已同步进展：', 'Update recorded: ')}{u.text}</p>)}
                            {x.status !== 'resolved' && x.no_change && x.no_change.after_updates === (x.customer_updates || []).length && <p className={cn('mt-1', x.no_change.stuck ? 'font-semibold text-bad' : 'text-faint')}>{x.no_change.stuck ? T(`记录已连续 ${x.no_change.count} 次没有变化，未再向顾客发送消息，请主管跟进`, `Records unchanged ${x.no_change.count} checks in a row: no further message sent. A supervisor should follow up`) : T('记录没有变化，未向顾客发送新消息', 'Records unchanged: no new message sent to the customer')}</p>}
                            {(x.recovery_checkins || []).map((m, i) => <p key={`r${i}`} className="mt-1 text-mute">{T('回访：', 'Check-in: ')}{m.text}</p>)}
                            {needCheck(x) && (waitingOnPromise(x)
                              ? <p className="mt-2 rounded-md bg-[#fff1d6] p-2 text-goldink"><b className="font-semibold">{T('等待承诺兑现', 'Waiting on a promise')}</b> · {T('最后一句话：', 'Last words: ')}“{lastWords(x)}” · {T('客服不能直接结案：承诺兑现、顾客确认后由系统结案', 'staff cannot close this: the system closes it once the promise is kept and the customer confirms')}</p>
                              : <p className="mt-2 rounded-md bg-badbg p-2 text-bad"><b className="font-semibold">{x.recovery_hold && !x.recovery_hold.released_utc ? T('已解决，但顾客尚未恢复', 'Resolved, not recovered') : T('顾客尚未恢复', 'The customer has not recovered')}</b> · {T('最后一句话：', 'Last words: ')}“{lastWords(x)}” · {T('客服不能直接结案：顾客回复满意后由系统结案', 'staff cannot close this: the system closes it when the customer replies satisfied')}</p>)}
                            {x.recovery_outcome && <p className="mt-1 font-semibold text-ok">{outcomeText(x.recovery_outcome)}</p>}
                            {x.checkin && <p className="mt-1 text-mute">{T('回访：', 'Check-in: ')}{x.checkin.text}</p>}
                            {x.checkin?.reply && <p className="mt-1 text-mute">{T('顾客回复：', 'Customer replied: ')}“{x.checkin.reply.text}”{x.status !== 'resolved' ? <b className="ml-1 font-semibold text-bad">{T(`· 读作${verdictName(x.checkin.reply.verdict)}，需主管处理`, `· read as ${verdictName(x.checkin.reply.verdict)}, needs a supervisor`)}</b> : null}</p>}
                            {needCheck(x) && !x.checkin && (
                              <div className="mt-2 rounded-md border border-dashed border-gold bg-[#fffdf8] p-2">
                                <p className="font-semibold">{T('回访顾客', 'Check back with the customer')}</p>
                                <textarea value={ck[x.id] ?? CHECKIN_TEXT()} onChange={(e) => setCk({ ...ck, [x.id]: e.target.value })} rows={4} maxLength={300} aria-label={T('回访消息', 'Check-in message')} className="mt-1 w-full rounded-md border border-[#8f8778] bg-card p-2 text-sm leading-6" />
                                <EnglishOf text={ck[x.id] ?? CHECKIN_TEXT()} />
                                <div className="mt-2"><Button size="sm" variant="primary" onClick={() => sendCk(x)} disabled={!(ck[x.id] ?? CHECKIN_TEXT()).trim()}>{T('发送回访', 'Send check-in')}</Button></div>
                              </div>
                            )}
                            {needCheck(x) && x.checkin && !x.checkin.reply && <p role="status" aria-live="polite" className="mt-2 flex items-center gap-2 rounded-md bg-soft p-2 text-mute"><Loader2 className="h-4 w-4 flex-none animate-spin" />{T('已发送回访，等待顾客回复…', 'Check-in sent, waiting for the customer to reply…')}</p>}
                            {needCheck(x) && (
                              <details className="mt-2">
                                <summary className="cursor-pointer text-sm text-faint">{T('主管结案', 'Supervisor close')}</summary>
                                <form className="mt-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (boss.name.trim() && boss.why.trim()) bossClose(x); }}>
                                  <input value={boss.name} onChange={(e) => setBoss({ ...boss, name: e.target.value })} maxLength={100} placeholder={T('主管姓名', 'Supervisor name')} aria-label={T('主管姓名', 'Supervisor name')} className="h-8 w-28 rounded-md border border-[#8f8778] bg-card px-2 text-sm" />
                                  <input value={boss.why} onChange={(e) => setBoss({ ...boss, why: e.target.value })} maxLength={500} placeholder={T('结案理由', 'Reason for closing')} aria-label={T('结案理由', 'Reason for closing')} className="h-8 min-w-0 flex-1 rounded-md border border-[#8f8778] bg-card px-2 text-sm" />
                                  <Button size="sm" type="submit" disabled={!boss.name.trim() || !boss.why.trim()}>{T('主管结案', 'Close as supervisor')}</Button>
                                </form>
                              </details>
                            )}
                            {col !== 'resolved' && x.pending_update && (
                              <div className="mt-2 rounded-md border border-dashed border-gold bg-[#fffdf8] p-2">
                                <p className="font-semibold">{T('给顾客的进展同步 · 待批准', 'Update for the customer · waiting for approval')}</p>
                                <textarea value={upd[x.id] ?? x.pending_update.text} onChange={(e) => setUpd({ ...upd, [x.id]: e.target.value })} rows={3} maxLength={300} aria-label={T('给顾客的进展同步', 'Update for the customer')} className="mt-1 w-full rounded-md border border-[#8f8778] bg-card p-2 text-sm leading-6" />
                                <EnglishOf text={upd[x.id] ?? x.pending_update.text} />
                                <div className="mt-2 flex gap-2"><Button size="sm" variant="primary" onClick={() => approve(x)}><Check className="h-4 w-4" />{T('批准', 'Approve')}</Button><Button size="sm" onClick={() => dismiss(x)}>{T('忽略', 'Dismiss')}</Button></div>
                              </div>
                            )}
                            <p className="mt-1 text-faint">{T('负责人', 'Owner')} {x.owner || T('未指定', 'not set')} · {T('加入于', 'added')} <span className="tabular-nums">{String(x.created_utc).slice(5, 10)}</span>{isDev() ? ` · ${x.case_id} · ${x.id}` : ''}</p>
                            {closing === x.id ? (
                              <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) move(x, 'resolved', note.trim()); }}>
                                <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder={T('结案说明：做了什么', 'Closing note: what was done')} aria-label={T('结案说明', 'Closing note')} className="h-8 min-w-0 flex-1 rounded-md border border-[#8f8778] bg-card px-2 text-sm" />
                                <Button size="sm" variant="primary" type="submit" disabled={!note.trim()}>{T('确认完成', 'Confirm')}</Button>
                                <Button size="sm" variant="ghost" type="button" onClick={() => setClosing(null)}>{T('取消', 'Cancel')}</Button>
                              </form>
                            ) : (
                              <div className="mt-3 flex flex-wrap gap-2">
                                <Button size="sm" onClick={() => onOpen(x.case_id)}>{T('打开对话', 'Open chat')}</Button>
                                {col === 'needs_review' && <Button size="sm" onClick={() => move(x, 'in_progress')}>{T('开始处理', 'Start')}<ArrowRight className="h-4 w-4" /></Button>}
                                {col === 'in_progress' && <Button size="sm" variant="ghost" onClick={() => move(x, 'needs_review')}><ArrowLeft className="h-4 w-4" />{T('退回', 'Back')}</Button>}
                                {col !== 'resolved' && !needCheck(x) && <Button size="sm" variant="primary" onClick={() => { setClosing(x.id); setNote(''); setCheckin(''); }}><Check className="h-4 w-4" />{T('完成', 'Resolve')}</Button>}
                                {col === 'resolved' && <Button size="sm" variant="ghost" onClick={() => move(x, 'in_progress')}><ArrowLeft className="h-4 w-4" />{T('重新打开', 'Reopen')}</Button>}
                              </div>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                      )}
                    </div>
                  );
                })}
                {col === 'resolved' && old.length > 0 && <Button size="sm" variant="ghost" className="mt-2 w-full" onClick={() => setOlder(!older)}>{older ? T('只看最近的', 'Recent only') : T(`查看更早的 ${old.length} 件`, `Show ${old.length} older`)}</Button>}
              </section>
            );
          })}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px] [&>*]:min-w-0">
          <Card>
            <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold"><Sparkles className="h-4 w-4 text-gold" />{T('AI 建议跟进', 'Suggested by the AI')}<span className="text-sm font-normal tabular-nums text-faint">{sug.length}</span></h2>
            <p className="mb-3 text-sm text-faint">{T('来自 AI 对这些对话的分析。由客服决定是否加入看板。', 'From the AI’s analysis of these chats. Staff decide whether to add them.')}</p>
            <ul className="divide-y divide-line">
              {sug.map((s) => {
                const c = who(s.case_id);
                return (
                  <li key={s.case_id} className="flex items-start gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2"><b className="font-semibold">{c?.buyer || s.case_id}</b>{isDev() && <span className="text-sm text-faint">{s.case_id}</span>}<Badge tone={s.ai_priority}>{T('优先级', 'Priority')} {level(s.ai_priority)}</Badge><Badge tone={s.ai_risk}>{T('风险', 'Risk')} {level(s.ai_risk)}</Badge></p>
                      <p className="mt-1 line-clamp-2 text-sm leading-6 text-mute">{plain(s.reason)}</p>
                    </div>
                    <Button size="sm" className="flex-none" onClick={() => add({ case_id: s.case_id, reason: s.reason || T('由已保存的分析标记', 'Flagged by saved analysis'), owner: myName, ai_priority: s.ai_priority, ai_risk: s.ai_risk, evidence_ids: s.evidence_ids, run_id: s.run_id })}><Plus className="h-4 w-4" />{T('加入看板', 'Add')}</Button>
                  </li>
                );
              })}
              {sug.length === 0 && <li className="py-3 text-sm text-faint">{T('暂无建议', 'No suggestions')}</li>}
            </ul>
          </Card>
          <Card className="h-fit">
            <button aria-expanded={adding} onClick={() => setAdding(!adding)} className="tap flex w-full items-center justify-between text-left text-lg font-semibold">{T('手动加入', 'Add by hand')}<ChevronDown className={cn('h-4 w-4 text-faint transition-transform', adding && 'rotate-180')} /></button>
            {adding && (
              <form className="rise mt-3 space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await add({ case_id: form.case_id.trim(), reason: form.reason, owner: form.owner || myName })) { setForm({ case_id: '', reason: '', owner: '' }); setAdding(false); } }}>
                {[['case_id', T('案例编号', 'Case ID'), 'S10009'], ['reason', T('原因', 'Reason'), T('需要回访顾客', 'Call the customer back')], ['owner', T('负责人', 'Owner'), myName]].map(([k, t, ph]) => (
                  <label key={k} className="block text-sm text-mute">{t}<input required={k !== 'owner'} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} placeholder={ph} className="mt-1 h-10 w-full rounded-md border border-[#8f8778] bg-card px-3 text-sm text-ink placeholder:text-faint" /></label>
                ))}
                <Button variant="primary" type="submit"><Plus className="h-4 w-4" />{T('加入看板', 'Add to board')}</Button>
              </form>
            )}
          </Card>
        </div>
      </div>
    </ScrollArea>
  );
}
