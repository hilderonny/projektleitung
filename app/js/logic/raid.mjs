// RAID-Log: Risiken (R-001), Annahmen (A-001), Issues (I-001), Abhängigkeiten (D-001) in einer Tabelle
import {
  text,
  required,
  isoDate,
  integer,
  optionalId,
  ampelOverride,
  choice,
  bool,
} from '../lib/validate.mjs';
import { sortRows, byDate, byText, matchesText } from '../lib/list.mjs';
import { createRegister, nextCode } from './register.mjs';
import { personMap } from './stakeholders.mjs';
import { addLink } from './references.mjs';
import { isOverdue, riskValue, riskClass, reviewState, dependencyAmpel } from './status.mjs';

export const TYPES = {
  risk: {
    prefix: 'R',
    label: 'Risiko',
    plural: 'Risiken',
    statuses: ['offen', 'beobachtet', 'eingetreten', 'geschlossen'],
    closed: ['geschlossen'],
    dueLabel: 'Frist',
  },
  assumption: {
    prefix: 'A',
    label: 'Annahme',
    plural: 'Annahmen',
    statuses: ['ungeprüft', 'bestätigt', 'widerlegt'],
    closed: ['bestätigt', 'widerlegt'],
    dueLabel: 'Prüfung bis',
  },
  issue: {
    prefix: 'I',
    label: 'Issue',
    plural: 'Issues',
    statuses: ['offen', 'in Arbeit', 'geschlossen'],
    closed: ['geschlossen'],
    dueLabel: 'Frist',
  },
  dependency: {
    prefix: 'D',
    label: 'Abhängigkeit',
    plural: 'Abhängigkeiten',
    statuses: ['offen', 'angefragt', 'zugesagt', 'erfüllt', 'abgebrochen'],
    closed: ['erfüllt', 'abgebrochen'],
    dueLabel: 'Benötigt bis',
  },
};
export const TYPE_KEYS = Object.keys(TYPES);
export const ALL_STATUSES = [...new Set(TYPE_KEYS.flatMap((t) => TYPES[t].statuses))];
export const CATEGORIES = [
  'Zulieferer',
  'Infrastruktur',
  'Personal',
  'Technik',
  'Sicherheit/Datenschutz',
  'Anforderungen',
  'Budget',
  'Organisation',
  'Akzeptanz',
];
export const PRIORITIES = ['hoch', 'mittel', 'niedrig'];
export const SCALE = [
  { value: 1, label: '1 – gering' },
  { value: 2, label: '2 – mittel' },
  { value: 3, label: '3 – hoch' },
  { value: 4, label: '4 – sehr hoch' },
];

export const LABELS = {
  title: 'Beschreibung',
  notes: 'Notizen',
  category: 'Kategorie',
  probability: 'Wahrscheinlichkeit (W)',
  impact: 'Auswirkung (A)',
  measure: 'Maßnahme',
  responsible_id: 'Verantwortlich',
  due_date: 'Frist',
  promised_date: 'Zugesagt bis',
  status: 'Status',
  last_reviewed: 'Zuletzt geprüft',
  basis: 'Grundlage',
  consequence: 'Konsequenz / Auswirkung',
  priority: 'Priorität',
  escalate: 'Eskalation nötig',
  direction: 'Von → An',
  contact: 'Kontaktperson',
  ampel_override: 'Ampel (manuell)',
  override_reason: 'Begründung Ampel',
  result: 'Ergebnis',
};
export const FORM_FIELDS = Object.keys(LABELS);
const FIELDS = [...FORM_FIELDS, 'closed_on', 'type', 'origin_id'];

export const schema = {
  type: choice(TYPE_KEYS, undefined, 'Unbekannter Typ.'),
  title: required('Die Beschreibung', 500),
  notes: text(3000),
  category: text(100),
  probability: integer(1, 4),
  impact: integer(1, 4),
  measure: text(2000),
  responsible_id: optionalId,
  due_date: isoDate,
  promised_date: isoDate,
  status: text(50),
  last_reviewed: isoDate,
  basis: text(1000),
  consequence: text(1000),
  priority: choice(['', ...PRIORITIES], '', 'Bitte eine gültige Priorität wählen.'),
  escalate: bool,
  direction: text(300),
  contact: text(200),
  ampel_override: ampelOverride,
  override_reason: text(500),
  result: text(1000),
};

// Prüft typabhängige Regeln und bereinigt Felder, die zum Typ nicht passen (verändert data)
export function validate(d) {
  const cfg = TYPES[d.type];
  const e = {};
  if (cfg && d.status && !cfg.statuses.includes(d.status))
    e.status = 'Dieser Status passt nicht zum Typ.';
  if (d.ampel_override && !d.override_reason)
    e.override_reason = 'Bitte die manuelle Ampel begründen.';
  if (Object.keys(e).length) return e;
  d.status = d.status || cfg.statuses[0];
  d.priority = d.priority || null;
  if (d.type !== 'risk') Object.assign(d, { probability: null, impact: null, category: null });
  if (d.type !== 'issue') Object.assign(d, { priority: null, escalate: 0 });
  if (d.type !== 'dependency')
    Object.assign(d, { promised_date: null, direction: null, contact: null, ampel_override: null });
  if (d.type !== 'assumption') d.basis = null;
  return null;
}

export const register = createRegister({
  table: 'raid_items',
  type: 'raid_item',
  label: 'RAID-Eintrag',
  prefix: 'R',
  fields: FIELDS,
});

const isClosed = (item) => TYPES[item.type].closed.includes(item.status);

const NO_RESPONSIBLE = 'Kein Verantwortlicher festgelegt.';
const NOT_RATED = 'Noch nicht bewertet (Wahrscheinlichkeit und Auswirkung).';
export const RECOMMENDED = {
  risk: {
    probability: NOT_RATED,
    impact: NOT_RATED,
    measure: 'Risiko ohne Maßnahme.',
    responsible_id: NO_RESPONSIBLE,
  },
  assumption: {
    due_date: 'Kein Prüftermin.',
    responsible_id: NO_RESPONSIBLE,
    consequence: 'Nicht beschrieben, was passiert, wenn die Annahme falsch ist.',
  },
  issue: {
    measure: 'Issue ohne Maßnahme.',
    responsible_id: NO_RESPONSIBLE,
    due_date: 'Keine Frist.',
  },
  dependency: {
    direction: 'Nicht festgelegt, wer von wem etwas braucht (Von → An).',
    promised_date: 'Noch keine Zusage.',
    contact: 'Keine Kontaktperson.',
    due_date: `Kein Termin („${TYPES.dependency.dueLabel}“).`,
  },
};

const isEmpty = (v) => v == null || String(v).trim() === '';

export function hintsFor(item, { converted, closed }) {
  if (closed) return [];
  const out = new Set(
    Object.entries(RECOMMENDED[item.type])
      .filter(([k]) => isEmpty(item[k]))
      .map(([, msg]) => msg),
  );
  if (item.type === 'risk' && item.status === 'eingetreten' && !converted)
    out.add('Eingetreten: als Issue erfassen („In Issue umwandeln“).');
  return [...out];
}

function enrich(item, ctx) {
  const { people, today, convertedFrom, originCodes } = ctx;
  const cfg = TYPES[item.type];
  const closed = isClosed(item);
  const value = item.type === 'risk' ? riskValue(item.probability, item.impact) : null;
  const converted = convertedFrom.get(item.id) || null;
  return {
    ...item,
    typeLabel: cfg.label,
    closed,
    responsible: people.get(item.responsible_id) || '',
    value,
    cls: item.type === 'risk' ? riskClass(value) : null,
    review: reviewState(item, closed, today),
    overdue: isOverdue(item.due_date, item.status, today),
    ampel: item.type === 'dependency' ? dependencyAmpel(item, { today, closed }) : null,
    originCode: originCodes.get(item.origin_id) || '',
    convertedCode: converted,
    hints: hintsFor(item, { converted, closed }),
  };
}

function context(store, today) {
  const rows = store.all('raid_items');
  return {
    today,
    people: personMap(store),
    originCodes: new Map(rows.map((r) => [r.id, r.code])),
    convertedFrom: new Map(rows.filter((r) => r.origin_id).map((r) => [r.origin_id, r.code])),
  };
}

const PRIORITY_RANK = { hoch: 0, mittel: 1, niedrig: 2 };
const CMPS = {
  wert: (a, b) => (b.value ?? -1) - (a.value ?? -1),
  title: byText('title'),
  due: byDate('due_date'),
  status: byText('status'),
  responsible: (a, b) => (a.responsible || '￿').localeCompare(b.responsible || '￿', 'de'),
  review: (a, b) => Number(a.closed) - Number(b.closed) || b.review.days - a.review.days,
  priority: (a, b) => (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3),
  code: () => 0,
};

export function listItems(
  store,
  today,
  {
    type = 'risk',
    q = '',
    status = '',
    klasse = '',
    kategorie = '',
    stale = false,
    archived = false,
    sort,
    dir = 'asc',
  } = {},
) {
  const ctx = context(store, today);
  const rows = register
    .all(store, { archived })
    .filter((r) => !type || r.type === type)
    .map((r) => enrich(r, ctx))
    .filter(
      (r) =>
        (status === 'alle' || archived ? true : status ? r.status === status : !r.closed) &&
        (!klasse || r.cls?.key === klasse) &&
        (!kategorie || r.category === kategorie) &&
        (!stale || r.review.stale) &&
        matchesText(r, q, ['code', 'title', 'notes', 'measure', 'responsible', 'category']),
    );
  return sortRows(rows, sort || (type === 'risk' ? 'wert' : 'due'), dir, CMPS, 'due');
}

export function typeCounts(store, today) {
  const ctx = context(store, today);
  const out = Object.fromEntries(TYPE_KEYS.map((t) => [t, { open: 0, stale: 0, high: 0 }]));
  for (const r of register.all(store).map((r) => enrich(r, ctx))) {
    if (r.closed) continue;
    out[r.type].open++;
    if (r.review.stale) out[r.type].stale++;
    if (r.cls?.escalate) out[r.type].high++;
  }
  return out;
}

export function getDetail(store, id, today) {
  const raw = register.get(store, id);
  return raw ? enrich(raw, context(store, today)) : null;
}

// Anlegen innerhalb einer laufenden Aktion (auch für Protokollübernahme)
export function insert(store, data, today) {
  const cfg = TYPES[data.type];
  const closed = cfg.closed.includes(data.status);
  return register.insert(
    store,
    { ...data, closed_on: closed ? today : null },
    { code: nextCode(store, cfg.prefix) },
  );
}

export function create(store, data, today) {
  return store.action(`${TYPES[data.type].label} anlegen`, () => insert(store, data, today).id);
}

function closedOnFor(item, status, today) {
  if (!TYPES[item.type].closed.includes(status)) return null;
  return item.closed_on || today;
}

export function update(store, id, data, today) {
  const before = register.get(store, id);
  if (!before) return false;
  const rest = { ...data };
  delete rest.type; // Typ ist nach dem Anlegen fest
  store.action(`${TYPES[before.type].label} bearbeiten`, () =>
    store.update('raid_items', id, {
      ...Object.fromEntries(FORM_FIELDS.filter((f) => f in rest).map((f) => [f, rest[f] ?? null])),
      closed_on: closedOnFor(before, rest.status, today),
    }),
  );
  return true;
}

export function setStatus(store, id, status, today) {
  const before = register.get(store, id);
  if (!before || !TYPES[before.type].statuses.includes(status)) return false;
  store.action(`${TYPES[before.type].label}: Status ändern`, () =>
    store.update('raid_items', id, { status, closed_on: closedOnFor(before, status, today) }),
  );
  return true;
}

export function markReviewed(store, id, today) {
  return register.patch(store, id, { last_reviewed: today }, 'Als geprüft markieren');
}

export function convertToIssue(store, riskId, today) {
  const risk = register.get(store, riskId);
  if (!risk || risk.type !== 'risk')
    return { ok: false, error: 'Nur Risiken lassen sich umwandeln.' };
  const existing = store.all('raid_items').find((r) => r.origin_id === riskId);
  if (existing) return { ok: true, existing: true, issueId: existing.id, code: existing.code };
  return store.action(`${risk.code} in Issue umwandeln`, () => {
    const cls = riskClass(riskValue(risk.probability, risk.impact));
    const issue = insert(
      store,
      {
        type: 'issue',
        title: risk.title,
        notes: risk.notes,
        measure: risk.measure,
        responsible_id: risk.responsible_id,
        due_date: risk.due_date,
        status: 'offen',
        priority: cls.key || 'mittel',
        escalate: cls.escalate ? 1 : 0,
        consequence: null,
        origin_id: riskId,
        last_reviewed: today,
      },
      today,
    );
    addLink(store, 'raid_item', issue.id, 'raid_item', riskId);
    if (risk.status !== 'eingetreten')
      store.update('raid_items', riskId, {
        status: 'eingetreten',
        closed_on: closedOnFor(risk, 'eingetreten', today),
      });
    return { ok: true, existing: false, issueId: issue.id, code: issue.code };
  });
}
