// Besprechungen (BP-001): Protokolle mit Teilnehmern; Übernahme in Aufgaben, Entscheidungen und
// RAID über createFromProtocol (eine Aktion, alles oder nichts); Druckansicht als Einladung/Protokoll.
import {
  text,
  required,
  isoDate,
  requiredDate,
  optionalId,
  choice,
  parseForm,
} from '../lib/validate.mjs';
import { sortRows, byDate, byText, matchesText, groupBy } from '../lib/list.mjs';
import { createRegister } from './register.mjs';
import { personMap, stakeholderLabel } from './stakeholders.mjs';
import { protocolState, OBJECTION_WORKDAYS } from './status.mjs';
import { REGISTRY, addLink } from './references.mjs';
import * as tasks from './tasks.mjs';
import * as decisions from './decisions.mjs';
import * as raid from './raid.mjs';

export const STATUSES = ['Entwurf', 'versendet', 'genehmigt'];

export const LABELS = {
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
export const FIELDS = Object.keys(LABELS);

const time = (raw) => {
  const s = String(raw ?? '').trim();
  if (!s) return { value: null };
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
    ? { value: s }
    : { error: 'Bitte eine Uhrzeit im Format hh:mm eingeben.' };
};

export const schema = {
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
};

export const register = createRegister({
  table: 'meetings',
  type: 'meeting',
  label: 'Besprechung',
  prefix: 'BP',
  fields: FIELDS,
  statuses: STATUSES,
});

export function getAttendees(store, meetingId) {
  return store
    .where('meeting_attendees', (a) => a.meeting_id === meetingId)
    .map((a) => {
      const s = store.get('stakeholders', a.stakeholder_id) || {};
      const name = s.name || s.function_area || s.role || '';
      return { ...a, code: s.code, label: `${s.code} ${name}`.trim(), printName: name || s.code };
    })
    .sort((a, b) => a.stakeholder_id - b.stakeholder_id);
}

// Teilnehmer setzen (innerhalb einer Aktion); entschuldigt hat Vorrang
function setAttendees(store, meetingId, present, excused) {
  const valid = new Set(store.all('stakeholders').map((s) => s.id));
  const want = new Map();
  for (const id of present) if (valid.has(id)) want.set(id, 0);
  for (const id of excused) if (valid.has(id)) want.set(id, 1);
  for (const a of store.where('meeting_attendees', (x) => x.meeting_id === meetingId)) {
    if (!want.has(a.stakeholder_id)) store.remove('meeting_attendees', a.id);
    else {
      if (a.excused !== want.get(a.stakeholder_id))
        store.update('meeting_attendees', a.id, { excused: want.get(a.stakeholder_id) });
      want.delete(a.stakeholder_id);
    }
  }
  for (const [sid, ex] of want)
    store.insert('meeting_attendees', { meeting_id: meetingId, stakeholder_id: sid, excused: ex });
}

function withSentOn(data, before, today) {
  if (data.status === 'Entwurf') return { ...data, sent_on: data.sent_on ?? null };
  if (data.sent_on) return data;
  return { ...data, sent_on: before?.sent_on || today };
}

export function create(store, data, { attendee = [], excused = [] } = {}, today) {
  return store.action('Besprechung anlegen', () => {
    const row = register.insert(store, withSentOn(data, null, today));
    setAttendees(store, row.id, attendee, excused);
    return row.id;
  });
}

export function update(store, id, data, { attendee = [], excused = [] } = {}, today) {
  const before = register.get(store, id);
  if (!before) return false;
  store.action('Besprechung bearbeiten', () => {
    store.update(
      'meetings',
      id,
      Object.fromEntries(FIELDS.map((f) => [f, withSentOn(data, before, today)[f] ?? null])),
    );
    setAttendees(store, id, attendee, excused);
  });
  return true;
}

export function setStatus(store, id, status, today) {
  if (!STATUSES.includes(status)) return false;
  const before = register.get(store, id);
  if (!before) return false;
  register.patch(
    store,
    id,
    withSentOn({ status, sent_on: before.sent_on }, before, today),
    'Besprechung: Status ändern',
  );
  return true;
}

export const RECOMMENDED = {
  leader: 'Keine Leitung angegeben.',
  distribution: 'Kein Verteiler: Wer bekommt das Protokoll?',
  results: 'Noch keine Ergebnisse festgehalten.',
};

const isEmpty = (v) => v == null || String(v).trim() === '';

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

function context(store) {
  const counts = new Map();
  for (const a of store.all('meeting_attendees'))
    counts.set(a.meeting_id, (counts.get(a.meeting_id) || 0) + 1);
  const produced = new Map();
  for (const l of store.where(
    'links',
    (x) => x.to_type === 'meeting' && ['task', 'decision', 'raid_item'].includes(x.from_type),
  ))
    produced.set(l.to_id, (produced.get(l.to_id) || 0) + 1);
  return { events: new Map(store.all('comm_events').map((e) => [e.id, e])), counts, produced };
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

const CMPS = {
  date: byDate('meeting_date'),
  code: () => 0,
  title: byText('title'),
  status: (a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status),
};

export function listItems(
  store,
  today,
  { q = '', status = '', event = '', view = '', archived = false, sort, dir } = {},
) {
  const ctx = context(store);
  const rows = register
    .all(store, { archived })
    .map((m) => enrich(m, ctx, today))
    .filter(
      (m) =>
        (!status || m.status === status) &&
        (!event || String(m.event_id) === String(event)) &&
        (view !== 'zu-versenden' || ['faellig', 'ueberfaellig'].includes(m.protocol.state)) &&
        matchesText(m, q, ['code', 'title', 'results', 'agenda', 'leader']),
    );
  return sortRows(rows, sort || 'date', dir || (sort ? 'asc' : 'desc'), CMPS, 'date');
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

export function groupByMonth(rows) {
  return groupBy(
    rows,
    (m) => (m.meeting_date || '').slice(0, 7),
    (k) => (k ? `${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}` : 'Ohne Datum'),
  );
}

export function viewCounts(store, today) {
  const all = listItems(store, today);
  return {
    alle: all.length,
    'zu-versenden': all.filter((m) => ['faellig', 'ueberfaellig'].includes(m.protocol.state))
      .length,
  };
}

export function getDetail(store, id, today) {
  const raw = register.get(store, id);
  if (!raw) return null;
  return { ...enrich(raw, context(store), today), attendees: getAttendees(store, raw.id) };
}

export function eventOptions(store) {
  return store
    .active('comm_events')
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((e) => ({ value: String(e.id), label: `${e.code} ${e.title}` }));
}

export function checkEvent(store, eventId) {
  if (!eventId) return null;
  return store.get('comm_events', eventId) ? null : 'Diesen Regeltermin gibt es nicht.';
}

export const PRODUCED = [
  { type: 'task', table: 'tasks', key: 'tasks', label: 'Aufgaben' },
  { type: 'decision', table: 'decisions', key: 'decisions', label: 'Entscheidungen' },
  { type: 'raid_item', table: 'raid_items', key: 'raid', label: 'RAID-Einträge' },
];

export function producedObjects(store, meetingId) {
  const out = {};
  let total = 0;
  for (const p of PRODUCED) {
    const rows = store
      .where(
        'links',
        (l) => l.to_type === 'meeting' && l.to_id === meetingId && l.from_type === p.type,
      )
      .map((l) => store.get(p.table, l.from_id))
      .filter(Boolean)
      .sort((a, b) => a.id - b.id);
    out[p.key] = rows.map((r) => ({
      ...r,
      url: REGISTRY[p.type].url(r.id),
      archived: Boolean(r.archived_at),
    }));
    total += rows.length;
  }
  return { ...out, total };
}

export function printModel(store, meeting, today) {
  const people = personMap(store);
  const name = (id) => people.get(id) || '';
  const produced = producedObjects(store, meeting.id);
  const invitation =
    isEmpty(meeting.results) && (!meeting.meeting_date || meeting.meeting_date >= today);
  const join = (labels, extra) => [...labels, ...(isEmpty(extra) ? [] : [extra])].join(', ');
  const attendees = meeting.attendees || [];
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
    present: join(
      attendees.filter((a) => !a.excused).map((a) => a.printName),
      meeting.participants_text,
    ),
    excused: join(
      attendees.filter((a) => a.excused).map((a) => a.printName),
      meeting.excused_text,
    ),
  };
}

// --- Übernahme aus dem Protokoll ---
export const RAID_TYPES = ['risk', 'assumption', 'issue', 'dependency'];
const filled = (row) => Boolean(String(row.title || '').trim());

// input: { tasks: [{title, outcome, responsible_id, due_date}], decisions: [{title, decider_id, decision}],
//          raid: [{type, title, responsible_id, due_date}] }
export function parseProtocolRows(store, meeting, input) {
  const people = new Set(store.active('stakeholders').map((s) => s.id));
  const errors = [];
  const rows = { tasks: [], decisions: [], raid: [] };
  const check = (kind, index, schema, raw, personField, extra) => {
    const { data, errors: e } = parseForm(schema, raw);
    const more = data && extra ? extra(data) : null;
    if (e || more) {
      errors.push({ kind, row: index + 1, message: Object.values(e || more)[0] });
      return null;
    }
    if (data[personField] && !people.has(data[personField])) {
      errors.push({ kind, row: index + 1, message: 'Diese Person gibt es nicht.' });
      return null;
    }
    return data;
  };
  const source = `${meeting.code} ${meeting.title}`;
  (input.tasks || []).forEach((r, i) => {
    if (!filled(r)) return;
    const d = check('Aufgabe', i, tasks.schema, { ...r, status: 'offen' }, 'responsible_id');
    if (d) rows.tasks.push(d);
  });
  (input.decisions || []).forEach((r, i) => {
    if (!filled(r)) return;
    const decided = String(r.decision || '').trim() !== '';
    const d = check(
      'Entscheidung',
      i,
      decisions.schema,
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
  (input.raid || []).forEach((r, i) => {
    if (!filled(r)) return;
    if (!RAID_TYPES.includes(r.type)) {
      errors.push({ kind: 'RAID', row: i + 1, message: 'Bitte einen Typ wählen.' });
      return;
    }
    const d = check('RAID', i, raid.schema, r, 'responsible_id', (x) => raid.validate(x));
    if (d) rows.raid.push(d);
  });
  return { rows, errors };
}

export function createFromProtocol(store, meeting, input, today) {
  const { rows, errors } = parseProtocolRows(store, meeting, input);
  if (errors.length) return { ok: false, errors };
  const total = rows.tasks.length + rows.decisions.length + rows.raid.length;
  if (!total) return { ok: false, empty: true, errors: [] };
  const created = store.action(`Aus Protokoll ${meeting.code} übernehmen`, () => {
    const out = { tasks: [], decisions: [], raid: [] };
    const attach = (type, row, bucket) => {
      addLink(store, type, row.id, 'meeting', meeting.id);
      out[bucket].push({ id: row.id, code: row.code });
    };
    for (const d of rows.tasks) attach('task', tasks.register.insert(store, d), 'tasks');
    for (const d of rows.decisions)
      attach('decision', decisions.insert(store, d, today), 'decisions');
    for (const d of rows.raid) attach('raid_item', raid.insert(store, d, today), 'raid');
    return out;
  });
  return { ok: true, created };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function createdSummary(created) {
  const parts = [];
  if (created.tasks.length) parts.push(plural(created.tasks.length, 'Aufgabe', 'Aufgaben'));
  if (created.decisions.length)
    parts.push(plural(created.decisions.length, 'Entscheidung', 'Entscheidungen'));
  if (created.raid.length) parts.push(plural(created.raid.length, 'RAID-Eintrag', 'RAID-Einträge'));
  return `${parts.join(', ')} angelegt und mit dem Protokoll verknüpft.`;
}

// Vorbelegung aus einem Regeltermin
export function defaultsFromEvent(store, eventId, today, userName) {
  const e = eventId ? store.get('comm_events', eventId) : null;
  if (!e) return { meeting_date: today, recorder: userName || '' };
  return {
    event_id: String(e.id),
    title: e.title,
    meeting_date: today,
    leader: e.leader || '',
    recorder: e.recorder || userName || '',
    participants_text: e.participants || '',
    agenda: e.purpose || '',
  };
}

export { stakeholderLabel };
