// Lieferungen (L-01.1, Code hängt am Lieferanten) und Mängel (MG-001)
import { text, required, isoDate, optionalId, choice, ampelOverride } from '../lib/validate.mjs';
import { sortRows, byDate, byText, matchesText } from '../lib/list.mjs';
import { createRegister } from './register.mjs';
import * as suppliers from './suppliers.mjs';
import { linkedCodes } from './references.mjs';
import { isOverdue, deliveryAmpel, deliveryAsk, DELIVERED } from './status.mjs';

export const STATUSES = [
  'bestellt',
  'in Arbeit',
  'geliefert',
  'in Prüfung',
  'abgenommen',
  'verspätet',
  'Mangel',
];
export const DEFECT_STATUSES = ['offen', 'in Nachbesserung', 'behoben'];
const AMPEL_RANK = suppliers.AMPEL_RANK;

const byId = (store, table) => new Map(store.all(table).map((r) => [r.id, r]));

export const D_LABELS = {
  supplier_id: 'Lieferant',
  title: 'Lieferung / Leistung',
  due_date: 'Fällig',
  promised_date: 'Zugesagt',
  last_asked: 'Zuletzt nachgefragt',
  status: 'Status',
  acceptance_criteria: 'Abnahmekriterien',
  notes: 'Bemerkung',
  ampel_override: 'Ampel (manuell)',
  override_reason: 'Begründung Ampel',
};
export const D_FIELDS = Object.keys(D_LABELS);

export const deliverySchema = {
  supplier_id: optionalId,
  title: required('Die Lieferung', 300),
  due_date: isoDate,
  promised_date: isoDate,
  last_asked: isoDate,
  status: choice(STATUSES, 'bestellt'),
  acceptance_criteria: text(2000),
  notes: text(2000),
  ampel_override: ampelOverride,
  override_reason: text(500),
};

export function validateDelivery(store, d) {
  const e = {};
  if (d.supplier_id === null) e.supplier_id = 'Bitte einen Lieferanten wählen.';
  else if (!suppliers.register.get(store, d.supplier_id))
    e.supplier_id = 'Diesen Lieferanten gibt es nicht.';
  if (d.ampel_override && !d.override_reason)
    e.override_reason = 'Bitte die manuelle Ampel begründen.';
  return Object.keys(e).length ? e : null;
}

export const deliveries = createRegister({
  table: 'deliveries',
  type: 'delivery',
  label: 'Lieferung',
  prefix: 'L',
  fields: D_FIELDS,
  statuses: STATUSES,
});

export function createDelivery(store, data) {
  return store.action('Lieferung anlegen', () => {
    const sup = suppliers.register.get(store, data.supplier_id);
    if (!sup) throw new Error('Lieferant nicht gefunden');
    const code = `${sup.code}.${store.nextNumber(sup.code)}`;
    return deliveries.insert(store, data, { code }).id;
  });
}

function overdueDefects(store, today) {
  return new Set(
    store
      .where(
        'defects',
        (m) => !m.archived_at && m.status !== 'behoben' && m.fix_due && m.fix_due < today,
      )
      .map((m) => m.delivery_id),
  );
}

function openDefectCounts(store) {
  const out = new Map();
  for (const m of store.where('defects', (x) => !x.archived_at && x.status !== 'behoben'))
    out.set(m.delivery_id, (out.get(m.delivery_id) || 0) + 1);
  return out;
}

export const DELIVERY_RECOMMENDED = {
  due_date: 'Kein Fälligkeitstermin.',
  acceptance_criteria: 'Lieferung ohne Abnahmekriterium.',
};
export const DEFECT_RECOMMENDED = { fix_due: 'Keine Frist für die Nachbesserung.' };

const isEmpty = (v) => v == null || String(v).trim() === '';

function enrichDelivery(d, ctx) {
  const sup = ctx.suppliers.get(d.supplier_id);
  const openDefects = ctx.openDefects.get(d.id) || 0;
  const ampel = deliveryAmpel(d, { today: ctx.today, defectOverdue: ctx.defectOverdue.has(d.id) });
  const ask = deliveryAsk(d, ctx.today);
  const hints = Object.entries(DELIVERY_RECOMMENDED)
    .filter(([k]) => isEmpty(d[k]) && !(k === 'due_date' && DELIVERED.includes(d.status)))
    .map(([, msg]) => msg);
  if (d.status === 'Mangel' && !openDefects)
    hints.push('Status „Mangel“, aber kein offener Mangel erfasst.');
  if (openDefects && d.status !== 'Mangel')
    hints.push(`${openDefects} offene(r) Mangel/Mängel, Lieferstatus prüfen.`);
  return {
    ...d,
    supplierCode: sup?.code || '',
    supplierName: sup?.name || '',
    overdue: isOverdue(d.due_date, d.status, ctx.today) || d.status === 'verspätet',
    delivered: DELIVERED.includes(d.status),
    ampel,
    ask,
    openDefects,
    dependents: ctx.dependents.get(d.id) || [],
    hints,
  };
}

function context(store, today) {
  return {
    today,
    suppliers: byId(store, 'suppliers'),
    openDefects: openDefectCounts(store),
    defectOverdue: overdueDefects(store, today),
    dependents: linkedCodes(store, 'delivery', ['work_package', 'milestone']),
  };
}

const STATUS_RANK = Object.fromEntries(STATUSES.map((s, i) => [s, i]));
const D_CMPS = {
  due: (a, b) => Number(a.delivered) - Number(b.delivered) || byDate('due_date')(a, b),
  code: () => 0,
  title: byText('title'),
  supplier: byText('supplierName'),
  status: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status],
  ampel: (a, b) => (AMPEL_RANK[a.ampel.value] ?? 3) - (AMPEL_RANK[b.ampel.value] ?? 3),
};

export function listDeliveries(
  store,
  today,
  {
    q = '',
    status = '',
    supplier = '',
    nachfragen = false,
    archived = false,
    sort,
    dir = 'asc',
  } = {},
) {
  const ctx = context(store, today);
  const rows = deliveries
    .all(store, { archived })
    .map((d) => enrichDelivery(d, ctx))
    .filter(
      (d) =>
        (!status || d.status === status) &&
        (!supplier || String(d.supplier_id) === String(supplier)) &&
        (!nachfragen || d.ask.state === 'jetzt') &&
        matchesText(d, q, ['code', 'title', 'supplierName', 'supplierCode']),
    );
  return sortRows(rows, sort || 'due', dir, D_CMPS, 'due');
}

export function deliveryStats(store, today) {
  const stats = new Map();
  for (const d of listDeliveries(store, today)) {
    const s = stats.get(d.supplier_id) || { open: 0, total: 0, ask: 0, ampel: null };
    s.total++;
    if (!d.delivered) s.open++;
    if (d.ask.state === 'jetzt') s.ask++;
    const v = d.ampel.value;
    if (v && (s.ampel === null || AMPEL_RANK[v] < AMPEL_RANK[s.ampel])) s.ampel = v;
    stats.set(d.supplier_id, s);
  }
  return stats;
}

export function getDelivery(store, id, today) {
  const raw = deliveries.get(store, id);
  return raw ? enrichDelivery(raw, context(store, today)) : null;
}

export function markAsked(store, id, today) {
  return deliveries.patch(store, id, { last_asked: today }, 'Lieferung: nachgefragt');
}

export function deliveryOptions(store) {
  const sup = new Map(suppliers.register.all(store).map((s) => [s.id, s.name]));
  return deliveries
    .all(store)
    .sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }))
    .map((d) => ({
      value: String(d.id),
      label: `${d.code} ${d.title} (${sup.get(d.supplier_id) || ''})`,
    }));
}

// --- Mängel ---
export const M_LABELS = {
  delivery_id: 'Lieferung',
  title: 'Mangel / Abweichung',
  reported_on: 'Gemeldet am',
  fix_due: 'Frist Nachbesserung',
  status: 'Status',
  notes: 'Notizen',
};
export const M_FIELDS = Object.keys(M_LABELS);

export const defectSchema = {
  delivery_id: optionalId,
  title: required('Der Mangel', 500),
  reported_on: isoDate,
  fix_due: isoDate,
  status: choice(DEFECT_STATUSES, 'offen'),
  notes: text(2000),
};

export function validateDefect(store, d) {
  if (d.delivery_id === null) return { delivery_id: 'Bitte eine Lieferung wählen.' };
  if (!deliveries.get(store, d.delivery_id))
    return { delivery_id: 'Diese Lieferung gibt es nicht.' };
  return null;
}

export const defects = createRegister({
  table: 'defects',
  type: 'defect',
  label: 'Mangel',
  prefix: 'MG',
  fields: M_FIELDS,
  statuses: DEFECT_STATUSES,
});

// Ein neuer Mangel setzt eine gelieferte Lieferung auf „Mangel“ (eine Aktion)
export function createDefect(store, data, today) {
  return store.action('Mangel anlegen', () => {
    const row = defects.insert(store, { ...data, reported_on: data.reported_on || today });
    const del = deliveries.get(store, data.delivery_id);
    if (data.status !== 'behoben' && ['geliefert', 'in Prüfung'].includes(del.status))
      store.update('deliveries', del.id, { status: 'Mangel' });
    return row.id;
  });
}

function enrichDefect(m, ctx) {
  const del = ctx.deliveries.get(m.delivery_id);
  const sup = del ? ctx.suppliers.get(del.supplier_id) : null;
  return {
    ...m,
    deliveryCode: del?.code || '',
    deliveryTitle: del?.title || '',
    supplierName: sup?.name || '',
    overdue: isOverdue(m.fix_due, m.status, ctx.today),
    hints:
      m.status === 'behoben'
        ? []
        : Object.entries(DEFECT_RECOMMENDED)
            .filter(([k]) => isEmpty(m[k]))
            .map(([, msg]) => msg),
  };
}

const MSTATUS_RANK = Object.fromEntries(DEFECT_STATUSES.map((s, i) => [s, i]));
const M_CMPS = {
  due: (a, b) => MSTATUS_RANK[a.status] - MSTATUS_RANK[b.status] || byDate('fix_due')(a, b),
  code: () => 0,
  title: byText('title'),
  delivery: byText('deliveryCode'),
  status: (a, b) => MSTATUS_RANK[a.status] - MSTATUS_RANK[b.status],
};

export function listDefects(
  store,
  today,
  { q = '', status = '', delivery = '', archived = false, sort, dir = 'asc' } = {},
) {
  const ctx = { today, deliveries: byId(store, 'deliveries'), suppliers: byId(store, 'suppliers') };
  const rows = defects
    .all(store, { archived })
    .map((m) => enrichDefect(m, ctx))
    .filter(
      (m) =>
        (!status || m.status === status) &&
        (!delivery || String(m.delivery_id) === String(delivery)) &&
        matchesText(m, q, ['code', 'title', 'deliveryCode', 'supplierName']),
    );
  return sortRows(rows, sort || 'due', dir, M_CMPS, 'due');
}

export function getDefect(store, id, today) {
  const m = defects.get(store, id);
  return m
    ? enrichDefect(m, {
        today,
        deliveries: byId(store, 'deliveries'),
        suppliers: byId(store, 'suppliers'),
      })
    : null;
}
