/* 团队看板 — the Team board. Managers watch; staff approve or dismiss. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, ArrowRight, Check, ChevronDown, HeartCrack, Loader2, MessagesSquare, PenLine, Search, Sparkles, UserCheck, Users, Workflow } from 'lucide-react';
import { Badge, Button, Card, Fold, FoldContent, FoldTrigger, ScrollArea, Tabs, TabsContent, TabsList, TabsTrigger, Tip, cn } from './components/ui/parts.jsx';
import { D, FU_KEYS, RISK_KINDS, fuStatus, getJSON, plural, post, riskName, riskTone, signals } from './lib/data.js';
import { T, isDev, isEn, reviews } from './lib/ui.js';
import { SentTo } from './Checked.jsx';

const B = (zh, en) => (isEn() && en ? en : zh);

export default function Board({ cases, fu: fuAll, onOpen, onNav }) {
  const [d, setD] = useState(null);
  const load = useCallback(() => Promise.all(['/api/patterns', '/api/recovery', '/api/team-growth', '/api/reply-memory/insights'].map((u) => getJSON(u).catch(() => null)))
    .then(([patterns, recovery, growth, learn]) => setD({ patterns, recovery, growth, learn })), []);
  useEffect(() => { load(); }, [load]);
  if (!d) return <div className="mx-auto w-full max-w-6xl space-y-4 p-8">{[96, 220, 220].map((h, i) => <div key={i} className="animate-pulse rounded-lg bg-soft" style={{ height: h }} />)}</div>;

  const open = (d.patterns?.signals || []).filter((s) => !s.decision);
  const fu = fuAll?.items || [];
  const tiles = [
    [MessagesSquare, T('会话', 'Conversations'), cases.filter((c) => !c.demo).length, T(`全部顾客对话，另有 ${cases.filter((c) => c.demo).length} 个示例对话`, `All customer chats, plus ${cases.filter((c) => c.demo).length} sample chats`)],
    [AlertTriangle, T('同一问题，多位顾客', 'One problem, several customers'), open.length, T('待处理的跨会话预警', 'Cross-chat alerts waiting')],
    [HeartCrack, T('结案但未恢复', 'Closed, not recovered'), d.recovery?.not_recovered ?? 0, T('顾客最后一句话仍不满意', 'Customer still unhappy at the end')],
    [UserCheck, T('跟进中', 'Following'), fu.filter((x) => x.status !== 'resolved').length, T('跟进看板上未完成的事项', 'Open items on the follow-up board')],
  ];
  const decide = async (id, action) => {
    const s = (d.patterns?.signals || []).find((x) => x.id === id), n = s?.others_in_data?.length ?? 0, m = s?.reports?.length ?? 0;
    if (await post('/api/patterns/decide', { id, action }, action === 'approve' ? T(`已发送：提醒 ${n} 位顾客，感谢 ${m} 位顾客`, `Sent: a reminder to ${plural(n, 'customer')}, a thank-you to ${plural(m, 'customer')}`) : action === 'dismiss' ? T('已忽略', 'Dismissed') : T('已撤销', 'Undone'))) load();
  };
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto w-full max-w-6xl px-6 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
          <h1 className="font-display text-3xl">{T('团队看板', 'Team board')}</h1>
          <p className="text-sm text-faint">{T('经理查看，客服批准或忽略', 'Managers watch; staff approve or dismiss')}</p>
        </div>
        <div className="mb-8 grid grid-cols-2 gap-x-5 gap-y-6 border-y border-line py-5 md:grid-cols-4">
          {tiles.map(([Icon, k, v, hint], i) => (
            <div key={k} className={cn('py-1 md:pl-5', i > 0 && 'md:border-l md:border-line', i === 0 && 'md:pl-0')}>
              <p className="flex items-center gap-2 text-sm text-mute"><Icon className="h-4 w-4 flex-none text-gold" />{k}</p>
              <p className="mt-2 text-4xl font-semibold leading-none tabular-nums">{v}</p>
              <p className="mt-2 text-sm text-faint">{hint}</p>
            </div>
          ))}
        </div>
        <Tabs defaultValue="today">
          <TabsList className="px-0"><TabsTrigger value="today">{T('今日', 'Today')}</TabsTrigger><TabsTrigger value="team">{T('AI 团队', 'AI team')}</TabsTrigger><TabsTrigger value="insights">{T('洞察', 'Insights')}</TabsTrigger></TabsList>
          <TabsContent value="today" className="grid grid-cols-1 gap-6 pt-6 lg:grid-cols-2 [&>*]:min-w-0">
            <Patterns signals={d.patterns?.signals || []} decide={decide} onOpen={onOpen} />
            <div className="space-y-6"><Recovery r={d.recovery} fu={fu} onOpen={onOpen} /><FuStatus fu={fu} onNav={onNav} /></div>
          </TabsContent>
          <TabsContent value="team" className="space-y-6 pt-6">
            <Team g={d.growth} reload={load} />
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0"><ReplyReview l={d.learn} /><Learning l={d.learn} reload={load} /></div>
          </TabsContent>
          <TabsContent value="insights" className="grid grid-cols-1 gap-6 pt-6 lg:grid-cols-2 [&>*]:min-w-0">
            <Products cases={cases} fu={fu} onOpen={onOpen} /><Risks cases={cases} /><Scenes cases={cases} />
          </TabsContent>
        </Tabs>
      </div>
    </ScrollArea>
  );
}

function Patterns({ signals: list, decide, onOpen }) {
  const rows = [...list].sort((a, b) => (a.decision ? 1 : 0) - (b.decision ? 1 : 0));
  return (
    <Card>
      <h2 className="mb-1 text-lg font-semibold">{T('同一问题，多位顾客', 'One problem, several customers')}</h2>
      <p className="mb-4 text-sm text-faint">{T('两位以上顾客反映同一商品或同一批次的问题时，提前预警。', 'When two or more customers report the same product or batch, the team is warned early.')}</p>
      <ul className="divide-y divide-line">
        {rows.map((s) => {
          const done = s.decision?.status;
          return (
            <li key={s.id} className="py-3">
              <Fold>
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-warnbg font-display text-lg text-warn tabular-nums">{s.reports?.length ?? 0}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{B(s.name_zh, s.name_en)}</p>
                    <p className="truncate text-sm text-mute">{s.product}{s.batch_code ? ` · ${T('批号', 'batch')} ${s.batch_code}` : ''}</p>
                  </div>
                  {done && <Badge tone={done === 'approved' ? 'low' : 'plain'}>{done === 'approved' ? T('已发送', 'Sent') : T('已忽略', 'Dismissed')}</Badge>}
                  <FoldTrigger asChild><Button size="sm" variant={done ? 'ghost' : 'outline'} className="group">{T('查看', 'View')}<ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" /></Button></FoldTrigger>
                </div>
                <FoldContent>
                  <div className="mt-3 rounded-md bg-[#faf8f4] p-3 text-sm leading-6">
                    <p className="text-mute">{B(s.check_zh, s.check_en)}</p>
                    {s.messages?.others_zh && <p className="mt-2 border-l-2 border-gold pl-3">{B(s.messages.others_zh, s.messages.others_en)}</p>}
                    {s.messages?.thanks_zh && <Fold><FoldTrigger className="group mt-2 flex items-center gap-1 text-goldink hover:underline">{T('核查后的致谢消息', 'Thank-you message after the check')}<ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" /></FoldTrigger><FoldContent><p className="mt-2 border-l-2 border-edge pl-3">{B(s.messages.thanks_zh, s.messages.thanks_en)}</p></FoldContent></Fold>}
                    {done !== 'dismissed' && <SentTo s={s} onOpen={onOpen} />}
                    {isDev() && <p className="mt-2 text-xs text-faint">{s.id} · {T(`阈值 ${s.threshold}`, `threshold ${s.threshold}`)} · {T('规则提示，未调用 AI', 'rule-based, no AI call')}</p>}
                    <div className="mt-3 flex gap-2">
                      {done ? <Button size="sm" onClick={() => decide(s.id, 'reopen')}>{T('撤销决定', 'Undo decision')}</Button>
                        : <><Button variant="primary" size="sm" onClick={() => decide(s.id, 'approve')}><Check className="h-4 w-4" />{T('批准消息', 'Approve message')}</Button><Button size="sm" onClick={() => decide(s.id, 'dismiss')}>{T('忽略', 'Dismiss')}</Button></>}
                    </div>
                  </div>
                </FoldContent>
              </Fold>
            </li>
          );
        })}
        {rows.length === 0 && <li className="py-3 text-sm text-faint">{T('暂无预警', 'No alerts')}</li>}
      </ul>
    </Card>
  );
}

function Recovery({ r, fu, onOpen }) {
  if (!r) return null;
  // what happened next to flagged cases on the follow-up board: who or what closed them
  const ends = (fu?.items || []).map((x) => x.recovery_outcome?.outcome).filter(Boolean), n = (k) => ends.filter((e) => e === k).length;
  const open = (fu?.items || []).filter((x) => x.status !== 'resolved' && ((x.recovery_hold && !x.recovery_hold.released_utc) || x.recovery_flag)).length;
  const parts = [[T('已恢复', 'Recovered'), r.recovered, 'bg-ok'], [T('等待承诺兑现', 'Waiting on a promise'), r.waiting, 'bg-[#d9a441]'], [T('尚未恢复', 'Not recovered'), r.not_recovered, 'bg-bad'], ...(r.unclear ? [[T('无法判断', 'Unclear'), r.unclear, 'bg-[#b9b2a6]']] : [])];
  const sum = parts.reduce((a, p) => a + (p[1] || 0), 0) || 1;
  return (
    <Card>
      <h2 className="mb-1 text-lg font-semibold">{T('结案不等于顾客满意', 'Closed is not the same as recovered')}</h2>
      <p className="mb-4 text-sm text-faint">{T(`${r.conversations} 个会话中，${r.started_upset} 位顾客一开始就不满意。`, `Of ${r.conversations} chats, ${r.started_upset} customers started out upset.`)}</p>
      <div className="flex h-3 overflow-hidden rounded-full bg-soft">{parts.map(([k, v, c]) => <Tip key={k} label={`${k} ${v}`}><span className={cn('h-full', c)} style={{ width: `${(v / sum) * 100}%` }} /></Tip>)}</div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-mute">{parts.map(([k, v, c]) => <span key={k} className="flex items-center gap-2"><i className={cn('h-2 w-2 rounded-full', c)} />{k} <b className="tabular-nums text-ink">{v}</b></span>)}</div>
      <p className="mt-4 rounded-md bg-[#faf8f4] px-3 py-2 text-sm text-mute">{T('跟进后的结果：', 'After follow-up: ')}
        <b className="tabular-nums text-ok">{n('recovered')}</b> {T('件顾客回复满意后结案', 'closed on a satisfied reply')} · <b className="tabular-nums text-ink">{n('no_reply')}</b> {T('件回访无回复', 'no reply')} · <b className="tabular-nums text-ink">{n('supervisor_closed')}</b> {T('件主管结案', 'closed by a supervisor')} · <b className={cn('tabular-nums', open ? 'text-bad' : 'text-ink')}>{open}</b> {T('件仍在等顾客回复', 'still waiting on the customer')}</p>
      <p className="mt-4 text-sm text-mute">{T(`会话结束时仍不满意的顾客共 ${(r.not_recovered_rows || []).length} 位`, `${(r.not_recovered_rows || []).length} customers were still unhappy when the chat ended`)}{(r.not_recovered_rows || []).length > r.not_recovered ? T(`，其中 ${r.not_recovered} 位一开始就不满意。`, `; ${r.not_recovered} of them started out upset.`) : T('。', '.')}</p>
      <ul className="mt-1 divide-y divide-line">
        {(r.not_recovered_rows || []).slice(0, 9).map((x) => (
          <li key={x.case_id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1"><p className="truncate"><b className="font-semibold">{x.buyer}</b><span className="text-mute"> · {D(x.subscene)}</span>{(r.on_board || []).includes(x.case_id) && <Badge tone="gold" className="ml-2 px-2 py-0 text-xs">{T('跟进中', 'Following')}</Badge>}</p><p className="truncate text-sm text-mute">{T('最后一句：', 'Last words: ')}“{x.last_words}”</p></div>
            <Button size="sm" variant="ghost" onClick={() => onOpen(x.case_id)}>{T('打开', 'Open')}<ArrowRight className="h-4 w-4" /></Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function FuStatus({ fu, onNav }) {
  return (
    <Card>
      <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{T('跟进看板状态', 'Follow-up board status')}</h2><Button size="sm" variant="ghost" onClick={() => onNav('follow')}>{T('打开看板', 'Open the board')}<ArrowRight className="h-4 w-4" /></Button></div>
      <div className="grid grid-cols-3 gap-3">
        {FU_KEYS.map((k) => <div key={k} className="rounded-md bg-[#faf8f4] p-3"><p className="text-sm text-mute">{fuStatus(k)}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{fu.filter((x) => x.status === k).length}</p></div>)}
      </div>
    </Card>
  );
}

// What each AI specialist may look up and prepare, for the click-to-open card on the AI team picture.
// Record names follow lib/checked.js; actions and the hand-written team follow specialists/roster.json and
// scripts/prepared_actions.py (the team API only sends counts). A grown specialist brings its own tools and no actions.
const TOOL_LABEL = {
  get_refund_record: ['退款记录', 'Refund record'], get_tracking: ['物流跟踪', 'Courier tracking'], get_fulfilment_record: ['仓库打包记录', 'Warehouse packing record'],
  get_price_history: ['价格记录', 'Price history'], get_stock: ['库存', 'Stock'], get_related_products: ['相关商品', 'Related products'],
  get_member_account: ['会员账户', 'Membership account'], get_product_info: ['商品信息', 'Product information'], get_customer_history: ['顾客历史', 'Customer history'],
  lookup_policy: ['店铺政策', 'Shop policy'], search_sources: ['法规与指引', 'Laws and guidance'],
};
const ACTION_LABEL = {
  refund_investigation: ['退款核查工单', 'Refund investigation ticket', '财务团队', 'Finance team'],
  price_protection_review: ['价保复核申请', 'Price-protection review', '售后团队', 'After-sales team'],
  courier_enquiry: ['快递查询', 'Courier enquiry', '物流团队', 'Logistics team'],
  intercept_request: ['拦截或改址申请', 'Intercept or address change', '物流团队', 'Logistics team'],
  resend_request: ['补发或换货申请', 'Resend or exchange request', '仓库团队', 'Warehouse team'],
  return_authorisation: ['退货审核申请', 'Return review request', '售后团队', 'After-sales team'],
  safety_handoff: ['转交产品安全团队', 'Hand-off to product safety', '产品安全团队', 'Product-safety team'],
  livestream_check: ['直播承诺核查', 'Livestream promise check', '直播运营团队', 'Livestream operations'],
  invoice_request: ['发票申请', 'Invoice request', '财务团队', 'Finance team'],
};
const SPEC_ACTIONS = {
  refund: ['refund_investigation', 'price_protection_review'], logistics: ['courier_enquiry', 'intercept_request'], replacement: ['resend_request'],
  returns: ['return_authorisation'], product_advisor: [], health_safety: ['safety_handoff'], orders_membership: ['livestream_check', 'invoice_request', 'price_protection_review'], generalist: [],
};
const COVERS_ZH = {
  refund: '退款进度、退款未到账、少退、退货运费报销、价保差价', logistics: '查包裹、催发货、物流停滞或疑似丢件、显示签收未收到、拦截或改地址',
  replacement: '漏发赠品、错发色号、破损、少发正装或配件、会员赠礼未发，以及需要补发或换货的问题', returns: '七天无理由退货、错发或不适退货、仅退款、真假疑问退货、拒收',
  product_advisor: '成分与肤质、色号选择、使用方法、套装与礼品推荐、正品鉴别、比价与优惠', health_safety: '使用后皮肤不适或过敏、孕期与哺乳期能否使用等健康安全问题',
  orders_membership: '会员积分与权益、预售与尾款、价保、直播间承诺、发票', generalist: '不属于其他专员的问题',
};

function Team({ g, reload }) {
  if (!g) return null;
  const grown = g.active || [], all = [...g.team, ...grown.filter((x) => !g.team.some((s) => s.id === x.id))];
  const steps = [[Search, T('发现', 'Notice'), T('自动', 'automatic')], [PenLine, T('起草', 'Draft'), T('AI 经理', 'AI manager')], [UserCheck, T('批准', 'Approve'), T('经理', 'manager')], [Users, T('加入', 'Join'), T('自动', 'automatic')]];
  const act = async (id, action, ok) => { if (await post(`/api/team-growth/${action}`, { id }, ok)) reload(); };
  // drafting takes one paid call of about 20 seconds: the button shows it is working and counts the seconds
  const [drafting, setDrafting] = useState(null), [secs, setSecs] = useState(0);
  useEffect(() => { if (!drafting) return undefined; setSecs(0); const t = setInterval(() => setSecs((n) => n + 1), 1000); return () => clearInterval(t); }, [drafting]);
  const run = async (label) => { setDrafting(label); try { if (await post('/api/team-growth/draft', { label, confirm_paid: true }, T('草稿已生成，等待经理批准', 'Draft ready, waiting for a manager'))) reload(); } finally { setDrafting(null); } };
  const [spec, setSpec] = useState(null);       // the AI specialist card opened on the team picture
  const draft = (label) => toast(T('起草一位新的 AI 专员会调用一次付费的 AI', 'Drafting a new AI specialist makes one paid AI call'), { description: T('试验页的后端没有密钥时不会产生费用。', 'The trial backend makes no charge while it has no API key.'), action: { label: T('起草', 'Draft'), onClick: () => run(label) } });
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px] [&>*]:min-w-0">
      <div className="space-y-6">
        <Card>
          <h2 className="mb-1 text-lg font-semibold">{T('AI 团队', 'AI team')}</h2>
          <p className="mb-6 text-sm text-faint">{T(`${all.length} 位 AI 专员`, `${all.length} AI specialists`)}{grown.length ? T(`，其中 ${grown.length} 位由团队自己成长出来`, `, ${grown.length} grown by the team itself`) : ''}{T('。', '.')}</p>
          <div className="flex flex-col items-center">
            <div className="flex items-center gap-2 rounded-lg bg-night px-5 py-3 text-white"><Workflow className="h-4 w-4 text-[#d2ab6a]" /><b className="font-semibold">{T('AI 经理', 'AI manager')}</b><span className="text-sm text-[#bfb8ad]">{T('分配问题，汇总回复', 'routes the problems, joins the reply')}</span></div>
            <span className="h-6 w-px bg-edge" />
            <div className="grid w-full grid-cols-2 gap-3 border-t border-edge pt-6 sm:grid-cols-3 lg:grid-cols-4">
              {all.map((s) => {
                const isNew = grown.some((x) => x.id === s.id), on = spec === s.id;
                return (
                  <button key={s.id} type="button" aria-expanded={on} onClick={() => setSpec(on ? null : s.id)}
                    className={cn('tap flex flex-col justify-start rounded-lg border p-3 text-left transition-colors', isNew ? 'border-gold bg-[#fffaf0]' : 'border-line bg-card', on ? 'ring-2 ring-gold' : 'hover:border-edge')}>
                    <p className="flex items-center gap-1 font-semibold">{isNew && <Sparkles className="h-4 w-4 flex-none text-gold" />}{B(s.name_zh, s.name_en)}<ChevronDown className={cn('ml-auto h-4 w-4 flex-none text-faint transition-transform', on && 'rotate-180')} /></p>
                    <p className="mt-1 text-sm text-faint">{T(`可查 ${s.lookups ?? s.tools?.length ?? 0} 类记录`, `${s.lookups ?? s.tools?.length ?? 0} kinds of lookup`)}{s.actions ? T(` · 可准备 ${s.actions} 类操作`, ` · ${s.actions} kinds of action`) : ''}</p>
                    {isDev() && <p className="mt-1 break-words text-xs text-faint">{(s.tools || []).join(' · ')}</p>}
                  </button>
                );
              })}
            </div>
            {(() => {
              const s = all.find((x) => x.id === spec);
              if (!s) return null;
              const isNew = grown.some((x) => x.id === s.id), acts = (SPEC_ACTIONS[s.id] || []).filter((a) => ACTION_LABEL[a]);
              const covers = isEn() ? s.covers : (COVERS_ZH[s.id] || (isNew ? `${s.label || B(s.name_zh, s.name_en)}相关问题` : s.covers));
              return (
                <div className="rise mt-3 w-full rounded-lg border border-line bg-[#faf8f4] p-4 text-sm">
                  <p className="font-semibold">{B(s.name_zh, s.name_en)}</p>
                  {covers && <p className="mt-1 text-mute"><span className="text-faint">{T('负责：', 'Handles: ')}</span>{covers}</p>}
                  <p className="mt-3 text-faint">{T('可查的记录', 'Records it can look up')}</p>
                  <p className="mt-1 flex flex-wrap gap-1.5">{(s.tools || []).map((t) => <Badge key={t} tone="plain">{TOOL_LABEL[t] ? T(TOOL_LABEL[t][0], TOOL_LABEL[t][1]) : t}</Badge>)}</p>
                  <p className="mt-3 text-faint">{T('可准备的操作', 'Actions it can prepare')}</p>
                  {acts.length ? <ul className="mt-1 space-y-1">{acts.map((a) => <li key={a}>{T(ACTION_LABEL[a][0], ACTION_LABEL[a][1])} <span className="text-faint">→ {T(ACTION_LABEL[a][2], ACTION_LABEL[a][3])}</span></li>)}</ul>
                    : <p className="mt-1 text-mute">{T('无，只给出结论和回复建议', 'None: findings and a reply suggestion only')}</p>}
                  <p className="mt-3 text-xs text-faint">{T('只能读取记录；准备的操作需要客服批准，不会自行修改、退款或发送。', 'Read-only: prepared actions wait for staff approval; it never changes, refunds or sends anything itself.')}</p>
                </div>
              );
            })()}
          </div>
        </Card>
        {grown.map((x) => <Grown key={x.id} x={x} onRemove={() => act(x.id, 'remove', T('已从团队移除', 'Removed from the team'))} />)}
      </div>
      <div className="space-y-6">
        <Card>
          <h2 className="mb-4 text-lg font-semibold">{T('会成长的团队', 'A team that grows')}</h2>
          <ol className="grid grid-cols-4 gap-2">
            {steps.map(([Icon, n, who], i) => (
              <li key={n} className="text-center">
                <span className={cn('mx-auto grid h-12 w-12 place-items-center rounded-full border', i === 2 ? 'border-gold bg-[#f6e7c4] text-[#5c4a2c]' : 'border-edge bg-card')}><Icon className="h-5 w-5" /></span>
                <p className="mt-2 font-semibold">{n}</p><p className="text-xs text-faint">{who}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm leading-6 text-mute">{T(`同一类新问题出现 ${g.threshold} 次，AI 经理起草一位新的 AI 专员，经理批准后才加入团队。`, `When the same new kind of question comes up ${g.threshold} times, the AI manager drafts a new AI specialist; it joins only after a manager approves.`)}</p>
        </Card>
        <Card>
          <h2 className="mb-3 text-lg font-semibold">{T('正在观察的新问题', 'New questions being watched')}</h2>
          {(g.waiting || []).length === 0 && (g.candidates || []).length === 0 && <p className="text-sm text-faint">{T('暂时没有。', 'None for now.')}</p>}
          <ul className="space-y-3">
            {(g.waiting || []).map((w) => (
              <li key={w.label}>
                <p className="flex justify-between text-sm"><span>{w.label}</span><span className="tabular-nums text-mute">{w.count} / {w.threshold}</span></p>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full bg-gold transition-[width] duration-500" style={{ width: `${Math.min(100, (w.count / w.threshold) * 100)}%` }} /></div>
                {w.ready && (drafting === w.label
                  ? <p role="status" aria-live="polite" className="mt-2 flex items-center gap-2 text-sm text-mute"><Button size="sm" disabled aria-busy="true"><Loader2 className="h-4 w-4 animate-spin" />{T('AI 经理起草中…', 'AI manager drafting…')}</Button><span className="tabular-nums text-faint">{T(`${secs} 秒 · 约 20 秒`, `${secs}s · about 20s`)}</span></p>
                  : <Button size="sm" className="mt-2" disabled={!!drafting} onClick={() => draft(w.label)}><PenLine className="h-4 w-4" />{T('起草 AI 专员', 'Draft an AI specialist')}</Button>)}
              </li>
            ))}
          </ul>
          {(g.candidates || []).map((x) => (
            <div key={x.id} className="mt-4 rounded-md border border-dashed border-gold bg-[#fffdf8] p-3 text-sm">
              <p className="font-semibold">{B(x.name_zh, x.name_en)}</p><p className="mt-1 text-mute">{T('AI 专员草稿 · 待批准', 'AI specialist draft · waiting for approval')}</p>
              {x.covers && <p className="mt-2 leading-6 text-mute">{x.covers}</p>}
              <Own x={x} />
              <div className="mt-3 flex gap-2"><Button size="sm" variant="primary" onClick={() => act(x.id, 'approve', T('已批准，加入团队', 'Approved, joined the team'))}><Check className="h-4 w-4" />{T('批准', 'Approve')}</Button><Button size="sm" onClick={() => act(x.id, 'reject', T('已驳回', 'Rejected'))}>{T('驳回', 'Reject')}</Button></div>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}

// what the AI manager drafted for the AI specialist to know and to look up; the manager sees it before approving
function Own({ x }) {
  const lines = x.knowledge || [], recs = x.records || [];
  if (!lines.length && !recs.length) return null;
  // closed by default so the card stays short on screen; one click opens the knowledge and records
  return (
    <Fold defaultOpen={false} className="mt-3 text-sm">
      <FoldTrigger className="group tap flex items-center gap-1.5 font-semibold">
        {T('它的知识与可查的记录', 'Its knowledge and records')} <span className="font-normal tabular-nums text-faint">{lines.length + recs.length}</span>
        <ChevronDown className="h-4 w-4 flex-none text-faint transition-transform group-data-[state=open]:rotate-180" />
      </FoldTrigger>
      <FoldContent>
    <div className="mt-2 space-y-3">
      {lines.length > 0 && (
        <div>
          <p className="font-semibold">{T('它的知识', 'Its knowledge')} <span className="font-normal tabular-nums text-faint">{lines.length}</span></p>
          <ul className="mt-1 space-y-1">{lines.map((l) => <li key={l.evidence_id} className="rounded-md border border-line bg-card p-2 leading-6"><b className="font-semibold">{l.title}</b><span className="text-mute"> · {l.text}</span></li>)}</ul>
        </div>
      )}
      {recs.length > 0 && (
        <div>
          <p className="font-semibold">{T('它可以查的记录', 'Records it can look up')} <span className="font-normal tabular-nums text-faint">{recs.length}</span></p>
          <ul className="mt-1 space-y-1">{recs.map((r) => <li key={r.evidence_id} className="rounded-md border border-line bg-card p-2 leading-6"><b className="font-semibold">{r.title}</b><span className="text-mute">{(r.fields || []).map((f) => ` · ${f.label}：${f.value}`).join('')}</span></li>)}</ul>
        </div>
      )}
    </div>
      </FoldContent>
    </Fold>
  );
}

// the grown AI specialist: what it was grown from, and the same chat before and after it joined
function Grown({ x, onRemove }) {
  const ba = x.before_after, col = (t, side) => (
    <div className={cn('rounded-md border p-3', side === 'after' ? 'border-gold bg-[#fffaf0]' : 'border-line bg-[#faf8f4]')}>
      <p className="mb-2 flex items-center justify-between text-sm font-semibold">{side === 'after' ? T('加入之后', 'After it joined') : T('加入之前', 'Before it joined')}<span className="font-normal text-faint">{String(t.at || '').slice(0, 10)}</span></p>
      <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-mute">{(t.points || []).map((p, i) => <li key={i}>{p}</li>)}</ul>
      {(t.checks || []).length > 0 && <p className="mt-2 text-sm"><b className="font-semibold">{T(`${t.checks.length} 项需客服核对`, `${t.checks.length} checks for staff`)}</b></p>}
      <p className="mt-2 text-sm text-faint">{(t.lookups || []).length ? T(`查了 ${t.lookups.length} 类记录`, `${t.lookups.length} kinds of record looked up`) : T('没有可查的记录', 'No record to look up')}{isDev() && (t.lookups || []).length ? `: ${t.lookups.join(' · ')}` : ''}</p>
    </div>
  );
  return (
    <Card className="border-gold">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="h-4 w-4 text-gold" />{B(x.name_zh, x.name_en)}</h2><p className="mt-1 text-sm text-faint">{T(`由 ${x.grown_from?.length || 0} 个同类问题成长而来 · 已处理 ${x.handled ?? 0} 个会话 · ${String(x.decided_at || '').slice(0, 10)} 经理批准`, `Grown from ${x.grown_from?.length || 0} similar questions · handled ${x.handled ?? 0} chats · approved by a manager on ${String(x.decided_at || '').slice(0, 10)}`)}</p></div>
        <Button size="sm" variant="ghost" onClick={onRemove}>{T('从团队移除', 'Remove from team')}</Button>
      </div>
      {ba && <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">{col(ba.before, 'before')}{col(ba.after, 'after')}</div>}
      {ba && <p className="mt-2 text-sm text-faint">{T(`同一个示例对话 ${ba.case_id}`, `The same sample chat, ${ba.case_id}`)}</p>}
      <Own x={x} />
      {isDev() && <Fold><FoldTrigger className="group mt-3 flex items-center gap-1 text-sm font-semibold hover:text-goldink">{T('它的规则（AI 经理起草）', 'Its rules (drafted by the AI manager)')}<ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" /></FoldTrigger><FoldContent><pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-[#faf8f4] p-3 text-xs leading-5">{x.rules}</pre></FoldContent></Fold>}
    </Card>
  );
}

// 回复审核: drafts staff approved and how much they changed, from the server's record of approved replies (the same
// record the learning card counts), so the two cards never disagree; this browser's own list only when the server has none
function ReplyReview({ l }) {
  const server = (l?.history || []).map((h) => ({ case: h.case_id, edit: Math.round(h.edit_percent ?? 0), at: h.approved_at }));
  const list = server.length ? server : reviews(), avg = list.length ? Math.round(list.reduce((a, r) => a + r.edit, 0) / list.length) : null;
  return (
    <Card>
      <h2 className="mb-1 text-lg font-semibold">{isDev() ? T('回复审核与试用测量（本浏览器）', 'Reply review and trial measures (this browser)') : T('回复审核', 'Reply review')}</h2>
      <p className="mb-4 text-sm text-faint">{T('客服批准了多少草稿，改动了多少。', 'How many drafts staff approved, and how much they changed.')}</p>
      <div className="grid grid-cols-3 gap-3">
        {[[T('已批准', 'Approved'), list.length], [T('平均改动', 'Average edit'), avg == null ? '—' : `${avg}%`], [T('原样批准', 'Approved unchanged'), list.filter((r) => r.edit === 0).length]].map(([k, v]) => <div key={k} className="rounded-md bg-[#faf8f4] p-3"><p className="text-sm text-mute">{k}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{v}</p></div>)}
      </div>
      {list.length === 0 ? <p className="mt-4 text-sm text-faint">{T('还没有批准过草稿。在工作台批准一条后，这里会出现数字。', 'No draft approved yet. Approve one on the workstation and the numbers appear here.')}</p>
        : <ul className="mt-4 divide-y divide-line text-sm">{list.slice(-5).reverse().map((r) => <li key={r.case} className="flex items-center justify-between py-2"><span>{r.case}</span><span className="text-mute">{T(`改动 ${r.edit}%`, `${r.edit}% edited`)} · {new Date(r.at).toLocaleString(isEn() ? 'en-GB' : 'zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></li>)}</ul>}
    </Card>
  );
}

// 从客服的修改中学习: counts from approved replies; a person decides what a recurring edit means
function Learning({ l, reload }) {
  if (!l) return null;
  const retire = async (id, to) => { if (await post('/api/reply-memory/retire', { memory_id: id, retired: to }, to ? T('已停用这条示例', 'Example retired') : T('已恢复这条示例', 'Example restored'))) reload(); };
  const pct = (v) => (v == null ? '—' : `${v}%`);
  return (
    <Card>
      <h2 className="mb-1 text-lg font-semibold">{T('从客服的修改中学习', 'Learning from staff corrections')}</h2>
      <p className="mb-4 text-sm text-faint">{T('批准过的回复会成为以后草稿的参考示例。', 'Approved replies become examples for later drafts.')}</p>
      <div className="grid grid-cols-3 gap-3">
        {[[T('已学习的回复', 'Replies learned'), l.approved], [T('平均改动', 'Average edit'), pct(l.average_edit_percent)], [T('基准改动', 'Baseline edit'), pct(l.baseline_edit_percent)]].map(([k, v]) => <div key={k} className="rounded-md bg-[#faf8f4] p-3"><p className="text-sm text-mute">{k}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{v}</p></div>)}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[[T('客服常删掉的话', 'Phrases staff remove'), l.removed_by_staff], [T('客服常加上的话', 'Phrases staff add'), l.added_by_staff]].map(([k, rows]) => (
          <div key={k}><h3 className="mb-2 text-sm font-semibold">{k}</h3>{(rows || []).length === 0 ? <p className="text-sm text-faint">{T('还没有重复出现的修改', 'No recurring edit yet')}</p> : <ul className="divide-y divide-line text-sm">{rows.slice(0, 5).map((x, i) => <li key={i} className="flex gap-2 py-1.5"><b className="min-w-6 text-goldink tabular-nums">{x.count ?? x[1]}</b><span>{x.phrase ?? x.text ?? x[0]}</span></li>)}</ul>}</div>
        ))}
      </div>
      {(l.examples || []).length > 0 && <ul className="mt-4 divide-y divide-line text-sm">{l.examples.slice(0, 6).map((e) => <li key={e.memory_id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 truncate">{e.case_id} · {T(`用过 ${e.uses ?? 0} 次`, `used ${e.uses ?? 0}×`)}{e.retired ? ` · ${T('已停用', 'retired')}` : ''}</span><Button size="sm" variant="ghost" onClick={() => retire(e.memory_id, !e.retired)}>{e.retired ? T('恢复', 'Restore') : T('停用', 'Retire')}</Button></li>)}</ul>}
      {isDev() && <p className="mt-3 text-xs text-faint">{l.note}</p>}
    </Card>
  );
}

// 产品预警: the same product, two or more customers with a health or complaint warning (rules only)
function Products({ cases, fu, onOpen }) {
  const tracked = new Set(fu.filter((x) => x.status !== 'resolved').map((x) => x.case_id));
  const flagged = useMemo(() => {
    const by = new Map();
    for (const c of cases) {
      const kinds = new Set(signals(c).map((s) => s.kind).filter((k) => k === 'health' || k === 'escalation')); if (!kinds.size) continue;
      new Set((c.orders || []).map((o) => String(o['商品名称'] || '').trim()).filter(Boolean)).forEach((name) => {
        const p = by.get(name) || { name, cases: [], buyers: new Set(), health: 0, escalation: 0 };
        p.cases.push(c); p.buyers.add(c.buyer || c.id); kinds.forEach((k) => { p[k] += 1; }); by.set(name, p);
      });
    }
    return [...by.values()].filter((p) => p.buyers.size >= 2).sort((a, b) => (b.health - a.health) || (b.cases.length - a.cases.length) || a.name.localeCompare(b.name));
  }, [cases]);
  const [all, setAll] = useState(false);
  const n = all ? flagged.length : isDev() ? 8 : 4;          // short by default; one click shows the rest in place
  return (
    <Card className="lg:col-span-2">
      <h2 className="mb-1 text-lg font-semibold">{isDev() ? T('产品预警：多位客户反映同一产品', 'Early warning by product: several customers, same product') : T('多位顾客反映的产品', 'Products several customers complained about')}</h2>
      <p className="mb-4 text-sm text-faint">{T('同一产品有两位以上顾客出现健康或投诉预警。', 'The same product with a health or complaint warning from two or more customers.')}</p>
      {flagged.length === 0 && <p className="text-sm text-faint">{T('暂无', 'None')}</p>}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {flagged.slice(0, n).map((p) => (
          <div key={p.name} className="rounded-md border border-line p-3">
            <p className="flex items-start justify-between gap-3"><b className="font-semibold leading-6">{p.name}</b><span className="flex-none text-sm text-mute">{T(`${p.buyers.size} 位顾客`, `${p.buyers.size} customers`)}</span></p>
            <p className="mt-2 flex flex-wrap gap-1.5">{p.health > 0 && <Badge tone="high">{riskName('health')} {p.health}</Badge>}{p.escalation > 0 && <Badge tone="high">{riskName('escalation')} {p.escalation}</Badge>}</p>
            <p className="mt-2 flex flex-wrap gap-1">{p.cases.slice(0, 6).map((c) => <button key={c.id} onClick={() => onOpen(c.id)} className="h-7 rounded-sm bg-soft px-2 text-sm hover:bg-[#e7dfd1]">{c.id}{tracked.has(c.id) ? ' ✓' : ''}</button>)}{p.cases.length > 6 && <span className="self-center text-sm text-faint">+{p.cases.length - 6}</span>}</p>
          </div>
        ))}
      </div>
      {flagged.length > n && <Button size="sm" variant="ghost" className="mt-3 -ml-3" aria-expanded={false} onClick={() => setAll(true)}>{T(`再看 ${flagged.length - n} 个产品`, `Show ${flagged.length - n} more product${flagged.length - n > 1 ? 's' : ''}`)}<ChevronDown className="h-4 w-4" /></Button>}
      {all && flagged.length > (isDev() ? 8 : 4) && <Button size="sm" variant="ghost" className="mt-3 -ml-3" aria-expanded onClick={() => setAll(false)}>{T('收起', 'Show fewer')}<ChevronDown className="h-4 w-4 rotate-180" /></Button>}
    </Card>
  );
}

function Risks({ cases }) {
  const rows = useMemo(() => { const m = {}; for (const c of cases) for (const s of signals(c)) m[s.kind] = (m[s.kind] || 0) + 1; return RISK_KINDS.map((k) => [k, m[k] || 0]); }, [cases]);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <Card>
      <h2 className="mb-1 text-lg font-semibold">{isDev() ? T('风险预警（按类型）', 'Risk warnings by type') : T('风险预警', 'Risk warnings')}</h2>
      <p className="mb-4 text-sm text-faint">{T('按类型统计有预警的会话。规则提示，不是 AI 判断。', 'Chats with a warning, by type. Rule-based, not an AI judgement.')}</p>
      <ul className="space-y-3">
        {rows.map(([k, v]) => (
          <li key={k} className="grid grid-cols-[112px_1fr_40px] items-center gap-3 text-sm">
            <Badge tone={riskTone(k)} className="justify-center">{riskName(k)}</Badge>
            <span className="h-3 overflow-hidden rounded-full bg-soft"><span className={cn('block h-full rounded-full', riskTone(k) === 'high' ? 'bg-bad' : 'bg-[#d9a441]')} style={{ width: `${(v / max) * 100}%` }} /></span>
            <b className="text-right tabular-nums">{v}</b>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Scenes({ cases }) {
  const rows = useMemo(() => { const m = {}; for (const c of cases) m[c.scene] = (m[c.scene] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1]); }, [cases]);
  const max = rows[0]?.[1] || 1;
  return (
    <Card>
      <h2 className="mb-4 text-lg font-semibold">{T('按服务类别的会话', 'Conversations by service category')}</h2>
      <ul className="space-y-3">
        {rows.map(([k, v]) => (
          <li key={k} className="grid grid-cols-[120px_1fr_40px] items-center gap-3 text-sm">
            <span className="truncate">{D(k)}</span>
            <span className="h-3 overflow-hidden rounded-full bg-soft"><span className="block h-full rounded-full bg-ink" style={{ width: `${(v / max) * 100}%` }} /></span>
            <b className="text-right tabular-nums">{v}</b>
          </li>
        ))}
      </ul>
    </Card>
  );
}
