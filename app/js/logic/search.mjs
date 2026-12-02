// Globale Suche im Speicher über alle Objekttypen der REGISTRY plus Heads-up-Notizen.
// Jedes Wort muss als Wortanfang vorkommen; Groß-/Kleinschreibung und Umlaute egal.
// Treffertexte kommen als Teile [{ text, mark }] – die Oberfläche setzt nie rohes HTML.
import { REGISTRY, resolveCode } from './references.mjs';

const EXTRA = {
  heads_up: {
    table: 'heads_up',
    label: 'Heads-up',
    url: () => '/heads-up',
    title: ['text'],
    text: ['text'],
  },
};
const ALL = { ...REGISTRY, ...EXTRA };
const MAX_TERMS = 8;
const MAX_HITS = 300;
const WORD = /[\p{L}\p{N}]+/gu;

// Vereinheitlicht ein Wort: klein, ohne Akzente/Umlaute, ß → ss
export const norm = (s) =>
  String(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss');

export function terms(raw) {
  return (
    String(raw ?? '')
      .slice(0, 200)
      .toLowerCase()
      .match(WORD) || []
  )
    .slice(0, MAX_TERMS)
    .map((t) => {
      const n = norm(t);
      const alt = n.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
      return alt !== n ? [n, alt] : [n];
    });
}

const wordHits = (word, list) => {
  const w = norm(word);
  return list.some((variants) => variants.some((v) => w.startsWith(v)));
};

// Text in Teile zerlegen, Wörter mit Treffer markieren
export function markParts(text, list) {
  const parts = [];
  let last = 0;
  for (const m of String(text).matchAll(WORD)) {
    if (!wordHits(m[0], list)) continue;
    if (m.index > last) parts.push({ text: text.slice(last, m.index), mark: false });
    parts.push({ text: m[0], mark: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), mark: false });
  return parts;
}

// Ausschnitt um den ersten Treffer (ca. 14 Wörter)
function snippet(text, list) {
  const words = [...String(text).matchAll(WORD)];
  const i = words.findIndex((m) => wordHits(m[0], list));
  if (i < 0) return '';
  const from = Math.max(0, i - 5);
  const to = Math.min(words.length - 1, from + 13);
  const start = words[from].index;
  const end = words[to].index + words[to][0].length;
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`.replace(
    /\s+/g,
    ' ',
  );
}

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const titleOf = (spec, row, store) =>
  spec.titleFn ? spec.titleFn(row, store) : spec.title.map((c) => row[c]).find(Boolean) || '';

function hit(store, type, row, list) {
  const spec = ALL[type];
  const title = clip(String(titleOf(spec, row, store)).replace(/\s+/g, ' '), 140);
  return {
    type,
    label: spec.label,
    id: row.id,
    code: row.code || '',
    title,
    titleParts: markParts(title, list),
    url: spec.url(row.id),
    status: row.status || '',
    archived: Boolean(row.archived_at),
    snippetParts: [],
  };
}

/** Rückgabe: { q, empty, exact, groups: [{type, label, hits[]}], total, truncated } */
export function search(store, raw, { archived = false, type = '' } = {}) {
  const q = String(raw ?? '').trim();
  const list = terms(q);
  const out = { q, empty: !list.length, exact: null, groups: [], total: 0, truncated: false };
  if (out.empty) return out;

  const ref = /^[A-Za-z]{1,3}-\d+(\.\d+)*$/.test(q) ? resolveCode(store, q) : null;
  if (ref && (!type || ref.type === type))
    out.exact = hit(store, ref.type, store.get(REGISTRY[ref.type].table, ref.id), list);

  let count = 0;
  for (const [t, spec] of Object.entries(ALL)) {
    if (type && t !== type) continue;
    const hits = [];
    for (const row of archived ? store.all(spec.table) : store.active(spec.table)) {
      if (out.exact && out.exact.type === t && out.exact.id === row.id) continue;
      const fields = [row.code, titleOf(spec, row, store), ...spec.text.map((c) => row[c])]
        .filter((v) => v != null && v !== '')
        .map(String);
      const words = fields.join(' ').match(WORD) || [];
      if (!list.every((variants) => words.some((w) => variants.some((v) => norm(w).startsWith(v)))))
        continue;
      if (++count > MAX_HITS) {
        out.truncated = true;
        break;
      }
      const h = hit(store, t, row, list);
      const body = spec.text
        .map((c) => row[c])
        .find((v) => v && v !== h.title && markParts(String(v), list).some((p) => p.mark));
      if (body) h.snippetParts = markParts(snippet(String(body), list), list);
      hits.push(h);
    }
    if (hits.length) out.groups.push({ type: t, label: spec.label, hits });
    if (out.truncated) break;
  }
  out.total = out.groups.reduce((n, g) => n + g.hits.length, 0) + (out.exact ? 1 : 0);
  return out;
}

export const typeOptions = () =>
  Object.entries(ALL).map(([value, s]) => ({ value, label: s.label }));
