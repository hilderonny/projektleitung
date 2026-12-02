// Kommunikationsplan: Regeltermine (RT-01), Berichte (BR-01), Kommunikation je Stakeholder
import { text, required, isoDate, integer, optionalId, choice } from '../lib/validate.mjs';
import { sortRows, byDate, byText, matchesText } from '../lib/list.mjs';
import { createRegister } from './register.mjs';
import { reportDue } from './status.mjs';
import { personMap, stakeholderLabel } from './stakeholders.mjs';

export const RHYTHMS = [
  { value: 'wöchentlich', days: 7 },
  { value: 'alle 2 Wochen', days: 14 },
  { value: 'alle 4 Wochen', days: 28 },
  { value: 'monatlich', days: 30 },
  { value: 'je Meilenstein', days: null },
  { value: 'bei Bedarf', days: null },
];
export const RHYTHM_VALUES = RHYTHMS.map((r) => r.value);
const RHYTHM_DAYS = Object.fromEntries(RHYTHMS.map((r) => [r.value, r.days]));
export const rhythmOptions = [
  { value: '', label: '– nicht festgelegt –' },
  ...RHYTHMS.map((r) => ({ value: r.value, label: r.value })),
];

export const EVENT_FIELDS = [
  'title',
  'rhythm',
  'duration_min',
  'participants',
  'purpose',
  'leader',
  'recorder',
  'storage',
];
export const eventSchema = {
  title: required('Der Termin', 200),
  rhythm: choice(['', ...RHYTHM_VALUES], ''),
  duration_min: integer(1, 1000),
  participants: text(500),
  purpose: text(1000),
  leader: text(200),
  recorder: text(200),
  storage: text(200),
};

export const events = createRegister({
  table: 'comm_events',
  type: 'comm_event',
  label: 'Regeltermin',
  prefix: 'RT',
  fields: EVENT_FIELDS,
});

const NO_RHYTHM = 'Kein Rhythmus festgelegt.';
const NO_RESPONSIBLE = 'Kein Verantwortlicher festgelegt.';
export const RECOMMENDED = {
  event: {
    rhythm: NO_RHYTHM,
    participants: 'Keine Teilnehmer genannt.',
    purpose: 'Kein Ziel / keine Agenda beschrieben.',
    leader: 'Keine Leitung festgelegt.',
    recorder: 'Kein Protokollführer festgelegt.',
  },
  report: { recipients: 'Keine Empfänger genannt.', sender_id: NO_RESPONSIBLE },
  stakeholder: {
    info_need: 'Kein Info-Bedarf beschrieben.',
    channel: 'Kein Kanal festgelegt.',
    rhythm: NO_RHYTHM,
    responsible_id: NO_RESPONSIBLE,
  },
};

const isEmpty = (v) => v == null || String(v).trim() === '';
const missing = (obj, rec) =>
  Object.entries(rec)
    .filter(([k]) => isEmpty(obj[k]))
    .map(([, msg]) => msg);

export const eventHints = (e) => missing(e, RECOMMENDED.event);

export function listEvents(store, { q = '', archived = false, sort, dir = 'asc' } = {}) {
  const last = new Map();
  for (const m of store.where('meetings', (x) => x.event_id && !x.archived_at)) {
    const e = last.get(m.event_id) || { last: null, n: 0 };
    e.n++;
    if (!e.last || m.meeting_date > e.last) e.last = m.meeting_date;
    last.set(m.event_id, e);
  }
  const rows = events
    .all(store, { archived })
    .map((e) => ({
      ...e,
      lastMeeting: last.get(e.id)?.last || null,
      meetingCount: last.get(e.id)?.n || 0,
      hints: eventHints(e),
    }))
    .filter((e) => matchesText(e, q, ['code', 'title', 'participants', 'purpose', 'leader']));
  return sortRows(
    rows,
    sort || 'code',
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

export function getEvent(store, id) {
  const raw = events.get(store, id);
  if (!raw) return null;
  return listEvents(store, { archived: Boolean(raw.archived_at) }).find((e) => e.id === raw.id);
}

export const REPORT_FIELDS = [
  'title',
  'recipients',
  'rhythm',
  'interval_days',
  'format',
  'sender_id',
  'template',
  'last_sent',
];
export const reportSchema = {
  title: required('Der Bericht', 200),
  recipients: text(500),
  rhythm: choice(['', ...RHYTHM_VALUES], ''),
  interval_days: integer(1, 365),
  format: text(200),
  sender_id: optionalId,
  template: text(300),
  last_sent: isoDate,
};

export const reports = createRegister({
  table: 'comm_reports',
  type: 'comm_report',
  label: 'Bericht',
  prefix: 'BR',
  fields: REPORT_FIELDS,
});

export const intervalOf = (r) => r.interval_days ?? RHYTHM_DAYS[r.rhythm] ?? null;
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

export function listReports(
  store,
  today,
  { q = '', view = '', archived = false, sort, dir = 'asc' } = {},
) {
  const people = personMap(store);
  const rows = reports
    .all(store, { archived })
    .map((r) => enrichReport(r, people, today))
    .filter(
      (r) =>
        (view !== 'faellig' || ['ueberfaellig', 'bald'].includes(r.due.state)) &&
        matchesText(r, q, ['code', 'title', 'recipients', 'sender']),
    );
  return sortRows(rows, sort || 'due', dir, REPORT_CMPS, 'due');
}

export const dueReports = (store, today) => listReports(store, today, { view: 'faellig' });

export function getReport(store, id, today) {
  const raw = reports.get(store, id);
  return raw ? enrichReport(raw, personMap(store), today) : null;
}

export const markSent = (store, id, today) =>
  reports.patch(store, id, { last_sent: today }, 'Bericht als versendet markieren');

export function checkSender(store, personId) {
  if (!personId) return null;
  return store.get('stakeholders', personId) ? null : 'Diese Person gibt es nicht.';
}

export const stakeholderCommSchema = {
  info_need: text(500),
  channel: text(200),
  rhythm: text(100),
  responsible_id: optionalId,
};

function stakeholderHints(row) {
  if (!row.comm) return ['Noch keine Kommunikation festgelegt.'];
  return missing(row.comm, RECOMMENDED.stakeholder);
}

export function listStakeholders(store, { q = '', onlyGaps = false } = {}) {
  const people = personMap(store);
  const comm = new Map(store.all('comm_stakeholder').map((c) => [c.stakeholder_id, c]));
  return store
    .active('stakeholders')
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

export function getStakeholderComm(store, stakeholderId) {
  const s = store.get('stakeholders', stakeholderId);
  if (!s) return null;
  const comm = store.all('comm_stakeholder').find((c) => c.stakeholder_id === s.id) || null;
  return { stakeholder: s, label: stakeholderLabel(s), comm };
}

export function saveStakeholderComm(store, stakeholderId, data) {
  const cur = getStakeholderComm(store, stakeholderId);
  if (!cur || checkSender(store, data.responsible_id)) return false;
  store.action('Kommunikation festlegen', () => {
    if (cur.comm) store.update('comm_stakeholder', cur.comm.id, data);
    else store.insert('comm_stakeholder', { ...data, stakeholder_id: cur.stakeholder.id });
  });
  return true;
}

export const stakeholderGapCount = (store) => listStakeholders(store, { onlyGaps: true }).length;
