/* ClearReply · 清答 — the site's frontend, in React.

   Four pages built with shadcn-style parts on Radix, Sonner for notices and lucide icons:
   工作台 · 团队看板 · 跟进看板 · 知识来源 (the last one in the reviewer view, opened with ?review=1).
   It talks to the Python backend (scripts/backend.py, port 8879) and that backend's data. The backend has the API
   key, so 分析案例 with no saved result is a paid AI call; the page asks before it starts one. */
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { RotateCcw } from 'lucide-react';
import Workstation from './Workstation.jsx';
import Board from './Board.jsx';
import Followups from './Followups.jsx';
import Knowledge from './Knowledge.jsx';
import { cn } from './components/ui/parts.jsx';
import { getJSON, loadAll, post } from './lib/data.js';
import { T, setLang, useUI } from './lib/ui.js';
import { englishPage, setEnglish, useEnglish } from './lib/english.jsx';

export default function App() {
  const ui = useUI();
  // English content (EN interface only): the Chinese chats, drafts, records and alerts shown in English, swapped in place
  const en = useEnglish();
  useEffect(() => (en.on && ui.lang === 'en' ? englishPage(document.body) : undefined), [en.on, ui.lang]);
  const enNote = en.busy ? 'Translating…' : en.error ? 'Translation failed: switch off and on to retry' : en.reason === 'no_key' ? 'Some text has no saved translation (no API key)'
    : en.reason === 'offline' ? 'Offline: saved translations only' : 'Machine translation · Qwen';
  const q = new URLSearchParams(location.search);
  const PAGES = [['chat', T('工作台', 'Workstation')], ['follow', T('跟进看板', 'Follow-ups')], ['board', T('团队看板', 'Team board')], ...(ui.dev ? [['knowledge', T('知识来源', 'Knowledge sources')]] : [])];
  const [page, setPage] = useState(q.get('page') || 'chat');
  const [id, setId] = useState(q.get('case') || 'S10001');     // the first chat in the demo: a refund reply with the wrong amount
  const [d, setD] = useState(null);
  useEffect(() => { loadAll().then(setD).catch(() => toast.error(T('读取数据失败：请先启动后端（端口 8879）', 'Could not load data: start the backend (port 8879) first'))); }, []);
  const reloadFu = useCallback(() => getJSON('/api/followups').then((fu) => setD((x) => (x ? { ...x, fu } : x))).catch(() => {}), []);
  // every move inside the site is one step in the browser's history, so Back returns to the page before;
  // the reviewer view (?review=1) stays in the address, so it survives a move and a reload
  const visit = (p, cid) => { const url = `${p === 'chat' ? `?case=${cid}` : `?page=${p}`}${ui.dev ? '&review=1' : ''}`; if (location.search !== url) history.pushState(null, '', url); };
  const go = (p) => { setPage(p); visit(p, id); };
  const open = (cid) => { setId(cid); setPage('chat'); visit('chat', cid); };
  useEffect(() => {
    const back = () => { const u = new URLSearchParams(location.search); setPage(u.get('page') || 'chat'); if (u.get('case')) setId(u.get('case')); };
    window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back);
  }, []);
  const cur = PAGES.some((p) => p[0] === page) ? page : 'chat';
  // 重置演示: shown once a demo start is saved (python scripts/demo_reset.py save). Puts every demo click back as it was
  // at the start and starts the 20-second demo timers again; saved AI analyses stay. Free.
  const [start, setStart] = useState(null);
  useEffect(() => { getJSON('/api/demo/start').then((r) => setStart(r.saved)).catch(() => {}); }, []);
  const resetDemo = () => toast(T('把整个网站恢复到演示开始时的状态？', 'Put the whole site back to the demo start?'), {
    description: T('跟进看板、AI 团队、批准记录、模拟工单和预警决定都会恢复；保存的 AI 分析保留。6 秒后自动同步进展。', 'The follow-up board, AI team, approvals, mock tickets and alert decisions go back; saved AI analyses stay. The automatic update comes 6 seconds later.'),
    action: { label: T('重置', 'Reset'), onClick: async () => { if (await post('/api/demo/reset', { confirm: true }, T('已恢复到演示开始状态', 'Back to the demo start'))) { try { localStorage.removeItem('rt-reviews'); } catch (_) {} setTimeout(() => location.reload(), 600); } } } });

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-16 flex-none items-center justify-between gap-2 overflow-hidden bg-night px-3 text-white sm:gap-4 sm:px-4 md:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          {/* the product name is the way home: it opens the workstation */}
          <button type="button" translate="no" onClick={() => go('chat')} aria-label={T('回到工作台', 'Go to the workstation')} title={T('回到工作台', 'Go to the workstation')} className="tap hidden flex-none items-center gap-4 rounded-md sm:flex">
            <span className="whitespace-nowrap font-display text-lg tracking-wide">ClearReply · 清答</span>
          </button>
          <nav className="flex gap-1 overflow-x-auto md:ml-4" aria-label={T('页面', 'Pages')}>
            {PAGES.map(([k, t]) => (
              <button key={k} onClick={() => go(k)} aria-current={cur === k ? 'page' : undefined}
                className={cn('tap h-16 whitespace-nowrap border-b-[3px] border-transparent px-2 pt-[3px] text-sm sm:px-3 text-[#d9d4cc] transition-colors hover:text-white', cur === k && 'border-gold text-white')}>{t}</button>
            ))}
          </nav>
        </div>
        <div className="flex flex-none items-center gap-2">
          {start && <button type="button" onClick={resetDemo} title={T('仅演示用：恢复到演示开始时的状态', 'Demo only: back to the demo start')} className="tap flex h-8 items-center gap-1.5 rounded-md border border-[#4a4a4a] px-2 text-sm text-[#d9d4cc] hover:text-white sm:px-3"><RotateCcw className="h-4 w-4" /><span className="hidden sm:inline">{T('重置演示', 'Reset demo')}</span></button>}
          {ui.lang === 'en' && (
            <div role="group" aria-label="Chats and AI text" translate="no" className="flex items-center gap-2">
              {en.on && <span aria-live="polite" className="hidden max-w-[15rem] truncate text-xs text-[#a8a196] xl:inline">{enNote}</span>}
              <div className="flex overflow-hidden rounded-md border border-[#4a4a4a] text-sm" title="Show the Chinese chats, drafts, records and alerts in English (machine translation). Text boxes keep the original.">
                {[[false, 'Original'], [true, 'English']].map(([v, t]) => <button key={t} aria-pressed={en.on === v} onClick={() => setEnglish(v)} className={cn('tap h-8 px-2 text-[#d9d4cc] sm:px-3', en.on === v && 'bg-white font-semibold text-night')}>{t}</button>)}
              </div>
            </div>
          )}
          <div role="group" translate="no" aria-label={T('语言', 'Language')} className="flex overflow-hidden rounded-md border border-[#4a4a4a] text-sm">
            {[['zh', '中文'], ['en', 'EN']].map(([k, t]) => <button key={k} aria-pressed={ui.lang === k} onClick={() => setLang(k)} className={cn('tap h-8 px-2 text-[#d9d4cc] sm:px-3', ui.lang === k && 'bg-white font-semibold text-night')}>{t}</button>)}
          </div>
        </div>
      </header>
      {!d && <div className="mx-auto w-full max-w-6xl space-y-4 p-8">{[96, 220, 220].map((h, i) => <div key={i} className="animate-pulse rounded-lg bg-soft" style={{ height: h }} />)}</div>}
      {d && cur === 'chat' && <Workstation cases={d.cases} fu={d.fu} id={id} onOpen={open} onNav={go} reloadFu={reloadFu} />}
      {d && cur === 'board' && <Board cases={d.cases} fu={d.fu} onOpen={open} onNav={go} />}
      {d && cur === 'follow' && <Followups cases={d.cases} fu={d.fu} onOpen={open} reloadFu={reloadFu} />}
      {d && cur === 'knowledge' && <Knowledge />}
    </div>
  );
}
