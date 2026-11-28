// Schnittstellenregister mit Steckbriefen, Spezifikationsstatus und offenen Fragen.
const {
  z,
  text,
  required,
  isoDate,
  optionalId,
  choice,
  ampelOverride,
} = require('../lib/validate');
const { sortRows, byDate, byText, matchesText } = require('../lib/list');
const { createRegister, personName, personMap } = require('./register');
const references = require('./references');
const { logEvent } = require('./history');
const { isOverdue, interfaceAmpel } = require('./status');

const SPEC_STATUSES = ['Entwurf', 'abgestimmt', 'eingefroren'];
const IMPL_STATUSES = ['offen', 'in Arbeit', 'umgesetzt', 'getestet'];
const AMPEL_RANK = { rot: 0, gelb: 1, gruen: 2 };

const LABELS = {
  name: 'Name',
  kind: 'Typ',
  provider: 'Anbieter (liefert)',
  consumer: 'Konsument (nutzt)',
  spec_link: 'Spezifikation (Link)',
  spec_version: 'Spezifikation (Version)',
  spec_status: 'Status Spezifikation',
  impl_status: 'Status Umsetzung',
  testable_from: 'Testbar ab',
  responsible_id: 'Verantwortlich',
  ampel_override: 'Ampel (manuell)',
  override_reason: 'Begründung Ampel',
  purpose: 'Zweck',
  protocol: 'Protokoll / Format',
  auth: 'Authentifizierung / Autorisierung',
  load_info: 'Datenvolumen / Last',
  error_behavior: 'Fehlerverhalten / Timeouts',
  test_env: 'Testumgebung / Mock',
  security: 'Sicherheitsanforderungen',
  privacy: 'Datenschutzrelevanz',
  contacts: 'Ansprechpartner Anbieter / Konsument',
  change_process: 'Änderungsprozess',
  agreed_on: 'Abgestimmt am',
  agreed_by: 'Abgestimmt von',
  notes: 'Notizen',
};

const interfaceSchema = z
  .object({
    name: required('Der Name', 200),
    kind: text(100),
    provider: text(200),
    consumer: text(200),
    spec_link: text(500),
    spec_version: text(50),
    spec_status: choice(SPEC_STATUSES, 'Entwurf'),
    impl_status: choice(IMPL_STATUSES, 'offen'),
    testable_from: isoDate,
    responsible_id: optionalId,
    ampel_override: ampelOverride,
    override_reason: text(500),
    purpose: text(1000),
    protocol: text(500),
    auth: text(500),
    load_info: text(500),
    error_behavior: text(500),
    test_env: text(500),
    security: text(1000),
    privacy: text(1000),
    contacts: text(500),
    change_process: text(500),
    agreed_on: isoDate,
    agreed_by: text(200),
    notes: text(2000),
    // Nur bei eingefrorener Spezifikation: ID des genehmigten Änderungsantrags (wird nicht gespeichert)
    change_ref: text(30),
  })
  .refine((d) => !d.ampel_override || d.override_reason, {
    path: ['override_reason'],
    message: 'Bitte die manuelle Ampel begründen.',
  });

const register = createRegister({
  table: 'interfaces',
  type: 'interface',
  label: 'Schnittstelle',
  prefix: 'IF',
  fields: Object.keys(LABELS),
  labels: LABELS,
  display: { responsible_id: personName },
});

// Eingefrorene Spezifikation: Version, Link oder Status ändern nur mit genehmigtem Änderungsantrag.
function checkFrozen(db, projectId, before, data) {
  if (!before || before.spec_status !== 'eingefroren') return null;
  const changes =
    data.spec_status !== 'eingefroren' ||
    (data.spec_version ?? '') !== before.spec_version ||
    (data.spec_link ?? '') !== before.spec_link;
  if (!changes) return null;
  const ref = references.resolveCode(db, projectId, data.change_ref);
  if (!ref || ref.type !== 'change_request')
    return {
      change_ref:
        'Die Spezifikation ist eingefroren. Änderungen sind nur per genehmigtem Änderungsantrag möglich: bitte die CR-ID angeben.',
    };
  const cr = db.prepare('SELECT status FROM change_requests WHERE id = ?').get(ref.id);
  if (!['genehmigt', 'umgesetzt'].includes(cr.status))
    return { change_ref: `${ref.code} ist noch nicht genehmigt (Status: ${cr.status}).` };
  return null;
}

function create(db, projectId, data) {
  // Beim Anlegen als "abgestimmt" ohne Datum gilt heute nicht automatisch: bleibt Hinweis
  return register.create(db, projectId, data);
}

function update(db, projectId, id, data) {
  const before = register.get(db, projectId, id);
  if (!before) return false;
  const frozenChange = checkFrozen(db, projectId, before, data);
  if (frozenChange) return false;
  register.patch(db, projectId, id, data);
  // Änderung an eingefrorener Spezifikation: CR verknüpfen und festhalten
  if (before.spec_status === 'eingefroren' && data.change_ref) {
    const ref = references.resolveCode(db, projectId, data.change_ref);
    if (ref) {
      references.linkByCode(db, projectId, 'interface', id, ref.code);
      logEvent(db, {
        projectId,
        type: 'interface',
        entityId: id,
        field: 'Änderung an eingefrorener Spezifikation',
        newValue: ref.code,
      });
    }
  }
  return true;
}

function setImplStatus(db, projectId, id, status) {
  if (!IMPL_STATUSES.includes(status)) return false;
  return register.patch(db, projectId, id, { impl_status: status });
}

// Inline-Wechsel der Spezifikation; aus "eingefroren" heraus nur über das Formular mit CR
function setSpecStatus(db, projectId, id, status) {
  const before = register.get(db, projectId, id);
  if (!before || !SPEC_STATUSES.includes(status)) return { ok: false };
  if (before.spec_status === 'eingefroren' && status !== 'eingefroren')
    return { ok: false, frozen: true };
  register.patch(db, projectId, id, { spec_status: status });
  return { ok: true };
}

function openQuestionCounts(db, projectId, today) {
  const map = new Map();
  for (const q of db
    .prepare(
      `SELECT * FROM interface_questions WHERE project_id = ? AND archived_at IS NULL AND status = 'offen'`,
    )
    .all(projectId)) {
    if (!q.interface_id) continue;
    const e = map.get(q.interface_id) || { open: 0, overdue: 0 };
    e.open++;
    if (isOverdue(q.due_date, q.status, today)) e.overdue++;
    map.set(q.interface_id, e);
  }
  return map;
}

// Empfohlene Angaben (Hinweise statt Hürden). Immer: wer liefert, wer nutzt, wozu, wer kümmert
// sich, ab wann testbar. Ab „abgestimmt“ zusätzlich Fundort der Spezifikation und Abstimmungsdatum.
// Dieselben Listen markieren im Formular die Felder für den aktuellen Spezifikationsstatus.
const RECOMMENDED_BASE = {
  provider: 'Nicht festgelegt, wer die Schnittstelle liefert (Anbieter).',
  consumer: 'Nicht festgelegt, wer die Schnittstelle nutzt (Konsument).',
  purpose: 'Kein Zweck beschrieben.',
  testable_from: 'Kein Termin „testbar ab“.',
  responsible_id: 'Kein Verantwortlicher festgelegt.',
};
const RECOMMENDED_AGREED = {
  spec_link: 'Keine Spezifikation (Link) hinterlegt.',
  agreed_on: 'Abstimmungsdatum fehlt.',
};
const recommendedFor = (specStatus) => ({
  ...RECOMMENDED_BASE,
  ...(specStatus && specStatus !== 'Entwurf' ? RECOMMENDED_AGREED : {}),
});
const flags = (o) => Object.fromEntries(Object.keys(o).map((k) => [k, true]));
const recommendedFields = Object.fromEntries(
  SPEC_STATUSES.map((s) => [s, flags(recommendedFor(s))]),
);

// Fragen: offen → Frist und Adressat, beantwortet → Antwort
const Q_RECOMMENDED = {
  offen: { due_date: 'Keine Frist.', addressee: 'Nicht festgelegt, wer antworten soll.' },
  beantwortet: { answer: 'Keine Antwort festgehalten.' },
};
const qRecommendedFields = Object.fromEntries(
  Object.entries(Q_RECOMMENDED).map(([s, o]) => [s, flags(o)]),
);

const isEmpty = (v) => v == null || String(v).trim() === '';
const missing = (obj, rec) =>
  Object.entries(rec)
    .filter(([k]) => isEmpty(obj[k]))
    .map(([, msg]) => msg);

function hintsFor(i, questions) {
  const out = missing(i, recommendedFor(i.spec_status));
  if (i.impl_status === 'in Arbeit' && i.spec_status === 'Entwurf')
    out.push('Umsetzung läuft, obwohl die Spezifikation noch Entwurf ist.');
  if (questions.overdue) out.push(`${questions.overdue} offene Frage(n) überfällig.`);
  return out;
}

function enrich(i, ctx) {
  const questions = ctx.questions.get(i.id) || { open: 0, overdue: 0 };
  return {
    ...i,
    responsible: ctx.people.get(i.responsible_id) || '',
    ampel: interfaceAmpel(i, { today: ctx.today }),
    questions,
    linked: ctx.linked.get(i.id) || [],
    hints: hintsFor(i, questions),
  };
}

const IMPL_RANK = Object.fromEntries(IMPL_STATUSES.map((s, n) => [s, n]));
const SPEC_RANK = Object.fromEntries(SPEC_STATUSES.map((s, n) => [s, n]));
const CMPS = {
  code: () => 0,
  name: byText('name'),
  testable: byDate('testable_from'),
  spec: (a, b) => SPEC_RANK[a.spec_status] - SPEC_RANK[b.spec_status],
  impl: (a, b) => IMPL_RANK[a.impl_status] - IMPL_RANK[b.impl_status],
  ampel: (a, b) => (AMPEL_RANK[a.ampel.value] ?? 3) - (AMPEL_RANK[b.ampel.value] ?? 3),
};
const SORT_KEYS = Object.keys(CMPS);

function context(db, projectId, today) {
  return {
    today,
    people: personMap(db, projectId),
    questions: openQuestionCounts(db, projectId, today),
    linked: references.linkedCodes(db, projectId, 'interface', ['work_package', 'supplier']),
  };
}

function listItems(
  db,
  projectId,
  today,
  { q = '', spec = '', impl = '', ampel = '', archived = false, sort = 'code', dir = 'asc' } = {},
) {
  const ctx = context(db, projectId, today);
  const rows = register
    .all(db, projectId, { archived })
    .map((i) => enrich(i, ctx))
    .filter(
      (i) =>
        (!spec || i.spec_status === spec) &&
        (!impl || i.impl_status === impl) &&
        (!ampel || i.ampel.value === ampel) &&
        matchesText(i, q, ['code', 'name', 'provider', 'consumer', 'kind', 'responsible']),
    );
  return sortRows(rows, sort, dir, CMPS, 'code');
}

function getDetail(db, projectId, id, today) {
  const raw = register.get(db, projectId, id);
  return raw ? enrich(raw, context(db, projectId, today)) : null;
}

function interfaceOptions(db, projectId) {
  return register
    .all(db, projectId)
    .sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }))
    .map((i) => ({ value: i.id, label: `${i.code} ${i.name}` }));
}

// ---------- Offene Schnittstellenfragen ----------
const Q_STATUSES = ['offen', 'beantwortet'];
const Q_LABELS = {
  interface_id: 'Schnittstelle',
  question: 'Frage',
  addressee: 'An wen',
  due_date: 'Bis',
  status: 'Status',
  answer: 'Antwort',
};

const questionSchema = z.object({
  interface_id: optionalId,
  question: required('Die Frage', 1000),
  addressee: text(200),
  due_date: isoDate,
  status: choice(Q_STATUSES, 'offen'),
  answer: text(2000),
});

const questions = createRegister({
  table: 'interface_questions',
  type: 'interface_question',
  label: 'Schnittstellenfrage',
  prefix: 'Q',
  fields: Object.keys(Q_LABELS),
  labels: Q_LABELS,
  display: {
    interface_id: (db, id) =>
      db.prepare('SELECT code FROM interfaces WHERE id = ?').get(id)?.code || '',
  },
});

function checkInterface(db, projectId, interfaceId) {
  if (!interfaceId) return null;
  return register.get(db, projectId, interfaceId) ? null : 'Diese Schnittstelle gibt es nicht.';
}

function enrichQuestion(q, ctx) {
  const itf = ctx.interfaces.get(q.interface_id);
  const hints = missing(q, Q_RECOMMENDED[q.status] || {});
  return {
    ...q,
    interfaceCode: itf?.code || '',
    interfaceName: itf?.name || '',
    overdue: isOverdue(q.due_date, q.status, ctx.today),
    hints,
  };
}

const Q_CMPS = {
  due: (a, b) =>
    Number(a.status !== 'offen') - Number(b.status !== 'offen') || byDate('due_date')(a, b),
  code: () => 0,
  question: byText('question'),
  interface: byText('interfaceCode'),
  status: (a, b) => Q_STATUSES.indexOf(a.status) - Q_STATUSES.indexOf(b.status),
};
const Q_SORT_KEYS = Object.keys(Q_CMPS);

// status: '' = nur offene (Standard), 'alle' oder ein Status
function listQuestions(
  db,
  projectId,
  today,
  { q = '', status = '', interfaceId = '', archived = false, sort = 'due', dir = 'asc' } = {},
) {
  const ctx = {
    today,
    interfaces: new Map(
      db
        .prepare('SELECT * FROM interfaces WHERE project_id = ?')
        .all(projectId)
        .map((i) => [i.id, i]),
    ),
  };
  const rows = questions
    .all(db, projectId, { archived })
    .map((r) => enrichQuestion(r, ctx))
    .filter(
      (r) =>
        (status === 'alle' || archived
          ? true
          : status
            ? r.status === status
            : r.status === 'offen') &&
        (!interfaceId || String(r.interface_id) === String(interfaceId)) &&
        matchesText(r, q, ['code', 'question', 'addressee', 'interfaceCode']),
    );
  return sortRows(rows, sort, dir, Q_CMPS, 'due');
}

module.exports = {
  SPEC_STATUSES,
  IMPL_STATUSES,
  Q_STATUSES,
  recommendedFor,
  recommendedFields,
  Q_RECOMMENDED,
  qRecommendedFields,
  SORT_KEYS,
  Q_SORT_KEYS,
  interfaceSchema,
  questionSchema,
  register,
  questions,
  checkFrozen,
  create,
  update,
  setImplStatus,
  setSpecStatus,
  listItems,
  getDetail,
  interfaceOptions,
  checkInterface,
  listQuestions,
  setQuestionStatus: (db, pid, id, status) =>
    Q_STATUSES.includes(status) && questions.patch(db, pid, id, { status }),
  get: register.get,
  setArchived: register.setArchived,
};
