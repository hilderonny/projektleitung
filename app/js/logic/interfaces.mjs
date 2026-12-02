// Schnittstellen (IF-01) und Schnittstellenfragen (Q-001)
import { text, required, isoDate, optionalId, choice, ampelOverride } from '../lib/validate.mjs';
import { sortRows, byDate, byText, matchesText } from '../lib/list.mjs';
import { createRegister } from './register.mjs';
import { personMap } from './stakeholders.mjs';
import { resolveCode, linkedCodes, addLink } from './references.mjs';
import { isOverdue, interfaceAmpel } from './status.mjs';

export const SPEC_STATUSES = ['Entwurf', 'abgestimmt', 'eingefroren'];
export const IMPL_STATUSES = ['offen', 'in Arbeit', 'umgesetzt', 'getestet'];
const AMPEL_RANK = { rot: 0, gelb: 1, gruen: 2 };

export const LABELS = {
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
export const FIELDS = Object.keys(LABELS);

export const schema = {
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
  change_ref: text(30),
};

export function validate(d) {
  if (d.ampel_override && !d.override_reason)
    return { override_reason: 'Bitte die manuelle Ampel begründen.' };
  return null;
}

export const register = createRegister({
  table: 'interfaces',
  type: 'interface',
  label: 'Schnittstelle',
  prefix: 'IF',
  fields: FIELDS,
});

// Eingefrorene Spezifikation: Änderung nur mit genehmigtem Änderungsantrag
export function checkFrozen(store, before, data) {
  if (!before || before.spec_status !== 'eingefroren') return null;
  const changes =
    data.spec_status !== 'eingefroren' ||
    (data.spec_version ?? null) !== (before.spec_version ?? null) ||
    (data.spec_link ?? null) !== (before.spec_link ?? null);
  if (!changes) return null;
  const ref = resolveCode(store, data.change_ref);
  if (!ref || ref.type !== 'change_request')
    return {
      change_ref:
        'Die Spezifikation ist eingefroren. Änderungen sind nur per genehmigtem Änderungsantrag möglich: bitte die CR-ID angeben.',
    };
  const cr = store.get('change_requests', ref.id);
  if (!['genehmigt', 'umgesetzt'].includes(cr.status))
    return { change_ref: `${ref.code} ist noch nicht genehmigt (Status: ${cr.status}).` };
  return null;
}

export function create(store, data) {
  return register.create(store, data);
}

export function update(store, id, data) {
  const before = register.get(store, id);
  if (!before) return false;
  if (checkFrozen(store, before, data)) return false;
  const wasFrozen = before.spec_status === 'eingefroren';
  store.action('Schnittstelle bearbeiten', () => {
    store.update('interfaces', id, Object.fromEntries(FIELDS.map((f) => [f, data[f] ?? null])));
    if (wasFrozen && data.change_ref) {
      const ref = resolveCode(store, data.change_ref);
      if (ref) {
        addLink(store, 'interface', id, ref.type, ref.id);
        store.event('interface', id, {
          Ereignis: 'Änderung an eingefrorener Spezifikation',
          'Begründet durch': ref.code,
        });
      }
    }
  });
  return true;
}

export function setImplStatus(store, id, status) {
  if (!IMPL_STATUSES.includes(status)) return false;
  return register.patch(store, id, { impl_status: status }, 'Schnittstelle: Umsetzung ändern');
}

export function setSpecStatus(store, id, status) {
  const before = register.get(store, id);
  if (!before || !SPEC_STATUSES.includes(status)) return { ok: false };
  if (before.spec_status === 'eingefroren' && status !== 'eingefroren')
    return { ok: false, frozen: true };
  register.patch(store, id, { spec_status: status }, 'Schnittstelle: Spezifikation ändern');
  return { ok: true };
}

function openQuestionCounts(store, today) {
  const map = new Map();
  for (const q of store.where(
    'interface_questions',
    (x) => !x.archived_at && x.status === 'offen',
  )) {
    if (!q.interface_id) continue;
    const e = map.get(q.interface_id) || { open: 0, overdue: 0 };
    e.open++;
    if (isOverdue(q.due_date, q.status, today)) e.overdue++;
    map.set(q.interface_id, e);
  }
  return map;
}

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
export const recommendedFor = (specStatus) => ({
  ...RECOMMENDED_BASE,
  ...(specStatus && specStatus !== 'Entwurf' ? RECOMMENDED_AGREED : {}),
});

export const Q_RECOMMENDED = {
  offen: { due_date: 'Keine Frist.', addressee: 'Nicht festgelegt, wer antworten soll.' },
  beantwortet: { answer: 'Keine Antwort festgehalten.' },
};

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

function context(store, today) {
  return {
    today,
    people: personMap(store),
    questions: openQuestionCounts(store, today),
    linked: linkedCodes(store, 'interface', ['work_package', 'supplier']),
  };
}

export function listItems(
  store,
  today,
  { q = '', spec = '', impl = '', ampel = '', archived = false, sort, dir = 'asc' } = {},
) {
  const ctx = context(store, today);
  const rows = register
    .all(store, { archived })
    .map((i) => enrich(i, ctx))
    .filter(
      (i) =>
        (!spec || i.spec_status === spec) &&
        (!impl || i.impl_status === impl) &&
        (!ampel || i.ampel.value === ampel) &&
        matchesText(i, q, ['code', 'name', 'provider', 'consumer', 'kind', 'responsible']),
    );
  return sortRows(rows, sort || 'code', dir, CMPS, 'code');
}

export function getDetail(store, id, today) {
  const raw = register.get(store, id);
  return raw ? enrich(raw, context(store, today)) : null;
}

export function interfaceOptions(store) {
  return register
    .all(store)
    .sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }))
    .map((i) => ({ value: String(i.id), label: `${i.code} ${i.name}` }));
}

// --- Fragen ---
export const Q_STATUSES = ['offen', 'beantwortet'];
export const Q_LABELS = {
  interface_id: 'Schnittstelle',
  question: 'Frage',
  addressee: 'An wen',
  due_date: 'Bis',
  status: 'Status',
  answer: 'Antwort',
};
export const Q_FIELDS = Object.keys(Q_LABELS);

export const questionSchema = {
  interface_id: optionalId,
  question: required('Die Frage', 1000),
  addressee: text(200),
  due_date: isoDate,
  status: choice(Q_STATUSES, 'offen'),
  answer: text(2000),
};

export const questions = createRegister({
  table: 'interface_questions',
  type: 'interface_question',
  label: 'Schnittstellenfrage',
  prefix: 'Q',
  fields: Q_FIELDS,
  statuses: Q_STATUSES,
});

export function checkInterface(store, interfaceId) {
  if (!interfaceId) return null;
  return register.get(store, interfaceId) ? null : 'Diese Schnittstelle gibt es nicht.';
}

function enrichQuestion(q, ctx) {
  const itf = ctx.interfaces.get(q.interface_id);
  return {
    ...q,
    interfaceCode: itf?.code || '',
    interfaceName: itf?.name || '',
    overdue: isOverdue(q.due_date, q.status, ctx.today),
    hints: missing(q, Q_RECOMMENDED[q.status] || {}),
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

export function listQuestions(
  store,
  today,
  { q = '', status = '', interfaceId = '', archived = false, sort, dir = 'asc' } = {},
) {
  const ctx = { today, interfaces: new Map(store.all('interfaces').map((i) => [i.id, i])) };
  const rows = questions
    .all(store, { archived })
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
  return sortRows(rows, sort || 'due', dir, Q_CMPS, 'due');
}

export function getQuestion(store, id, today) {
  const q = questions.get(store, id);
  return q
    ? enrichQuestion(q, {
        today,
        interfaces: new Map(store.all('interfaces').map((i) => [i.id, i])),
      })
    : null;
}
