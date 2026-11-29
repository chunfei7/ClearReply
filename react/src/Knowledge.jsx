/* 知识来源 — the sources the AI may quote, with their check dates. Shown in 审核详情 view, as on the real site. */
import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { Badge, Card, ScrollArea, cn } from './components/ui/parts.jsx';
import { getJSON } from './lib/data.js';
import { T } from './lib/ui.js';

export default function Knowledge() {
  const [cat, setCat] = useState(null), [q, setQ] = useState(''), [kind, setKind] = useState('all');
  useEffect(() => { getJSON('/api/knowledge').then((r) => setCat(r.catalogue)).catch(() => setCat({ sources: [] })); }, []);
  const KIND = { product: T('商品信息', 'Product'), policy: T('政策', 'Policy'), rule: T('规则', 'Rule'), guide: T('指引', 'Guide'), regulation: T('法规', 'Regulation'), law: T('法律', 'Law'), guidance: T('指引', 'Guidance'), contact: T('联系方式', 'Contact'), site_terms: T('网站条款', 'Site terms') };
  const today = new Date().toISOString().slice(0, 10);
  const kinds = useMemo(() => ['all', ...new Set((cat?.sources || []).map((s) => s.kind))], [cat]);
  const rows = useMemo(() => (cat?.sources || []).filter((s) => (kind === 'all' || s.kind === kind) && (!q || [s.title, s.summary, s.id, ...(s.keywords || [])].join(' ').toLowerCase().includes(q.toLowerCase()))), [cat, q, kind]);
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto w-full max-w-6xl px-6 py-8">
        <div className="mb-6"><h1 className="font-display text-3xl">{T('知识来源', 'Knowledge sources')}</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-mute">{T('AI 只能引用这里列出的来源。每个来源都有核对日期，过期的会标出来。', 'The AI may only quote the sources listed here. Each has a check date, and overdue ones are marked.')}</p>{cat?.version && <p className="mt-1 text-xs text-faint">{cat.version}</p>}</div>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <label className="relative block w-72 max-w-full"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('搜索来源', 'Search sources')} aria-label={T('搜索来源', 'Search sources')} className="h-10 w-full rounded-md border border-[#8f8778] bg-card pl-9 pr-3 text-sm placeholder:text-faint" /></label>
          <div role="radiogroup" aria-label={T('类型', 'Type')} className="flex flex-wrap gap-1 rounded-lg bg-soft p-1">{kinds.map((k) => <button key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cn('h-8 rounded-md px-3 text-sm text-mute', kind === k && 'bg-card font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,.08)]')}>{k === 'all' ? T('全部', 'All') : KIND[k] || k}</button>)}</div>
          <span className="ml-auto text-sm text-faint">{T(`${rows.length} 个来源`, `${rows.length} sources`)}</span>
        </div>
        {!cat && <div className="h-64 animate-pulse rounded-lg bg-soft" />}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 [&>*]:min-w-0">
          {rows.map((s) => {
            const late = s.review_by && s.review_by < today;
            return (
              <Card key={s.id} className="transition-shadow hover:shadow-[0_4px_18px_rgba(60,45,20,.10)]">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold leading-6">{s.title}</h2>
                  {s.url && <a href={s.url} target="_blank" rel="noreferrer" aria-label={T('打开来源', 'Open source')} className="grid h-8 w-8 flex-none place-items-center rounded-md text-mute hover:bg-soft hover:text-ink"><ExternalLink className="h-4 w-4" /></a>}
                </div>
                <p className="mt-2 text-sm leading-6 text-mute">{s.summary}</p>
                {s.limitations && <p className="mt-1 text-sm leading-6 text-faint">{s.limitations}</p>}
                <p className="mt-3 flex flex-wrap items-center gap-2 text-sm"><Badge>{KIND[s.kind] || s.kind}</Badge>{s.market && <Badge>{s.market}</Badge>}<code className="text-xs text-faint">{s.id}</code><span className="text-faint">{T('核对于', 'checked')} {s.verified_on}</span>{late ? <Badge tone="medium">{T('已过复核日期', 'review overdue')} {s.review_by}</Badge> : <span className="text-faint">· {T('复核期限', 'review by')} {s.review_by}</span>}</p>
              </Card>
            );
          })}
        </div>
      </div>
    </ScrollArea>
  );
}
