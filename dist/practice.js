/* Practice Evaluation (independent mock case). Interface text follows the 中文 / EN switch; model output is shown as returned. */
const button = document.querySelector('#run'), consent = document.querySelector('#consent'), statusEl = document.querySelector('#status'), results = document.querySelector('#results');
const scenario = document.querySelector('#scenario'), rag = document.querySelector('#rag');
let ready = false, busy = false, statusText = () => L('Loading practice setup…', '正在加载练习设置…'), lastData = null;
function setStatus(fn) { statusText = fn; statusEl.textContent = fn(); }
function update() { button.disabled = !ready || busy || !consent.checked; consent.disabled = busy; scenario.disabled = busy; rag.disabled = busy; }
consent.addEventListener('change', update);
function element(tag, text, cls) { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; }
function card(title, item) {
  const c = element('article', ''); c.append(element('h2', title));
  if (item.error) { c.append(element('p', item.error, 'warning')); return c; }
  const r = item.result, u = item.usage;
  const tiles = element('div', '', 'pe-tiles');
  [[item.calls, L('Qwen calls', 'Qwen 调用')], [`${item.elapsed_seconds}s`, L('Time', '用时')], [u.total_tokens.toLocaleString(), item.usage_complete ? L('Total tokens', '总 tokens') : L('Known tokens', '已知 tokens')]]
    .forEach(([value, label]) => { const t = element('div', '', 'pe-tile'); t.append(element('strong', String(value)), element('span', label)); tiles.append(t); });
  c.append(tiles);
  c.append(element('p', L(`Input: ${u.prompt_tokens} · Output: ${u.completion_tokens}${item.usage_complete ? '' : ' · Usage incomplete'}`,
    `输入：${u.prompt_tokens} · 输出：${u.completion_tokens}${item.usage_complete ? '' : ' · 用量不完整'}`), 'muted'));
  const p = r.analysis?.service_priority;
  c.append(element('h3', L('Service priority: ', '服务优先级：') + (p?.level ? tx(p.level) : L('Not assessed', '未评估'))));
  c.append(element('p', p?.explanation || L('No separate priority returned.', '未单独返回优先级。')));
  c.append(element('p', L('Evidence: ', '证据：') + (p?.evidence_ids || []).join(', '), 'muted'));
  c.append(element('blockquote', r.analysis?.draft_reply || L('No valid draft reply returned.', '未返回有效的回复草稿。')));
  c.append(element('h3', L('Retrieved sources', '检索到的来源')));
  c.append(element('p', r.retrieval?.reason ? tx(r.retrieval.reason) : L('Retrieval off.', '未开启检索。'), 'muted'));
  for (const source of r.knowledge_sources || []) {
    const link = element('a', source.evidence_id + ' · ' + source.title);
    if (/^https:\/\/(www\.lorealparis\.com\.au|[a-z0-9.-]+\.gov\.cn)\//.test(source.url || '')) { link.href = source.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
    c.append(link, element('p', source.text), element('p', source.limitations, 'muted'));
  }
  const warnings = r.validation_warnings || [];
  c.append(element('p', warnings.length ? warnings.map(tx).join('\n') : L('No automated validation warnings. Human factual review is still required.', '没有自动校验警告。仍需人工核对事实。'), warnings.length ? 'warning' : 'muted'));
  const d = element('details', ''); d.append(element('summary', L('View full analysis and run ID', '查看完整分析和运行编号'))); d.append(element('pre', JSON.stringify(r, null, 2))); c.append(d);
  return c;
}
function paintStatic() {
  document.querySelector('#scenario-description').textContent = scenario.value === 'au_product'
    ? L('Independent Australian product enquiry asking whether the named Revitalift Filler Smoothing Cleanser contains fragrance.', '独立的澳洲产品咨询：询问指定的 Revitalift Filler Smoothing Cleanser 是否含香精。')
    : L('A customer reports no parcel or tracking updates and asks for help. The order was placed four days earlier. Actual shipping and carrier status are unknown. No verified AU product scope.', '客户反映包裹和物流都没有更新，请求帮助。订单是四天前下的，实际发货和快递状态未知。不涉及经核实的澳洲产品范围。');
  document.querySelector('#cost-note').innerHTML = L('One comparison makes <strong>2 billable Qwen calls</strong>: one comparator call and one full-system call. Each new run incurs additional usage.',
    '一次对比会产生 <strong>2 次计费的 Qwen 调用</strong>：对照组 1 次，完整系统 1 次。每次新运行都会产生额外用量。');
  if (!ready && !document.querySelector('#fixture').textContent) document.querySelector('#fixture').textContent = L('Loading…', '正在加载…');
  statusEl.textContent = statusText();
  results.replaceChildren(...(lastData ? [card(L('Single-call comparator', '单次调用对照组'), lastData.results.comparator), card(L('Full ClearReply', '完整的清答'), lastData.results.full_system)] : []));
}
function loadFixture() {
  ready = false; consent.checked = false; lastData = null; document.querySelector('#fixture').textContent = ''; update(); paintStatic();
  fetch('/api/practice-case?scenario=' + encodeURIComponent(scenario.value)).then(async (r) => { if (!r.ok) throw Error(); return r.json(); })
    .then((data) => { document.querySelector('#fixture').textContent = JSON.stringify(data, null, 2); ready = true; setStatus(() => L('Ready. Check the usage box to enable the button.', '已就绪。勾选用量确认框后即可运行。')); update(); })
    .catch(() => setStatus(() => L('Practice API unavailable. Restart the updated Python backend; this page requires it.', '练习接口不可用。请重启最新的 Python 后端，此页面需要它。')));
}
scenario.addEventListener('change', loadFixture);
rag.addEventListener('change', () => { consent.checked = false; lastData = null; paintStatic(); update(); });
onLangChange(paintStatic);
loadFixture();
button.addEventListener('click', async () => {
  busy = true; update(); lastData = null; paintStatic();
  setStatus(() => L('Running comparator, then full system… Please keep this page open. This may take a few minutes.', '正在运行对照组，然后运行完整系统……请保持此页面打开，可能需要几分钟。'));
  try {
    const response = await fetch('/api/practice-compare', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({confirm_paid: true, scenario: scenario.value, rag_enabled: rag.checked})});
    const data = await response.json();
    if (!response.ok) throw Error(data.error || L('Comparison could not start.', '对比无法开始。'));
    lastData = data;
    const same = data.same_evidence_and_first_pass_settings;
    setStatus(() => same === true ? L('Finished. Identical evidence and first-pass model settings verified.', '已完成。已核实两者使用相同的证据和首轮模型设置。')
      : same === false ? L('Finished, but evidence/settings differed. Do not treat this as a matched comparison.', '已完成，但证据或设置不同。不要把它当作对等的对比。')
      : L('One or both runs failed. No automatic retry was made; another run incurs additional usage.', '有一个或两个运行失败。未自动重试；再次运行会产生额外用量。'));
    paintStatic();
  } catch (e) {
    const message = e.message;
    setStatus(() => message || L('Connection failed. The backend may still be processing; check before retrying.', '连接失败。后端可能仍在处理，请先确认再重试。'));
  } finally { busy = false; consent.checked = false; update(); }
});
