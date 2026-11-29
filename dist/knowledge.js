/* Knowledge sources page. Interface text follows the 中文 / EN switch; source titles and summaries are shown as published. */
const $ = (s) => document.querySelector(s);
function el(tag, text) { const e = document.createElement(tag); e.textContent = text; return e; }
function card(source) {
  const a = el('article', ''), link = el('a', source.title);
  if (/^https:\/\/(www\.lorealparis\.com\.au|[a-z0-9.-]+\.gov\.cn)\//.test(source.url || '')) { link.href = source.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  a.append(link, el('p', source.summary || source.text), el('p', source.limitations), el('small', `${source.id || source.evidence_id} · ${source.market} · ${L('checked', '核查于')} ${source.verified_on}`));
  return a;
}
let catalogue = null, catalogueFailed = false, preview = null, previewError = '', searching = false;
function paint() {
  $('#sources').replaceChildren(...(catalogue ? catalogue.sources.map(card) : [el('p', catalogueFailed ? L('Restart the updated Python backend to load sources.', '请重启最新的 Python 后端以加载来源。') : L('Loading…', '正在加载…'))]));
  $('#status').textContent = searching ? L('Searching locally…', '正在本地搜索…') : previewError || (preview ? tx(preview.retrieval.reason) : '');
  $('#matches').replaceChildren(...(preview && !previewError ? preview.sources.map(card) : []));
}
fetch('/api/knowledge').then(async (r) => { if (!r.ok) throw Error(); return r.json(); })
  .then((d) => { catalogue = d.catalogue; paint(); })
  .catch(() => { catalogueFailed = true; paint(); });
$('#search').addEventListener('click', async () => {
  $('#search').disabled = true; searching = true; preview = null; previewError = ''; paint();
  try {
    const r = await fetch('/api/knowledge-preview', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({query: $('#query').value, product_id: $('#product').value || null, as_of: $('#asof').value})});
    const d = await r.json();
    if (!r.ok) throw Error(d.error || L('Preview failed', '预览失败'));
    preview = d;
  } catch (e) { previewError = e.message; }
  finally { searching = false; $('#search').disabled = false; paint(); }
});
onLangChange(paint);
paint();
