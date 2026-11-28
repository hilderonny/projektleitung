// Lieferantenstamm mit Checkliste "neuer Lieferant".
const { z, text, required, isoDate, number, optionalId } = require('../lib/validate');
const { sortRows, byDate, byText, matchesText } = require('../lib/list');
const { diffDays } = require('../lib/format');
const { createRegister, personName, personMap } = require('./register');
const { logEvent } = require('./history');

const CONTRACT_SOON_DAYS = 30;

// Checkliste aus steuerung/lieferanten.md, Abschnitt 5
const CHECKLIST_TEMPLATE = [
  'Leistungsbeschreibung mit messbaren Abnahmekriterien',
  'Termine, Meilensteine, Konventionalstrafen oder Eskalationsstufen geregelt',
  'Schnittstellen und Zuständigkeiten schriftlich festgelegt',
  'Datenschutz/Auftragsverarbeitung, Geheimhaltung, Sicherheitsanforderungen',
  'Zugänge/Rechte vergeben und dokumentiert (ohne Passwörter)',
  'Ansprechpartner und Vertretung auf beiden Seiten benannt',
  'Jour-fixe-Rhythmus vereinbart',
  'Übergabe/Wissenstransfer am Vertragsende geregelt',
];

const LABELS = {
  name: 'Firma',
  service: 'Leistung',
  contract_ref: 'Vertrag / Bestellung',
  contract_value: 'Vertragsvolumen (€)',
  contract_start: 'Laufzeit ab',
  contract_end: 'Laufzeit bis',
  contact_name: 'Ansprechpartner (Firma)',
  contact_info: 'Kontakt',
  responsible_id: 'Verantwortlich (intern)',
  escalation_contact: 'Eskalationskontakt',
  meeting_rhythm: 'Regeltermin',
  channel: 'Kommunikationskanal',
  collab_notes: 'Besonderheiten / Hinweise',
};

const supplierSchema = z
  .object({
    name: required('Die Firma', 200),
    service: text(500),
    contract_ref: text(300),
    contract_value: number(0),
    contract_start: isoDate,
    contract_end: isoDate,
    contact_name: text(200),
    contact_info: text(300),
    responsible_id: optionalId,
    escalation_contact: text(300),
    meeting_rhythm: text(200),
    channel: text(200),
    collab_notes: text(2000),
  })
  .refine((d) => !d.contract_start || !d.contract_end || d.contract_start <= d.contract_end, {
    path: ['contract_end'],
    message: 'Das Vertragsende liegt vor dem Beginn.',
  });

const register = createRegister({
  table: 'suppliers',
  type: 'supplier',
  label: 'Lieferant',
  prefix: 'L',
  fields: Object.keys(LABELS),
  labels: LABELS,
  display: { responsible_id: personName },
});

function create(db, projectId, data) {
  return db.transaction(() => {
    const id = register.create(db, projectId, data);
    const stmt = db.prepare(
      'INSERT INTO supplier_checklist (project_id, supplier_id, text, position) VALUES (?, ?, ?, ?)',
    );
    CHECKLIST_TEMPLATE.forEach((t, i) => stmt.run(projectId, id, t, i));
    return id;
  })();
}

function listChecklist(db, supplierId) {
  const items = db
    .prepare('SELECT * FROM supplier_checklist WHERE supplier_id = ? ORDER BY position, id')
    .all(supplierId);
  return { items, done: items.filter((i) => i.done).length, total: items.length };
}

function toggleChecklistItem(db, projectId, itemId) {
  const item = db
    .prepare('SELECT * FROM supplier_checklist WHERE id = ? AND project_id = ?')
    .get(itemId, projectId);
  if (!item) return null;
  db.transaction(() => {
    db.prepare('UPDATE supplier_checklist SET done = ? WHERE id = ?').run(
      item.done ? 0 : 1,
      itemId,
    );
    logEvent(db, {
      projectId,
      type: 'supplier',
      entityId: item.supplier_id,
      field: 'Checkliste',
      oldValue: item.done ? 'erledigt' : 'offen',
      newValue: `${item.text.slice(0, 50)}: ${item.done ? 'offen' : 'erledigt'}`,
    });
  })();
  return item.supplier_id;
}

const AMPEL_RANK = { rot: 0, gelb: 1, gruen: 2 };

// Vertragsende: abgelaufen / bald (30 Tage) / ok
function contractState(s, today) {
  if (!s.contract_end) return { state: null, days: 0 };
  if (s.contract_end < today) return { state: 'abgelaufen', days: diffDays(s.contract_end, today) };
  const until = diffDays(today, s.contract_end);
  return { state: until <= CONTRACT_SOON_DAYS ? 'bald' : 'ok', days: until };
}

// Empfohlene Angaben (Hinweise statt Hürden). Dieselbe Liste markiert die Felder im Formular.
const RECOMMENDED = {
  service: 'Nicht beschrieben, was der Lieferant liefert.',
  contact_name: 'Kein Ansprechpartner bei der Firma.',
  responsible_id: 'Kein interner Verantwortlicher.',
  escalation_contact: 'Kein Eskalationskontakt.',
};
const recommendedFields = Object.fromEntries(Object.keys(RECOMMENDED).map((k) => [k, true]));

const isEmpty = (v) => v == null || String(v).trim() === '';

// perSupplier: Map supplierId -> { open, total, ask, ampel (schlechteste), deliveries }
function enrich(s, { people, today, perSupplier, checklist }) {
  const stats = perSupplier.get(s.id) || { open: 0, total: 0, ask: 0, ampel: null };
  const chk = checklist.get(s.id) || { done: 0, total: 0 };
  const contract = contractState(s, today);
  const hints = Object.entries(RECOMMENDED)
    .filter(([k]) => isEmpty(s[k]))
    .map(([, msg]) => msg);
  if (stats.open && !s.meeting_rhythm)
    hints.push('Offene Lieferungen, aber kein Regeltermin vereinbart.');
  if (contract.state === 'abgelaufen') hints.push('Vertragslaufzeit ist abgelaufen.');
  if (chk.total && chk.done < chk.total)
    hints.push(`Checkliste „neuer Lieferant“: ${chk.done} von ${chk.total} erledigt.`);
  return {
    ...s,
    responsible: people.get(s.responsible_id) || '',
    stats,
    checklist: chk,
    contract,
    hints,
  };
}

const CMPS = {
  code: () => 0,
  name: byText('name'),
  end: byDate('contract_end'),
  open: (a, b) => b.stats.open - a.stats.open,
  ampel: (a, b) => (AMPEL_RANK[a.stats.ampel] ?? 3) - (AMPEL_RANK[b.stats.ampel] ?? 3),
};
const SORT_KEYS = Object.keys(CMPS);

// deliveryStats: Map supplierId -> Statistik (kommt aus services/deliveries, vermeidet Zyklen)
function listItems(
  db,
  projectId,
  today,
  deliveryStats,
  { q = '', archived = false, sort = 'code', dir = 'asc' } = {},
) {
  const checklist = new Map(
    db
      .prepare(
        `SELECT supplier_id AS id, COUNT(*) AS total, SUM(done) AS done FROM supplier_checklist
         WHERE project_id = ? GROUP BY supplier_id`,
      )
      .all(projectId)
      .map((r) => [r.id, { total: r.total, done: r.done || 0 }]),
  );
  const ctx = { people: personMap(db, projectId), today, perSupplier: deliveryStats, checklist };
  const rows = register
    .all(db, projectId, { archived })
    .map((s) => enrich(s, ctx))
    .filter((s) => matchesText(s, q, ['code', 'name', 'service', 'contact_name', 'responsible']));
  return sortRows(rows, sort, dir, CMPS, 'code');
}

function supplierOptions(db, projectId) {
  return register
    .all(db, projectId)
    .sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }))
    .map((s) => ({ value: s.id, label: `${s.code} ${s.name}` }));
}

module.exports = {
  CHECKLIST_TEMPLATE,
  SORT_KEYS,
  RECOMMENDED,
  recommendedFields,
  AMPEL_RANK,
  supplierSchema,
  register,
  create,
  update: (db, pid, id, data) => register.patch(db, pid, id, data),
  listChecklist,
  toggleChecklistItem,
  contractState,
  listItems,
  supplierOptions,
  get: register.get,
  setArchived: register.setArchived,
};
