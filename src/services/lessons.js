// Lessons Learned (LL-001 …) und Meilenstein-Retros (kind = retro).
const { z, text, required, requiredDate, optionalId, choice } = require('../lib/validate');
const { sortRows, byDate, byText, matchesText, groupBy } = require('../lib/list');
const { createRegister } = require('./register');
const ms = require('./milestones');

const KINDS = ['lesson', 'retro'];
const KIND_LABEL = { lesson: 'Erkenntnis', retro: 'Meilenstein-Retro' };
const CATEGORIES = [
  'Planung',
  'Anforderungen',
  'Kommunikation',
  'Zusammenarbeit mit Zulieferern',
  'Technik',
  'Test und Abnahme',
  'Organisation',
  'Sonstiges',
];

const LABELS = {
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

const lessonSchema = z.object({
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
});

const register = createRegister({
  table: 'lessons',
  type: 'lesson',
  label: 'Lessons Learned',
  prefix: 'LL',
  fields: Object.keys(LABELS),
  labels: LABELS,
  display: {
    milestone_id: (db, id) =>
      id ? db.prepare('SELECT code FROM milestones WHERE id = ?').get(id)?.code || '' : '',
  },
});

function checkMilestone(db, projectId, milestoneId) {
  if (!milestoneId) return null;
  return ms.getMilestone(db, projectId, milestoneId) ? null : 'Diesen Meilenstein gibt es nicht.';
}

// Empfohlene Formularfelder je Art (Hinweise statt Hürden). Dieselben Listen markieren im Formular
// die Felder für die Art, mit der es geöffnet wird. Bedingte Regeln bleiben eigene Hinweise.
const RECOMMENDED = {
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
const recommendedFields = Object.fromEntries(
  Object.entries(RECOMMENDED).map(([k, o]) => [
    k,
    Object.fromEntries(Object.keys(o).map((f) => [f, true])),
  ]),
);

const isEmpty = (v) => v == null || String(v).trim() === '';

function hintsFor(l) {
  const out = Object.entries(RECOMMENDED[l.kind] || {})
    .filter(([k]) => isEmpty(l[k]))
    .map(([, msg]) => msg);
  if (l.kind === 'retro' && isEmpty(l.went_well) && isEmpty(l.went_bad))
    out.push('Weder „Was lief gut?“ noch „Was lief schlecht?“ ausgefüllt.');
  if (l.kind !== 'retro' && !isEmpty(l.went_bad) && isEmpty(l.cause))
    out.push('Zu „Was lief schlecht?“ fehlt die Ursache.');
  return out;
}

function enrich(l, milestones, openTasks) {
  return {
    ...l,
    kindLabel: KIND_LABEL[l.kind],
    milestone: milestones.get(l.milestone_id) || null,
    measures: openTasks.get(l.id) || 0,
    hints: hintsFor(l),
  };
}

// Maßnahmen: Aufgaben, die mit der Erkenntnis verknüpft sind (Anlage über "Aufgabe dazu anlegen")
function taskCounts(db, projectId) {
  return new Map(
    db
      .prepare(
        `SELECT l.to_id AS id, COUNT(*) AS n FROM links l
         WHERE l.project_id = ? AND l.to_type = 'lesson' AND l.from_type = 'task' GROUP BY l.to_id`,
      )
      .all(projectId)
      .map((r) => [r.id, r.n]),
  );
}

function milestoneMap(db, projectId) {
  return new Map(
    db
      .prepare('SELECT id, code, title FROM milestones WHERE project_id = ?')
      .all(projectId)
      .map((m) => [m.id, m]),
  );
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
const SORT_KEYS = Object.keys(CMPS);

function listItems(
  db,
  projectId,
  {
    q = '',
    kind = '',
    category = '',
    milestone = '',
    archived = false,
    sort = 'date',
    dir = 'desc',
  } = {},
) {
  const ms_ = milestoneMap(db, projectId);
  const tasks = taskCounts(db, projectId);
  const rows = register
    .all(db, projectId, { archived })
    .map((l) => enrich(l, ms_, tasks))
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
  return sortRows(rows, sort, dir, CMPS, 'date');
}

function groupByMilestone(rows) {
  return groupBy(
    rows,
    (l) => l.milestone_id ?? 0,
    (k, l) => (l.milestone ? `${l.milestone.code} ${l.milestone.title}` : 'Ohne Meilenstein'),
  );
}

function getDetail(db, projectId, id) {
  const raw = register.get(db, projectId, id);
  if (!raw) return null;
  return enrich(raw, milestoneMap(db, projectId), taskCounts(db, projectId));
}

function counts(db, projectId) {
  const all = register.all(db, projectId);
  return {
    alle: all.length,
    lesson: all.filter((l) => l.kind === 'lesson').length,
    retro: all.filter((l) => l.kind === 'retro').length,
  };
}

// Abgenommene Meilensteine ohne Retro (Hinweis auf der Liste)
function milestonesWithoutRetro(db, projectId) {
  return db
    .prepare(
      `SELECT m.id, m.code, m.title FROM milestones m
       WHERE m.project_id = ? AND m.archived_at IS NULL AND m.status = 'abgenommen'
         AND NOT EXISTS (SELECT 1 FROM lessons l WHERE l.project_id = m.project_id
           AND l.milestone_id = m.id AND l.kind = 'retro' AND l.archived_at IS NULL)
       ORDER BY m.plan_date IS NULL, m.plan_date, m.id`,
    )
    .all(projectId);
}

function milestoneOptions(db, projectId) {
  return db
    .prepare(
      'SELECT id, code, title FROM milestones WHERE project_id = ? AND archived_at IS NULL ORDER BY plan_date IS NULL, plan_date, id',
    )
    .all(projectId)
    .map((m) => ({ value: m.id, label: `${m.code} ${m.title}` }));
}

module.exports = {
  KINDS,
  KIND_LABEL,
  CATEGORIES,
  RECOMMENDED,
  recommendedFields,
  SORT_KEYS,
  lessonSchema,
  register,
  checkMilestone,
  hintsFor,
  listItems,
  groupByMilestone,
  getDetail,
  counts,
  milestonesWithoutRetro,
  milestoneOptions,
  create: register.create,
  update: (db, pid, id, data) => register.patch(db, pid, id, data),
  get: register.get,
  setArchived: register.setArchived,
};
