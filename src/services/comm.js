// Kommunikationsplan: Regeltermine (RT-01 …), Berichtswesen (BR-01 …), Kommunikation je Stakeholder.
const { z, text, required, isoDate, integer, optionalId, choice } = require('../lib/validate');
const { sortRows, byDate, byText, matchesText } = require('../lib/list');
const { createRegister, personName, personMap } = require('./register');
const { logChanges } = require('./history');
const { reportDue } = require('./status');
const { stakeholderLabel } = require('./stakeholders');

// Rhythmus -> Abstand in Tagen (null = kein fester Abstand). "alle 2–4 Wochen" aus dem Handbuch
// ist als 4 Wochen (28 Tage) hinterlegt, der Abstand lässt sich je Bericht überschreiben.
const RHYTHMS = [
  { value: 'wöchentlich', days: 7 },
  { value: 'alle 2 Wochen', days: 14 },
  { value: 'alle 4 Wochen', days: 28 },
  { value: 'monatlich', days: 30 },
  { value: 'je Meilenstein', days: null },
  { value: 'bei Bedarf', days: null },
];
const RHYTHM_VALUES = RHYTHMS.map((r) => r.value);
const RHYTHM_DAYS = Object.fromEntries(RHYTHMS.map((r) => [r.value, r.days]));
const rhythmOptions = [
  { value: '', label: '– nicht festgelegt –' },
  ...RHYTHMS.map((r) => ({ value: r.value, label: r.value })),
];

// --- Regeltermine ---
const EVENT_LABELS = {
  title: 'Termin',
  rhythm: 'Rhythmus',
  duration_min: 'Dauer (Min.)',
  participants: 'Teilnehmer',
  purpose: 'Ziel / Agenda',
  leader: 'Leitung',
  recorder: 'Protokoll',
  storage: 'Ablage',
};

const eventSchema = z.object({
  title: required('Der Termin', 200),
  rhythm: choice(['', ...RHYTHM_VALUES], ''),
  duration_min: integer(1, 1000),
  participants: text(500),
  purpose: text(1000),
  leader: text(200),
  recorder: text(200),
  storage: text(200),
});

const events = createRegister({
  table: 'comm_events',
  type: 'comm_event',
  label: 'Regeltermin',
  prefix: 'RT',
  fields: Object.keys(EVENT_LABELS),
  labels: EVENT_LABELS,
});

// Empfohlene Angaben (Hinweise statt Hürden) für Regeltermine, Berichte und die Kommunikation je
// Stakeholder. Dieselben Listen markieren die Felder in den Formularen als „empfohlen“.
const NO_RHYTHM = 'Kein Rhythmus festgelegt.';
const NO_RESPONSIBLE = 'Kein Verantwortlicher festgelegt.';
const RECOMMENDED = {
  event: {
    rhythm: NO_RHYTHM,
    participants: 'Keine Teilnehmer genannt.',
    purpose: 'Kein Ziel / keine Agenda beschrieben.',
    leader: 'Keine Leitung festgelegt.',
    recorder: 'Kein Protokollführer festgelegt.',
  },
  report: {
    recipients: 'Keine Empfänger genannt.',
    sender_id: NO_RESPONSIBLE,
  },
  stakeholder: {
    info_need: 'Kein Info-Bedarf beschrieben.',
    channel: 'Kein Kanal festgelegt.',
    rhythm: NO_RHYTHM,
    responsible_id: NO_RESPONSIBLE,
  },
};
const recommendedFields = Object.fromEntries(
  Object.entries(RECOMMENDED).map(([k, o]) => [
    k,
    Object.fromEntries(Object.keys(o).map((f) => [f, true])),
  ]),
);

const isEmpty = (v) => v == null || String(v).trim() === '';
const missing = (obj, rec) =>
  Object.entries(rec)
    .filter(([k]) => isEmpty(obj[k]))
    .map(([, msg]) => msg);

function eventHints(e) {
  return missing(e, RECOMMENDED.event);
}

function listEvents(db, projectId, { q = '', archived = false, sort = 'code', dir = 'asc' } = {}) {
  const last = new Map(
    db
      .prepare(
        `SELECT event_id AS id, MAX(meeting_date) AS last, COUNT(*) AS n FROM meetings
         WHERE project_id = ? AND event_id IS NOT NULL AND archived_at IS NULL GROUP BY event_id`,
      )
      .all(projectId)
      .map((r) => [r.id, r]),
  );
  const rows = events
    .all(db, projectId, { archived })
    .map((e) => ({
      ...e,
      lastMeeting: last.get(e.id)?.last || null,
      meetingCount: last.get(e.id)?.n || 0,
      hints: eventHints(e),
    }))
    .filter((e) => matchesText(e, q, ['code', 'title', 'participants', 'purpose', 'leader']));
  return sortRows(
    rows,
    sort,
    dir,
    {
      code: () => 0,
      title: byText('title'),
      rhythm: byText('rhythm'),
      last: byDate('lastMeeting'),
    },
    'code',
  );
}

function getEvent(db, projectId, id) {
  const raw = events.get(db, projectId, id);
  if (!raw) return null;
  return listEvents(db, projectId, { archived: Boolean(raw.archived_at) }).find((e) => e.id === id);
}

// --- Berichtswesen ---
const REPORT_LABELS = {
  title: 'Bericht',
  recipients: 'Empfänger',
  rhythm: 'Rhythmus',
  interval_days: 'Abstand (Tage)',
  format: 'Format',
  sender_id: 'Von',
  template: 'Vorlage',
  last_sent: 'Zuletzt versendet',
};

const reportSchema = z.object({
  title: required('Der Bericht', 200),
  recipients: text(500),
  rhythm: choice(['', ...RHYTHM_VALUES], ''),
  interval_days: integer(1, 365),
  format: text(200),
  sender_id: optionalId,
  template: text(300),
  last_sent: isoDate,
});

const reports = createRegister({
  table: 'comm_reports',
  type: 'comm_report',
  label: 'Bericht',
  prefix: 'BR',
  fields: Object.keys(REPORT_LABELS),
  labels: REPORT_LABELS,
  display: { sender_id: personName },
});

const intervalOf = (r) => r.interval_days ?? RHYTHM_DAYS[r.rhythm] ?? null;
const DUE_RANK = { ueberfaellig: 0, bald: 1, ok: 2, keine: 3 };

function reportHints(r) {
  const out = missing(r, RECOMMENDED.report);
  if (!intervalOf(r)) out.push('Kein fester Abstand: Der Bericht wird nie als fällig gemeldet.');
  return out;
}

function enrichReport(r, people, today) {
  const intervalDays = intervalOf(r);
  return {
    ...r,
    intervalDays,
    sender: people.get(r.sender_id) || '',
    due: reportDue({ ...r, intervalDays }, today),
    hints: reportHints(r),
  };
}

const REPORT_CMPS = {
  due: (a, b) =>
    DUE_RANK[a.due.state] - DUE_RANK[b.due.state] ||
    (a.due.dueDate || '9999-12-31').localeCompare(b.due.dueDate || '9999-12-31'),
  code: () => 0,
  title: byText('title'),
  last: byDate('last_sent'),
};
const REPORT_SORT_KEYS = Object.keys(REPORT_CMPS);

function listReports(
  db,
  projectId,
  today,
  { q = '', view = '', archived = false, sort = 'due', dir = 'asc' } = {},
) {
  const people = personMap(db, projectId);
  const rows = reports
    .all(db, projectId, { archived })
    .map((r) => enrichReport(r, people, today))
    .filter(
      (r) =>
        (view !== 'faellig' || ['ueberfaellig', 'bald'].includes(r.due.state)) &&
        matchesText(r, q, ['code', 'title', 'recipients', 'sender']),
    );
  return sortRows(rows, sort, dir, REPORT_CMPS, 'due');
}

// Berichte, die überfällig oder in den nächsten Tagen fällig sind (Hinweis auf den Kommunikationsseiten)
function dueReports(db, projectId, today) {
  return listReports(db, projectId, today, { view: 'faellig' });
}

function getReport(db, projectId, id, today) {
  const raw = reports.get(db, projectId, id);
  return raw ? enrichReport(raw, personMap(db, projectId), today) : null;
}

// "Jetzt versendet": letzter Versand = heute
function markSent(db, projectId, id, today) {
  return reports.patch(db, projectId, id, { last_sent: today });
}

function checkSender(db, projectId, personId) {
  if (!personId) return null;
  return db
    .prepare('SELECT 1 FROM stakeholders WHERE id = ? AND project_id = ?')
    .get(personId, projectId)
    ? null
    : 'Diese Person gibt es nicht.';
}

// --- Kommunikation je Stakeholder ---
const SH_LABELS = {
  info_need: 'Kommunikation: Info-Bedarf',
  channel: 'Kommunikation: Kanal',
  rhythm: 'Kommunikation: Rhythmus',
  responsible_id: 'Kommunikation: Verantwortlich',
};

const stakeholderCommSchema = z.object({
  info_need: text(500),
  channel: text(200),
  rhythm: text(100),
  responsible_id: optionalId,
});

function stakeholderHints(row) {
  if (!row.comm) return ['Noch keine Kommunikation festgelegt.'];
  return missing(row.comm, RECOMMENDED.stakeholder);
}

function listStakeholders(db, projectId, { q = '', onlyGaps = false } = {}) {
  const people = personMap(db, projectId);
  const comm = new Map(
    db
      .prepare('SELECT * FROM comm_stakeholder WHERE project_id = ?')
      .all(projectId)
      .map((c) => [c.stakeholder_id, c]),
  );
  return db
    .prepare('SELECT * FROM stakeholders WHERE project_id = ? AND archived_at IS NULL ORDER BY id')
    .all(projectId)
    .map((s) => {
      const c = comm.get(s.id) || null;
      const row = {
        stakeholder: s,
        label: stakeholderLabel(s),
        comm: c,
        responsible: c ? people.get(c.responsible_id) || '' : '',
      };
      return { ...row, hints: stakeholderHints(row) };
    })
    .filter(
      (r) =>
        (!onlyGaps || r.hints.length) &&
        matchesText(
          {
            code: r.stakeholder.code,
            label: r.label,
            info: r.comm?.info_need,
            channel: r.comm?.channel,
          },
          q,
          ['code', 'label', 'info', 'channel'],
        ),
    );
}

function getStakeholderComm(db, projectId, stakeholderId) {
  const s = db
    .prepare('SELECT * FROM stakeholders WHERE id = ? AND project_id = ?')
    .get(stakeholderId, projectId);
  if (!s) return null;
  const comm =
    db
      .prepare('SELECT * FROM comm_stakeholder WHERE project_id = ? AND stakeholder_id = ?')
      .get(projectId, stakeholderId) || null;
  return { stakeholder: s, label: stakeholderLabel(s), comm };
}

// Legt die Zeile an oder ändert sie; Änderungen stehen im Verlauf des Stakeholders.
function saveStakeholderComm(db, projectId, stakeholderId, data) {
  const cur = getStakeholderComm(db, projectId, stakeholderId);
  if (!cur) return false;
  const err = checkSender(db, projectId, data.responsible_id);
  if (err) return false;
  const blank = { info_need: '', channel: '', rhythm: '', responsible_id: null };
  const before = cur.comm || blank;
  db.transaction(() => {
    if (cur.comm) {
      db.prepare(
        `UPDATE comm_stakeholder SET info_need = @info_need, channel = @channel, rhythm = @rhythm,
           responsible_id = @responsible_id, updated_at = datetime('now')
         WHERE project_id = @project_id AND stakeholder_id = @stakeholder_id`,
      ).run({ ...data, project_id: projectId, stakeholder_id: stakeholderId });
    } else {
      db.prepare(
        `INSERT INTO comm_stakeholder (project_id, stakeholder_id, info_need, channel, rhythm, responsible_id)
         VALUES (@project_id, @stakeholder_id, @info_need, @channel, @rhythm, @responsible_id)`,
      ).run({ ...data, project_id: projectId, stakeholder_id: stakeholderId });
    }
    const show = (row) => ({
      ...row,
      responsible_id: personName(db, row.responsible_id),
    });
    logChanges(db, {
      projectId,
      type: 'stakeholder',
      entityId: stakeholderId,
      before: show(before),
      after: show(data),
      labels: SH_LABELS,
    });
  })();
  return true;
}

// Anzahl Stakeholder mit Lücken (für die Tab-Beschriftung)
function stakeholderGapCount(db, projectId) {
  return listStakeholders(db, projectId, { onlyGaps: true }).length;
}

module.exports = {
  RECOMMENDED,
  recommendedFields,
  RHYTHMS,
  RHYTHM_VALUES,
  rhythmOptions,
  eventSchema,
  events,
  listEvents,
  getEvent,
  reportSchema,
  reports,
  REPORT_SORT_KEYS,
  intervalOf,
  listReports,
  dueReports,
  getReport,
  markSent,
  checkSender,
  stakeholderCommSchema,
  listStakeholders,
  getStakeholderComm,
  saveStakeholderComm,
  stakeholderGapCount,
};
