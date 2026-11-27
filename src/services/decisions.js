const { z, text, required, isoDate, optionalId, choice } = require('../lib/validate');
const { sortRows, byDate, byText, matchesText } = require('../lib/list');
const { createRegister, personName, personMap } = require('./register');
const { decisionDue } = require('./status');

const STATUSES = ['vorgeschlagen', 'beschlossen', 'verworfen', 'überholt'];
// Tabs der Liste: Ansicht -> erlaubte Status
const VIEWS = {
  offen: ['vorgeschlagen'],
  getroffen: ['beschlossen'],
  ersetzt: ['verworfen', 'überholt'],
  alle: STATUSES,
};

const LABELS = {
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

const decisionSchema = z
  .object({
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
  })
  .transform((d) => (d.status === 'überholt' ? d : { ...d, superseded_by_id: null }));

const register = createRegister({
  table: 'decisions',
  type: 'decision',
  label: 'Entscheidung',
  prefix: 'E',
  fields: Object.keys(LABELS),
  labels: LABELS,
  display: {
    responsible_id: personName,
    decider_id: personName,
    superseded_by_id: (db, id) =>
      id ? db.prepare('SELECT code FROM decisions WHERE id = ?').get(id)?.code || '' : '',
  },
});

// Empfohlene Angaben je Status (Hinweise statt Hürden). Dieselbe Liste markiert im Formular die
// Felder, die für den aktuellen Status wichtig sind.
const RECOMMENDED = {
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
const recommendedFields = Object.fromEntries(
  STATUSES.map((s) => [s, Object.fromEntries(Object.keys(RECOMMENDED[s]).map((k) => [k, true]))]),
);

const isEmpty = (v) => v == null || String(v).trim() === '';

function hintsFor(d) {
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
const SORT_KEYS = Object.keys(CMPS);

function listItems(
  db,
  projectId,
  today,
  { view = 'offen', q = '', faellig = false, archived = false, sort = 'due', dir = 'asc' } = {},
) {
  const people = personMap(db, projectId);
  const all = register.all(db, projectId, { archived });
  const codes = new Map(
    db
      .prepare('SELECT id, code FROM decisions WHERE project_id = ?')
      .all(projectId)
      .map((r) => [r.id, { id: r.id, code: r.code }]),
  );
  const allowed = archived ? STATUSES : VIEWS[view] || VIEWS.offen;
  const rows = all
    .filter((d) => allowed.includes(d.status))
    .map((d) => enrich(d, people, codes, today))
    .filter(
      (d) =>
        (!faellig || ['ueberfaellig', 'bald'].includes(d.due.state)) &&
        matchesText(d, q, ['code', 'title', 'decision', 'decider', 'context']),
    );
  return sortRows(rows, sort, dir, CMPS, 'due');
}

function viewCounts(db, projectId) {
  const rows = register.all(db, projectId);
  const out = {};
  for (const [k, statuses] of Object.entries(VIEWS))
    out[k] = rows.filter((d) => statuses.includes(d.status)).length;
  return out;
}

// Auswahl für "überholt durch": andere aktive Entscheidungen
function decisionOptions(db, projectId, excludeId = null) {
  return register
    .all(db, projectId)
    .filter((d) => d.id !== excludeId)
    .sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }))
    .map((d) => ({ value: d.id, label: `${d.code} ${d.title}` }));
}

// "überholt durch" muss eine andere Entscheidung dieses Projekts sein
function checkSuperseded(db, projectId, selfId, supersededId) {
  if (!supersededId) return null;
  if (supersededId === selfId) return 'Eine Entscheidung kann sich nicht selbst ersetzen.';
  if (!register.get(db, projectId, supersededId)) return 'Diese Entscheidung gibt es nicht.';
  return null;
}

// Entscheidungsdatum: bei beschlossen/verworfen automatisch heute, falls leer; bei überholt bleibt
// ein früheres Datum erhalten.
function withDecidedOn(data, before, today) {
  if (data.decided_on || data.status === 'vorgeschlagen') return data;
  if (before?.decided_on) return { ...data, decided_on: before.decided_on };
  if (['beschlossen', 'verworfen'].includes(data.status)) return { ...data, decided_on: today };
  return data;
}

function create(db, projectId, data, today) {
  return register.create(db, projectId, withDecidedOn(data, null, today));
}

function update(db, projectId, id, data, today) {
  const before = register.get(db, projectId, id);
  if (!before) return false;
  return register.patch(db, projectId, id, withDecidedOn(data, before, today));
}

function setStatus(db, projectId, id, status, today) {
  if (!STATUSES.includes(status)) return false;
  const before = register.get(db, projectId, id);
  if (!before) return false;
  return register.patch(
    db,
    projectId,
    id,
    withDecidedOn(
      { status, ...(status === 'überholt' ? {} : { superseded_by_id: null }) },
      before,
      today,
    ),
  );
}

module.exports = {
  STATUSES,
  VIEWS,
  SORT_KEYS,
  RECOMMENDED,
  recommendedFields,
  decisionSchema,
  register,
  hintsFor,
  listItems,
  viewCounts,
  decisionOptions,
  checkSuperseded,
  create,
  update,
  setStatus,
  get: register.get,
  setArchived: register.setArchived,
};
