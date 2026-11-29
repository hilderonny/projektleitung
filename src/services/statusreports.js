// Statusberichte: Generator aus den aktuellen Daten, Speichern als eingefrorene Version.
// Gespeicherte Berichte werden nie umgeschrieben (auch die Datenbank verhindert das per Trigger);
// eine Korrektur ist ein neuer Bericht mit höherer Version (previous_id).
const { z, text, required, requiredDate, isoDate, optionalId } = require('../lib/validate');
const { sortRows, byText, matchesText } = require('../lib/list');
const { addDays } = require('../lib/format');
const { nextId } = require('./ids');
const { logEvent } = require('./history');
const status = require('./status');
const cockpit = require('./cockpit');
const activity = require('./activity');
const comm = require('./comm');
const references = require('./references');
const { DIMENSIONS, DIMENSION_KEYS } = status;

const DIM_KEYS = ['gesamt', ...DIMENSION_KEYS];
const COMMENT_FIELDS = DIM_KEYS.map((k) => `comment_${k}`);

const reportSchema = z
  .object({
    title: required('Der Titel', 200),
    report_date: requiredDate('Das Berichtsdatum'),
    period_from: isoDate,
    period_to: isoDate,
    author: text(200),
    recipients: text(500),
    summary: text(2000),
    achieved: text(4000),
    planned: text(4000),
    other: text(4000),
    comment_gesamt: text(500),
    comment_termine: text(500),
    comment_budget: text(500),
    comment_umfang: text(500),
    comment_ressourcen: text(500),
    comment_zulieferer: text(500),
    comm_report_id: optionalId,
    mark_sent: z
      .enum(['1', ''], { error: 'Ungültiger Wert.' })
      .default('')
      .transform((v) => v === '1'),
    previous_id: optionalId,
  })
  .refine((d) => !d.period_from || !d.period_to || d.period_from <= d.period_to, {
    path: ['period_to'],
    message: 'Das Ende des Berichtszeitraums liegt vor dem Beginn.',
  });

const parseJson = (s, fallback) => {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
};

const impactText = (c) =>
  [
    c.effort_pt != null ? `${c.effort_pt} PT` : null,
    c.shift_days != null ? `${c.shift_days} Tage` : null,
    c.cost_eur != null ? `${c.cost_eur} €` : null,
  ]
    .filter(Boolean)
    .join(' / ') || 'noch nicht bewertet';

// Vergleichsstand für "Veränderung seit dem letzten Bericht": bei einer Korrektur der Vergleich
// des Originals, sonst der neueste aktive Bericht.
function compareRef(db, projectId, basisId) {
  let row;
  if (basisId) {
    const basis = get(db, projectId, basisId);
    const prev = parseJson(basis?.snapshot, {}).previous;
    return prev || null;
  }
  row = db
    .prepare(
      `SELECT code, report_date, snapshot FROM status_reports
       WHERE project_id = ? AND archived_at IS NULL ORDER BY report_date DESC, id DESC LIMIT 1`,
    )
    .get(projectId);
  if (!row) return null;
  const snap = parseJson(row.snapshot, {});
  return { code: row.code, date: row.report_date, riskValues: snap.riskValues || {} };
}

// Datenstand aus den aktuellen Daten (wird beim Speichern eingefroren)
function buildSnapshot(db, project, today, { basisId = null } = {}) {
  const g = cockpit.gather(db, project, today);
  const { ampeln, baseline, bs } = cockpit.ampeln(db, project, today, g);
  const ref = compareRef(db, project.id, basisId);

  const risks = g.raidRows
    .filter((r) => r.type === 'risk')
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const prio = { hoch: 0, mittel: 1, niedrig: 2 };
  const issues = g.raidRows
    .filter((r) => r.type === 'issue')
    .sort((a, b) => (prio[a.priority] ?? 3) - (prio[b.priority] ?? 3));
  const top = [...risks.slice(0, 3), ...issues.slice(0, 2)].map((r) => ({
    code: r.code,
    type: r.type,
    title: r.title,
    value: r.value,
    rating: r.type === 'risk' ? r.cls.label : r.priority || 'offen',
    escalate: Boolean(r.cls?.escalate),
    measure: r.measure || '',
    responsible: r.responsible || '',
    change: ref && r.type === 'risk' ? status.riskChange(ref.riskValues?.[r.code], r.value) : null,
  }));

  const decisionsOpen = g.decRows
    .slice()
    .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'))
    .map((d) => ({
      code: d.code,
      title: d.title,
      decider: d.decider || '',
      due: d.due_date || null,
      overdue: d.due.state === 'ueberfaellig',
      recommendation: d.recommendation || '',
      consequence: d.consequence_if_late || '',
    }));

  const since = ref?.date || addDays(today, -28);
  const crs = g.crRows
    .filter((c) => c.open || (c.request_date || '') >= since || (c.decided_on || '') >= since)
    .map((c) => ({
      code: c.code,
      title: c.title,
      status: c.status,
      impact: impactText(c),
      overTolerance: c.tolerance.exceeds,
    }));

  return {
    generatedOn: today,
    project: { name: project.name, client: project.client, manager: project.manager },
    ampel: Object.fromEntries(
      DIM_KEYS.map((k) => {
        const a = ampeln[k];
        return [
          k,
          {
            value: a.value,
            computed: a.computed,
            manual: a.manual,
            overrideReason: a.overrideReason,
            trend: a.trend,
            reasons: a.reasons,
          },
        ];
      }),
    ),
    baseline,
    milestones: g.ms
      .filter((m) => m.status !== 'abgebrochen')
      .map((m) => ({
        code: m.code,
        title: m.title,
        plan: m.plan_date,
        forecast: m.forecast_date,
        status: m.status,
        ampel: m.ampel,
      })),
    risks: top,
    riskValues: Object.fromEntries(risks.map((r) => [r.code, r.value])),
    decisions: decisionsOpen,
    changes: crs,
    budget: bs.budget,
    effort: bs.effort,
    previous: ref ? { code: ref.code, date: ref.date, riskValues: ref.riskValues || {} } : null,
  };
}

// Vorschlag für den Berichtszeitraum und die Textfelder
// author: Vorschlag für „Verfasser“ (Bearbeitername), sonst die Projektleitung
function draftFor(db, project, today, { basisId = null, author = '' } = {}) {
  const snapshot = buildSnapshot(db, project, today, { basisId });
  const basis = basisId ? getDetail(db, project.id, basisId) : null;
  const from = snapshot.previous?.date || addDays(today, -14);
  const comments = Object.fromEntries(
    DIM_KEYS.map((k) => [`comment_${k}`, snapshot.ampel[k].reasons.join('; ')]),
  );
  const achieved = activity.achievedSince(db, project.id, from);
  const planned = activity.plannedUntil(db, project.id, today, 14);
  const values = {
    title: `Statusbericht ${project.name} – ${today}`,
    report_date: today,
    period_from: from,
    period_to: today,
    author: author || project.manager || '',
    recipients: '',
    summary: '',
    achieved: activity.asText(achieved),
    planned: activity.asText(planned),
    other: '',
    ...comments,
    previous_id: '',
  };
  if (basis) {
    // Korrektur: Texte und Kommentare des Originals übernehmen, Datenstand neu erzeugen
    Object.assign(values, {
      title: basis.title,
      period_from: basis.period_from || '',
      period_to: basis.period_to || '',
      author: basis.author,
      recipients: basis.recipients,
      summary: basis.summary,
      achieved: basis.achieved,
      planned: basis.planned,
      other: basis.other,
      previous_id: String(basis.id),
    });
    for (const k of DIM_KEYS) values[`comment_${k}`] = basis.comments[k] || '';
  }
  return { snapshot, values, basis };
}

function get(db, projectId, id) {
  return db
    .prepare('SELECT * FROM status_reports WHERE id = ? AND project_id = ?')
    .get(id, projectId);
}

function enrich(r) {
  const snapshot = parseJson(r.snapshot, {});
  return {
    ...r,
    snapshot,
    comments: parseJson(r.comments, {}),
    gesamt: snapshot.ampel?.gesamt || { value: null },
  };
}

function getDetail(db, projectId, id) {
  const raw = get(db, projectId, id);
  if (!raw) return null;
  const r = enrich(raw);
  const previous = raw.previous_id ? get(db, projectId, raw.previous_id) : null;
  const next = db
    .prepare(
      `SELECT id, code, version FROM status_reports WHERE project_id = ? AND previous_id = ?
       ORDER BY id`,
    )
    .all(projectId, id);
  return {
    ...r,
    previousReport: previous
      ? { id: previous.id, code: previous.code, version: previous.version }
      : null,
    newerVersions: next,
    commReport: raw.comm_report_id
      ? db.prepare('SELECT id, code, title FROM comm_reports WHERE id = ?').get(raw.comm_report_id)
      : null,
  };
}

// Speichert den Bericht als neue Version. Der Datenstand wird hier (nicht aus dem Formular) erzeugt.
function create(db, project, data, today) {
  const projectId = project.id;
  return db.transaction(() => {
    const previous = data.previous_id ? get(db, projectId, data.previous_id) : null;
    if (data.previous_id && !previous)
      throw new Error('Der Bericht, der korrigiert wird, existiert nicht.');
    const report = data.comm_report_id
      ? comm.reports.get(db, projectId, data.comm_report_id)
      : null;
    if (data.comm_report_id && !report)
      throw new Error('Der Bericht im Kommunikationsplan existiert nicht.');
    const snapshot = buildSnapshot(db, project, today, { basisId: previous?.id ?? null });
    const comments = Object.fromEntries(DIM_KEYS.map((k) => [k, data[`comment_${k}`] || '']));
    const code = nextId(db, projectId, 'SB');
    const sent = Boolean(data.mark_sent && report);
    const info = db
      .prepare(
        `INSERT INTO status_reports (project_id, code, title, report_date, period_from, period_to,
           version, previous_id, author, recipients, summary, achieved, planned, other, comments,
           snapshot, comm_report_id, sent_on)
         VALUES (@project_id, @code, @title, @report_date, @period_from, @period_to, @version,
           @previous_id, @author, @recipients, @summary, @achieved, @planned, @other, @comments,
           @snapshot, @comm_report_id, @sent_on)`,
      )
      .run({
        project_id: projectId,
        code,
        title: data.title,
        report_date: data.report_date,
        period_from: data.period_from ?? null,
        period_to: data.period_to ?? null,
        version: previous ? previous.version + 1 : 1,
        previous_id: previous?.id ?? null,
        author: data.author,
        recipients: data.recipients,
        summary: data.summary,
        achieved: data.achieved,
        planned: data.planned,
        other: data.other,
        comments: JSON.stringify(comments),
        snapshot: JSON.stringify(snapshot),
        comm_report_id: report?.id ?? null,
        sent_on: sent ? today : null,
      });
    const id = Number(info.lastInsertRowid);
    logEvent(db, {
      projectId,
      type: 'status_report',
      entityId: id,
      field: 'Statusbericht',
      newValue: previous
        ? `gespeichert als Version ${previous.version + 1} von ${previous.code}`
        : 'gespeichert',
    });
    if (report) {
      references.linkByCode(db, projectId, 'status_report', id, report.code);
      if (sent) comm.markSent(db, projectId, report.id, today);
    }
    return id;
  })();
}

function setArchived(db, projectId, id, archived) {
  const info = db
    .prepare(
      `UPDATE status_reports SET archived_at = ${archived ? "datetime('now')" : 'NULL'}
       WHERE id = ? AND project_id = ?`,
    )
    .run(id, projectId);
  if (info.changes)
    logEvent(db, {
      projectId,
      type: 'status_report',
      entityId: id,
      field: 'Archiv',
      newValue: archived ? 'archiviert' : 'wiederhergestellt',
    });
  return info.changes > 0;
}

const AMPEL_RANK = status.AMPEL_RANK;
const CMPS = {
  date: (a, b) => a.report_date.localeCompare(b.report_date) || a.id - b.id,
  code: (a, b) => a.id - b.id,
  title: byText('title'),
  ampel: (a, b) => (AMPEL_RANK[a.gesamt.value] ?? 3) - (AMPEL_RANK[b.gesamt.value] ?? 3),
  version: (a, b) => a.version - b.version,
};
const SORT_KEYS = Object.keys(CMPS);

// aktuell = nur Berichte, zu denen es keine neuere (korrigierte) Version gibt
function listItems(
  db,
  projectId,
  { q = '', ampel = '', aktuell = false, archived = false, sort = 'date', dir = 'desc' } = {},
) {
  const replaced = new Set(
    db
      .prepare(
        'SELECT previous_id FROM status_reports WHERE project_id = ? AND previous_id IS NOT NULL AND archived_at IS NULL',
      )
      .all(projectId)
      .map((r) => r.previous_id),
  );
  const rows = db
    .prepare(
      `SELECT * FROM status_reports WHERE project_id = ? AND archived_at IS ${archived ? 'NOT' : ''} NULL`,
    )
    .all(projectId)
    .map((r) => ({ ...enrich(r), replaced: replaced.has(r.id) }))
    .filter(
      (r) =>
        (!ampel || r.gesamt.value === ampel) &&
        (!aktuell || !r.replaced) &&
        matchesText(r, q, ['code', 'title', 'author', 'recipients', 'summary']),
    );
  return sortRows(rows, sort, dir, CMPS, 'date');
}

const countAll = (db, projectId) =>
  db
    .prepare(
      'SELECT COUNT(*) AS n FROM status_reports WHERE project_id = ? AND archived_at IS NULL',
    )
    .get(projectId).n;

module.exports = {
  DIM_KEYS,
  COMMENT_FIELDS,
  DIMENSIONS,
  SORT_KEYS,
  reportSchema,
  buildSnapshot,
  draftFor,
  get,
  getDetail,
  create,
  setArchived,
  listItems,
  countAll,
};
