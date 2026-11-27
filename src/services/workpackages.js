const {
  z,
  text,
  required,
  isoDate,
  number,
  integer,
  optionalId,
  choice,
  ampelOverride,
} = require('../lib/validate');
const { nextWorkPackageId } = require('./ids');
const { logChanges, logEvent } = require('./history');
const { workPackageAmpel, isOverdue } = require('./status');
const { buildTree, flatten, descendantIds, rollup, wouldCreateCycle } = require('./wptree');
const { assignmentsByWp } = require('./raci');
const links = require('./links');

const STATUSES = ['offen', 'in Arbeit', 'blockiert', 'in Abnahme', 'erledigt', 'abgebrochen'];

const LABELS = {
  title: 'Titel',
  parent_id: 'Übergeordnet',
  start_date: 'Start',
  end_date: 'Ende',
  effort_plan: 'Aufwand Plan (PT)',
  effort_actual: 'Aufwand Ist (PT)',
  effort_rest: 'Aufwand Rest (PT)',
  status: 'Status',
  progress: 'Fortschritt (%)',
  goal: 'Ziel / Ergebnis',
  inputs: 'Eingaben / Voraussetzungen',
  open_points: 'Offene Punkte',
  risks_note: 'Risiken / Hinweise',
  ampel_override: 'Ampel (manuell)',
  override_reason: 'Begründung Ampel',
};

const workPackageSchema = z
  .object({
    title: required('Titel'),
    parent_id: optionalId,
    start_date: isoDate,
    end_date: isoDate,
    effort_plan: number(),
    effort_actual: number(),
    effort_rest: number(),
    status: choice(STATUSES, 'offen'),
    progress: integer(0, 100).transform((n) => n ?? 0),
    goal: text(2000),
    inputs: text(2000),
    open_points: text(2000),
    risks_note: text(500),
    ampel_override: ampelOverride,
    override_reason: text(500),
  })
  .refine((d) => !d.start_date || !d.end_date || d.end_date >= d.start_date, {
    path: ['end_date'],
    message: 'Das Ende darf nicht vor dem Start liegen.',
  })
  .refine((d) => !d.ampel_override || d.override_reason, {
    path: ['override_reason'],
    message: 'Bitte die manuelle Ampel begründen.',
  });

const checklistSchema = z.object({
  kind: z.enum(['deliverable', 'criterion'], { error: 'Ungültige Liste.' }),
  text: required('Eintrag', 500),
});

function allRows(db, projectId, { archived = false } = {}) {
  return db
    .prepare(
      `SELECT * FROM work_packages WHERE project_id = ? AND archived_at IS ${archived ? 'NOT' : ''} NULL`,
    )
    .all(projectId);
}

function getWorkPackage(db, projectId, id) {
  return db
    .prepare('SELECT * FROM work_packages WHERE id = ? AND project_id = ?')
    .get(id, projectId);
}

// Aktive Pakete als Auswahl (Elternpaket, Abhängigkeiten), optional ohne bestimmte IDs
function workPackageOptions(db, projectId, excludeIds = new Set()) {
  const rows = allRows(db, projectId);
  return flatten(buildTree(rows))
    .filter((n) => !excludeIds.has(n.id))
    .map((n) => ({
      value: n.id,
      label: `${'– '.repeat(n.depth)}${n.code} ${n.title}`,
    }));
}

// Liste/Baum mit Kennzahlen: Aufsummierung, Ampel, Überfälligkeit, Verantwortliche aus der RACI-Matrix
function listWithMeta(db, projectId, today, { tolerancePct } = {}) {
  const rows = allRows(db, projectId);
  const roots = buildTree(rows);
  const agg = rollup(roots);
  const raci = assignmentsByWp(db, projectId);
  const deps = db.prepare('SELECT * FROM wp_dependencies WHERE project_id = ?').all(projectId);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return flatten(roots).map((n) => {
    const a = agg.get(n.id);
    const view = { ...n, ...a, hasChildren: n.children.length > 0 };
    const assignment = raci.get(n.id) || { a: [], r: [] };
    const predecessors = deps
      .filter((d) => d.wp_id === n.id)
      .map((d) => byId.get(d.depends_on_id))
      .filter(Boolean);
    return {
      ...view,
      children: undefined,
      responsible: assignment.a,
      executors: assignment.r,
      ampel: workPackageAmpel(view, { today, tolerancePct }),
      overdue: isOverdue(n.end_date, n.status, today),
      predecessors,
      hints: hintsFor(view, { assignment, predecessors }),
    };
  });
}

function getWithMeta(db, projectId, id, today, opts) {
  return listWithMeta(db, projectId, today, opts).find((r) => r.id === id) || null;
}

// Archivierte Pakete als flache Liste (zum Wiederherstellen)
function listArchived(db, projectId) {
  return allRows(db, projectId, { archived: true }).sort((a, b) =>
    a.code.localeCompare(b.code, 'de', { numeric: true }),
  );
}

// Empfohlene Formularfelder (Hinweise statt Hürden). Gelten für Pakete ohne Unterpakete; bei
// übergeordneten Paketen werden Aufwand und Fortschritt aus den Unterpaketen berechnet.
// Dieselbe Liste markiert die Felder im Formular als „empfohlen“. Der Verantwortliche (A) kommt
// aus der RACI-Matrix und ist deshalb ein eigener Hinweis.
const RECOMMENDED = {
  goal: 'Kein Ziel / Ergebnis beschrieben',
  end_date: 'Kein Endtermin',
  effort_plan: 'Kein Planaufwand',
};
const recommendedFields = Object.fromEntries(Object.keys(RECOMMENDED).map((k) => [k, true]));

const isEmpty = (v) => v == null || String(v).trim() === '';

function hintsFor(wp, { assignment, predecessors }) {
  const hints = [];
  if (!assignment.a.length) hints.push('Kein Verantwortlicher (A) in der RACI-Matrix');
  if (!wp.hasChildren) {
    for (const [k, msg] of Object.entries(RECOMMENDED)) if (isEmpty(wp[k])) hints.push(msg);
  }
  for (const p of predecessors) {
    if (p.end_date && wp.start_date && p.end_date > wp.start_date)
      hints.push(`Startet vor Ende des Vorgängers ${p.code}`);
  }
  return hints;
}

function nextPosition(db, projectId, parentId) {
  return db
    .prepare(
      `SELECT COALESCE(MAX(position), 0) + 1 AS p FROM work_packages
       WHERE project_id = ? AND parent_id IS ?`,
    )
    .get(projectId, parentId).p;
}

// Prüft das Elternpaket: muss im Projekt existieren und darf kein Nachfahre des Pakets selbst sein.
function checkParent(db, projectId, parentId, selfId = null) {
  if (!parentId) return null;
  const parent = getWorkPackage(db, projectId, parentId);
  if (!parent || parent.archived_at) return 'Das übergeordnete Arbeitspaket gibt es nicht.';
  if (selfId) {
    if (parentId === selfId) return 'Ein Arbeitspaket kann nicht sich selbst untergeordnet sein.';
    if (descendantIds(allRows(db, projectId), selfId).has(parentId))
      return 'Das Paket kann nicht einem eigenen Unterpaket untergeordnet werden.';
  }
  return null;
}

function createWorkPackage(db, projectId, data) {
  return db.transaction(() => {
    const parent = data.parent_id ? getWorkPackage(db, projectId, data.parent_id) : null;
    const code = nextWorkPackageId(db, projectId, parent?.code ?? null);
    const info = db
      .prepare(
        `INSERT INTO work_packages (project_id, code, parent_id, position, title, start_date, end_date,
           effort_plan, effort_actual, effort_rest, status, progress, goal, inputs, open_points,
           risks_note, ampel_override, override_reason)
         VALUES (@project_id, @code, @parent_id, @position, @title, @start_date, @end_date,
           @effort_plan, @effort_actual, @effort_rest, @status, @progress, @goal, @inputs,
           @open_points, @risks_note, @ampel_override, @override_reason)`,
      )
      .run({
        ...data,
        project_id: projectId,
        code,
        position: nextPosition(db, projectId, data.parent_id ?? null),
      });
    const id = Number(info.lastInsertRowid);
    logEvent(db, {
      projectId,
      type: 'work_package',
      entityId: id,
      field: 'Arbeitspaket',
      newValue: 'angelegt',
    });
    return id;
  })();
}

function updateWorkPackage(db, projectId, id, data) {
  return db.transaction(() => {
    const before = getWorkPackage(db, projectId, id);
    if (!before) return false;
    const keys = Object.keys(LABELS);
    const sets = keys.map((k) => `${k} = @${k}`).join(', ');
    const parentChanged = (before.parent_id ?? null) !== (data.parent_id ?? null);
    db.prepare(
      `UPDATE work_packages SET ${sets}${parentChanged ? ', position = @position' : ''},
         updated_at = datetime('now') WHERE id = @id`,
    ).run({
      ...Object.fromEntries(keys.map((k) => [k, data[k] ?? null])),
      id,
      ...(parentChanged ? { position: nextPosition(db, projectId, data.parent_id ?? null) } : {}),
    });
    // Im Verlauf stehen Codes statt interner IDs
    const code = (pid) => (pid ? getWorkPackage(db, projectId, pid)?.code : '');
    logChanges(db, {
      projectId,
      type: 'work_package',
      entityId: id,
      before: { ...before, parent_id: code(before.parent_id) },
      after: { ...data, parent_id: code(data.parent_id) },
      labels: LABELS,
    });
    return true;
  })();
}

// Inline-Statuswechsel. "erledigt" setzt den Fortschritt auf 100 %.
function setStatus(db, projectId, id, status) {
  if (!STATUSES.includes(status)) return false;
  const before = getWorkPackage(db, projectId, id);
  if (!before) return false;
  const progress = status === 'erledigt' ? 100 : before.progress;
  db.transaction(() => {
    db.prepare(
      "UPDATE work_packages SET status = ?, progress = ?, updated_at = datetime('now') WHERE id = ?",
    ).run(status, progress, id);
    logChanges(db, {
      projectId,
      type: 'work_package',
      entityId: id,
      before,
      after: { status, progress },
      labels: LABELS,
    });
  })();
  return true;
}

function setArchived(db, projectId, id, archived) {
  const info = db
    .prepare(
      `UPDATE work_packages SET archived_at = ${archived ? "datetime('now')" : 'NULL'}
       WHERE id = ? AND project_id = ?`,
    )
    .run(id, projectId);
  if (info.changes) {
    logEvent(db, {
      projectId,
      type: 'work_package',
      entityId: id,
      field: 'Archiv',
      newValue: archived ? 'archiviert' : 'wiederhergestellt',
    });
  }
  return info.changes > 0;
}

// --- Checklisten (Lieferobjekte, Abnahmekriterien) ---
function listChecklist(db, wpId) {
  const items = db
    .prepare(
      'SELECT * FROM wp_checklist WHERE wp_id = ? AND archived_at IS NULL ORDER BY position, id',
    )
    .all(wpId);
  return {
    deliverables: items.filter((i) => i.kind === 'deliverable'),
    criteria: items.filter((i) => i.kind === 'criterion'),
  };
}

function addChecklistItem(db, projectId, wpId, { kind, text: t }) {
  const pos = db
    .prepare(
      'SELECT COALESCE(MAX(position), 0) + 1 AS p FROM wp_checklist WHERE wp_id = ? AND kind = ?',
    )
    .get(wpId, kind).p;
  db.prepare(
    'INSERT INTO wp_checklist (project_id, wp_id, kind, text, position) VALUES (?, ?, ?, ?, ?)',
  ).run(projectId, wpId, kind, t, pos);
  logEvent(db, {
    projectId,
    type: 'work_package',
    entityId: wpId,
    field: kind === 'deliverable' ? 'Lieferobjekt' : 'Abnahmekriterium',
    newValue: t,
  });
}

function getChecklistItem(db, projectId, itemId) {
  return db
    .prepare('SELECT * FROM wp_checklist WHERE id = ? AND project_id = ? AND archived_at IS NULL')
    .get(itemId, projectId);
}

function toggleChecklistItem(db, projectId, itemId) {
  const item = getChecklistItem(db, projectId, itemId);
  if (!item) return null;
  db.prepare('UPDATE wp_checklist SET done = ? WHERE id = ?').run(item.done ? 0 : 1, itemId);
  return item.wp_id;
}

function archiveChecklistItem(db, projectId, itemId) {
  const item = getChecklistItem(db, projectId, itemId);
  if (!item) return null;
  db.prepare("UPDATE wp_checklist SET archived_at = datetime('now') WHERE id = ?").run(itemId);
  logEvent(db, {
    projectId,
    type: 'work_package',
    entityId: item.wp_id,
    field: item.kind === 'deliverable' ? 'Lieferobjekt entfernt' : 'Abnahmekriterium entfernt',
    oldValue: item.text,
  });
  return item.wp_id;
}

// --- Abhängigkeiten ---
function listDependencies(db, projectId, wpId) {
  const sel = (join, where) =>
    db
      .prepare(
        `SELECT d.id AS dep_id, w.* FROM wp_dependencies d JOIN work_packages w ON w.id = ${join}
         WHERE d.project_id = ? AND ${where} = ? AND w.archived_at IS NULL ORDER BY w.code`,
      )
      .all(projectId, wpId);
  return {
    predecessors: sel('d.depends_on_id', 'd.wp_id'),
    successors: sel('d.wp_id', 'd.depends_on_id'),
  };
}

function addDependency(db, projectId, wpId, dependsOnId) {
  const a = getWorkPackage(db, projectId, wpId);
  const b = getWorkPackage(db, projectId, dependsOnId);
  if (!a || !b || b.archived_at) return { ok: false, error: 'Das Arbeitspaket gibt es nicht.' };
  if (a.id === b.id)
    return { ok: false, error: 'Ein Arbeitspaket kann nicht von sich selbst abhängen.' };
  const edges = db
    .prepare('SELECT wp_id, depends_on_id FROM wp_dependencies WHERE project_id = ?')
    .all(projectId);
  if (edges.some((e) => e.wp_id === wpId && e.depends_on_id === dependsOnId))
    return { ok: false, error: 'Diese Abhängigkeit besteht schon.' };
  if (wouldCreateCycle(edges, wpId, dependsOnId))
    return {
      ok: false,
      error: `Zirkuläre Abhängigkeit: ${b.code} hängt (indirekt) schon von ${a.code} ab.`,
    };
  db.transaction(() => {
    db.prepare(
      'INSERT INTO wp_dependencies (project_id, wp_id, depends_on_id) VALUES (?, ?, ?)',
    ).run(projectId, wpId, dependsOnId);
    logEvent(db, {
      projectId,
      type: 'work_package',
      entityId: wpId,
      field: 'Abhängig von',
      newValue: b.code,
    });
  })();
  return { ok: true };
}

function removeDependency(db, projectId, depId) {
  const row = db
    .prepare(
      `SELECT d.*, w.code AS dep_code FROM wp_dependencies d
       JOIN work_packages w ON w.id = d.depends_on_id WHERE d.id = ? AND d.project_id = ?`,
    )
    .get(depId, projectId);
  if (!row) return null;
  db.transaction(() => {
    db.prepare('DELETE FROM wp_dependencies WHERE id = ?').run(depId);
    logEvent(db, {
      projectId,
      type: 'work_package',
      entityId: row.wp_id,
      field: 'Abhängigkeit entfernt',
      oldValue: row.dep_code,
    });
  })();
  return row.wp_id;
}

// Meilensteine, die dieses Arbeitspaket als Voraussetzung haben
function milestonesOf(db, projectId, wpId) {
  const ids = links.sources(db, 'work_package', wpId, 'milestone');
  if (!ids.length) return [];
  return db
    .prepare(
      `SELECT * FROM milestones WHERE project_id = ? AND archived_at IS NULL
       AND id IN (${ids.map(() => '?').join(',')}) ORDER BY plan_date, code`,
    )
    .all(projectId, ...ids);
}

module.exports = {
  STATUSES,
  RECOMMENDED,
  recommendedFields,
  workPackageSchema,
  checklistSchema,
  getWorkPackage,
  workPackageOptions,
  listWithMeta,
  getWithMeta,
  listArchived,
  checkParent,
  createWorkPackage,
  updateWorkPackage,
  setStatus,
  setArchived,
  listChecklist,
  addChecklistItem,
  toggleChecklistItem,
  archiveChecklistItem,
  listDependencies,
  addDependency,
  removeDependency,
  milestonesOf,
  allRows,
  descendantIds,
};
