// Änderungsliste (Change Requests) mit Bewertung, Entscheidung und Auswirkungs-Summen.
const {
  z,
  text,
  required,
  isoDate,
  number,
  integer,
  optionalId,
  choice,
} = require('../lib/validate');
const { sortRows, byDate, byText, matchesText } = require('../lib/list');
const { addDays } = require('../lib/format');
const { createRegister, personName, personMap } = require('./register');
const { pendingState, changeTolerance } = require('./status');

const STATUSES = ['beantragt', 'bewertet', 'genehmigt', 'abgelehnt', 'zurückgestellt', 'umgesetzt'];
const PRIORITIES = ['niedrig', 'mittel', 'hoch', 'kritisch'];
const OPEN = ['beantragt', 'bewertet'];
const APPROVED = ['genehmigt', 'umgesetzt']; // zählen in die Auswirkungs-Summen
const DECIDED = ['genehmigt', 'abgelehnt', 'zurückgestellt'];

const LABELS = {
  title: 'Titel',
  description: 'Beschreibung',
  reason: 'Begründung',
  requester: 'Antragsteller',
  request_date: 'Datum',
  priority: 'Priorität',
  wanted_by: 'Gewünscht bis',
  effort_pt: 'Zusatzaufwand (PT)',
  effort_external_pt: 'davon extern (PT)',
  cost_eur: 'Zusatzkosten (€)',
  shift_days: 'Terminfolge (Tage)',
  quality_impact: 'Auswirkung Qualität/Sicherheit/Betrieb',
  new_risks: 'Neue Risiken/Abhängigkeiten',
  risk_note: 'Risiko',
  heard: 'Gehörte Beteiligte',
  options_text: 'Optionen',
  decider_id: 'Entscheider',
  status: 'Status',
  decided_on: 'Entscheidung am',
  decision_reason: 'Begründung der Entscheidung',
  conditions: 'Auflagen',
  implemented_on: 'Umgesetzt am',
  notes: 'Notizen',
};

const BIG = 1e9;
const changeSchema = z
  .object({
    title: required('Der Titel', 300),
    description: text(4000),
    reason: text(3000),
    requester: text(200),
    request_date: isoDate,
    priority: choice(PRIORITIES, 'mittel'),
    wanted_by: isoDate,
    effort_pt: number(-BIG),
    effort_external_pt: number(0),
    cost_eur: number(-BIG),
    shift_days: integer(-3650, 3650),
    quality_impact: text(1000),
    new_risks: text(1000),
    risk_note: text(500),
    heard: text(500),
    options_text: text(3000),
    decider_id: optionalId,
    status: choice(STATUSES, 'beantragt'),
    decided_on: isoDate,
    decision_reason: text(2000),
    conditions: text(1000),
    implemented_on: isoDate,
    notes: text(2000),
  })
  .refine(
    (d) =>
      d.effort_external_pt === null || d.effort_pt === null || d.effort_external_pt <= d.effort_pt,
    {
      path: ['effort_external_pt'],
      message: 'Der externe Anteil kann nicht größer sein als der Gesamtaufwand.',
    },
  );

const register = createRegister({
  table: 'change_requests',
  type: 'change_request',
  label: 'Änderungsantrag',
  prefix: 'CR',
  fields: Object.keys(LABELS),
  labels: LABELS,
  display: { decider_id: personName },
});

// Betroffene Arbeitspakete (Verknüpfung CR -> Arbeitspaket) und CRs mit Entscheidungslog-Eintrag
function relations(db, projectId) {
  const affected = new Map();
  for (const r of db
    .prepare(
      `SELECT l.from_id AS cr, w.code, w.id FROM links l JOIN work_packages w ON w.id = l.to_id
       WHERE l.project_id = ? AND l.from_type = 'change_request' AND l.to_type = 'work_package'
       ORDER BY w.code`,
    )
    .all(projectId)) {
    if (!affected.has(r.cr)) affected.set(r.cr, []);
    affected.get(r.cr).push({ id: r.id, code: r.code });
  }
  const logged = new Set(
    db
      .prepare(
        `SELECT from_id AS cr FROM links WHERE project_id = ? AND from_type = 'change_request' AND to_type = 'decision'
         UNION SELECT to_id FROM links WHERE project_id = ? AND to_type = 'change_request' AND from_type = 'decision'`,
      )
      .all(projectId, projectId)
      .map((r) => r.cr),
  );
  return { affected, logged };
}

// Empfohlene Formularfelder je Status (Hinweise statt Hürden). Die Felder des Antrags gelten immer,
// Bewertung und Entscheidung kommen mit dem Status hinzu. Dieselben Listen markieren im Formular
// die Felder für den Status, mit dem es geöffnet wird.
const NO_DECIDER = 'Kein Entscheider festgelegt.';
const RECOMMENDED_BASE = {
  requester: 'Kein Antragsteller eingetragen.',
  description: 'Die gewünschte Änderung ist nicht beschrieben.',
  reason: 'Keine Begründung des Antrags.',
};
const RECOMMENDED_BY_STATUS = {
  beantragt: {},
  bewertet: { options_text: 'Keine Optionen beschrieben.', decider_id: NO_DECIDER },
  genehmigt: { decider_id: NO_DECIDER, decision_reason: 'Die Entscheidung ist nicht begründet.' },
  abgelehnt: { decider_id: NO_DECIDER, decision_reason: 'Die Entscheidung ist nicht begründet.' },
  zurückgestellt: {
    decider_id: NO_DECIDER,
    decision_reason: 'Die Entscheidung ist nicht begründet.',
  },
  umgesetzt: {},
};
const recommendedFor = (status) => ({
  ...RECOMMENDED_BASE,
  ...(RECOMMENDED_BY_STATUS[status] || {}),
});
const recommendedFields = Object.fromEntries(
  STATUSES.map((s) => [
    s,
    Object.fromEntries(Object.keys(recommendedFor(s)).map((k) => [k, true])),
  ]),
);

const isEmpty = (v) => v == null || String(v).trim() === '';

function hintsFor(cr, { pending, tolerance, affected, logged }) {
  const out = Object.entries(recommendedFor(cr.status))
    .filter(([k]) => isEmpty(cr[k]))
    .map(([, msg]) => msg);
  if (pending.pending) out.push(`Seit ${pending.days} Tagen unbewertet.`);
  if (tolerance.exceeds && ['beantragt', 'bewertet', 'genehmigt'].includes(cr.status))
    out.push(
      `Über der Toleranz: Auftraggeber/Lenkungskreis entscheidet. ${tolerance.reasons.join('; ')}.`,
    );
  if (cr.status !== 'beantragt' && !affected.length)
    out.push('Keine betroffenen Arbeitspakete verknüpft.');
  if (
    APPROVED.includes(cr.status) &&
    cr.effort_pt == null &&
    cr.cost_eur == null &&
    cr.shift_days == null
  )
    out.push('Genehmigt, aber ohne Aufwand-, Kosten- oder Terminangabe: Summen unvollständig.');
  if (DECIDED.includes(cr.status) && !logged) out.push('Noch nicht im Entscheidungslog vermerkt.');
  return out;
}

function enrich(cr, ctx) {
  const pending = pendingState(cr, ctx.today);
  const tolerance = changeTolerance(cr, ctx.project);
  const affected = ctx.rel.affected.get(cr.id) || [];
  const logged = ctx.rel.logged.has(cr.id);
  return {
    ...cr,
    decider: ctx.people.get(cr.decider_id) || '',
    open: OPEN.includes(cr.status),
    approved: APPROVED.includes(cr.status),
    pending,
    tolerance,
    affected,
    hints: hintsFor(cr, { pending, tolerance, affected, logged }),
  };
}

const PRIORITY_RANK = { kritisch: 0, hoch: 1, mittel: 2, niedrig: 3 };
const STATUS_RANK = Object.fromEntries(STATUSES.map((s, i) => [s, i]));
const CMPS = {
  status: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status],
  code: () => 0,
  title: byText('title'),
  date: (a, b) => byDate('request_date')(b, a),
  priority: (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority],
  cost: (a, b) => (Number(b.cost_eur) || 0) - (Number(a.cost_eur) || 0),
  decided: byDate('decided_on'),
};
const SORT_KEYS = Object.keys(CMPS);

function listItems(
  db,
  projectId,
  today,
  project,
  {
    q = '',
    status = '',
    priority = '',
    open = false,
    archived = false,
    sort = 'status',
    dir = 'asc',
  } = {},
) {
  const ctx = { today, project, people: personMap(db, projectId), rel: relations(db, projectId) };
  const rows = register
    .all(db, projectId, { archived })
    .map((cr) => enrich(cr, ctx))
    .filter(
      (cr) =>
        (!status || cr.status === status) &&
        (!priority || cr.priority === priority) &&
        (!open || cr.open) &&
        matchesText(cr, q, ['code', 'title', 'requester', 'description', 'decider']),
    );
  return sortRows(rows, sort, dir, CMPS, 'status');
}

function getDetail(db, projectId, id, today, project) {
  return (
    listItems(db, projectId, today, project, { archived: false }).find((r) => r.id === id) ||
    listItems(db, projectId, today, project, { archived: true }).find((r) => r.id === id) ||
    null
  );
}

// Auswirkung genehmigter Änderungen auf Budget, Personentage und Endtermin.
// Personentage: nur der interne Anteil (Aufwand minus extern) läuft gegen die internen Plan-PT.
function impactSummary(rows, project = {}) {
  const sum = (list, f) => list.reduce((acc, r) => acc + (Number(f(r)) || 0), 0);
  const approved = rows.filter((r) => APPROVED.includes(r.status));
  const pending = rows.filter((r) => r.status === 'bewertet');
  const internal = (r) => (Number(r.effort_pt) || 0) - (Number(r.effort_external_pt) || 0);
  const make = (orig, delta) => ({
    original: orig ?? null,
    delta,
    current: orig == null ? null : orig + delta,
  });
  const days = sum(approved, (r) => r.shift_days);
  return {
    count: approved.length,
    budget: make(
      project.budget_total,
      sum(approved, (r) => r.cost_eur),
    ),
    effort: make(project.effort_internal_pt, sum(approved, internal)),
    externalPt: sum(approved, (r) => r.effort_external_pt),
    endDate: {
      original: project.end_date || null,
      deltaDays: days,
      current: project.end_date ? addDays(project.end_date, days) : null,
    },
    // bewertet, aber noch nicht entschieden: so viel käme dazu
    pending: {
      count: pending.length,
      cost: sum(pending, (r) => r.cost_eur),
      effort: sum(pending, internal),
      days: sum(pending, (r) => r.shift_days),
    },
  };
}

function summary(db, projectId, today, project) {
  return impactSummary(listItems(db, projectId, today, project, {}), project);
}

// Datum der Entscheidung bzw. Umsetzung automatisch setzen, falls leer
function withDates(data, before, today) {
  const out = { ...data };
  if (DECIDED.includes(out.status) && !out.decided_on && !before?.decided_on)
    out.decided_on = today;
  if (out.status === 'umgesetzt' && !out.implemented_on && !before?.implemented_on)
    out.implemented_on = today;
  return out;
}

function create(db, projectId, data, today) {
  return register.create(db, projectId, withDates(data, null, today));
}

function update(db, projectId, id, data, today) {
  const before = register.get(db, projectId, id);
  if (!before) return false;
  return register.patch(db, projectId, id, withDates(data, before, today));
}

function setStatus(db, projectId, id, status, today) {
  if (!STATUSES.includes(status)) return false;
  const before = register.get(db, projectId, id);
  if (!before) return false;
  return register.patch(db, projectId, id, withDates({ status }, before, today));
}

module.exports = {
  STATUSES,
  PRIORITIES,
  SORT_KEYS,
  recommendedFor,
  recommendedFields,
  changeSchema,
  register,
  listItems,
  getDetail,
  impactSummary,
  summary,
  create,
  update,
  setStatus,
  get: register.get,
  setArchived: register.setArchived,
};
