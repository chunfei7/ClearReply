// English content: in the EN interface, one switch shows the Chinese chats, drafts, records and alerts in English.
// The page's text is swapped in place (the data stays Chinese), and swapped back when the switch is off.
// Translations come from the backend: saved ones need no key; new text is one batched Qwen call, only with a key.
// Never touched: text boxes (what could be sent to a customer), anything marked translate="no", masked names, one-character avatars.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { isEn } from './ui.js';

const CJK = /[㐀-鿿]/;
// numbers, IDs, dates and links become placeholders, so "3:59:59 后同步" and "3:59:58 后同步" share one translation
const NUM = /https?:\/\/[^\s<>"]+|[A-Za-z0-9_]*\d[A-Za-z0-9_]*(?:[.,:/#-][A-Za-z0-9_]+)*/g;
const SKIP = /^[㐀-鿿]$|^[㐀-鿿][a-z0-9]?\*\*$/;           // an avatar letter, or a masked name such as 苏m**
const KEY = 'rt-english';

const read = () => { try { return localStorage.getItem(KEY) === '1'; } catch (_) { return false; } };
const st = { on: read(), busy: 0, reason: null, error: null, v: 0 };
const subs = new Set();
const emit = () => { st.v += 1; subs.forEach((f) => f()); };
const memory = new Map();        // template -> English
const failed = new Set();        // templates with no translation this session (no key / offline / error): not asked again
const pending = new Set();       // asked for, not sent yet
const sending = new Set();       // sent, waiting for the answer: never asked again meanwhile
let timer = 0, running = false;

export const template = (text) => { const vals = []; return [text.replace(NUM, (m) => { vals.push(m); return `Q9Z${vals.length - 1}`; }), vals]; };
// Chinese has no spaces, so the English can come back as "Eye CreamQ9Z0": a word and a value get a space between them
export const fill = (english, vals) => english.replace(/([A-Za-z])(?=Q9Z\d)/g, '$1 ').replace(/Q9Z(\d+)/g, (m, i) => vals[+i] ?? m);
export const wanted = (text) => !!text && CJK.test(text) && !SKIP.test(text.trim());

export function setEnglish(on) {
  st.on = on; st.reason = null; st.error = null; failed.clear();
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (_) {}
  emit();
}
export function useEnglish() { useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => st.v); return st; }

/** The English for one text, or undefined while it is being fetched, or null when there is none. */
export function lookup(text) {
  const [t, vals] = template(text.trim());
  if (memory.has(t)) return fill(memory.get(t), vals);
  return failed.has(t) ? null : undefined;
}
export function need(text) {
  const [t] = template(text.trim());
  if (memory.has(t) || failed.has(t) || pending.has(t) || sending.has(t)) return;
  pending.add(t);
  if (!running) { clearTimeout(timer); timer = setTimeout(flush, 120); }
}

// One round at a time (up to 3 batches together): text asked for meanwhile waits for the next round.
async function flush() {
  if (running || !pending.size) return;
  running = true;
  try {
    while (pending.size) {
      const all = [...pending]; pending.clear(); all.forEach((t) => sending.add(t));
      const batches = [];
      for (let i = 0; i < all.length;) {                    // the backend takes up to 25 texts and 24 000 characters a call
        const batch = []; let size = 0;
        while (i < all.length && batch.length < 25 && (!batch.length || size + all[i].length <= 10000)) { size += all[i].length; batch.push(all[i++]); }
        batches.push(batch);
      }
      for (let k = 0; k < batches.length; k += 3) await Promise.all(batches.slice(k, k + 3).map(send));
    }
  } finally { running = false; }
}

async function send(batch) {
  st.busy += 1; emit();
  try {
    // a time limit, so one stuck request cannot hold its texts forever (the backend allows Qwen 90 s and one retry)
    const r = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: batch }), signal: AbortSignal.timeout(200000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(j.translations) || j.translations.length !== batch.length) throw new Error(j.error || `HTTP ${r.status}`);
    batch.forEach((t, k) => { const e = j.translations[k]; if (typeof e === 'string' && e !== t) memory.set(t, e); else failed.add(t); });
    if (j.reason) st.reason = j.reason;
  } catch (e) {
    batch.forEach((t) => failed.add(t)); st.error = String(e.message || e);
  } finally { batch.forEach((t) => sending.delete(t)); st.busy -= 1; emit(); }
}

// ---------- the page ----------
const nodes = new Map();         // text node -> { orig, shown }

function paint(root) {
  for (const n of nodes.keys()) if (!n.isConnected) nodes.delete(n);
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const v = n.nodeValue, was = nodes.get(n);
    if (was && v === was.shown) continue;                                 // already English
    if (!wanted(v) || n.parentElement?.closest('textarea, input, script, style, [translate="no"]')) { if (was) nodes.delete(n); continue; }
    const core = v.trim(), e = lookup(core);
    if (e === undefined) need(core);
    const shown = typeof e === 'string' ? v.replace(core, () => e) : null;
    nodes.set(n, { orig: v, shown });
    if (shown != null) n.nodeValue = shown;
  }
}

/** While on: keep every Chinese text under `root` in English, including text that appears later. Returns the stop function. */
export function englishPage(root = document.body) {
  let frame = 0;
  // a plain timer, not requestAnimationFrame: that one pauses in a hidden tab, so translations would wait for the tab to show
  const later = () => { if (!frame) frame = setTimeout(() => { frame = 0; paint(root); }, 30); };
  const watch = new MutationObserver(later);
  watch.observe(root, { childList: true, subtree: true, characterData: true });
  subs.add(later);                                                        // new translations arrived: paint again
  paint(root);
  return () => {
    watch.disconnect(); subs.delete(later); clearTimeout(frame);
    for (const [n, s] of nodes) if (n.isConnected && s.shown != null && n.nodeValue === s.shown) n.nodeValue = s.orig;
    nodes.clear();
  };
}

/** Under a text box: its text in English, read-only (the box itself keeps the original, which is what gets sent). */
export function EnglishOf({ text, className = '' }) {
  const s = useEnglish(), [settled, setSettled] = useState(text);
  useEffect(() => { const id = setTimeout(() => setSettled(text), 1200); return () => clearTimeout(id); }, [text]);   // wait for typing to pause
  const on = s.on && isEn() && wanted(text);
  useEffect(() => { if (on && settled === text) need(text); }, [on, settled, text]);
  if (!on) return null;
  const e = lookup(text);
  return (
    <p className={`mt-1.5 whitespace-pre-wrap text-sm leading-6 text-mute ${className}`}>
      <span className="font-semibold text-faint">English · </span>
      {e === undefined ? 'Translating…' : e === null ? 'No saved translation for this text.' : e}
    </p>
  );
}
