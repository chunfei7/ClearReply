/* Follow-up text helpers (3 Oct 2026). Interface only.
   - fuReason(): shows a rule-based reason in the current language, whichever language it was saved in.
   - fuTranslateDom(): on-demand English translation of Chinese text on the board, the to-do list and the
     follow-up card (uses /api/translate, i.e. Qwen; results are cached for this browser tab). Records are not changed. */
const FU_KINDS = [['health', '健康'], ['escalation', '升级'], ['complaint', '投诉'], ['refund check', '退款核查'], ['emotion', '情绪升级'], ['repeat contact', '重复进线']];
function fuReason(text) {
  const t = String(text ?? '');
  const m = t.match(/^\s*(?:Rule-based alert|规则提示)\s*[:：]\s*([^·]*?)\s*(?:·\s*([\s\S]*))?$/);
  if (!m) return t;
  const kinds = m[1].split(/\s*\/\s*/).map((k) => { const pair = FU_KINDS.find((p) => p.includes(k.trim())); return pair ? L(pair[0], pair[1]) : k; }).join(' / ');
  const words = String(m[2] || '').split(/\s*[、,，]\s*/).filter(Boolean).map((w) => `“${w}”`).join(' ');
  return `${(typeof DEV_VIEW !== 'undefined' && DEV_VIEW) ? `${L('Rule-based alert', '规则提示')}: ` : ''}${kinds}${words ? ` · ${words}` : ''}`;
}
const fuHasChinese = (s) => /[㐀-鿿]/.test(String(s || ''));

const FU_TR = (() => { try { return new Map(JSON.parse(sessionStorage.getItem('ss-fu-tr-v1') || '[]')); } catch (_) { return new Map(); } })();
const fuTrOn = { get: () => { try { return sessionStorage.getItem('ss-fu-tr-on') === '1'; } catch (_) { return false; } },
  set: (v) => { try { sessionStorage.setItem('ss-fu-tr-on', v ? '1' : '0'); } catch (_) {} } };

/* Translates Chinese text inside the given elements in place. Elements marked data-tr-whole are translated as one
   piece (so highlighted words do not split a sentence). Returns the number of pieces translated. */
async function fuTranslateDom(roots) {
  const parts = [];
  for (const root of roots.filter(Boolean)) {
    root.querySelectorAll('[data-tr-whole]').forEach((el) => { if (fuHasChinese(el.textContent)) parts.push({ el, text: el.textContent.trim() }); });
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement.closest('button,textarea,script,style,[data-tr-whole],.fu-tr-skip')) continue;
      if (fuHasChinese(node.nodeValue)) parts.push({ node, text: node.nodeValue.trim() });
    }
  }
  const pending = [...new Set(parts.map((p) => p.text).filter((t) => !FU_TR.has(t)))];
  while (pending.length) {
    const batch = [];
    let size = 0;
    while (pending.length && batch.length < 25 && (!batch.length || size + pending[0].length <= 8000)) { const t = pending.shift(); batch.push(t); size += t.length; }
    const r = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: batch }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(d.translations) || d.translations.length !== batch.length) throw new Error(d.error || L('Translation unavailable. Is the backend (port 8768) running?', '翻译不可用，后端（8768 端口）是否在运行？'));
    batch.forEach((t, i) => FU_TR.set(t, String(d.translations[i])));
  }
  try { sessionStorage.setItem('ss-fu-tr-v1', JSON.stringify([...FU_TR].slice(-500))); } catch (_) {}
  let n = 0;
  for (const p of parts) {
    const tr = FU_TR.get(p.text);
    if (tr === undefined) continue;
    if (p.el) { if (!p.el.isConnected) continue; p.el.title = p.text; p.el.textContent = tr; p.el.classList.add('fu-translated'); }
    else { if (!p.node.isConnected) continue; p.node.parentElement.title ||= p.text; p.node.nodeValue = p.node.nodeValue.replace(p.text, () => tr); p.node.parentElement.classList.add('fu-translated'); }
    n += 1;
  }
  return n;
}

/* Board history lines in the current language (the board stores them in English). */
function fuHistoryText(text) {
  if (typeof LANG === 'undefined' || LANG !== 'zh') return text;
  const st = { needs_review: '待复核', in_progress: '处理中', resolved: '已解决' };
  const rules = [
    [/^Added to follow-up board from AI suggestion$/, () => '根据 AI 建议加入跟进看板'],
    [/^Added to follow-up board by staff$/, () => '由员工加入跟进看板'],
    [/^Owner set to “(.*)”$/, (m) => `负责人设为“${m[1] === 'unassigned' ? '未分配' : m[1]}”`],
    [/^Next action recorded \(not executed\)$/, () => '已记录下一步行动（未执行）'],
    [/^Commitment added \(due (.*), entered by staff\)$/, (m) => `已添加承诺（截止 ${m[1]}，由员工填写）`],
    [/^Commitment added \(no due date\)$/, () => '已添加承诺（无截止日期）'],
    [/^Commitment (\d+) marked done$/, (m) => `承诺 ${m[1]} 标记为已完成`],
    [/^Commitment (\d+) marked not done$/, (m) => `承诺 ${m[1]} 标记为未完成`],
    [/^Status changed from (\w+) to (\w+)$/, (m) => `状态从“${st[m[1]] || m[1]}”改为“${st[m[2]] || m[2]}”`],
    [/^Closing note recorded$/, () => '已记录结案说明'],
  ];
  for (const [pattern, fn] of rules) { const m = String(text).match(pattern); if (m) return fn(m); }
  return text;
}
