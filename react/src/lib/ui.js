// Language (中文 / EN) is a switch kept in this browser. The reviewer view (run details, record codes, knowledge sources)
// has no button: it is on only when the page is opened with ?review=1.
import { useSyncExternalStore } from 'react';

const read = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (_) { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
const st = { lang: read('rt-lang', 'zh') === 'en' ? 'en' : 'zh', dev: (() => { try { return new URLSearchParams(location.search).get('review') === '1'; } catch (_) { return false; } })() };
const subs = new Set();
const emit = () => { st.v = (st.v || 0) + 1; subs.forEach((f) => f()); };

/** T('中文', 'English') — the text in the current language. */
export const T = (zh, en) => (st.lang === 'en' && en != null ? en : zh);
export const isEn = () => st.lang === 'en';
export const isDev = () => st.dev;
export const setLang = (l) => { st.lang = l; write('rt-lang', l); document.documentElement.lang = l === 'en' ? 'en' : 'zh'; emit(); };
/** Call once near the top of the tree: re-renders everything under it when a switch changes. */
export function useUI() { useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => st.v || 0); return st; }

// 回复审核: what staff approved in this browser, to show the reply-review numbers on the Team board.
export const reviews = () => { try { return JSON.parse(read('rt-reviews', '[]')) || []; } catch (_) { return []; } };
export function removeReview(caseId) { write('rt-reviews', JSON.stringify(reviews().filter((r) => r.case !== caseId))); emit(); }
export function addReview(caseId, aiDraft, approved) {
  const a = String(aiDraft || ''), b = String(approved || '');
  let same = 0; const n = Math.max(a.length, b.length) || 1;                    // share of characters changed, position by position after the common start and end
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  same = i + j;
  const list = reviews().filter((r) => r.case !== caseId); list.push({ case: caseId, edit: Math.round((1 - same / n) * 100), at: new Date().toISOString() });
  write('rt-reviews', JSON.stringify(list.slice(-50))); emit();
}
