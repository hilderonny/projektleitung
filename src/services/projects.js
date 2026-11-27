const { z, text, required, isoDate, number } = require('../lib/validate');
const { logChanges, logEvent } = require('./history');
const { todayIso } = require('../lib/format');

const LABELS = {
  name: 'Projektname',
  client: 'Auftraggeber',
  manager: 'Projektleitung',
  deputy: 'Vertretung',
  start_date: 'Projektstart',
  end_date: 'Projektende',
  budget_total: 'Budgetrahmen',
  budget_external: 'davon extern',
  effort_internal_pt: 'intern (PT)',
  approved_on: 'Freigabe am',
  approved_by: 'Freigabe durch',
  background: 'Ausgangslage',
  main_goal: 'Hauptziel',
  scope_in: 'Im Umfang enthalten',
  scope_out: 'Nicht im Umfang',
  tolerance_days: 'Toleranz Termin (Tage)',
  tolerance_budget_pct: 'Toleranz Budget (%)',
};

const projectSchema = z
  .object({
    name: required('Projektname'),
    client: text(200),
    manager: text(200),
    deputy: text(200),
    start_date: isoDate,
    end_date: isoDate,
    budget_total: number(),
    budget_external: number(),
    effort_internal_pt: number(),
    approved_on: isoDate,
    approved_by: text(200),
    background: text(5000),
    main_goal: text(1000),
    scope_in: text(5000),
    scope_out: text(5000),
    tolerance_days: number(),
    tolerance_budget_pct: number(),
  })
  .refine((d) => !d.start_date || !d.end_date || d.end_date >= d.start_date, {
    path: ['end_date'],
    message: 'Das Projektende darf nicht vor dem Start liegen.',
  });

// Empfohlene Angaben: Speichern geht ohne sie, fehlende erscheinen unter „Lücken & Hinweise“.
// Dieselbe Liste markiert die Felder im Formular als „empfohlen“ (eine Quelle für beides).
const RECOMMENDED = {
  client: 'Kein Auftraggeber eingetragen.',
  manager: 'Keine Projektleitung eingetragen.',
  start_date: 'Kein Projektstart eingetragen.',
  end_date: 'Kein Projektende eingetragen.',
  budget_total: 'Kein Budgetrahmen eingetragen (Grundlage der Budget-Ampel).',
  approved_on: 'Der Projektauftrag ist noch nicht freigegeben.',
  background: 'Die Ausgangslage fehlt: Warum gibt es dieses Projekt?',
  main_goal: 'Das Hauptziel fehlt.',
  scope_in: 'Es ist nicht beschrieben, was im Umfang enthalten ist.',
  scope_out: 'Es ist nicht beschrieben, was ausdrücklich nicht zum Umfang gehört.',
  tolerance_days: 'Keine Termintoleranz festgelegt.',
  tolerance_budget_pct: 'Keine Budgettoleranz festgelegt.',
};
const CRITERION_RECOMMENDED = { metric: 'Messgröße', target: 'Zielwert', method: 'Messmethode' };
const CONSTRAINT_RECOMMENDED = { requirement: 'Vorgabe' };

const isEmpty = (v) => v == null || String(v).trim() === '';

// Hinweise zum Projektauftrag (für „Lücken & Hinweise“ und die Projektauftragsseite)
function hints(project, criteria = [], constraints = []) {
  const out = Object.entries(RECOMMENDED)
    .filter(([k]) => isEmpty(project[k]))
    .map(([, msg]) => msg);
  if (!criteria.length) out.push('Noch kein messbares Erfolgskriterium.');
  for (const c of criteria) {
    const missing = Object.entries(CRITERION_RECOMMENDED)
      .filter(([k]) => isEmpty(c[k]))
      .map(([, label]) => label);
    if (missing.length) out.push(`Erfolgskriterium „${c.criterion}“: ${missing.join(', ')} fehlt.`);
  }
  for (const c of constraints) {
    if (isEmpty(c.requirement)) out.push(`Rahmenbedingung „${c.area}“: Die Vorgabe fehlt.`);
  }
  return out;
}

// Für die Templates: { feld: true } je Formular
const flags = (o) => Object.fromEntries(Object.keys(o).map((k) => [k, true]));
const recommendedFields = {
  project: flags(RECOMMENDED),
  criterion: flags(CRITERION_RECOMMENDED),
  constraint: flags(CONSTRAINT_RECOMMENDED),
};

// Schnellanlage: nur der Name ist Pflicht
const newProjectSchema = z.object({
  name: required('Projektname'),
  client: text(200),
  manager: text(200),
});

const criterionSchema = z.object({
  criterion: required('Kriterium'),
  metric: text(200),
  target: text(200),
  method: text(200),
});
const constraintSchema = z.object({ area: required('Bereich', 100), requirement: text(1000) });
const versionSchema = z.object({
  version: required('Version', 20),
  version_date: isoDate.refine((d) => d !== null, { message: 'Bitte ein Datum angeben.' }),
  description: required('Änderung', 1000),
  approved_by: text(200),
});

function listProjects(db, { archived = false } = {}) {
  return db
    .prepare(
      `SELECT * FROM projects WHERE archived_at IS ${archived ? 'NOT' : ''} NULL ORDER BY name COLLATE NOCASE`,
    )
    .all();
}

function getProject(db, id) {
  return db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
}

// Das (einzige) Projekt einer Projektdatenbank; aktiv, wenn nicht archiviert
function current(db) {
  const row = db.prepare('SELECT * FROM projects ORDER BY id LIMIT 1').get();
  return row && !row.archived_at ? row : null;
}

function createProject(db, data) {
  return db.transaction(() => {
    const info = db
      .prepare('INSERT INTO projects (name, client, manager) VALUES (?, ?, ?)')
      .run(data.name, data.client ?? '', data.manager ?? '');
    const id = Number(info.lastInsertRowid);
    db.prepare(
      `INSERT INTO project_versions (project_id, version, version_date, description)
       VALUES (?, '1.0', ?, 'Erstfassung')`,
    ).run(id, todayIso());
    logEvent(db, {
      projectId: id,
      type: 'project',
      entityId: id,
      field: 'Projekt',
      newValue: 'angelegt',
    });
    return id;
  })();
}

function updateProject(db, id, data) {
  return db.transaction(() => {
    const before = getProject(db, id);
    if (!before) return false;
    const keys = Object.keys(LABELS);
    const sets = keys.map((k) => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE projects SET ${sets}, updated_at = datetime('now') WHERE id = @id`).run({
      ...Object.fromEntries(keys.map((k) => [k, data[k] ?? null])),
      id,
    });
    logChanges(db, {
      projectId: id,
      type: 'project',
      entityId: id,
      before,
      after: data,
      labels: LABELS,
    });
    return true;
  })();
}

function setArchived(db, id, archived) {
  const info = db
    .prepare(
      `UPDATE projects SET archived_at = ${archived ? "datetime('now')" : 'NULL'} WHERE id = ?`,
    )
    .run(id);
  if (info.changes) {
    logEvent(db, {
      projectId: id,
      type: 'project',
      entityId: id,
      field: 'Archiv',
      newValue: archived ? 'archiviert' : 'wiederhergestellt',
    });
  }
  return info.changes > 0;
}

// --- Erfolgskriterien ---
function listCriteria(db, projectId) {
  return db
    .prepare(
      'SELECT * FROM project_criteria WHERE project_id = ? AND archived_at IS NULL ORDER BY position, id',
    )
    .all(projectId);
}
function addCriterion(db, projectId, d) {
  const pos = db
    .prepare('SELECT COALESCE(MAX(position),0)+1 AS p FROM project_criteria WHERE project_id=?')
    .get(projectId).p;
  db.prepare(
    `INSERT INTO project_criteria (project_id, position, criterion, metric, target, method)
     VALUES (?,?,?,?,?,?)`,
  ).run(projectId, pos, d.criterion, d.metric, d.target, d.method);
  logEvent(db, {
    projectId,
    type: 'project',
    entityId: projectId,
    field: 'Erfolgskriterium',
    newValue: d.criterion,
  });
}
function archiveCriterion(db, projectId, id) {
  const row = db
    .prepare('SELECT * FROM project_criteria WHERE id=? AND project_id=?')
    .get(id, projectId);
  if (!row) return false;
  db.prepare("UPDATE project_criteria SET archived_at = datetime('now') WHERE id = ?").run(id);
  logEvent(db, {
    projectId,
    type: 'project',
    entityId: projectId,
    field: 'Erfolgskriterium entfernt',
    oldValue: row.criterion,
  });
  return true;
}

// --- Rahmenbedingungen ---
function listConstraints(db, projectId) {
  return db
    .prepare(
      'SELECT * FROM project_constraints WHERE project_id = ? AND archived_at IS NULL ORDER BY id',
    )
    .all(projectId);
}
function addConstraint(db, projectId, d) {
  db.prepare('INSERT INTO project_constraints (project_id, area, requirement) VALUES (?,?,?)').run(
    projectId,
    d.area,
    d.requirement,
  );
  logEvent(db, {
    projectId,
    type: 'project',
    entityId: projectId,
    field: 'Rahmenbedingung',
    newValue: d.area,
  });
}
function archiveConstraint(db, projectId, id) {
  const row = db
    .prepare('SELECT * FROM project_constraints WHERE id=? AND project_id=?')
    .get(id, projectId);
  if (!row) return false;
  db.prepare("UPDATE project_constraints SET archived_at = datetime('now') WHERE id = ?").run(id);
  logEvent(db, {
    projectId,
    type: 'project',
    entityId: projectId,
    field: 'Rahmenbedingung entfernt',
    oldValue: row.area,
  });
  return true;
}

// --- Versionshistorie ---
function listVersions(db, projectId) {
  return db
    .prepare('SELECT * FROM project_versions WHERE project_id = ? ORDER BY id DESC')
    .all(projectId);
}
function addVersion(db, projectId, d) {
  db.transaction(() => {
    db.prepare(
      `INSERT INTO project_versions (project_id, version, version_date, description, approved_by)
       VALUES (?,?,?,?,?)`,
    ).run(projectId, d.version, d.version_date, d.description, d.approved_by);
    db.prepare('UPDATE projects SET doc_version = ? WHERE id = ?').run(d.version, projectId);
  })();
}

module.exports = {
  RECOMMENDED,
  recommendedFields,
  hints,
  current,
  projectSchema,
  newProjectSchema,
  criterionSchema,
  constraintSchema,
  versionSchema,
  listProjects,
  getProject,
  createProject,
  updateProject,
  setArchived,
  listCriteria,
  addCriterion,
  archiveCriterion,
  listConstraints,
  addConstraint,
  archiveConstraint,
  listVersions,
  addVersion,
};
