// Besprechungsprotokolle (BP-001 …) und "Protokoll → Aufgaben, Entscheidungen, RAID in einem Schritt".
const { z, text, required, isoDate, requiredDate, optionalId, choice } = require('../lib/validate');
const { sortRows, byDate, byText, matchesText, groupBy } = require('../lib/list');
const { createRegister, personMap } = require('./register');
const { protocolState, OBJECTION_WORKDAYS } = require('./status');
const { logEvent } = require('./history');
const references = require('./references');
const tasks = require('./tasks');
const decisions = require('./decisions');
const raid = require('./raid');

const STATUSES = ['Entwurf', 'versendet', 'genehmigt'];
const VIEWS = ['zu-versenden'];

const LABELS = {
  title: 'Titel',
  event_id: 'Regeltermin',
  meeting_date: 'Datum',
  start_time: 'Beginn',
  end_time: 'Ende',
  location: 'Ort / Medium',
  leader: 'Leitung',
  recorder: 'Protokoll',
  participants_text: 'Weitere Teilnehmer',
  excused_text: 'Weitere Entschuldigte',
  distribution: 'Verteiler',
  next_date: 'Nächster Termin',
  agenda: 'Agenda',
  results: 'Ergebnisse und Diskussion',
  open_points: 'Offene Punkte',
  status: 'Status',
  sent_on: 'Versendet am',
};

const time = z
  .string()
  .trim()
  .default('')
  .refine((s) => s === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(s), {
    message: 'Bitte eine Uhrzeit im Format hh:mm eingeben.',
  });

// Mehrfachauswahl (Checkboxen): ein Wert, mehrere Werte oder nichts -> Liste von IDs
const idList = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => {
    const list = v === undefined ? [] : Array.isArray(v) ? v : [v];
    return [...new Set(list.filter((s) => /^\d+$/.test(s)).map(Number))];
  });

const meetingSchema = z.object({
  title: required('Der Titel', 300),
  event_id: optionalId,
  meeting_date: requiredDate(),
  start_time: time,
  end_time: time,
  location: text(200),
  leader: text(200),
  recorder: text(200),
  participants_text: text(1000),
  excused_text: text(500),
  distribution: text(500),
  next_date: isoDate,
  agenda: text(3000),
  results: text(10000),
  open_points: text(3000),
  status: choice(STATUSES, 'Entwurf'),
  sent_on: isoDate,
  attendee: idList,
  excused: idList,
});

const register = createRegister({
  table: 'meetings',
  type: 'meeting',
  label: 'Besprechung',
  prefix: 'BP',
  fields: Object.keys(LABELS),
  labels: LABELS,
  display: {
    event_id: (db, id) =>
      id ? db.prepare('SELECT code FROM comm_events WHERE id = ?').get(id)?.code || '' : '',
  },
});

// --- Teilnehmer aus den Stakeholdern ---
function getAttendees(db, meetingId) {
  return db
    .prepare(
      `SELECT a.stakeholder_id, a.excused, s.code, s.name, s.function_area, s.role
       FROM meeting_attendees a JOIN stakeholders s ON s.id = a.stakeholder_id
       WHERE a.meeting_id = ? ORDER BY s.id`,
    )
    .all(meetingId)
    .map((r) => {
      const name = r.name || r.function_area || r.role || '';
      // label mit Kennung für die Anwendung, printName ohne Kennung für Druck und Versand
      return { ...r, label: `${r.code} ${name}`.trim(), printName: name || r.code };
    });
}

function setAttendees(db, projectId, meetingId, present, excused) {
  const valid = new Set(
    db
      .prepare('SELECT id FROM stakeholders WHERE project_id = ?')
      .all(projectId)
      .map((r) => r.id),
  );
  const rows = new Map();
  for (const id of present) if (valid.has(id)) rows.set(id, 0);
  for (const id of excused) if (valid.has(id)) rows.set(id, 1); // entschuldigt hat Vorrang
  const before = getAttendees(db, meetingId);
  const fmt = (list) =>
    list
      .map((a) => `${a.label || a.code}${a.excused ? ' (entschuldigt)' : ''}`)
      .sort()
      .join(', ');
  db.transaction(() => {
    db.prepare('DELETE FROM meeting_attendees WHERE meeting_id = ?').run(meetingId);
    const ins = db.prepare(
      'INSERT INTO meeting_attendees (meeting_id, stakeholder_id, excused) VALUES (?, ?, ?)',
    );
    for (const [sid, ex] of rows) ins.run(meetingId, sid, ex);
  })();
  const after = getAttendees(db, meetingId);
  if (fmt(before) !== fmt(after))
    logEvent(db, {
      projectId,
      type: 'meeting',
      entityId: meetingId,
      field: 'Teilnehmer',
      oldValue: fmt(before),
      newValue: fmt(after),
    });
}

// "Versendet am" folgt dem Status: beim Versand heute, wenn leer
function withSentOn(data, before, today) {
  if (data.status === 'Entwurf') return { ...data, sent_on: data.sent_on ?? null };
  if (data.sent_on) return data;
  return { ...data, sent_on: before?.sent_on || today };
}

function create(db, projectId, data, today) {
  return db.transaction(() => {
    const { attendee = [], excused = [], ...rest } = data;
    const id = register.create(db, projectId, withSentOn(rest, null, today));
    setAttendees(db, projectId, id, attendee, excused);
    return id;
  })();
}

function update(db, projectId, id, data, today) {
  const before = register.get(db, projectId, id);
  if (!before) return false;
  db.transaction(() => {
    const { attendee = [], excused = [], ...rest } = data;
    register.patch(db, projectId, id, withSentOn(rest, before, today));
    setAttendees(db, projectId, id, attendee, excused);
  })();
  return true;
}

function setStatus(db, projectId, id, status, today) {
  if (!STATUSES.includes(status)) return false;
  const before = register.get(db, projectId, id);
  if (!before) return false;
  return register.patch(
    db,
    projectId,
    id,
    withSentOn({ status, sent_on: before.sent_on }, before, today),
  );
}

// --- Liste ---
// Empfohlene Formularfelder (Hinweise statt Hürden). Dieselbe Liste markiert die Felder im
// Formular. Die Teilnehmer kommen aus zwei Feldern (Stakeholder + Freitext): eigener Hinweis.
const RECOMMENDED = {
  leader: 'Keine Leitung angegeben.',
  distribution: 'Kein Verteiler: Wer bekommt das Protokoll?',
  results: 'Noch keine Ergebnisse festgehalten.',
};
const recommendedFields = Object.fromEntries(Object.keys(RECOMMENDED).map((k) => [k, true]));

const isEmpty = (v) => v == null || String(v).trim() === '';

// Ergebnisse gibt es erst ab dem Besprechungstag (ein Entwurf mit Agenda darf vorher entstehen).
function hintsFor(m, state, attendeeCount, today) {
  const out = [];
  if (state.text && ['faellig', 'ueberfaellig', 'einspruchsfrist'].includes(state.state))
    out.push(state.text);
  if (!attendeeCount && !m.participants_text) out.push('Keine Teilnehmer erfasst.');
  const upcoming = Boolean(today && m.meeting_date && m.meeting_date > today);
  for (const [k, msg] of Object.entries(RECOMMENDED)) {
    if (k === 'results' && upcoming) continue;
    if (isEmpty(m[k])) out.push(msg);
  }
  return out;
}

function enrich(m, ctx, today) {
  const state = protocolState(m, today);
  const attendeeCount = ctx.counts.get(m.id) || 0;
  return {
    ...m,
    protocol: state,
    event: ctx.events.get(m.event_id) || null,
    attendeeCount,
    produced: ctx.produced.get(m.id) || 0,
    hints: hintsFor(m, state, attendeeCount, today),
  };
}

function context(db, projectId) {
  const events = new Map(
    db
      .prepare('SELECT id, code, title FROM comm_events WHERE project_id = ?')
      .all(projectId)
      .map((e) => [e.id, e]),
  );
  const counts = new Map(
    db
      .prepare(
        `SELECT a.meeting_id AS id, COUNT(*) AS n FROM meeting_attendees a
         JOIN meetings m ON m.id = a.meeting_id WHERE m.project_id = ? GROUP BY a.meeting_id`,
      )
      .all(projectId)
      .map((r) => [r.id, r.n]),
  );
  const produced = new Map(
    db
      .prepare(
        `SELECT to_id AS id, COUNT(*) AS n FROM links
         WHERE project_id = ? AND to_type = 'meeting' AND from_type IN ('task', 'decision', 'raid_item')
         GROUP BY to_id`,
      )
      .all(projectId)
      .map((r) => [r.id, r.n]),
  );
  return { events, counts, produced };
}

const CMPS = {
  date: byDate('meeting_date'),
  code: () => 0,
  title: byText('title'),
  status: (a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status),
};
const SORT_KEYS = Object.keys(CMPS);

function listItems(
  db,
  projectId,
  today,
  {
    q = '',
    status = '',
    event = '',
    view = '',
    archived = false,
    sort = 'date',
    dir = 'desc',
  } = {},
) {
  const ctx = context(db, projectId);
  const rows = register
    .all(db, projectId, { archived })
    .map((m) => enrich(m, ctx, today))
    .filter(
      (m) =>
        (!status || m.status === status) &&
        (!event || String(m.event_id) === String(event)) &&
        (view !== 'zu-versenden' || ['faellig', 'ueberfaellig'].includes(m.protocol.state)) &&
        matchesText(m, q, ['code', 'title', 'results', 'agenda', 'leader']),
    );
  return sortRows(rows, sort, dir, CMPS, 'date');
}

const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

// Nach Monat gruppieren (Reihenfolge der Zeilen bleibt erhalten)
function groupByMonth(rows) {
  return groupBy(
    rows,
    (m) => (m.meeting_date || '').slice(0, 7),
    (k) => (k ? `${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}` : 'Ohne Datum'),
  );
}

function viewCounts(db, projectId, today) {
  const all = listItems(db, projectId, today);
  return {
    alle: all.length,
    'zu-versenden': all.filter((m) => ['faellig', 'ueberfaellig'].includes(m.protocol.state))
      .length,
  };
}

function getDetail(db, projectId, id, today) {
  const raw = register.get(db, projectId, id);
  if (!raw) return null;
  const m = enrich(raw, context(db, projectId), today);
  return { ...m, attendees: getAttendees(db, id) };
}

function eventOptions(db, projectId) {
  return db
    .prepare(
      'SELECT id, code, title FROM comm_events WHERE project_id = ? AND archived_at IS NULL ORDER BY code',
    )
    .all(projectId)
    .map((e) => ({ value: e.id, label: `${e.code} ${e.title}` }));
}

// Der Regeltermin muss zum Projekt gehören
function checkEvent(db, projectId, eventId) {
  if (!eventId) return null;
  const ok = db
    .prepare('SELECT 1 FROM comm_events WHERE id = ? AND project_id = ?')
    .get(eventId, projectId);
  return ok ? null : 'Diesen Regeltermin gibt es nicht.';
}

// --- Aus dem Protokoll entstandene Objekte ---
const PRODUCED = [
  { type: 'task', table: 'tasks', key: 'tasks', label: 'Aufgaben', date: 'due_date' },
  {
    type: 'decision',
    table: 'decisions',
    key: 'decisions',
    label: 'Entscheidungen',
    date: 'due_date',
  },
  { type: 'raid_item', table: 'raid_items', key: 'raid', label: 'RAID-Einträge', date: 'due_date' },
];

function producedObjects(db, projectId, meetingId) {
  const out = {};
  let total = 0;
  for (const p of PRODUCED) {
    const rows = db
      .prepare(
        `SELECT x.* FROM links l JOIN ${p.table} x ON x.id = l.from_id
         WHERE l.project_id = ? AND l.to_type = 'meeting' AND l.to_id = ? AND l.from_type = ?
         ORDER BY x.id`,
      )
      .all(projectId, meetingId, p.type);
    out[p.key] = rows.map((r) => ({
      ...r,
      url: references.REGISTRY[p.type].url(r.id),
      archived: Boolean(r.archived_at),
    }));
    total += rows.length;
  }
  return { ...out, total };
}

// Druckansicht: entstandene Objekte mit Namen statt IDs, nur aktive; dazu die Einwandfrist.
// Einladung = noch keine Ergebnisse und die Besprechung liegt nicht in der Vergangenheit.
function printModel(db, projectId, meeting, today) {
  const people = personMap(db, projectId);
  const name = (id) => people.get(id) || '';
  const produced = producedObjects(db, projectId, meeting.id);
  const invitation =
    isEmpty(meeting.results) && (!meeting.meeting_date || meeting.meeting_date >= today);
  // Teilnehmer als Text: angekreuzte Stakeholder plus Freitext
  const join = (labels, extra) => [...labels, ...(isEmpty(extra) ? [] : [extra])].join(', ');
  const attendees = meeting.attendees || [];
  const present = join(
    attendees.filter((a) => !a.excused).map((a) => a.printName),
    meeting.participants_text,
  );
  const excused = join(
    attendees.filter((a) => a.excused).map((a) => a.printName),
    meeting.excused_text,
  );
  const active = (list) => list.filter((r) => !r.archived);
  return {
    tasks: active(produced.tasks).map((t) => ({ ...t, responsible: name(t.responsible_id) })),
    decisions: active(produced.decisions).map((d) => ({ ...d, decider: name(d.decider_id) })),
    raid: active(produced.raid).map((r) => ({
      ...r,
      typeLabel: raid.TYPES[r.type]?.label || r.type,
      responsible: name(r.responsible_id),
    })),
    objectionWorkdays: OBJECTION_WORKDAYS,
    invitation,
    present,
    excused,
  };
}

// --- Protokoll → Aufgaben, Entscheidungen, RAID ---
const RAID_TYPES = ['risk', 'assumption', 'issue', 'dependency'];

// Mehrere Zeilen aus parallelen Formularfeldern: { a: ['1','2'], b: 'x' } -> [{a:'1',b:'x'}, …]
function zipRows(body, fields) {
  const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
  const cols = Object.fromEntries(fields.map(([key, name]) => [key, arr(body[name])]));
  const n = Math.max(0, ...Object.values(cols).map((c) => c.length));
  return Array.from({ length: n }, (_, i) =>
    Object.fromEntries(fields.map(([key]) => [key, String(cols[key][i] ?? '')])),
  );
}

// Eingabezeilen aus dem Formular (leere Zeilen bleiben für die Wiederanzeige erhalten)
function formRows(body) {
  return {
    tasks: zipRows(body, [
      ['title', 't_title'],
      ['outcome', 't_outcome'],
      ['responsible_id', 't_resp'],
      ['due_date', 't_due'],
    ]),
    decisions: zipRows(body, [
      ['title', 'd_title'],
      ['decider_id', 'd_decider'],
      ['decision', 'd_text'],
    ]),
    raid: zipRows(body, [
      ['type', 'r_type'],
      ['title', 'r_title'],
      ['responsible_id', 'r_resp'],
      ['due_date', 'r_due'],
    ]),
  };
}

const filled = (row) => Boolean(row.title.trim());

// Prüft alle ausgefüllten Zeilen mit den Schemas der Zielmodule; nichts wird geschrieben.
// -> { rows: {tasks, decisions, raid} (validierte Daten), errors: [{kind, row, message}] }
function parseProtocolRows(db, projectId, meeting, input) {
  const people = new Set(
    db
      .prepare('SELECT id FROM stakeholders WHERE project_id = ? AND archived_at IS NULL')
      .all(projectId)
      .map((r) => r.id),
  );
  const errors = [];
  const rows = { tasks: [], decisions: [], raid: [] };
  const check = (kind, index, schema, raw, personField) => {
    const res = schema.safeParse(raw);
    if (!res.success) {
      const msg = res.error.issues[0]?.message || 'Ungültige Eingabe.';
      errors.push({ kind, row: index + 1, message: msg });
      return null;
    }
    const pid = res.data[personField];
    if (pid && !people.has(pid)) {
      errors.push({ kind, row: index + 1, message: 'Diese Person gibt es nicht.' });
      return null;
    }
    return res.data;
  };
  const source = `${meeting.code} ${meeting.title}`;
  input.tasks.forEach((r, i) => {
    if (!filled(r)) return;
    const d = check('Aufgabe', i, tasks.taskSchema, { ...r, status: 'offen' }, 'responsible_id');
    if (d) rows.tasks.push(d);
  });
  input.decisions.forEach((r, i) => {
    if (!filled(r)) return;
    const decided = r.decision.trim() !== '';
    const d = check(
      'Entscheidung',
      i,
      decisions.decisionSchema,
      {
        title: r.title,
        decider_id: r.decider_id,
        decision: r.decision,
        status: decided ? 'beschlossen' : 'vorgeschlagen',
        decided_on: decided ? meeting.meeting_date : '',
        source,
      },
      'decider_id',
    );
    if (d) rows.decisions.push(d);
  });
  input.raid.forEach((r, i) => {
    if (!filled(r)) return;
    if (!RAID_TYPES.includes(r.type)) {
      errors.push({ kind: 'RAID', row: i + 1, message: 'Bitte einen Typ wählen.' });
      return;
    }
    const d = check('RAID', i, raid.raidSchema, r, 'responsible_id');
    if (d) rows.raid.push(d);
  });
  return { rows, errors };
}

// Legt alle Zeilen in EINER Transaktion an und verknüpft sie mit dem Protokoll (Rückverweis + Verlauf).
// Schlägt irgendetwas fehl, bleibt nichts zurück (alles oder nichts).
function applyProtocolRows(db, projectId, meeting, rows, today) {
  return db.transaction(() => {
    const created = { tasks: [], decisions: [], raid: [] };
    const attach = (type, id, bucket, label) => {
      const res = references.linkByCode(db, projectId, type, id, meeting.code);
      if (!res.ok) throw new Error(res.error);
      const code = references.describe(db, projectId, type, id).code;
      logEvent(db, {
        projectId,
        type: 'meeting',
        entityId: meeting.id,
        field: `${label} angelegt`,
        newValue: code,
      });
      created[bucket].push({ id, code });
    };
    for (const d of rows.tasks) attach('task', tasks.create(db, projectId, d), 'tasks', 'Aufgabe');
    for (const d of rows.decisions)
      attach('decision', decisions.create(db, projectId, d, today), 'decisions', 'Entscheidung');
    for (const d of rows.raid)
      attach('raid_item', raid.create(db, projectId, d, today), 'raid', 'RAID-Eintrag');
    return created;
  })();
}

function createFromProtocol(db, projectId, meeting, input, today) {
  const { rows, errors } = parseProtocolRows(db, projectId, meeting, input);
  if (errors.length) return { ok: false, errors };
  const total = rows.tasks.length + rows.decisions.length + rows.raid.length;
  if (!total) return { ok: false, empty: true, errors: [] };
  return { ok: true, created: applyProtocolRows(db, projectId, meeting, rows, today) };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// "2 Aufgaben, 1 Entscheidung, 3 RAID-Einträge angelegt."
function createdSummary(created) {
  const parts = [];
  if (created.tasks.length) parts.push(plural(created.tasks.length, 'Aufgabe', 'Aufgaben'));
  if (created.decisions.length)
    parts.push(plural(created.decisions.length, 'Entscheidung', 'Entscheidungen'));
  if (created.raid.length) parts.push(plural(created.raid.length, 'RAID-Eintrag', 'RAID-Einträge'));
  return `${parts.join(', ')} angelegt und mit dem Protokoll verknüpft.`;
}

module.exports = {
  STATUSES,
  VIEWS,
  SORT_KEYS,
  RECOMMENDED,
  recommendedFields,
  meetingSchema,
  register,
  getAttendees,
  setAttendees,
  create,
  update,
  setStatus,
  listItems,
  groupByMonth,
  viewCounts,
  getDetail,
  eventOptions,
  checkEvent,
  producedObjects,
  printModel,
  PRODUCED,
  formRows,
  parseProtocolRows,
  applyProtocolRows,
  createFromProtocol,
  createdSummary,
  plural,
  get: register.get,
  setArchived: register.setArchived,
};
