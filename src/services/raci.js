const { buildTree, flatten } = require('./wptree');
const { logEvent } = require('./history');
const { stakeholderLabel } = require('./stakeholders');

const VALUES = ['R', 'A', 'A/R', 'C', 'I'];
const OVERLOAD_THRESHOLD = 8; // ab so vielen Zeilen mit A oder R wird ein Hinweis gezeigt

const hasA = (v) => v === 'A' || v === 'A/R';
const hasR = (v) => v === 'R' || v === 'A/R';

// Prüfregeln je Zeile: genau ein A, mindestens ein R. values: Liste der Zellwerte der Zeile.
function checkRow(values) {
  const a = values.filter(hasA).length;
  const r = values.filter(hasR).length;
  const problems = [];
  if (a === 0) problems.push('Kein A (Verantwortlicher fehlt)');
  if (a > 1) problems.push(`${a}× A (es darf genau ein A geben)`);
  if (r === 0) problems.push('Kein R (niemand führt aus)');
  return { a, r, problems, ok: problems.length === 0 };
}

// Spaltenhinweis: Person mit auffällig vielen A/R-Zeilen
function columnLoad(rows, columnId) {
  return rows.filter((r) => hasA(r.cells[columnId]) || hasR(r.cells[columnId])).length;
}

function listColumns(db, projectId) {
  return db
    .prepare(
      `SELECT c.*, s.code AS s_code, s.name AS s_name, s.function_area AS s_function, s.role AS s_role,
              s.archived_at AS s_archived
       FROM raci_columns c LEFT JOIN stakeholders s ON s.id = c.stakeholder_id
       WHERE c.project_id = ? AND c.archived_at IS NULL ORDER BY c.position, c.id`,
    )
    .all(projectId)
    .map((c) => ({
      ...c,
      display:
        c.label ||
        (c.stakeholder_id
          ? stakeholderLabel({
              name: c.s_name,
              function_area: c.s_function,
              role: c.s_role,
              code: c.s_code,
            })
          : '(ohne Namen)'),
    }));
}

// Matrix aus aktiven Arbeitspaketen (Baumreihenfolge) x aktiven Spalten, inkl. Prüfung
function getMatrix(db, projectId) {
  const columns = listColumns(db, projectId);
  const wps = db
    .prepare(
      `SELECT id, code, title, parent_id, position, status FROM work_packages
       WHERE project_id = ? AND archived_at IS NULL`,
    )
    .all(projectId);
  const cells = new Map();
  for (const c of db.prepare('SELECT * FROM raci_cells WHERE project_id = ?').all(projectId)) {
    cells.set(`${c.wp_id}:${c.column_id}`, c.value);
  }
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

function addColumn(db, projectId, { stakeholder_id, label }) {
  const pos = db
    .prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM raci_columns WHERE project_id = ?')
    .get(projectId).p;
  return Number(
    db
      .prepare(
        'INSERT INTO raci_columns (project_id, label, stakeholder_id, position) VALUES (?, ?, ?, ?)',
      )
      .run(projectId, label, stakeholder_id ?? null, pos).lastInsertRowid,
  );
}

// Entfernt die Spalte aus der Matrix; die Zellen bleiben erhalten, falls sie wieder auftauchen soll.
function archiveColumn(db, projectId, id) {
  return (
    db
      .prepare(
        `UPDATE raci_columns SET archived_at = datetime('now')
         WHERE id = ? AND project_id = ? AND archived_at IS NULL`,
      )
      .run(id, projectId).changes > 0
  );
}

// Setzt oder löscht (value = '') eine Zelle und protokolliert die Änderung am Arbeitspaket.
function setCell(db, projectId, wpId, columnId, value) {
  if (value !== '' && !VALUES.includes(value)) return { ok: false, error: 'Ungültiger Wert.' };
  const wp = db
    .prepare('SELECT id FROM work_packages WHERE id = ? AND project_id = ?')
    .get(wpId, projectId);
  const col = listColumns(db, projectId).find((c) => c.id === columnId);
  if (!wp || !col) return { ok: false, error: 'Arbeitspaket oder Spalte nicht gefunden.' };
  const old = db
    .prepare('SELECT value FROM raci_cells WHERE wp_id = ? AND column_id = ?')
    .get(wpId, columnId);
  if ((old?.value || '') === value) return { ok: true, changed: false };
  db.transaction(() => {
    if (value === '') {
      db.prepare('DELETE FROM raci_cells WHERE wp_id = ? AND column_id = ?').run(wpId, columnId);
    } else {
      db.prepare(
        `INSERT INTO raci_cells (project_id, wp_id, column_id, value) VALUES (?, ?, ?, ?)
         ON CONFLICT(wp_id, column_id) DO UPDATE SET value = excluded.value`,
      ).run(projectId, wpId, columnId, value);
    }
    logEvent(db, {
      projectId,
      type: 'work_package',
      entityId: wpId,
      field: `RACI: ${col.display}`,
      oldValue: old?.value || '',
      newValue: value,
    });
  })();
  return { ok: true, changed: true };
}

// Zuordnung je Arbeitspaket: Map wpId -> { a: [Labels], r: [Labels] } (aktive Spalten)
function assignmentsByWp(db, projectId) {
  const labels = new Map(listColumns(db, projectId).map((c) => [c.id, c.display]));
  const out = new Map();
  for (const c of db.prepare('SELECT * FROM raci_cells WHERE project_id = ?').all(projectId)) {
    if (!labels.has(c.column_id)) continue;
    const entry = out.get(c.wp_id) || { a: [], r: [] };
    if (hasA(c.value)) entry.a.push(labels.get(c.column_id));
    if (hasR(c.value)) entry.r.push(labels.get(c.column_id));
    out.set(c.wp_id, entry);
  }
  return out;
}

module.exports = {
  VALUES,
  OVERLOAD_THRESHOLD,
  checkRow,
  listColumns,
  getMatrix,
  addColumn,
  archiveColumn,
  setCell,
  assignmentsByWp,
};
