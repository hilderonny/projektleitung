// RACI-Matrix: Zeilen = Arbeitspakete, Spalten = Stakeholder oder freie Rolle
import { buildTree, flatten } from './wptree.mjs';
import { stakeholderLabel } from './stakeholders.mjs';

export const VALUES = ['R', 'A', 'A/R', 'C', 'I'];
export const OVERLOAD_THRESHOLD = 8; // ab so vielen Zeilen mit A oder R wird ein Hinweis gezeigt

const hasA = (v) => v === 'A' || v === 'A/R';
const hasR = (v) => v === 'R' || v === 'A/R';

// Prüfregeln je Zeile: genau ein A, mindestens ein R. values: Liste der Zellwerte der Zeile.
export function checkRow(values) {
  const a = values.filter(hasA).length;
  const r = values.filter(hasR).length;
  const problems = [];
  if (a === 0) problems.push('Kein A (Verantwortlicher fehlt)');
  if (a > 1) problems.push(`${a}× A (es darf genau ein A geben)`);
  if (r === 0) problems.push('Kein R (niemand führt aus)');
  return { a, r, problems, ok: problems.length === 0 };
}

function columnLoad(rows, columnId) {
  return rows.filter((r) => hasA(r.cells[columnId]) || hasR(r.cells[columnId])).length;
}

export function listColumns(store) {
  return store
    .active('raci_columns')
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id - b.id)
    .map((c) => {
      const s = c.stakeholder_id ? store.get('stakeholders', c.stakeholder_id) : null;
      return {
        ...c,
        s_archived: s?.archived_at ?? null,
        display: c.label || (s ? stakeholderLabel(s) : '(ohne Namen)'),
      };
    });
}

// Matrix aus aktiven Arbeitspaketen (Baumreihenfolge) x aktiven Spalten, inkl. Prüfung
export function getMatrix(store) {
  const columns = listColumns(store);
  const wps = store.active('work_packages');
  const cells = new Map();
  for (const c of store.all('raci_cells')) cells.set(`${c.wp_id}:${c.column_id}`, c.value);
  const rows = flatten(buildTree(wps)).map((n) => {
    const rowCells = {};
    for (const col of columns) rowCells[col.id] = cells.get(`${n.id}:${col.id}`) || '';
    const check = columns.length
      ? checkRow(Object.values(rowCells).filter(Boolean))
      : { a: 0, r: 0, problems: [], ok: true };
    return { wp: n, depth: n.depth, indent: Math.min(n.depth, 5), cells: rowCells, check };
  });
  const loads = Object.fromEntries(columns.map((c) => [c.id, columnLoad(rows, c.id)]));
  return {
    columns,
    rows,
    loads,
    overloaded: columns.filter((c) => loads[c.id] >= OVERLOAD_THRESHOLD).map((c) => c.id),
    invalidCount: rows.filter((r) => !r.check.ok).length,
    overloadThreshold: OVERLOAD_THRESHOLD,
  };
}

export function addColumn(store, { stakeholder_id, label }) {
  const pos = Math.max(0, ...store.all('raci_columns').map((c) => c.position || 0)) + 1;
  return store.action(
    'RACI-Spalte hinzufügen',
    () =>
      store.insert('raci_columns', {
        label: label || null,
        stakeholder_id: stakeholder_id ?? null,
        position: pos,
      }).id,
  );
}

// Entfernt die Spalte aus der Matrix; die Zellen bleiben erhalten.
export function archiveColumn(store, id) {
  const col = store.get('raci_columns', id);
  if (!col || col.archived_at) return false;
  store.action('RACI-Spalte entfernen', () => store.archive('raci_columns', id));
  return true;
}

// Setzt oder löscht (value = '') eine Zelle (Verlauf am Arbeitspaket).
export function setCell(store, wpId, columnId, value) {
  if (value !== '' && !VALUES.includes(value)) return { ok: false, error: 'Ungültiger Wert.' };
  const wp = store.get('work_packages', wpId);
  const col = listColumns(store).find((c) => c.id === columnId);
  if (!wp || !col) return { ok: false, error: 'Arbeitspaket oder Spalte nicht gefunden.' };
  const old = store.all('raci_cells').find((c) => c.wp_id === wpId && c.column_id === columnId);
  if ((old?.value || '') === value) return { ok: true, changed: false };
  store.action(`RACI ${wp.code}: ${col.display}`, () => {
    if (value === '') store.remove('raci_cells', old.id);
    else if (old) store.update('raci_cells', old.id, { value });
    else store.insert('raci_cells', { wp_id: wpId, column_id: columnId, value });
  });
  return { ok: true, changed: true };
}

// Zuordnung je Arbeitspaket: Map wpId -> { a: [Labels], r: [Labels] } (aktive Spalten)
export function assignmentsByWp(store) {
  const labels = new Map(listColumns(store).map((c) => [c.id, c.display]));
  const out = new Map();
  for (const c of store.all('raci_cells')) {
    if (!labels.has(c.column_id)) continue;
    const entry = out.get(c.wp_id) || { a: [], r: [] };
    if (hasA(c.value)) entry.a.push(labels.get(c.column_id));
    if (hasR(c.value)) entry.r.push(labels.get(c.column_id));
    out.set(c.wp_id, entry);
  }
  return out;
}
