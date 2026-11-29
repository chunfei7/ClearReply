/* 跟进 tab beside the chat: the whole follow-up record for the open chat. Why it is tracked, who owns it, the next
   step, what was promised to the customer and by when, the closing note and the history. Staff records only:
   nothing is sent to a customer and no AI is called. Uses the same /api/followups endpoints as the board. */
import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Badge, Button, Card, Fold, FoldContent, FoldTrigger, cn } from './components/ui/parts.jsx';
import { fuReason, fuStatus } from './lib/data.js';
import { T, isEn } from './lib/ui.js';
import { EnglishOf } from './lib/english.jsx';

const ST = { needs_review: '待核查', in_progress: '进行中', resolved: '已完成' };
const RULES = [
  [/^Added to follow-up board from AI suggestion$/, () => '根据 AI 建议加入跟进看板'],
  [/^Added to follow-up board by staff$/, () => '由客服加入跟进看板'],
  [/^Owner set to “(.*)”$/, (m) => `负责人设为“${m[1] === 'unassigned' ? '未指定' : m[1]}”`],
  [/^Next action recorded \(not executed\)$/, () => '已记录下一步（未执行）'],
  [/^Commitment added \(due (.*), entered by staff\)$/, (m) => `已添加承诺（${m[1]} 前，由客服填写）`],
  [/^Commitment added \(no due date\)$/, () => '已添加承诺（无期限）'],
  [/^Commitment added from the approved reply \(due (.*)\)$/, (m) => `已从批准的回复中记下承诺（${m[1]} 前）`],
  [/^Commitment added from the approved reply \(no due date\)$/, () => '已从批准的回复中记下承诺（无期限）'],
  [/^Added to follow-up board from a promise in an approved reply$/, () => '因批准的回复里有承诺，已加入跟进看板'],
  [/^Commitment (\d+) marked done$/, (m) => `承诺 ${m[1]} 已兑现`],
  [/^Commitment (\d+) marked not done$/, (m) => `承诺 ${m[1]} 改回未兑现`],
  [/^Status changed from (\w+) to (\w+)$/, (m) => `状态从“${ST[m[1]] || m[1]}”改为“${ST[m[2]] || m[2]}”`],
  [/^Closing note recorded$/, () => '已记录结案说明'],
  [/^Sample card for the board preview/, () => '示例卡片（不是真实的跟进）'],
  [/^Added to follow-up board for the live demo$/, () => '为现场演示加入跟进看板'],
  [/^Customer update drafted for staff to approve$/, () => '已起草给顾客的进展，等待客服批准'],
  [/^Routine customer update recorded automatically \(not sent\); clock restarted$/, () => '已自动同步进展（演示环境：只显示在本页的对话里）；重新计时'],
  [/^Customer updates cleared for the live demo$/, () => '为现场演示清空了进展记录'],
  [/^Marked resolved but held open: customer not recovered$/, () => '已标记完成，但保持打开：顾客尚未恢复'],
  [/^Closed by the system: customer recovered/, () => '系统已结案：顾客回复满意'],
  [/^Earlier closing note: Closed by the system: the customer's reply/, () => '之前的结案说明：系统结案（顾客回复满意）'],
  [/^Earlier closing note: (.*)$/s, (m) => `之前的结案说明：${m[1]}`],
  [/^Closed by the system: no reply/, () => '系统已结案：回访无回复'],
  [/^Customer replied to the check-in; read as (\w+)\. Kept open for a supervisor$/, (m) => `顾客已回复回访，判断为“${m[1]}”，保留给主管处理`],
];
// English view: the one entry whose stored wording clashes with what the page shows
const EN_RULES = [[/^Routine customer update recorded automatically \(not sent\); clock restarted$/, () => 'Routine update added to the chat automatically (demo: shown on this site only); timer restarted']];
const hist = (t) => { for (const [re, fn] of (isEn() ? EN_RULES : RULES)) { const m = String(t).match(re); if (m) return fn(m); } return t; };
const when = (iso) => String(iso || '').slice(5, 16).replace('T', ' ');
const today = () => new Date().toLocaleDateString('sv');
const field = 'w-full rounded-md border border-[#8f8778] bg-card px-2.5 text-sm placeholder:text-faint';

export function FollowCard({ x, moveFu, saveFu }) {
  const open = x.status !== 'resolved';
  const [owner, setOwner] = useState(x.owner || ''), [next, setNext] = useState(x.next_action || '');
  const [promise, setPromise] = useState(''), [due, setDue] = useState(''), [note, setNote] = useState('');
  useEffect(() => { setOwner(x.owner || ''); setNext(x.next_action || ''); }, [x.id, x.owner, x.next_action]);
  const changed = owner.trim() !== (x.owner || '') || next.trim() !== (x.next_action || '');
  const list = x.commitments || [], left = list.filter((k) => !k.done).length;
  return (
    <Card>
      <div className="mb-2 flex items-center justify-between gap-2"><h3 className="font-semibold">{T('跟进事项', 'Follow-up')}</h3><Badge tone={open ? 'medium' : 'low'}>{fuStatus(x.status)}</Badge></div>
      <p className="leading-6">{fuReason(x.reason)}</p>
      {!open && x.closing_note && <p className="mt-1 text-sm text-mute">{T('结案说明：', 'Closing note: ')}{x.closing_note}</p>}
      {!open && <p className="mt-2 text-sm text-faint">{T('负责人', 'Owner')} {x.owner || T('未指定', 'not set')} · {T('更新于', 'updated')} <span className="tabular-nums">{String(x.updated_utc).slice(0, 10)}</span></p>}

      {open && (
        <div className="mt-4 space-y-3">
          <label className="block text-sm"><span className="mb-1 block text-faint">{T('负责人', 'Owner')}</span>
            <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder={T('未指定', 'Not set')} className={cn(field, 'h-9')} /></label>
          <label className="block text-sm"><span className="mb-1 block text-faint">{T('下一步（只是记录，不会自动执行）', 'Next step (a note only; nothing runs)')}</span>
            <textarea value={next} onChange={(e) => setNext(e.target.value)} rows={2} className={cn(field, 'py-2 leading-6')} /><EnglishOf text={next} /></label>
          {changed && <Button size="sm" variant="primary" onClick={() => saveFu({ id: x.id, owner: owner.trim(), next_action: next.trim() }, T('已保存', 'Saved'))}>{T('保存', 'Save')}</Button>}
        </div>
      )}

      {(open || list.length > 0) && (
        <div className="mt-4 border-t border-line pt-3">
          <h4 className="flex items-baseline justify-between text-sm font-semibold">{T('对顾客的承诺', 'Promises to the customer')}{list.length > 0 && <span className="font-normal tabular-nums text-faint">{left ? T(`${left} 项未兑现`, `${left} open`) : T('全部已兑现', 'all kept')}</span>}</h4>
          {list.length === 0 && <p className="mt-1 text-sm text-faint">{T('还没有记录承诺。答应了顾客什么、什么时候之前，写在这里。', 'No promise recorded yet. Write what was promised and by when.')}</p>}
          <ul className="mt-1">
            {list.map((k, i) => {
              const late = !k.done && k.due_date && k.due_date < today();
              return (
                <li key={i}><label className="tap flex items-start gap-2.5 py-1.5 text-sm">
                  <input type="checkbox" checked={!!k.done} disabled={!open} onChange={(e) => saveFu({ id: x.id, commitment_done: { index: i, done: e.target.checked } }, e.target.checked ? T('承诺已兑现', 'Promise kept') : T('已改回未兑现', 'Reopened'))} className="mt-0.5 h-4 w-4 flex-none accent-[#161616]" />
                  <span className={cn('min-w-0 flex-1 leading-5', k.done && 'text-faint line-through')}>{k.text}</span>
                  {k.due_date && <span className={cn('flex-none tabular-nums', late ? 'font-semibold text-bad' : 'text-faint')}>{late ? T('已过期 ', 'Overdue ') : ''}{k.due_date.slice(5)}</span>}
                </label></li>
              );
            })}
          </ul>
          {open && (
            <form className="mt-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (!promise.trim()) return; saveFu({ id: x.id, add_commitment: { text: promise.trim(), due_date: due } }, T('已添加承诺', 'Promise added')); setPromise(''); setDue(''); }}>
              <input value={promise} onChange={(e) => setPromise(e.target.value)} placeholder={T('例如：48 小时内补发', 'e.g. resend within 48 hours')} aria-label={T('新的承诺', 'New promise')} className={cn(field, 'h-9 min-w-0 flex-1 basis-40')} />
              <input type="date" value={due} min={today()} onChange={(e) => setDue(e.target.value)} aria-label={T('期限', 'Due date')} className={cn(field, 'h-9 w-auto')} />
              <Button size="sm" type="submit" disabled={!promise.trim()}>{T('添加', 'Add')}</Button>
            </form>
          )}
        </div>
      )}

      {open && (
        <div className="mt-4 space-y-2 border-t border-line pt-3">
          {x.status === 'needs_review' ? <Button size="sm" onClick={() => moveFu(x.id, 'in_progress')}>{T('开始处理', 'Start')}</Button> : <Button size="sm" onClick={() => moveFu(x.id, 'needs_review')}>{T('退回待核查', 'Back to review')}</Button>}
          <div className="flex gap-2"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={T('结案说明（必填）', 'Closing note (required)')} aria-label={T('结案说明', 'Closing note')} className={cn(field, 'h-9 min-w-0 flex-1')} /><Button size="sm" variant="primary" disabled={!note.trim()} onClick={() => { moveFu(x.id, 'resolved', note.trim()); setNote(''); }}>{T('完成', 'Resolve')}</Button></div>
          {left > 0 && note.trim() && <p className="text-sm text-warn">{T(`还有 ${left} 项承诺未兑现。`, `${left} promise${left > 1 ? 's are' : ' is'} still open.`)}</p>}
        </div>
      )}

      {(x.history || []).length > 0 && (
        <Fold>
          <FoldTrigger className="group tap mt-3 flex items-center gap-1 rounded-md text-sm text-mute hover:text-ink">{T(`记录 ${x.history.length} 条`, `History (${x.history.length})`)}<ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" /></FoldTrigger>
          <FoldContent><ol className="mt-1 space-y-1 text-sm">{[...x.history].reverse().map((h, i) => <li key={i} className="flex gap-3"><time className="flex-none tabular-nums text-faint">{when(h.at)}</time><span className="text-mute">{hist(h.change)}</span></li>)}</ol></FoldContent>
        </Fold>
      )}
    </Card>
  );
}
