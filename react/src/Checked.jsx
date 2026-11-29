/* What the AI specialists did for this chat, drawn in React from the saved result. The rules behind it are the real
   site's own (lib/checked.js, lib/replycheck.js). Folds under the reply draft, closed until asked for:
     已核查的记录 · 已为您准备 · 问题解决之后 · 建议的下一步 · AI 的判断依据 · 店铺政策（示例）
   plus the "two problems, one reply" view (parts → AI specialists → one reply) and the reply check under the draft. */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Info } from 'lucide-react';
import { Badge, Button, Fold, FoldContent, FoldTrigger, cn } from './components/ui/parts.jsx';
import { lookups } from './lib/checked.js';
import { EnglishOf } from './lib/english.jsx';
import { checks } from './lib/replycheck.js';
import { getJSON, plain, post } from './lib/data.js';
import { T, isDev, isEn } from './lib/ui.js';

const B = (zh, en) => (isEn() && en ? en : zh);
const TONE = ['border-[#b08d57] bg-[#fffaf0]', 'border-[#7c8f86] bg-[#f3f7f5]', 'border-[#a2796a] bg-[#fbf4f1]', 'border-[#8a86a0] bg-[#f5f4f9]'];
const INK = ['text-goldink', 'text-[#3d5a4f]', 'text-[#7a4a39]', 'text-[#4f4a6e]'];
const TOOLS = { lookup_policy: ['店铺政策', 'shop policy'], get_customer_history: ['客户历史', 'customer history'], search_sources: ['法规资料', 'laws and guidance'], get_member_account: ['会员账户', 'member account'], get_product_info: ['产品信息', 'product info'], get_price_history: ['价格记录', 'price history'], get_refund_record: ['退款记录', 'refund record'], get_tracking: ['物流跟踪', 'parcel tracking'], get_fulfilment_record: ['发货记录', 'packing record'], get_stock: ['库存', 'stock'], get_related_products: ['相关产品', 'related products'] };

/** One entry per AI specialist on this chat, in the order the AI manager chose them. */
export function teamOf(w) {
  if (!w) return [];
  const route = new Map(((w.routing && w.routing.specialists) || []).map((p) => [p.id, p]));
  return (w.specialists || []).map((r, i) => {
    const p = route.get(r.id) || {};
    return { id: r.id, i, name: B(r.name_zh || r.name, r.name), issue: r.issue_type || '', tools: [...new Set((r.tool_results || []).map((t) => t.tool))], rule: p.added_by === 'fixed rule', evidence: p.evidence_ids || [], words: p.words || [] };
  });
}
/** Which AI specialist each customer message was given to (only when there are two or more). messageId → [{name, i}] */
export function tagsFor(w, messages) {
  const team = teamOf(w), out = {};
  if (team.length < 2) return out;
  for (const m of messages) {
    if (m['角色'] !== '买家') continue;
    const text = String(m.message_text || '');
    for (const s of team) if (s.evidence.includes(m.message_id) || s.words.some((x) => text.includes(x))) (out[m.message_id] = out[m.message_id] || []).push({ name: s.name, i: s.i });
  }
  return out;
}
export const tagInk = (i) => INK[i % 4];

/** 两个问题，一次回复: the parts ClearReply found, each with its AI specialist, joining into one reply. */
export function Split({ w, category }) {
  const team = teamOf(w), n = team.length;
  if (!n || (n < 2 && !isDev())) return null;                 // one part is not news to staff
  return (
    <section aria-label={T('这个对话是怎么分工的', 'How this chat was split')}>
      <p className="text-sm leading-6 text-mute">{category ? T(`数据把这个会话归为 1 个类别（${category}）。`, `The data files this chat under 1 category (${category}).`) : ''} {T('清答发现 ', 'ClearReply found ')}<b className="font-semibold text-ink">{T(`${n} 个部分`, `${n} part${n > 1 ? 's' : ''}`)}</b> → <b className="font-semibold text-ink">{T(`${n} 位 AI 专员`, `${n} AI specialist${n > 1 ? 's' : ''}`)}</b> → <b className="font-semibold text-ink">{T('1 次回复', '1 reply')}</b></p>
      <div className={cn('mt-3 grid gap-2', n > 1 && 'grid-cols-2')}>
        {team.map((m) => (
          <div key={m.id} className={cn('rounded-md border p-3 text-sm', TONE[m.i % 4])}>
            <p className={cn('font-semibold', INK[m.i % 4])}>{m.name}{m.rule && <span className="ml-2 font-normal text-faint">{T('固定健康规则', 'fixed health rule')}</span>}</p>
            {m.issue && <p className="mt-1 leading-6">{m.issue}</p>}
            <p className="mt-1 text-faint">{T(`查询了 ${m.tools.length} 类记录`, `${m.tools.length} kind${m.tools.length === 1 ? '' : 's'} of record checked`)}{isDev() && m.tools.length ? `: ${m.tools.map((t) => (TOOLS[t] ? B(TOOLS[t][0], TOOLS[t][1]) : t)).join(' · ')}` : ''}</p>
          </div>
        ))}
      </div>
      {n > 1 && <p className="mt-2 text-center text-sm text-mute">{T('汇总为 1 份分析和 1 条回复草稿，交给客服审核', 'Combined into 1 analysis and 1 draft reply for staff to review')}</p>}
    </section>
  );
}

/** Live rule-based chips under the editable reply: the same checks as the real site. */
export function ReplyCheck({ text, chat }) {
  const { safety, warmth } = useMemo(() => { const c = checks(chat); return { safety: c.checkReply(text || ''), warmth: c.warmthChips(text || '') }; }, [text, chat?.id, isEn()]);
  // the same reply against the records (refund, courier, packing): fixed rules on the backend, no AI call
  const [facts, setFacts] = useState([]);
  useEffect(() => {
    if (!chat?.id || !(text || '').trim()) { setFacts([]); return undefined; }
    const wait = setTimeout(() => {
      fetch('/api/reply-check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ case_id: chat.id, text }) })
        .then((r) => (r.ok ? r.json() : { findings: [] })).then((d) => setFacts(d.findings || [])).catch(() => setFacts([]));
    }, 350);
    return () => clearTimeout(wait);
  }, [text, chat?.id]);
  const record = facts.map((f) => ({ level: f.level, label: `${T(f.zh, f.en)}${f.said ? T(`（回复写的是“${f.said}”）`, ` (the reply says "${f.said}")`) : ''}`, tip: f.evidence_id ? T(`依据记录 ${f.evidence_id}`, `From record ${f.evidence_id}`) : undefined }));
  const warns = safety.filter((c) => c.level === 'warn').length + record.filter((c) => c.level === 'warn').length;
  const chip = (c, i) => (
    <span key={i} title={c.tip || undefined} className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm', c.level === 'warn' ? 'bg-warnbg font-semibold text-warn' : c.level === 'ok' ? 'bg-okbg text-ok' : 'bg-soft text-mute')}>
      {c.level === 'warn' ? <AlertTriangle className="h-3.5 w-3.5" /> : c.level === 'ok' ? <Check className="h-3.5 w-3.5" /> : <Info className="h-3.5 w-3.5" />}{c.label}
    </span>
  );
  return (
    <Fold defaultOpen={warns > 0} className="border-t border-line px-4 py-2">
      <FoldTrigger className="group tap flex w-full items-center justify-between text-left text-sm"><span className="font-semibold">{T('回复检查', 'Reply check')}<span className={cn('ml-2 font-normal', warns ? 'text-warn' : 'text-ok')}>{warns ? T(`${warns} 处需要留意`, `${warns} to look at`) : T('没有发现问题', 'nothing found')}</span></span><ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" /></FoldTrigger>
      <FoldContent>
        {record.length > 0 && <><p className="pt-2 text-sm text-faint">{T('对照记录', 'Against the records')}</p><p className="flex flex-wrap gap-1.5 pb-1 pt-1">{record.map(chip)}</p></>}
        <p className="flex flex-wrap gap-1.5 pb-1 pt-2">{safety.map(chip)}</p>
        {warmth.length > 0 && <><p className="pt-2 text-sm text-faint">{T('温度检查', 'Warmth')}</p><p className="flex flex-wrap gap-1.5 pb-2 pt-1">{warmth.map(chip)}</p></>}
        {isDev() && <p className="pb-2 text-xs text-faint">{T('固定词表规则，未调用 AI；不会修改回复。', 'Fixed word-list rules, no AI call; the reply is never changed.')}</p>}
      </FoldContent>
    </Fold>
  );
}

function Row({ title, count, mark, children, open }) {
  return (
    <Fold defaultOpen={open} className="border-b border-line last:border-b-0">
      <FoldTrigger className="group tap flex w-full items-center justify-between py-3 text-left"><span className="font-semibold">{title}{count != null && <span className="ml-2 font-normal tabular-nums text-faint">{count}</span>}{mark && <span className="ml-2 inline-block h-2 w-2 rounded-full bg-gold"><span className="sr-only">{T('待您处理', 'needs you')}</span></span>}</span><ChevronDown className="h-4 w-4 flex-none text-faint transition-transform group-data-[state=open]:rotate-180" /></FoldTrigger>
      <FoldContent><div className="pb-4 text-sm leading-6">{children}</div></FoldContent>
    </Fold>
  );
}

/** The folds under the draft. `draft` / `setDraft` let "问题解决之后" add or remove its one sentence. */
export function Folds({ result, chat, draft, setDraft }) {
  const w = result.workflow || {}, a = result.analysis, sp = w.specialists || [];
  const rows = useMemo(() => lookups(sp), [result.run_id, isEn()]);
  const acts = sp.filter((s) => s.prepared_action).map((s) => ({ a: s.prepared_action, who: B(s.name_zh, s.name) }));
  const offers = sp.filter((s) => s.follow_up).map((s) => ({ f: s.follow_up, who: B(s.name_zh, s.name) }));
  const steps = (a.suggested_action?.steps || []).map(plain);
  const learned = result.learning?.examples || [];
  const [made, setMade] = useState({}), [text, setText] = useState({}), [busy, setBusy] = useState('');
  const [policy, setPolicy] = useState(null);
  useEffect(() => {
    let off = false; setMade({}); setPolicy(null);
    if (acts.length) getJSON(`/api/prepared-actions?case_id=${encodeURIComponent(chat.id)}`).then((d) => { if (!off) setMade(d.created || {}); }).catch(() => {});
    getJSON(`/api/policy-lines?case_id=${encodeURIComponent(chat.id)}`).then((d) => { if (!off && d?.lines?.length) setPolicy(d); }).catch(() => {});
    return () => { off = true; };
  }, [chat.id, result.run_id]);
  async function approve(p) {
    const summary = (text[p.proposal_id] ?? p.summary).trim();
    setBusy(p.proposal_id);
    const r = await post('/api/prepared-actions/approve', { proposal_id: p.proposal_id, summary, approved: true }, T('模拟工单已创建', 'Mock ticket created'));
    if (r?.result) setMade((m) => ({ ...m, [p.proposal_id]: { ticket_id: r.result.ticket_id, summary: r.result.details?.summary || summary } }));
    setBusy('');
  }
  const found = rows.filter((r) => r.found).length, systems = new Set(rows.map((r) => r.tool)).size;
  const waiting = acts.filter(({ a: p }) => !made[p.proposal_id]).length;
  return (
    <div className="border-t border-line">
      {rows.length > 0 && (
        <Row title={T('已核查的记录', 'Records checked')} count={rows.length}>
          <p className="mb-2 text-faint">{T(`${rows.length} 次查询，涉及 ${systems} 个系统，其中 ${found} 次查到记录。`, `${rows.length} lookups in ${systems} systems; ${found} found a record.`)}</p>
          <ul className="divide-y divide-line">
            {rows.map((r, i) => (
              <li key={i} className="flex gap-3 py-2.5">
                <Badge tone={r.found ? 'low' : 'plain'} className="h-fit flex-none">{r.found ? T('已查到', 'Found') : T('无记录', 'No record')}</Badge>
                <div className="min-w-0">
                  <p className="font-semibold">{r.system}{isDev() && r.demo && <span className="ml-2 font-normal text-faint">{T('模拟记录', 'demo record')}</span>}</p>
                  {r.lines.map((x, k) => <p key={k} className="break-words text-mute">{x}</p>)}
                  {isDev() && r.ids.length > 0 && <p className="break-all text-xs text-faint">{T('记录', 'Record')}: {r.ids.join(' ')} · {T('核查：', 'checked by ')}{r.who}</p>}
                  {r.limit && <p className="text-faint">{T('局限：', 'Limit: ')}{r.limit}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Row>
      )}
      {acts.length > 0 && (
        <Row title={T('已为您准备', 'Prepared for you')} count={acts.length} mark={waiting > 0} open={waiting > 0}>
          {acts.map(({ a: p, who }) => {
            const done = made[p.proposal_id], val = done ? done.summary : (text[p.proposal_id] ?? p.summary), short = val.trim().length < 10;
            return (
              <div key={p.proposal_id} className={cn('rounded-md border p-3', done ? 'border-line bg-[#faf8f4]' : 'border-gold bg-[#fffaf0]')}>
                <p className="font-semibold">{B(p.name_zh, p.name)} → {B(p.team_zh, p.team)}{isDev() && <span className="ml-2 font-normal text-faint">{T('模拟工单', 'mock ticket')}</span>}</p>
                <p className="text-faint">{p.added_by === 'fixed rule' ? T('由固定安全规则准备', 'Prepared by a fixed safety rule') : `${T('准备：', 'Prepared by ')}${who}`}{isDev() && (p.evidence_ids || []).length ? ` · ${p.evidence_ids.join(' ')}` : ''}</p>
                <label className="sr-only" htmlFor={`act-${p.proposal_id}`}>{T('提交内容', 'Details to submit')}</label>
                <textarea id={`act-${p.proposal_id}`} rows={3} maxLength={1500} disabled={!!done || busy === p.proposal_id} value={val} onChange={(e) => setText({ ...text, [p.proposal_id]: e.target.value })} className="mt-2 w-full resize-y rounded-md border border-[#8f8778] bg-card p-2 leading-6 disabled:border-line disabled:text-mute" />
                <EnglishOf text={val} />
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <Button size="sm" variant="primary" disabled={!!done || short || busy === p.proposal_id} onClick={() => approve(p)}><Check className="h-4 w-4" />{done ? T('模拟工单已创建', 'Mock ticket created') : busy === p.proposal_id ? T('正在创建…', 'Creating…') : T('批准并创建模拟工单', 'Approve and create mock ticket')}</Button>
                  <span role="status" className="text-faint">{done ? `${T('已创建', 'Created')}: ${done.ticket_id}` : short ? T('请至少输入 10 个字。', 'Enter at least 10 characters.') : T('仅为准备，尚未创建或发送，也未告知客户。', 'Prepared only. Nothing is created or sent, and the customer has not been told.')}</span>
                </div>
              </div>
            );
          })}
        </Row>
      )}
      {offers.length > 0 && (
        <Row title={T('问题解决之后', 'After this is resolved')} count={offers.length}>
          {offers.map(({ f, who }) => {
            const added = draft.includes(f.reply_sentence);
            return (
              <div key={f.sku || f.name}>
                <p className="font-semibold">{f.name} · ¥{f.list_price} · {T('有货', 'in stock')} {f.available}{isDev() && <span className="ml-2 font-normal text-faint">{T('模拟记录', 'demo record')}</span>}</p>
                {f.reason && <p className="text-mute">{f.reason}</p>}
                <p className="mt-2 border-l border-gold pl-3">“{f.reply_sentence}”</p>
                {f.standard_wording && isDev() && <p className="mt-1 text-faint">{T('此为标准用语：专员原句描述了产品功效或适用人群，因此未采用。', 'Standard wording: the specialist’s own sentence described what the product does or who it suits, so it was not used.')}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <Button size="sm" onClick={() => setDraft(added ? draft.replace(f.reply_sentence, '').replace(/\n{3,}/g, '\n\n').trimEnd() : `${draft.trimEnd()}\n\n${f.reply_sentence}`)}>{added ? T('从回复中移除', 'Remove from the reply') : T('加入回复', 'Add to the reply')}</Button>
                  <span role="status" className="text-faint">{added ? T('已加到草稿末尾，批准前请确认语句通顺。', 'Added to the end of the draft. Check it reads well before you approve.') : T('草稿中没有这句话。请在客户满意后再添加。', 'Not in the draft. Add it only when the customer is satisfied.')}{isDev() ? ` · ${T('建议：', 'suggested by ')}${who}` : ''}</span>
                </div>
              </div>
            );
          })}
        </Row>
      )}
      {steps.length > 0 && (
        <Row title={T('建议的下一步', 'Suggested next steps')} count={steps.length}>
          <ol className="list-decimal space-y-1.5 pl-5">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </Row>
      )}
      <Row title={T('AI 的判断依据', 'Why the AI thinks this')}>
        <dl className="space-y-3">
          {[[T('意图', 'Intent'), a.intent?.label, a.intent?.explanation], [T('情绪', 'Emotion'), a.emotion?.intensity, a.emotion?.explanation], [T('风险', 'Risk'), a.potential_risk?.level, a.potential_risk?.explanation], [T('优先级', 'Priority'), a.service_priority?.level, a.service_priority?.explanation]].map(([k, v, why]) => (
            <div key={k}><dt className="font-semibold">{k}{v && <span className="ml-2 font-normal text-mute">{({ low: T('低', 'low'), medium: T('中', 'medium'), high: T('高', 'high') })[v] || v}</span>}</dt><dd className="m-0 text-mute">{plain(why)}</dd></div>
          ))}
        </dl>
        {(a.missing_information || []).length > 0 && <><p className="mt-3 font-semibold">{T('缺失信息', 'Missing information')}</p><ul className="list-disc space-y-1 pl-5 text-mute">{a.missing_information.map((x, i) => <li key={i}>{plain(x)}</li>)}</ul></>}
        {(a.safety_notes || []).length > 0 && <><p className="mt-3 font-semibold">{T('安全提示', 'Safety notes')}</p><ul className="list-disc space-y-1 pl-5 text-mute">{a.safety_notes.map((x, i) => <li key={i}>{plain(x)}</li>)}</ul></>}
        {isDev() && (a.evidence || []).length > 0 && <><p className="mt-3 font-semibold">{T(`证据（${a.evidence.length}）`, `Evidence (${a.evidence.length})`)}</p><ul className="space-y-1 text-mute">{a.evidence.map((e) => <li key={e.id}><code className="text-xs text-faint">{e.id}</code> {e.supports}</li>)}</ul></>}
      </Row>
      {policy && (
        <Row title={T('店铺政策（示例）', 'Shop policy (sample)')} count={policy.lines.length}>
          <p className="mb-2 text-faint">{policy.label} {T('这些条目只给客服看，AI 分析不会收到。', 'These lines are shown to staff only; the AI analysis never receives them.')}</p>
          <ul className="divide-y divide-line">
            {policy.lines.map((l) => (
              <li key={l.id} className="py-2.5">
                <p className="flex flex-wrap items-center gap-2 font-semibold">{isDev() ? `${l.id} · ` : ''}{l.title}<Badge tone={l.tell_customer ? 'low' : 'plain'}>{l.tell_customer ? T('可告知客户', 'May be told') : T('仅供客服', 'Staff only')}</Badge></p>
                <p className="text-mute">{l.text}</p>
                {l.staff_note && <p className="text-faint">{T('内部备注：', 'Staff note: ')}{l.staff_note}</p>}
              </li>
            ))}
          </ul>
        </Row>
      )}
      {learned.length > 0 && <p className="py-3 text-sm leading-6 text-faint">{T('撰写本草稿时参考了客服在相似案例中的修改。', 'This draft was written knowing what staff changed in similar cases.')}{isDev() ? ` ${learned.map((x) => x.case_id).join(' ')}` : ''}</p>}
      <p className="py-3 text-sm leading-6 text-faint">{T('AI 专员只读取记录并准备处理动作；未经您批准，不会修改、发送或批准任何内容。', 'The AI specialists only read records and prepare actions. Nothing is changed, sent or approved without you.')}</p>
    </div>
  );
}

/* While an analysis runs: which step it is on, which AI specialists are working, and each record as soon as it comes
   back. Reads the backend's free, read-only progress every 1.5 s; it starts nothing and costs nothing. */
/** Demo only (see README, "Demo-only features"): a saved analysis is shown after a short replay of the same steps a live
    run goes through, with the specialists that run really used. No AI call is made; the result itself is the saved one. */
export const REPLAY_MS = 3000;
export function Replay({ team }) {
  const [at, setAt] = useState(0);
  useEffect(() => { setAt(0); const t = setInterval(() => setAt((n) => Math.min(n + 1, 3)), REPLAY_MS / 4); return () => clearInterval(t); }, []);
  const steps = [T('AI 经理选择 AI 专员', 'AI manager picks the AI specialists'), T('AI 专员查询记录', 'AI specialists look up the records'), T('汇总结论，检查回复', 'Combine the findings and check the reply')];
  return (
    <section aria-live="polite" className="rise rounded-lg border border-line bg-card p-4">
      <h3 className="font-semibold">{T('AI 经理处理这个对话', 'The AI manager handles this chat')}</h3>
      <ol className="mt-3 space-y-2">
        {steps.map((s, i) => (
          <li key={i} className={cn('flex items-center gap-2.5', i > at && 'text-faint')}>
            <span className={cn('grid h-5 w-5 flex-none place-items-center rounded-full border text-xs', i < at ? 'border-ok bg-ok text-white' : i === at ? 'border-ink' : 'border-edge')}>
              {i < at ? <Check className="h-3 w-3" /> : i === at ? <span className="h-2 w-2 animate-pulse rounded-full bg-ink" /> : null}
            </span>
            <span className={cn(i === at && 'font-semibold')}>{s}</span>
          </li>
        ))}
      </ol>
      {at >= 1 && (team || []).length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {team.map((m) => <li key={m.id}><Badge tone={at >= 2 ? 'low' : 'plain'}>{B(m.name_zh, m.name)} · {at >= 2 ? T('已完成', 'finished') : T('核查中…', 'checking…')}</Badge></li>)}
        </ul>
      )}
    </section>
  );
}

export function Live({ caseId }) {
  const [p, setP] = useState(null), [sec, setSec] = useState(0);
  useEffect(() => {
    const t0 = Date.now(); let off = false; setP(null); setSec(0);
    const read = () => getJSON(`/api/analysis-progress?case_id=${encodeURIComponent(caseId)}`).then((d) => { if (!off && d.stage && d.started * 1000 > t0 - 5000) setP(d); }).catch(() => {});
    read(); const a = setInterval(read, 1500), b = setInterval(() => setSec(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => { off = true; clearInterval(a); clearInterval(b); };
  }, [caseId]);
  const stage = p?.stage || 'routing', at = { routing: 0, specialists: 1, combining: 2, done: 3 }[stage] ?? 0;
  const sp = p?.specialists || [], done = new Set(sp.filter((s) => !s.partial).map((s) => s.id)), rows = lookups(sp);
  const steps = [T('AI 经理选择 AI 专员', 'AI manager picks the AI specialists'), T('AI 专员查询记录', 'AI specialists look up the records'), T('汇总结论，检查回复', 'Combine the findings and check the reply')];
  return (
    <section aria-live="polite" className="rise rounded-lg border border-line bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-semibold">{T('正在分析这个对话', 'Analysing this chat')}</h3>
        <span className="text-sm tabular-nums text-faint">{T(`${sec} 秒`, `${sec}s`)}</span>
      </div>
      <ol className="mt-3 space-y-2">
        {steps.map((s, i) => (
          <li key={i} className={cn('flex items-center gap-2.5', i > at && 'text-faint')}>
            <span className={cn('grid h-5 w-5 flex-none place-items-center rounded-full border text-xs', i < at ? 'border-ok bg-ok text-white' : i === at ? 'border-ink' : 'border-edge')}>
              {i < at ? <Check className="h-3 w-3" /> : i === at ? <span className="h-2 w-2 animate-pulse rounded-full bg-ink" /> : null}
            </span>
            <span className={cn(i === at && 'font-semibold')}>{s}</span>
          </li>
        ))}
      </ol>
      {(p?.chosen || []).length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {p.chosen.map((c) => <li key={c.id}><Badge tone={done.has(c.id) ? 'low' : 'plain'}>{B(c.name_zh, c.name)} · {done.has(c.id) ? T('已完成', 'finished') : T('核查中…', 'checking…')}</Badge></li>)}
        </ul>
      )}
      {rows.length > 0 && (
        <>
          <p className="mt-4 text-sm text-faint">{T(`目前已核查 ${rows.length} 条记录，可以先看：`, `${rows.length} records checked so far; you can read them now:`)}</p>
          <ul className="mt-1 divide-y divide-line">
            {rows.map((r, i) => (
              <li key={i} className="rise flex gap-3 py-2.5">
                <Badge tone={r.found ? 'low' : 'plain'} className="h-fit flex-none">{r.found ? T('已查到', 'Found') : T('无记录', 'No record')}</Badge>
                <div className="min-w-0"><p className="font-semibold">{r.system}</p>{r.lines.map((x, k) => <p key={k} className="break-words text-mute">{x}</p>)}</div>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-sm text-faint">{T('通常需要 30 到 60 秒。AI 专员只读取记录，不会修改或发送任何内容。', 'Usually 30 to 60 seconds. The AI specialists only read records; nothing is changed or sent.')}</p>
    </section>
  );
}

/** Demo only: who an approved cross-chat alert goes to, each name opening that chat (README, "Demo-only features").
    The other buyers get the reminder and the customers who reported the problem get the thank-you, in their own chats. */
export function SentTo({ s, onOpen }) {
  const sent = s.decision?.status === 'approved', others = s.others_in_data || [], reports = s.reports || [];
  const names = (list) => list.map((o, i) => <Fragment key={o.case_id}>{i > 0 && T('、', ', ')}<button type="button" onClick={() => onOpen?.(o.case_id)} className="font-semibold text-ink underline underline-offset-2 hover:text-goldink">{o.buyer}</button></Fragment>);
  return (
    <div className="mt-2 space-y-1 text-mute">
      {others.length > 0 && <p>{sent ? T('提醒已发送给：', 'Reminder sent to: ') : T('提醒将发送给：', 'Reminder goes to: ')}{names(others)}</p>}
      {reports.length > 0 && <p>{sent ? T('感谢已发送给：', 'Thank-you sent to: ') : T('感谢将发送给：', 'Thank-you goes to: ')}{names(reports)}</p>}
    </div>
  );
}
