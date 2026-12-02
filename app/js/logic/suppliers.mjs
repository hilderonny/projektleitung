// Lieferanten (L-01) mit Checkliste „neuer Lieferant“
import { text, required, isoDate, number, optionalId } from '../lib/validate.mjs';
import { sortRows, byDate, byText, matchesText } from '../lib/list.mjs';
import { diffDays } from '../lib/format.mjs';
import { createRegister } from './register.mjs';
import { personMap } from './stakeholders.mjs';

const CONTRACT_SOON_DAYS = 30;
export const CHECKLIST_TEMPLATE = [
  'Leistungsbeschreibung mit messbaren Abnahmekriterien',
  'Termine, Meilensteine, Konventionalstrafen oder Eskalationsstufen geregelt',
  'Schnittstellen und Zuständigkeiten schriftlich festgelegt',
  'Datenschutz/Auftragsverarbeitung, Geheimhaltung, Sicherheitsanforderungen',
  'Zugänge/Rechte vergeben und dokumentiert (ohne Passwörter)',
  'Ansprechpartner und Vertretung auf beiden Seiten benannt',
  'Jour-fixe-Rhythmus vereinbart',
  'Übergabe/Wissenstransfer am Vertragsende geregelt',
];

export const LABELS = {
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
export const FIELDS = Object.keys(LABELS);

export const schema = {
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
};

export function validate(d) {
  if (d.contract_start && d.contract_end && d.contract_start > d.contract_end)
    return { contract_end: 'Das Vertragsende liegt vor dem Beginn.' };
  return null;
}

export const register = createRegister({
  table: 'suppliers',
  type: 'supplier',
  label: 'Lieferant',
  prefix: 'L',
  fields: FIELDS,
});

export function create(store, data) {
  return store.action('Lieferant anlegen', () => {
    const row = register.insert(store, data);
    CHECKLIST_TEMPLATE.forEach((t, i) =>
      store.insert('supplier_checklist', { supplier_id: row.id, text: t, position: i, done: 0 }),
    );
    return row.id;
  });
}

export function listChecklist(store, supplierId) {
  const items = store
    .where('supplier_checklist', (i) => i.supplier_id === supplierId)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id - b.id);
  return { items, done: items.filter((i) => i.done).length, total: items.length };
}

export function toggleChecklistItem(store, itemId) {
  const item = store.get('supplier_checklist', itemId);
  if (!item) return null;
  store.action('Checkliste: abhaken', () =>
    store.update('supplier_checklist', itemId, { done: item.done ? 0 : 1 }),
  );
  return item.supplier_id;
}

export const AMPEL_RANK = { rot: 0, gelb: 1, gruen: 2 };

export function contractState(s, today) {
  if (!s.contract_end) return { state: null, days: 0 };
  if (s.contract_end < today) return { state: 'abgelaufen', days: diffDays(s.contract_end, today) };
  const until = diffDays(today, s.contract_end);
  return { state: until <= CONTRACT_SOON_DAYS ? 'bald' : 'ok', days: until };
}

export const RECOMMENDED = {
  service: 'Nicht beschrieben, was der Lieferant liefert.',
  contact_name: 'Kein Ansprechpartner bei der Firma.',
  responsible_id: 'Kein interner Verantwortlicher.',
  escalation_contact: 'Kein Eskalationskontakt.',
};

const isEmpty = (v) => v == null || String(v).trim() === '';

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

export function listItems(
  store,
  today,
  deliveryStats,
  { q = '', archived = false, sort, dir = 'asc' } = {},
) {
  const checklist = new Map();
  for (const i of store.all('supplier_checklist')) {
    const c = checklist.get(i.supplier_id) || { total: 0, done: 0 };
    c.total++;
    if (i.done) c.done++;
    checklist.set(i.supplier_id, c);
  }
  const ctx = { people: personMap(store), today, perSupplier: deliveryStats, checklist };
  const rows = register
    .all(store, { archived })
    .map((s) => enrich(s, ctx))
    .filter((s) => matchesText(s, q, ['code', 'name', 'service', 'contact_name', 'responsible']));
  return sortRows(rows, sort || 'code', dir, CMPS, 'code');
}

export function options(store) {
  return register
    .all(store)
    .sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }))
    .map((s) => ({ value: String(s.id), label: `${s.code} ${s.name}` }));
}
