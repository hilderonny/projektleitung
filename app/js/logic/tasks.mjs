// Aufgaben (T-001): ein Verantwortlicher, ein Datum, ein Ergebnis
import { text, required, isoDate, optionalId, choice } from '../lib/validate.mjs';
import { sortRows, byDate, byText, matchesText } from '../lib/list.mjs';
import { addDays } from '../lib/format.mjs';
import { createRegister } from './register.mjs';
import { personMap } from './stakeholders.mjs';
import { isOverdue, DONE_STATES } from './status.mjs';

export const STATUSES = [
  'offen',
  'in Arbeit',
  'blockiert',
  'in Abnahme',
  'erledigt',
  'abgebrochen',
];
const OPEN_STATES = STATUSES.filter((s) => !DONE_STATES.includes(s));
export const VIEWS = ['heute', '14tage', 'blockiert', 'verantwortlich'];

export const LABELS = {
  title: 'Aufgabe',
  outcome: 'Erwartetes Ergebnis',
  responsible_id: 'Verantwortlich',
  due_date: 'Fällig am',
  status: 'Status',
  notes: 'Notizen',
};
export const FIELDS = Object.keys(LABELS);

export const schema = {
  title: required('Die Aufgabe', 300),
  outcome: text(1000),
  responsible_id: optionalId,
  due_date: isoDate,
  status: choice(STATUSES, 'offen'),
  notes: text(2000),
};

export const register = createRegister({
  table: 'tasks',
  type: 'task',
  label: 'Aufgabe',
  prefix: 'T',
  fields: FIELDS,
  statuses: STATUSES,
});

export const RECOMMENDED = {
  responsible_id: 'Kein Verantwortlicher festgelegt.',
  due_date: 'Kein Fälligkeitsdatum.',
  outcome: 'Kein erwartetes Ergebnis beschrieben.',
};

const isEmpty = (v) => v == null || String(v).trim() === '';

export function hintsFor(t) {
  const out = Object.entries(RECOMMENDED)
    .filter(([k]) => isEmpty(t[k]))
    .map(([, msg]) => msg);
  if (t.status === 'blockiert' && isEmpty(t.notes))
    out.push('Blockiert, aber nicht notiert, woran es hängt.');
  return out;
}

export function enrich(t, people, today) {
  const open = OPEN_STATES.includes(t.status);
  return {
    ...t,
    responsible: people.get(t.responsible_id) || '',
    overdue: isOverdue(t.due_date, t.status, today),
    open,
    hints: open ? hintsFor(t) : [],
  };
}

export function inView(t, view, today) {
  if (!view) return true;
  if (view === 'blockiert') return t.status === 'blockiert';
  if (!t.open) return false;
  if (view === 'heute') return Boolean(t.due_date) && t.due_date <= today;
  if (view === '14tage')
    return Boolean(t.due_date) && t.due_date > today && t.due_date <= addDays(today, 14);
  return true;
}

const STATUS_RANK = Object.fromEntries(STATUSES.map((s, i) => [s, i]));
const CMPS = {
  due: byDate('due_date'),
  code: () => 0,
  title: byText('title'),
  responsible: (a, b) => (a.responsible || '￿').localeCompare(b.responsible || '￿', 'de'),
  status: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status],
};

export function listItems(
  store,
  today,
  {
    q = '',
    status = '',
    view = '',
    responsible = '',
    archived = false,
    sort = 'due',
    dir = 'asc',
  } = {},
) {
  const people = personMap(store);
  const rows = register
    .all(store, { archived })
    .map((t) => enrich(t, people, today))
    .filter(
      (t) =>
        (!status || t.status === status) &&
        (!responsible || String(t.responsible_id) === String(responsible)) &&
        inView(t, view, today) &&
        matchesText(t, q, ['code', 'title', 'outcome', 'responsible']),
    );
  sortRows(rows, sort || 'due', dir, CMPS, 'due');
  if (!sort || sort === 'due') rows.sort((a, b) => Number(!a.open) - Number(!b.open));
  return rows;
}

export function viewCounts(store, today) {
  const all = listItems(store, today);
  const count = (v) => all.filter((t) => inView(t, v, today)).length;
  return {
    alle: all.length,
    heute: count('heute'),
    '14tage': count('14tage'),
    blockiert: count('blockiert'),
    verantwortlich: count('verantwortlich'),
  };
}

export function groupByResponsible(rows) {
  const groups = new Map();
  for (const r of rows) {
    const key = r.responsible || 'Ohne Verantwortlichen';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return [...groups.entries()]
    .sort(([a], [b]) =>
      a === 'Ohne Verantwortlichen'
        ? 1
        : b === 'Ohne Verantwortlichen'
          ? -1
          : a.localeCompare(b, 'de'),
    )
    .map(([name, items]) => ({ name, items }));
}

export function get(store, id, today) {
  const t = register.get(store, id);
  return t ? enrich(t, personMap(store), today) : null;
}
