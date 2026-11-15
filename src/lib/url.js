// Hilfen für Filter/Sortierung im URL-Zustand.

// { a: 'x', b: '' } -> '?a=x'
function qs(obj) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

// Query-Wert nur zulassen, wenn er in der Liste steht (sonst Fallback).
function oneOf(value, allowed, fallback = '') {
  const v = Array.isArray(value) ? value[0] : value;
  return allowed.includes(v) ? v : fallback;
}

function str(value, max = 100) {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

// Bei htmx-Anfragen steht der Filterzustand der aufrufenden Seite im Header HX-Current-URL.
function currentQuery(req) {
  const cur = req.get('hx-current-url');
  if (!cur) return req.query;
  try {
    return Object.fromEntries(new URL(cur).searchParams);
  } catch {
    return req.query;
  }
}

// Link-Erzeuger für sortierbare Spaltenköpfe: gleicher Filterzustand, anderer Sortierschlüssel
function sortLink(base, query) {
  return (key) =>
    base +
    qs({ ...query, sort: key, dir: query.sort === key && query.dir === 'asc' ? 'desc' : 'asc' });
}

// Positive ganze Zahl aus Query/Body, sonst ''
function idParam(value) {
  const v = Array.isArray(value) ? value[0] : value;
  return /^\d+$/.test(String(v ?? '')) ? Number(v) : '';
}

module.exports = { qs, oneOf, str, currentQuery, sortLink, idParam };
