// Änderungsliste (Change Requests, CR-001) mit Bewertung, Entscheidung und Auswirkungs-Summen
import { text, required, isoDate, number, integer, optionalId, choice } from '../lib/validate.mjs';
import { sortRows, byDate, byText, matchesText } from '../lib/list.mjs';
import { addDays } from '../lib/format.mjs';
import { createRegister } from './register.mjs';
import { personMap } from './stakeholders.mjs';
import { pendingState, changeTolerance } from './status.mjs';

export const STATUSES = [
  'beantragt',
  'bewertet',
  'genehmigt',
  'abgelehnt',
  'zurückgestellt',
  'umgesetzt',
];
export const PRIORITIES = ['niedrig', 'mittel', 'hoch', 'kritisch'];
const OPEN = ['beantragt', 'bewertet'];
const APPROVED = ['genehmigt', 'umgesetzt']; // zählen in die Auswirkungs-Summen
const DECIDED = ['genehmigt', 'abgelehnt', 'zurückgestellt'];

export const LABELS = {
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
export const FIELDS = Object.keys(LABELS);

const BIG = 1e9;
export const schema = {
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
};

export function validate(d) {
  if (d.effort_external_pt !== null && d.effort_pt !== null && d.effort_external_pt > d.effort_pt)
    return {
      effort_external_pt: 'Der externe Anteil kann nicht größer sein als der Gesamtaufwand.',
    };
  return null;
}

export const register = createRegister({
  table: 'change_requests',
  type: 'change_request',
  label: 'Änderungsantrag',
  prefix: 'CR',
  fields: FIELDS,
  statuses: STATUSES,
});

function relations(store) {
  const affected = new Map();
  const logged = new Set();
  for (const l of store.all('links')) {
    if (l.from_type === 'change_request' && l.to_type === 'work_package') {
      const w = store.get('work_packages', l.to_id);
      if (!w) continue;
      if (!affected.has(l.from_id)) affected.set(l.from_id, []);
      affected.get(l.from_id).push({ id: w.id, code: w.code });
    }
    if (l.from_type === 'change_request' && l.to_type === 'decision') logged.add(l.from_id);
    if (l.to_type === 'change_request' && l.from_type === 'decision') logged.add(l.to_id);
  }
  for (const list of affected.values())
    list.sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }));
  return { affected, logged };
}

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
export const recommendedFor = (status) => ({
  ...RECOMMENDED_BASE,
  ...(RECOMMENDED_BY_STATUS[status] || {}),
});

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

const projectRow = (store) => store.get('projects', 1) || {};

export function listItems(
  store,
  today,
  { q = '', status = '', priority = '', open = false, archived = false, sort, dir = 'asc' } = {},
) {
  const ctx = {
    today,
    project: projectRow(store),
    people: personMap(store),
    rel: relations(store),
  };
  const rows = register
    .all(store, { archived })
    .map((cr) => enrich(cr, ctx))
    .filter(
      (cr) =>
        (!status || cr.status === status) &&
        (!priority || cr.priority === priority) &&
        (!open || cr.open) &&
        matchesText(cr, q, ['code', 'title', 'requester', 'description', 'decider']),
    );
  return sortRows(rows, sort || 'status', dir, CMPS, 'status');
}

export function getDetail(store, id, today) {
  const cr = register.get(store, id);
  if (!cr) return null;
  return enrich(cr, {
    today,
    project: projectRow(store),
    people: personMap(store),
    rel: relations(store),
  });
}

export function impactSummary(rows, project = {}) {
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
    pending: {
      count: pending.length,
      cost: sum(pending, (r) => r.cost_eur),
      effort: sum(pending, internal),
      days: sum(pending, (r) => r.shift_days),
    },
  };
}

export function summary(store, today) {
  return impactSummary(listItems(store, today, {}), projectRow(store));
}

function withDates(data, before, today) {
  const out = { ...data };
  if (DECIDED.includes(out.status) && !out.decided_on && !before?.decided_on)
    out.decided_on = today;
  if (out.status === 'umgesetzt' && !out.implemented_on && !before?.implemented_on)
    out.implemented_on = today;
  return out;
}

export function create(store, data, today) {
  return register.create(store, withDates(data, null, today));
}

export function update(store, id, data, today) {
  const before = register.get(store, id);
  if (!before) return false;
  register.update(store, id, withDates(data, before, today));
  return true;
}

export function setStatus(store, id, status, today) {
  if (!STATUSES.includes(status)) return false;
  const before = register.get(store, id);
  if (!before) return false;
  register.patch(store, id, withDates({ status }, before, today), 'Änderungsantrag: Status ändern');
  return true;
}
