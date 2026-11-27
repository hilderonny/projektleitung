// RAID-Log: Risiken, Annahmen, Issues, Abhängigkeiten in einer Tabelle (raid_items).
const {
  z,
  text,
  required,
  isoDate,
  integer,
  optionalId,
  ampelOverride,
} = require('../lib/validate');
const { sortRows, byDate, byText, matchesText } = require('../lib/list');
const { createRegister, personName, personMap } = require('./register');
const { nextId } = require('./ids');
const { logEvent } = require('./history');
const links = require('./links');
const { isOverdue, riskValue, riskClass, reviewState, dependencyAmpel } = require('./status');

const TYPES = {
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
const TYPE_KEYS = Object.keys(TYPES);
const ALL_STATUSES = [...new Set(TYPE_KEYS.flatMap((t) => TYPES[t].statuses))];
const CATEGORIES = [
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
const PRIORITIES = ['hoch', 'mittel', 'niedrig'];
const SCALE = [
  { value: 1, label: '1 – gering' },
  { value: 2, label: '2 – mittel' },
  { value: 3, label: '3 – hoch' },
  { value: 4, label: '4 – sehr hoch' },
];

const LABELS = {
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
// closed_on wird automatisch gepflegt und steht nicht im Verlauf
const FIELDS = [...Object.keys(LABELS), 'closed_on', 'type', 'origin_id'];

const checkbox = z
  .string()
  .default('')
  .transform((s) => (s === '1' || s === 'on' ? 1 : 0));

const raidSchema = z
  .object({
    type: z.enum(TYPE_KEYS, { error: 'Unbekannter Typ.' }),
    title: required('Die Beschreibung', 500),
    notes: text(3000),
    category: text(100),
    probability: integer(1, 4),
    impact: integer(1, 4),
    measure: text(2000),
    responsible_id: optionalId,
    due_date: isoDate,
    promised_date: isoDate,
    status: z.string().trim().default(''),
    last_reviewed: isoDate,
    basis: text(1000),
    consequence: text(1000),
    priority: z
      .enum(['', ...PRIORITIES], { error: 'Bitte eine gültige Priorität wählen.' })
      .default('')
      .transform((v) => v || null),
    escalate: checkbox,
    direction: text(300),
    contact: text(200),
    ampel_override: ampelOverride,
    override_reason: text(500),
    result: text(1000),
  })
  .superRefine((d, ctx) => {
    const cfg = TYPES[d.type];
    if (cfg && d.status && !cfg.statuses.includes(d.status))
      ctx.addIssue({
        code: 'custom',
        path: ['status'],
        message: 'Dieser Status passt nicht zum Typ.',
      });
    if (d.ampel_override && !d.override_reason)
      ctx.addIssue({
        code: 'custom',
        path: ['override_reason'],
        message: 'Bitte die manuelle Ampel begründen.',
      });
  })
  .transform((d) => {
    const cfg = TYPES[d.type];
    const out = { ...d, status: d.status || cfg.statuses[0] };
    // Felder, die nur für einen Typ gelten, bei anderen Typen leeren
    if (d.type !== 'risk') Object.assign(out, { probability: null, impact: null, category: '' });
    if (d.type !== 'issue') Object.assign(out, { priority: null, escalate: 0 });
    if (d.type !== 'dependency')
      Object.assign(out, { promised_date: null, direction: '', contact: '', ampel_override: null });
    if (d.type !== 'assumption') out.basis = '';
    return out;
  });

const register = createRegister({
  table: 'raid_items',
  type: 'raid_item',
  label: 'RAID-Eintrag',
  prefix: 'R', // wird je Typ überschrieben
  fields: FIELDS,
  labels: LABELS,
  display: { responsible_id: personName },
});

const isClosed = (item) => TYPES[item.type].closed.includes(item.status);

// Empfohlene Angaben je Typ: Speichern geht ohne sie, fehlende erscheinen als Hinweis (nur bei
// offenen Einträgen). Dieselbe Liste markiert die Felder im Formular als „empfohlen“.
const NO_RESPONSIBLE = 'Kein Verantwortlicher festgelegt.';
const NOT_RATED = 'Noch nicht bewertet (Wahrscheinlichkeit und Auswirkung).';
const RECOMMENDED = {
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
const recommendedFields = Object.fromEntries(
  TYPE_KEYS.map((t) => [t, Object.fromEntries(Object.keys(RECOMMENDED[t]).map((k) => [k, true]))]),
);

const isEmpty = (v) => v == null || String(v).trim() === '';

function hintsFor(item, { converted, closed }) {
  if (closed) return [];
  // Set: W und A teilen sich einen Hinweis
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

function context(db, projectId, today) {
  const rows = db
    .prepare(`SELECT id, code, origin_id FROM raid_items WHERE project_id = ?`)
    .all(projectId);
  return {
    today,
    people: personMap(db, projectId),
    originCodes: new Map(rows.map((r) => [r.id, r.code])),
    // Risiko-ID -> Code des Issues, das daraus entstand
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
const SORT_KEYS = Object.keys(CMPS);

// status: '' = nur offene (Standard), 'alle', oder ein konkreter Status
function listItems(
  db,
  projectId,
  today,
  {
    type = 'risk',
    q = '',
    status = '',
    klasse = '',
    kategorie = '',
    stale = false,
    archived = false,
    sort = type === 'risk' ? 'wert' : 'due',
    dir = 'asc',
  } = {},
) {
  const ctx = context(db, projectId, today);
  const rows = register
    .all(db, projectId, { archived })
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
  return sortRows(rows, sort, dir, CMPS, 'due');
}

// Kennzahlen je Typ für die Tabs
function typeCounts(db, projectId, today) {
  const ctx = context(db, projectId, today);
  const out = Object.fromEntries(TYPE_KEYS.map((t) => [t, { open: 0, stale: 0, high: 0 }]));
  for (const r of register.all(db, projectId).map((r) => enrich(r, ctx))) {
    if (r.closed) continue;
    out[r.type].open++;
    if (r.review.stale) out[r.type].stale++;
    if (r.cls?.escalate) out[r.type].high++;
  }
  return out;
}

function getDetail(db, projectId, id, today) {
  const raw = register.get(db, projectId, id);
  if (!raw) return null;
  return enrich(raw, context(db, projectId, today));
}

function create(db, projectId, data, today) {
  const cfg = TYPES[data.type];
  return db.transaction(() => {
    const closed = cfg.closed.includes(data.status);
    return register.create(
      db,
      projectId,
      { ...data, closed_on: closed ? today : null },
      { code: nextId(db, projectId, cfg.prefix) },
    );
  })();
}

// closed_on folgt dem Status: beim Schließen heute, beim Wiederöffnen leer
function closedOnFor(item, status, today) {
  const closed = TYPES[item.type].closed.includes(status);
  if (!closed) return null;
  return item.closed_on || today;
}

function update(db, projectId, id, data, today) {
  const before = register.get(db, projectId, id);
  if (!before) return false;
  const rest = { ...data };
  delete rest.type; // Typ ist nach dem Anlegen fest
  return register.patch(db, projectId, id, {
    ...rest,
    closed_on: closedOnFor(before, rest.status, today),
  });
}

function setStatus(db, projectId, id, status, today) {
  const before = register.get(db, projectId, id);
  if (!before || !TYPES[before.type].statuses.includes(status)) return false;
  return register.patch(db, projectId, id, {
    status,
    closed_on: closedOnFor(before, status, today),
  });
}

function markReviewed(db, projectId, id, today) {
  return register.patch(db, projectId, id, { last_reviewed: today });
}

// Risiko -> Issue. Idempotent: gibt es schon ein Issue aus diesem Risiko, wird es zurückgegeben.
function convertToIssue(db, projectId, riskId, today) {
  const risk = register.get(db, projectId, riskId);
  if (!risk || risk.type !== 'risk')
    return { ok: false, error: 'Nur Risiken lassen sich umwandeln.' };
  const existing = db
    .prepare('SELECT id, code FROM raid_items WHERE project_id = ? AND origin_id = ?')
    .get(projectId, riskId);
  if (existing) return { ok: true, existing: true, issueId: existing.id, code: existing.code };
  return db.transaction(() => {
    const cls = riskClass(riskValue(risk.probability, risk.impact));
    const issueId = create(
      db,
      projectId,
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
        consequence: '',
        origin_id: riskId,
        last_reviewed: today,
      },
      today,
    );
    const issue = register.get(db, projectId, issueId);
    links.addLink(db, projectId, 'raid_item', issueId, 'raid_item', riskId);
    if (risk.status !== 'eingetreten') setStatus(db, projectId, riskId, 'eingetreten', today);
    logEvent(db, {
      projectId,
      type: 'raid_item',
      entityId: riskId,
      field: 'In Issue umgewandelt',
      newValue: issue.code,
    });
    logEvent(db, {
      projectId,
      type: 'raid_item',
      entityId: issueId,
      field: 'Entstanden aus',
      newValue: risk.code,
    });
    return { ok: true, existing: false, issueId, code: issue.code };
  })();
}

module.exports = {
  TYPES,
  TYPE_KEYS,
  ALL_STATUSES,
  CATEGORIES,
  PRIORITIES,
  SCALE,
  SORT_KEYS,
  RECOMMENDED,
  recommendedFields,
  raidSchema,
  register,
  hintsFor,
  listItems,
  typeCounts,
  getDetail,
  create,
  update,
  setStatus,
  markReviewed,
  convertToIssue,
  get: register.get,
  setArchived: register.setArchived,
};
