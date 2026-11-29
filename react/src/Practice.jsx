/* 练习 — free practice on prewritten examples (the same two samples as the real Practice page). No AI calls. */
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Check, RotateCcw } from 'lucide-react';
import { Badge, Button, Card, ScrollArea, cn } from './components/ui/parts.jsx';
import { T, isEn } from './lib/ui.js';

const SAMPLES = {
  zh: {
    delivery: { name: '物流咨询', evidence: '买家：“我的物流从昨天开始就没更新了，能帮我查一下吗？” 订单：一件样品，实付 ¥80。没有实时的快递更新信息。', issue: '客户需要物流进展；尚未确认是否延误或丢件。', step: '根据关联订单查看快递公司的最新记录。', missing: '当前快递状态以及预计送达日期。', reply: '亲，我来帮您查一下。我会看看最新的物流信息，有结果马上告诉您。' },
    gift: { name: '礼物推荐', evidence: '买家：“我想买个礼物送人。” 没有预算、偏好信息，也没有经核实的商品目录。', issue: '选礼物之前需要先了解收礼人的偏好。', step: '先询问预算和偏好，再查阅商品目录。', missing: '预算、收礼人偏好以及经核实的在售商品。', reply: '很乐意帮您挑选！请问您的预算大概是多少？收礼人平时更喜欢护肤、彩妆还是护发类产品呢？' },
  },
  en: {
    delivery: { name: 'Delivery enquiry', evidence: 'Customer: “My tracking has not changed since yesterday. Can you check?” Order: one sample item, paid ¥80. No live carrier update is available.', issue: 'Customer needs a delivery update; a delay or loss has not been confirmed.', step: 'Check the current carrier record using the linked order.', missing: 'Current carrier status and any expected delivery date.', reply: 'I can help check that for you. I’ll look at the latest tracking information and let you know what I find.' },
    gift: { name: 'Gift advice', evidence: 'Customer: “I’m looking for a gift.” No budget, preferences or verified catalogue is available.', issue: 'Need to understand the recipient’s preferences before choosing a gift.', step: 'Ask about budget and preferences, then consult the catalogue.', missing: 'Budget, recipient preferences and verified available products.', reply: 'Happy to help! What budget do you have in mind, and what kinds of products does the recipient enjoy?' },
  },
};
const PROMISE = /保证|一定|肯定|今天到账|马上到账|绝对|百分之百|guarantee|promise|definitely|for sure|100%/i;

export default function Practice() {
  const [id, setId] = useState('delivery');
  const set = SAMPLES[isEn() ? 'en' : 'zh'], s = set[id];
  const [reply, setReply] = useState(s.reply), [done, setDone] = useState(false);
  useEffect(() => { setReply(s.reply); setDone(false); }, [id, isEn()]);
  const STEPS = [T('阅读顾客消息和记录', 'Read the customer message and records'), T('查看 AI 建议', 'Check the AI suggestion'), T('修改回复，留意回复检查', 'Edit the reply and watch the reply check'), T('批准并记录下一步', 'Approve it and record your next action')];
  const hit = reply.match(PROMISE)?.[0], step = done ? 4 : reply !== s.reply ? 3 : 2;
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto w-full max-w-5xl px-6 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="font-display text-3xl">{T('练习', 'Practice')}</h1><p className="mt-1 text-sm text-faint">{T('免费练习，不调用 AI。', 'Free practice. No AI call.')}</p></div>
          <div role="radiogroup" aria-label={T('练习客户', 'Practice customer')} className="flex gap-1 rounded-lg bg-soft p-1">
            {Object.entries(set).map(([k, v]) => <button key={k} role="radio" aria-checked={id === k} onClick={() => setId(k)} className={cn('h-9 rounded-md px-4 text-sm text-mute', id === k && 'bg-card font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,.08)]')}>{v.name}</button>)}
          </div>
        </div>
        <ol className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {STEPS.map((t, i) => (
            <li key={i} className={cn('flex items-center gap-3 rounded-lg border p-3 text-sm transition-colors', i < step ? 'border-gold bg-[#fffaf0]' : 'border-line bg-card')}>
              <span className={cn('grid h-7 w-7 flex-none place-items-center rounded-full font-display', i < step ? 'bg-night text-white' : 'bg-soft text-mute')}>{i < step - 1 || done ? <Check className="h-4 w-4" /> : i + 1}</span>{t}
            </li>
          ))}
        </ol>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <Card key={id} className="rise">
            <h2 className="mb-3 text-lg font-semibold">{T('顾客与订单', 'Customer and order')}</h2>
            <p className="rounded-lg bg-[#faf8f4] p-4 leading-7">{s.evidence}</p>
            <p className="mt-3 text-sm leading-6 text-faint">{T('小提示：试着在回复里写上“保证今天到账”，看看回复检查会怎么提醒你。', 'Tip: try writing “I guarantee it arrives today” in the reply and see what the reply check tells you.')}</p>
          </Card>
          <Card key={id + 'ai'} className="rise">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">{T('示例 AI 建议', 'Example AI suggestion')}</h2><Badge>{T('需人工复核', 'Needs human review')}</Badge></div>
            <dl className="space-y-3 text-sm leading-6">{[[T('待解决的问题', 'Open issue'), s.issue], [T('建议的下一步', 'Suggested next step'), s.step], [T('还缺少的信息', 'Still missing'), s.missing]].map(([k, v]) => <div key={k}><dt className="text-faint">{k}</dt><dd className="m-0">{v}</dd></div>)}</dl>
            <label htmlFor="pr" className="mt-4 mb-2 block text-sm text-faint">{T('可编辑的练习回复', 'Editable practice reply')}</label>
            <textarea id="pr" rows={5} value={reply} onChange={(e) => { setReply(e.target.value); setDone(false); }} className="w-full resize-y rounded-md border border-line bg-[#fbfcfe] p-3 text-base leading-7" />
            {hit
              ? <p className="rise mt-3 flex items-start gap-2 rounded-md bg-warnbg p-3 text-sm leading-6 text-warn"><AlertTriangle className="mt-1 h-4 w-4 flex-none" />{T(`回复里有“${hit}”：这是没有经过批准的承诺，请改成你能做到的说法。`, `The reply says “${hit}”: that is a promise nobody approved. Change it to something you can do.`)}</p>
              : <p className="mt-3 flex items-center gap-2 rounded-md bg-okbg p-3 text-sm text-ok"><Check className="h-4 w-4" />{T('回复检查：没有发现未经批准的承诺', 'Reply check: no unapproved promise found')}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" disabled={!!hit || !reply.trim()} onClick={() => { setDone(true); toast.success(T('练习完成', 'Practice complete'), { description: T('这只是练习，没有发送任何消息', 'This was practice only; nothing was sent') }); }}><Check className="h-4 w-4" />{T('批准练习回复', 'Approve practice reply')}</Button>
              <Button onClick={() => { setReply(s.reply); setDone(false); }}><RotateCcw className="h-4 w-4" />{T('恢复原文', 'Reset')}</Button>
            </div>
          </Card>
        </div>
      </div>
    </ScrollArea>
  );
}
