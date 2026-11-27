const { z, text, required, isoDate, optionalId, choice } = require('../lib/validate');
const { sortRows, byDate, byText, matchesText } = require('../lib/list');
const { addDays } = require('../lib/format');
const { createRegister, personName, personMap } = require('./register');
const { isOverdue, DONE_STATES } = require('./status');

const STATUSES = ['offen', 'in Arbeit', 'blockiert', 'in Abnahme', 'erledigt', 'abgebrochen'];
const OPEN_STATES = STATUSES.filter((s) => !DONE_STATES.includes(s));
// Sichten laut Handbuch/Auftrag
const VIEWS = ['heute', '14tage', 'blockiert', 'verantwortlich'];

const LABELS = {
  title: 'Aufgabe',
  outcome: 'Erwartetes Ergebnis',
  responsible_id: 'Verantwortlich',
  due_date: 'Fällig am',
  status: 'Status',
  notes: 'Notizen',
};

const taskSchema = z.object({
  title: required('Die Aufgabe', 300),
  outcome: text(1000),
  responsible_id: optionalId,
  due_date: isoDate,
  status: choice(STATUSES, 'offen'),
  notes: text(2000),
});

const register = createRegister({
  table: 'tasks',
  type: 'task',
  label: 'Aufgabe',
  prefix: 'T',
  fields: Object.keys(LABELS),
  labels: LABELS,
  display: { responsible_id: personName },
});

// Empfohlene Angaben (Hinweise statt Hürden): ein Verantwortlicher, ein Datum, ein Ergebnis.
// Dieselbe Liste markiert die Felder im Formular als „empfohlen“.
const RECOMMENDED = {
  responsible_id: 'Kein Verantwortlicher festgelegt.',
  due_date: 'Kein Fälligkeitsdatum.',
  outcome: 'Kein erwartetes Ergebnis beschrieben.',
};
const recommendedFields = Object.fromEntries(Object.keys(RECOMMENDED).map((k) => [k, true]));

const isEmpty = (v) => v == null || String(v).trim() === '';

function hintsFor(t) {
  const out = Object.entries(RECOMMENDED)
    .filter(([k]) => isEmpty(t[k]))
    .map(([, msg]) => msg);
  if (t.status === 'blockiert' && isEmpty(t.notes))
    out.push('Blockiert, aber nicht notiert, woran es hängt.');
  return out;
}

function enrich(t, people, today) {
  const open = OPEN_STATES.includes(t.status);
  return {
    ...t,
    responsible: people.get(t.responsible_id) || '',
    overdue: isOverdue(t.due_date, t.status, today),
    open,
    hints: open ? hintsFor(t) : [],
  };
}

// Sicht-Filter ("Heute und überfällig", "Nächste 14 Tage", "Blockiert", "Nach Verantwortlichem")
function inView(t, view, today) {
  if (!view) return true;
  if (view === 'blockiert') return t.status === 'blockiert';
  if (!t.open) return false;
  if (view === 'heute') return Boolean(t.due_date) && t.due_date <= today;
  if (view === '14tage')
    return Boolean(t.due_date) && t.due_date > today && t.due_date <= addDays(today, 14);
  return true; // verantwortlich: alle offenen, Gruppierung macht die Route
}

const STATUS_RANK = Object.fromEntries(STATUSES.map((s, i) => [s, i]));
const CMPS = {
  due: byDate('due_date'),
  code: () => 0,
  title: byText('title'),
  responsible: (a, b) => (a.responsible || '￿').localeCompare(b.responsible || '￿', 'de'),
  status: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status],
};
const SORT_KEYS = Object.keys(CMPS);

function listItems(
  db,
  projectId,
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
  const people = personMap(db, projectId);
  const rows = register
    .all(db, projectId, { archived })
    .map((t) => enrich(t, people, today))
    .filter(
      (t) =>
        (!status || t.status === status) &&
        (!responsible || String(t.responsible_id) === String(responsible)) &&
        inView(t, view, today) &&
        matchesText(t, q, ['code', 'title', 'outcome', 'responsible']),
    );
  // Fertige Aufgaben ans Ende, wenn nicht ausdrücklich nach Status sortiert wird
  sortRows(rows, sort, dir, CMPS, 'due');
  if (sort === 'due') rows.sort((a, b) => Number(!a.open) - Number(!b.open));
  return rows;
}

// Anzahl je Sicht für die Tabs
function viewCounts(db, projectId, today) {
  const all = listItems(db, projectId, today);
  const count = (v) => all.filter((t) => inView(t, v, today)).length;
  return {
    alle: all.length,
    heute: count('heute'),
    '14tage': count('14tage'),
    blockiert: count('blockiert'),
    verantwortlich: count('verantwortlich'),
  };
}

// Gruppierung nach Verantwortlichem (nur für die Sicht "Nach Verantwortlichem")
function groupByResponsible(rows) {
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

function setStatus(db, projectId, id, status) {
  if (!STATUSES.includes(status)) return false;
  return register.patch(db, projectId, id, { status });
}

module.exports = {
  STATUSES,
  VIEWS,
  SORT_KEYS,
  RECOMMENDED,
  recommendedFields,
  taskSchema,
  register,
  hintsFor,
  inView,
  listItems,
  viewCounts,
  groupByResponsible,
  setStatus,
  get: register.get,
  create: register.create,
  update: (db, pid, id, data) => register.patch(db, pid, id, data),
  setArchived: register.setArchived,
};
