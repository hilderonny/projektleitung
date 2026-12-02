// Lessons Learned (LL-001): Erkenntnisse und Meilenstein-Retros
import { text, required, requiredDate, optionalId, choice } from '../lib/validate.mjs';
import { sortRows, byDate, byText, matchesText, groupBy } from '../lib/list.mjs';
import { createRegister } from './register.mjs';

export const KINDS = ['lesson', 'retro'];
export const KIND_LABEL = { lesson: 'Erkenntnis', retro: 'Meilenstein-Retro' };
export const CATEGORIES = [
  'Planung',
  'Anforderungen',
  'Kommunikation',
  'Zusammenarbeit mit Zulieferern',
  'Technik',
  'Test und Abnahme',
  'Organisation',
  'Sonstiges',
];

export const LABELS = {
  kind: 'Art',
  lesson_date: 'Datum',
  milestone_id: 'Meilenstein',
  category: 'Kategorie',
  title: 'Titel',
  what_happened: 'Was ist passiert?',
  went_well: 'Was lief gut?',
  went_bad: 'Was lief schlecht?',
  cause: 'Ursache',
  learned: 'Was haben wir gelernt?',
  recommendation: 'Empfehlung für künftige Projekte',
  next_steps: 'Was probieren wir anders?',
  areas: 'Betroffene Bereiche',
};
export const FIELDS = Object.keys(LABELS);

export const schema = {
  kind: choice(KINDS, 'lesson'),
  lesson_date: requiredDate('Das Datum'),
  milestone_id: optionalId,
  category: text(100),
  title: required('Der Titel', 300),
  what_happened: text(3000),
  went_well: text(3000),
  went_bad: text(3000),
  cause: text(2000),
  learned: text(3000),
  recommendation: text(2000),
  next_steps: text(2000),
  areas: text(500),
};

export const register = createRegister({
  table: 'lessons',
  type: 'lesson',
  label: 'Lessons Learned',
  prefix: 'LL',
  fields: FIELDS,
});

export function checkMilestone(store, milestoneId) {
  if (!milestoneId) return null;
  return store.get('milestones', milestoneId) ? null : 'Diesen Meilenstein gibt es nicht.';
}

export const RECOMMENDED = {
  retro: {
    milestone_id: 'Keinem Meilenstein zugeordnet.',
    next_steps: 'Keine Maßnahmen vereinbart (2–3 reichen, als Aufgaben weiterverfolgen).',
  },
  lesson: {
    what_happened: 'Nicht beschrieben, was passiert ist.',
    recommendation: 'Keine Empfehlung für künftige Projekte formuliert.',
    category: 'Keine Kategorie gewählt.',
  },
};

const isEmpty = (v) => v == null || String(v).trim() === '';

export function hintsFor(l) {
  const out = Object.entries(RECOMMENDED[l.kind] || {})
    .filter(([k]) => isEmpty(l[k]))
    .map(([, msg]) => msg);
  if (l.kind === 'retro' && isEmpty(l.went_well) && isEmpty(l.went_bad))
    out.push('Weder „Was lief gut?“ noch „Was lief schlecht?“ ausgefüllt.');
  if (l.kind !== 'retro' && !isEmpty(l.went_bad) && isEmpty(l.cause))
    out.push('Zu „Was lief schlecht?“ fehlt die Ursache.');
  return out;
}

function taskCounts(store) {
  const m = new Map();
  for (const l of store.where('links', (x) => x.to_type === 'lesson' && x.from_type === 'task'))
    m.set(l.to_id, (m.get(l.to_id) || 0) + 1);
  return m;
}

function enrich(store, l, tasks) {
  return {
    ...l,
    kindLabel: KIND_LABEL[l.kind],
    milestone: l.milestone_id ? store.get('milestones', l.milestone_id) : null,
    measures: tasks.get(l.id) || 0,
    hints: hintsFor(l),
  };
}

const CMPS = {
  date: byDate('lesson_date'),
  code: () => 0,
  title: byText('title'),
  milestone: (a, b) =>
    String(a.milestone?.code ?? '￿').localeCompare(String(b.milestone?.code ?? '￿'), 'de', {
      numeric: true,
    }),
  category: byText('category'),
};

export function listItems(
  store,
  { q = '', kind = '', category = '', milestone = '', archived = false, sort, dir } = {},
) {
  const tasks = taskCounts(store);
  const rows = register
    .all(store, { archived })
    .map((l) => enrich(store, l, tasks))
    .filter(
      (l) =>
        (!kind || l.kind === kind) &&
        (!category || l.category === category) &&
        (!milestone || String(l.milestone_id) === String(milestone)) &&
        matchesText(l, q, [
          'code',
          'title',
          'what_happened',
          'went_well',
          'went_bad',
          'cause',
          'learned',
          'recommendation',
          'next_steps',
          'areas',
        ]),
    );
  return sortRows(rows, sort || 'date', dir || (sort ? 'asc' : 'desc'), CMPS, 'date');
}

export function groupByMilestone(rows) {
  return groupBy(
    rows,
    (l) => l.milestone_id ?? 0,
    (k, l) => (l.milestone ? `${l.milestone.code} ${l.milestone.title}` : 'Ohne Meilenstein'),
  );
}

export function getDetail(store, id) {
  const raw = register.get(store, id);
  return raw ? enrich(store, raw, taskCounts(store)) : null;
}

export function counts(store) {
  const all = register.all(store);
  return {
    alle: all.length,
    lesson: all.filter((l) => l.kind === 'lesson').length,
    retro: all.filter((l) => l.kind === 'retro').length,
  };
}

const byPlan = (a, b) =>
  (a.plan_date ? 0 : 1) - (b.plan_date ? 0 : 1) ||
  (a.plan_date || '').localeCompare(b.plan_date || '') ||
  a.id - b.id;

export function milestonesWithoutRetro(store) {
  const withRetro = new Set(
    store
      .where('lessons', (l) => l.kind === 'retro' && !l.archived_at && l.milestone_id)
      .map((l) => l.milestone_id),
  );
  return store
    .active('milestones')
    .filter((m) => m.status === 'abgenommen' && !withRetro.has(m.id))
    .sort(byPlan);
}

export function milestoneOptions(store) {
  return store
    .active('milestones')
    .sort(byPlan)
    .map((m) => ({ value: String(m.id), label: `${m.code} ${m.title}` }));
}
