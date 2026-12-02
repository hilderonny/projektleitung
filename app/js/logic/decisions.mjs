// Entscheidungen (E-001): vorgeschlagen → beschlossen / verworfen / überholt
import { text, required, isoDate, optionalId, choice } from '../lib/validate.mjs';
import { sortRows, byDate, byText, matchesText } from '../lib/list.mjs';
import { createRegister } from './register.mjs';
import { personMap } from './stakeholders.mjs';
import { decisionDue } from './status.mjs';

export const STATUSES = ['vorgeschlagen', 'beschlossen', 'verworfen', 'überholt'];
export const VIEWS = {
  offen: ['vorgeschlagen'],
  getroffen: ['beschlossen'],
  ersetzt: ['verworfen', 'überholt'],
  alle: STATUSES,
};

export const LABELS = {
  title: 'Frage / Entscheidung',
  context: 'Ausgangslage',
  options: 'Optionen',
  recommendation: 'Empfehlung',
  decider_id: 'Entscheider',
  due_date: 'Entscheiden bis',
  consequence_if_late: 'Folge bei Verzug',
  status: 'Status',
  decided_on: 'Entschieden am',
  decision: 'Entscheidung',
  rationale: 'Begründung',
  rejected: 'Verworfene Alternativen',
  participants: 'Beteiligte',
  source: 'Quelle',
  impact: 'Auswirkungen',
  superseded_by_id: 'Überholt durch',
  supersede_reason: 'Grund (überholt)',
};
export const FIELDS = Object.keys(LABELS);

export const schema = {
  title: required('Die Frage', 500),
  context: text(3000),
  options: text(3000),
  recommendation: text(2000),
  decider_id: optionalId,
  due_date: isoDate,
  consequence_if_late: text(1000),
  status: choice(STATUSES, 'vorgeschlagen'),
  decided_on: isoDate,
  decision: text(3000),
  rationale: text(3000),
  rejected: text(2000),
  participants: text(500),
  source: text(500),
  impact: text(1000),
  superseded_by_id: optionalId,
  supersede_reason: text(1000),
};

export const register = createRegister({
  table: 'decisions',
  type: 'decision',
  label: 'Entscheidung',
  prefix: 'E',
  fields: FIELDS,
});

// Empfohlene Angaben je Status
export const RECOMMENDED = {
  vorgeschlagen: {
    options: 'Keine Optionen beschrieben.',
    recommendation: 'Keine Empfehlung formuliert.',
    decider_id: 'Kein Entscheider festgelegt.',
    due_date: 'Entscheidung ohne Frist.',
  },
  beschlossen: {
    decision: 'Der Beschluss selbst ist nicht festgehalten.',
    rationale: 'Keine Begründung festgehalten.',
  },
  verworfen: {},
  überholt: {
    superseded_by_id: 'Nicht angegeben, wodurch die Entscheidung überholt ist.',
  },
};

const isEmpty = (v) => v == null || String(v).trim() === '';

export function hintsFor(d) {
  return Object.entries(RECOMMENDED[d.status] || {})
    .filter(([k]) => isEmpty(d[k]))
    .map(([, msg]) => msg);
}

function enrich(d, people, codes, today) {
  return {
    ...d,
    decider: people.get(d.decider_id) || '',
    due: decisionDue(d, today),
    supersededBy: codes.get(d.superseded_by_id) || null,
    hints: hintsFor(d),
  };
}

const RANK = Object.fromEntries(STATUSES.map((s, i) => [s, i]));
const CMPS = {
  due: (a, b) => RANK[a.status] - RANK[b.status] || byDate('due_date')(a, b),
  title: byText('title'),
  decider: (a, b) => (a.decider || '￿').localeCompare(b.decider || '￿', 'de'),
  status: (a, b) => RANK[a.status] - RANK[b.status],
  decided: (a, b) => (b.decided_on || '').localeCompare(a.decided_on || ''),
  code: () => 0,
};

const codeMap = (store) =>
  new Map(store.all('decisions').map((r) => [r.id, { id: r.id, code: r.code }]));

export function listItems(
  store,
  today,
  { view = 'offen', q = '', faellig = false, archived = false, sort, dir = 'asc' } = {},
) {
  const people = personMap(store);
  const codes = codeMap(store);
  const allowed = archived ? STATUSES : VIEWS[view] || VIEWS.offen;
  const rows = register
    .all(store, { archived })
    .filter((d) => allowed.includes(d.status))
    .map((d) => enrich(d, people, codes, today))
    .filter(
      (d) =>
        (!faellig || ['ueberfaellig', 'bald'].includes(d.due.state)) &&
        matchesText(d, q, ['code', 'title', 'decision', 'decider', 'context']),
    );
  return sortRows(rows, sort || 'due', dir, CMPS, 'due');
}

export function getDetail(store, id, today) {
  const d = register.get(store, id);
  return d ? enrich(d, personMap(store), codeMap(store), today) : null;
}

export function viewCounts(store) {
  const rows = register.all(store);
  const out = {};
  for (const [k, statuses] of Object.entries(VIEWS))
    out[k] = rows.filter((d) => statuses.includes(d.status)).length;
  return out;
}

export function options(store, excludeId = null) {
  return register
    .all(store)
    .filter((d) => d.id !== excludeId)
    .sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }))
    .map((d) => ({ value: String(d.id), label: `${d.code} ${d.title}` }));
}

export function checkSuperseded(store, selfId, supersededId) {
  if (!supersededId) return null;
  if (supersededId === selfId) return 'Eine Entscheidung kann sich nicht selbst ersetzen.';
  if (!register.get(store, supersededId)) return 'Diese Entscheidung gibt es nicht.';
  return null;
}

function withDecidedOn(data, before, today) {
  if (data.decided_on || data.status === 'vorgeschlagen') return data;
  if (before?.decided_on) return { ...data, decided_on: before.decided_on };
  if (['beschlossen', 'verworfen'].includes(data.status)) return { ...data, decided_on: today };
  return data;
}

const clean = (d) => (d.status === 'überholt' ? d : { ...d, superseded_by_id: null });

export function insert(store, data, today) {
  return register.insert(store, withDecidedOn(clean(data), null, today));
}

export function create(store, data, today) {
  return store.action('Entscheidung anlegen', () => insert(store, data, today).id);
}

export function update(store, id, data, today) {
  const before = register.get(store, id);
  if (!before) return false;
  register.update(store, id, withDecidedOn(clean(data), before, today));
  return true;
}

export function setStatus(store, id, status, today) {
  if (!STATUSES.includes(status)) return false;
  const before = register.get(store, id);
  if (!before) return false;
  store.action('Entscheidung: Status ändern', () =>
    store.update(
      'decisions',
      id,
      withDecidedOn(
        { status, ...(status === 'überholt' ? {} : { superseded_by_id: null }) },
        before,
        today,
      ),
    ),
  );
  return true;
}
