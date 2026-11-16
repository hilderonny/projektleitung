// Globale Suche über den FTS5-Index `search_index` (Migration 008, per Trigger aktuell gehalten).
// Alle Objekttypen der REGISTRY (references.js) plus Heads-up-Notizen.
const { REGISTRY, resolveCode } = require('./references');
const { OPEN, CLOSE, stripMarkers } = require('../lib/highlight');

// Typen außerhalb der REGISTRY (keine Detailseite, nur eine Übersicht)
const EXTRA = {
  heads_up: { table: 'heads_up', label: 'Heads-up', url: () => '/heads-up', title: ['text'] },
};
const ALL = { ...REGISTRY, ...EXTRA };

const MAX_TERMS = 8;
const MAX_HITS = 300;

// Ersatzschreibung für ae/oe/ue/ß: "Pruefung" soll auch "Prüfung" finden (der Index kennt ü → u)
function altSpelling(term) {
  const alt = term.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
  return alt !== term ? alt : null;
}

// Zerlegt die Eingabe in sichere Wörter: nur Buchstaben und Ziffern, alles andere trennt.
function terms(raw) {
  return (
    String(raw ?? '')
      .slice(0, 200)
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) || []
  ).slice(0, MAX_TERMS);
}

// MATCH-Ausdruck: jedes Wort als Präfix in Anführungszeichen (AND, NEAR, * usw. sind dadurch
// nur Text). Leere Eingabe → null.
function buildMatch(raw) {
  const list = terms(raw);
  if (!list.length) return null;
  return list
    .map((t) => {
      const alt = altSpelling(t);
      return alt ? `("${t}"* OR "${alt}"*)` : `"${t}"*`;
    })
    .join(' AND ');
}

function rowFor(db, projectId, type, id) {
  const spec = ALL[type];
  return db
    .prepare(`SELECT * FROM ${spec.table} WHERE id = ? AND project_id = ?`)
    .get(id, projectId);
}

function titleOf(type, row, db) {
  const spec = ALL[type];
  if (spec.titleFn) return spec.titleFn(row, db);
  return spec.title.map((c) => row[c]).find(Boolean) || '';
}

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function hitFrom(db, projectId, type, row, extra = {}) {
  const spec = ALL[type];
  return {
    type,
    label: spec.label,
    id: row.id,
    code: row.code || '',
    title: clip(stripMarkers(titleOf(type, row, db)).replace(/\s+/g, ' '), 140),
    url: spec.url(row.id),
    status: row.status || '',
    archived: Boolean(row.archived_at),
    snippet: '',
    ...extra,
  };
}

/**
 * Sucht im Projekt. Rückgabe: { q, empty, exact, groups: [{type, label, hits[]}], total, truncated }
 * Treffertexte (title/snippet) enthalten Markierungs-Platzhalter und gehören durch `markHtml`.
 */
function search(db, projectId, raw, { archived = false, type = '' } = {}) {
  const q = String(raw ?? '').trim();
  const out = { q, empty: !terms(q).length, exact: null, groups: [], total: 0, truncated: false };
  if (out.empty) return out;

  // 1. Exakter Treffer über die fachliche ID (R-007, AP-2.1)
  const ref = /^[A-Za-z]{1,3}-\d+(\.\d+)*$/.test(q) ? resolveCode(db, projectId, q) : null;
  if (ref) {
    const row = rowFor(db, projectId, ref.type, ref.id);
    out.exact = hitFrom(db, projectId, ref.type, row);
  }

  // 2. Volltext
  const match = buildMatch(q);
  const rows = db
    .prepare(
      `SELECT type, ref_id,
              highlight(search_index, 5, @open, @close) AS title_mark,
              snippet(search_index, 6, @open, @close, '…', 14) AS snip
         FROM search_index
        WHERE search_index MATCH @match AND project_id = @pid
          ${archived ? '' : 'AND archived = 0'}
        ORDER BY rank LIMIT @limit`,
    )
    .all({ match, pid: projectId, open: OPEN, close: CLOSE, limit: MAX_HITS + 1 });
  out.truncated = rows.length > MAX_HITS;

  const byType = new Map();
  for (const r of rows.slice(0, MAX_HITS)) {
    if (!ALL[r.type] || (type && r.type !== type)) continue;
    if (out.exact && out.exact.type === r.type && out.exact.id === r.ref_id) continue;
    const row = rowFor(db, projectId, r.type, r.ref_id);
    if (!row) continue;
    const hit = hitFrom(db, projectId, r.type, row, {
      snippet: r.snip || '',
    });
    if (r.title_mark && !ALL[r.type].titleFn && r.title_mark.includes(OPEN)) {
      hit.title = clip(r.title_mark.replace(/\s+/g, ' '), 400);
    }
    if (!byType.has(r.type)) byType.set(r.type, []);
    byType.get(r.type).push(hit);
  }
  if (type && out.exact && out.exact.type !== type) out.exact = null;

  // Gruppen in der Reihenfolge der REGISTRY
  for (const t of Object.keys(ALL)) {
    if (byType.has(t)) out.groups.push({ type: t, label: ALL[t].label, hits: byType.get(t) });
  }
  out.total = out.groups.reduce((n, g) => n + g.hits.length, 0) + (out.exact ? 1 : 0);
  return out;
}

// Typen, nach denen sich filtern lässt (für die Ergebnisseite)
const typeOptions = () => Object.entries(ALL).map(([value, s]) => ({ value, label: s.label }));

module.exports = { search, buildMatch, terms, typeOptions };
