// Gemeinsame Hilfen für Listen: natürliche Code-Sortierung, Sortierung nach Schlüssel, Textsuche.

// "R-007" -> 7, "AP-2.1" -> 21 (nur für stabile Reihenfolge innerhalb gleicher Sortierwerte)
const codeNum = (r) => Number(String(r.code).replace(/\D/g, '')) || 0;

// Sortiert nach cmps[key]; bei Gleichstand nach Code. "leere" Werte setzen die cmps selbst ans Ende.
function sortRows(rows, key, dir, cmps, fallbackKey) {
  const cmp = cmps[key] || cmps[fallbackKey];
  const sign = dir === 'desc' ? -1 : 1;
  return rows.sort((a, b) => (cmp(a, b) || codeNum(a) - codeNum(b)) * sign);
}

// Datum aufsteigend, Zeilen ohne Datum zuletzt
const byDate = (field) => (a, b) =>
  (a[field] || '9999-12-31').localeCompare(b[field] || '9999-12-31');
const byText = (field) => (a, b) =>
  String(a[field] ?? '').localeCompare(String(b[field] ?? ''), 'de');

// Freitextsuche über mehrere Felder (Groß-/Kleinschreibung egal)
function matchesText(row, q, fields) {
  if (!q) return true;
  const hay = fields
    .map((f) => row[f] ?? '')
    .join(' ')
    .toLowerCase();
  return hay.includes(q.toLowerCase());
}

// Gruppiert in Reihenfolge des ersten Auftretens: [{ key, label, items }]
function groupBy(rows, keyFn, labelFn = (k) => k) {
  const groups = new Map();
  for (const r of rows) {
    const key = keyFn(r);
    if (!groups.has(key)) groups.set(key, { key, label: labelFn(key, r), items: [] });
    groups.get(key).items.push(r);
  }
  return [...groups.values()];
}

module.exports = {
  groupBy,
  codeNum,
  sortRows,
  byDate,
  byText,
  matchesText,
};
