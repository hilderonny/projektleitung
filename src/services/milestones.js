const {
  z,
  text,
  required,
  isoDate,
  optionalId,
  choice,
  ampelOverride,
} = require('../lib/validate');
const { nextId } = require('./ids');
const { logChanges, logEvent } = require('./history');
const { milestoneAmpel, milestoneDeviation, isOverdue } = require('./status');
const { stakeholderLabel } = require('./stakeholders');
const links = require('./links');

const STATUSES = ['offen', 'in Arbeit', 'in Abnahme', 'abgenommen', 'abgebrochen'];
const CLOSED = ['abgenommen', 'abgebrochen'];
// Empfohlene Anzahl laut Handbuch
const RECOMMENDED_COUNT = { min: 5, max: 10 };

// Empfohlene Angaben: Speichern geht ohne sie, fehlende erscheinen (bei offenen Meilensteinen)
// unter „Lücken & Hinweise“. Dieselbe Liste markiert die Felder im Formular als „empfohlen“.
const RECOMMENDED = {
  plan_date: 'Kein Plantermin.',
  responsible_id: 'Kein Verantwortlicher festgelegt.',
  acceptance_by_id: 'Nicht festgelegt, wer abnimmt.',
  acceptance_criteria: 'Keine Abnahmekriterien beschrieben.',
};
const recommendedFields = Object.fromEntries(Object.keys(RECOMMENDED).map((k) => [k, true]));

const isEmpty = (v) => v == null || String(v).trim() === '';

// Hinweise zu einem Meilenstein; abgenommene und abgebrochene brauchen keine mehr
function hints(m) {
  if (CLOSED.includes(m.status)) return [];
  return Object.entries(RECOMMENDED)
    .filter(([k]) => isEmpty(m[k]))
    .map(([, msg]) => msg);
}

const LABELS = {
  title: 'Titel',
  plan_date: 'Plantermin',
  forecast_date: 'Prognose',
  status: 'Status',
  responsible_id: 'Verantwortlich',
  acceptance_by_id: 'Abnahme durch',
  acceptance_criteria: 'Abnahmekriterien',
  notes: 'Notizen',
  ampel_override: 'Ampel (manuell)',
  override_reason: 'Begründung Ampel',
};

const milestoneSchema = z
  .object({
    title: required('Titel', 300),
    plan_date: isoDate,
    forecast_date: isoDate,
    status: choice(STATUSES, 'offen'),
    responsible_id: optionalId,
    acceptance_by_id: optionalId,
    acceptance_criteria: text(3000),
    notes: text(2000),
    ampel_override: ampelOverride,
    override_reason: text(500),
    // Nur bei Terminverschiebung relevant
    shift_reason: text(500),
    shift_approved_by: text(200),
  })
  .refine((d) => !d.ampel_override || d.override_reason, {
    path: ['override_reason'],
    message: 'Bitte die manuelle Ampel begründen.',
  });

function getMilestone(db, projectId, id) {
  return db.prepare('SELECT * FROM milestones WHERE id = ? AND project_id = ?').get(id, projectId);
}

const dateKey = (m) => m.plan_date || '9999-12-31';

function listWithMeta(
  db,
  projectId,
  today,
  { toleranceDays, status, archived = false, sort = 'plan', dir = 'asc' } = {},
) {
  const people = new Map(
    db
      .prepare('SELECT * FROM stakeholders WHERE project_id = ?')
      .all(projectId)
      .map((s) => [s.id, stakeholderLabel(s)]),
  );
  const wpCounts = new Map(
    db
      .prepare(
        `SELECT l.from_id AS id, COUNT(*) AS n FROM links l
         JOIN work_packages w ON w.id = l.to_id AND w.archived_at IS NULL
         WHERE l.project_id = ? AND l.from_type = 'milestone' AND l.to_type = 'work_package'
         GROUP BY l.from_id`,
      )
      .all(projectId)
      .map((r) => [r.id, r.n]),
  );
  const rows = db
    .prepare(
      `SELECT * FROM milestones WHERE project_id = ? AND archived_at IS ${archived ? 'NOT' : ''} NULL`,
    )
    .all(projectId)
    .filter((m) => !status || m.status === status)
    .map((m) => {
      const ampel = milestoneAmpel(m, { today, toleranceDays });
      return {
        ...m,
        deviation: milestoneDeviation(m.plan_date, m.forecast_date),
        ampel,
        overdue: isOverdue(m.forecast_date || m.plan_date, m.status, today),
        responsible: people.get(m.responsible_id) || '',
        acceptance_by: people.get(m.acceptance_by_id) || '',
        wp_count: wpCounts.get(m.id) || 0,
        hints: hints(m),
      };
    });
  const codeNum = (m) => Number(m.code.replace(/\D/g, '')) || 0;
  const ampelRank = { rot: 0, gelb: 1, gruen: 2 };
  const cmps = {
    plan: (a, b) => dateKey(a).localeCompare(dateKey(b)),
    code: (a, b) => codeNum(a) - codeNum(b),
    title: (a, b) => a.title.localeCompare(b.title, 'de'),
    deviation: (a, b) => (b.deviation ?? -1) - (a.deviation ?? -1),
    ampel: (a, b) => (ampelRank[a.ampel.value] ?? 3) - (ampelRank[b.ampel.value] ?? 3),
  };
  const cmp = cmps[sort] || cmps.plan;
  rows.sort((a, b) => (cmp(a, b) || codeNum(a) - codeNum(b)) * (dir === 'desc' ? -1 : 1));
  return rows;
}

function createMilestone(db, projectId, data) {
  return db.transaction(() => {
    const code = nextId(db, projectId, 'M');
    const info = db
      .prepare(
        `INSERT INTO milestones (project_id, code, title, plan_date, forecast_date, status,
           responsible_id, acceptance_by_id, acceptance_criteria, notes, ampel_override, override_reason)
         VALUES (@project_id, @code, @title, @plan_date, @forecast_date, @status,
           @responsible_id, @acceptance_by_id, @acceptance_criteria, @notes, @ampel_override, @override_reason)`,
      )
      .run({ ...data, project_id: projectId, code });
    const id = Number(info.lastInsertRowid);
    logEvent(db, {
      projectId,
      type: 'milestone',
      entityId: id,
      field: 'Meilenstein',
      newValue: 'angelegt',
    });
    return id;
  })();
}

// Verschiebungen: Termin war gesetzt und ändert sich (Erstvergabe oder Löschen zählt nicht).
function detectShifts(before, after) {
  const out = [];
  for (const [kind, field] of [
    ['plan', 'plan_date'],
    ['forecast', 'forecast_date'],
  ]) {
    if (before[field] && after[field] && before[field] !== after[field])
      out.push({ kind, oldDate: before[field], newDate: after[field] });
  }
  return out;
}

// Speichert Änderungen. Jede Terminverschiebung braucht eine Begründung und landet in der Terminhistorie.
function updateMilestone(db, projectId, id, data, today) {
  return db.transaction(() => {
    const before = getMilestone(db, projectId, id);
    if (!before) return { ok: false, notFound: true };
    const shifts = detectShifts(before, data);
    if (shifts.length && !data.shift_reason) {
      return {
        ok: false,
        errors: {
          shift_reason:
            'Bitte die Terminverschiebung begründen (wird in der Terminhistorie festgehalten).',
        },
      };
    }
    const keys = Object.keys(LABELS);
    const sets = keys.map((k) => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE milestones SET ${sets}, updated_at = datetime('now') WHERE id = @id`).run({
      ...Object.fromEntries(keys.map((k) => [k, data[k] ?? null])),
      id,
    });
    const hist = db.prepare(
      `INSERT INTO milestone_history (project_id, milestone_id, changed_on, date_kind, old_date,
         new_date, reason, approved_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const s of shifts) {
      hist.run(
        projectId,
        id,
        today,
        s.kind,
        s.oldDate,
        s.newDate,
        data.shift_reason,
        data.shift_approved_by,
      );
    }
    const person = (pid) => {
      if (!pid) return '';
      const s = db.prepare('SELECT * FROM stakeholders WHERE id = ?').get(pid);
      return s ? `${s.code} ${stakeholderLabel(s)}` : '';
    };
    logChanges(db, {
      projectId,
      type: 'milestone',
      entityId: id,
      before: {
        ...before,
        responsible_id: person(before.responsible_id),
        acceptance_by_id: person(before.acceptance_by_id),
      },
      after: {
        ...data,
        responsible_id: person(data.responsible_id),
        acceptance_by_id: person(data.acceptance_by_id),
      },
      labels: LABELS,
    });
    return { ok: true, shifts: shifts.length };
  })();
}

function setStatus(db, projectId, id, status) {
  if (!STATUSES.includes(status)) return false;
  const before = getMilestone(db, projectId, id);
  if (!before) return false;
  db.transaction(() => {
    db.prepare("UPDATE milestones SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
      status,
      id,
    );
    logChanges(db, {
      projectId,
      type: 'milestone',
      entityId: id,
      before,
      after: { status },
      labels: LABELS,
    });
  })();
  return true;
}

function setArchived(db, projectId, id, archived) {
  const info = db
    .prepare(
      `UPDATE milestones SET archived_at = ${archived ? "datetime('now')" : 'NULL'}
       WHERE id = ? AND project_id = ?`,
    )
    .run(id, projectId);
  if (info.changes) {
    logEvent(db, {
      projectId,
      type: 'milestone',
      entityId: id,
      field: 'Archiv',
      newValue: archived ? 'archiviert' : 'wiederhergestellt',
    });
  }
  return info.changes > 0;
}

// Terminhistorie (alle Meilensteine oder einer), neueste zuerst
function listHistory(db, projectId, milestoneId = null) {
  return db
    .prepare(
      `SELECT h.*, m.code, m.title FROM milestone_history h
       JOIN milestones m ON m.id = h.milestone_id
       WHERE h.project_id = ? ${milestoneId ? 'AND h.milestone_id = ?' : ''}
       ORDER BY h.changed_on DESC, h.id DESC`,
    )
    .all(...(milestoneId ? [projectId, milestoneId] : [projectId]));
}

// --- Verknüpfung mit Arbeitspaketen (Voraussetzungen) ---
function listLinkedWorkPackages(db, projectId, milestoneId) {
  const ids = links.targets(db, 'milestone', milestoneId, 'work_package');
  if (!ids.length) return [];
  return db
    .prepare(
      `SELECT * FROM work_packages WHERE project_id = ? AND archived_at IS NULL
       AND id IN (${ids.map(() => '?').join(',')}) ORDER BY code`,
    )
    .all(projectId, ...ids);
}

function linkWorkPackage(db, projectId, milestoneId, wpId) {
  const wp = db
    .prepare('SELECT * FROM work_packages WHERE id = ? AND project_id = ? AND archived_at IS NULL')
    .get(wpId, projectId);
  if (!wp || !getMilestone(db, projectId, milestoneId)) return false;
  if (links.addLink(db, projectId, 'milestone', milestoneId, 'work_package', wpId)) {
    logEvent(db, {
      projectId,
      type: 'milestone',
      entityId: milestoneId,
      field: 'Voraussetzung',
      newValue: wp.code,
    });
  }
  return true;
}

function unlinkWorkPackage(db, projectId, milestoneId, wpId) {
  const wp = db.prepare('SELECT code FROM work_packages WHERE id = ?').get(wpId);
  if (links.removeLink(db, projectId, 'milestone', milestoneId, 'work_package', wpId)) {
    logEvent(db, {
      projectId,
      type: 'milestone',
      entityId: milestoneId,
      field: 'Voraussetzung entfernt',
      oldValue: wp?.code || '',
    });
  }
}

module.exports = {
  STATUSES,
  RECOMMENDED,
  RECOMMENDED_COUNT,
  recommendedFields,
  hints,
  milestoneSchema,
  getMilestone,
  listWithMeta,
  createMilestone,
  detectShifts,
  updateMilestone,
  setStatus,
  setArchived,
  listHistory,
  listLinkedWorkPackages,
  linkWorkPackage,
  unlinkWorkPackage,
};
