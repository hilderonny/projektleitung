// Lieferungen (mit Fälligkeit, Ampel und Nachfrage-Hinweis) und Mängelverfolgung.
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
const { createRegister } = require('./register');
const { nextNumber } = require('./ids');
const suppliers = require('./suppliers');
const references = require('./references');
const { isOverdue, deliveryAmpel, deliveryAsk, DELIVERED } = require('./status');

const STATUSES = [
  'bestellt',
  'in Arbeit',
  'geliefert',
  'in Prüfung',
  'abgenommen',
  'verspätet',
  'Mangel',
];
const DEFECT_STATUSES = ['offen', 'in Nachbesserung', 'behoben'];
const AMPEL_RANK = suppliers.AMPEL_RANK;

// Zuordnung id -> Zeile inkl. archivierter (Verweise sollen nach dem Archivieren nicht leer werden)
function allRows(db, table, projectId) {
  return new Map(
    db
      .prepare(`SELECT * FROM ${table} WHERE project_id = ?`)
      .all(projectId)
      .map((r) => [r.id, r]),
  );
}

// ---------- Lieferungen ----------
const D_LABELS = {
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

const deliverySchema = z
  .object({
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
  })
  .refine((d) => d.supplier_id !== null, {
    path: ['supplier_id'],
    message: 'Bitte einen Lieferanten wählen.',
  })
  .refine((d) => !d.ampel_override || d.override_reason, {
    path: ['override_reason'],
    message: 'Bitte die manuelle Ampel begründen.',
  });

const deliveries = createRegister({
  table: 'deliveries',
  type: 'delivery',
  label: 'Lieferung',
  prefix: 'L',
  fields: Object.keys(D_LABELS),
  labels: D_LABELS,
  display: {
    supplier_id: (db, id) =>
      db.prepare('SELECT code FROM suppliers WHERE id = ?').get(id)?.code || '',
  },
});

// Lieferungsnummern hängen am Lieferanten: L-01.1, L-01.2 … (Zähler je Lieferant, nie zurückgesetzt)
function createDelivery(db, projectId, data) {
  return db.transaction(() => {
    const sup = suppliers.get(db, projectId, data.supplier_id);
    if (!sup) throw new Error('Lieferant nicht gefunden');
    const code = `${sup.code}.${nextNumber(db, projectId, sup.code)}`;
    return deliveries.create(db, projectId, data, { code });
  })();
}

function checkSupplier(db, projectId, supplierId) {
  return suppliers.get(db, projectId, supplierId) ? null : 'Diesen Lieferanten gibt es nicht.';
}

// Nachbesserungsfrist überschritten: pro Lieferung
function overdueDefects(db, projectId, today) {
  return new Set(
    db
      .prepare(
        `SELECT DISTINCT delivery_id FROM defects WHERE project_id = ? AND archived_at IS NULL
         AND status <> 'behoben' AND fix_due IS NOT NULL AND fix_due < ?`,
      )
      .all(projectId, today)
      .map((r) => r.delivery_id),
  );
}

function openDefectCounts(db, projectId) {
  return new Map(
    db
      .prepare(
        `SELECT delivery_id AS id, COUNT(*) AS n FROM defects
         WHERE project_id = ? AND archived_at IS NULL AND status <> 'behoben' GROUP BY delivery_id`,
      )
      .all(projectId)
      .map((r) => [r.id, r.n]),
  );
}

// Empfohlene Angaben (Hinweise statt Hürden). Dieselben Listen markieren die Felder im Formular.
// Der Fälligkeitstermin zählt nur, solange die Lieferung noch nicht geliefert ist.
const DELIVERY_RECOMMENDED = {
  due_date: 'Kein Fälligkeitstermin.',
  acceptance_criteria: 'Lieferung ohne Abnahmekriterium.',
};
const DEFECT_RECOMMENDED = { fix_due: 'Keine Frist für die Nachbesserung.' };
const flags = (o) => Object.fromEntries(Object.keys(o).map((k) => [k, true]));
const recommendedFields = {
  delivery: flags(DELIVERY_RECOMMENDED),
  defect: flags(DEFECT_RECOMMENDED),
};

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

function context(db, projectId, today) {
  return {
    today,
    suppliers: allRows(db, 'suppliers', projectId),
    openDefects: openDefectCounts(db, projectId),
    defectOverdue: overdueDefects(db, projectId, today),
    dependents: references.linkedCodes(db, projectId, 'delivery', ['work_package', 'milestone']),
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
const D_SORT_KEYS = Object.keys(D_CMPS);

function listDeliveries(
  db,
  projectId,
  today,
  {
    q = '',
    status = '',
    supplier = '',
    nachfragen = false,
    archived = false,
    sort = 'due',
    dir = 'asc',
  } = {},
) {
  const ctx = context(db, projectId, today);
  const rows = deliveries
    .all(db, projectId, { archived })
    .map((d) => enrichDelivery(d, ctx))
    .filter(
      (d) =>
        (!status || d.status === status) &&
        (!supplier || String(d.supplier_id) === String(supplier)) &&
        (!nachfragen || d.ask.state === 'jetzt') &&
        matchesText(d, q, ['code', 'title', 'supplierName', 'supplierCode']),
    );
  return sortRows(rows, sort, dir, D_CMPS, 'due');
}

// Je Lieferant: offene/gesamte Lieferungen, anstehende Nachfragen, schlechteste Ampel
function deliveryStats(db, projectId, today) {
  const stats = new Map();
  for (const d of listDeliveries(db, projectId, today)) {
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

function getDelivery(db, projectId, id, today) {
  const raw = deliveries.get(db, projectId, id);
  if (!raw) return null;
  return enrichDelivery(raw, context(db, projectId, today));
}

function setDeliveryStatus(db, projectId, id, status) {
  if (!STATUSES.includes(status)) return false;
  return deliveries.patch(db, projectId, id, { status });
}

function markAsked(db, projectId, id, today) {
  return deliveries.patch(db, projectId, id, { last_asked: today });
}

function deliveryOptions(db, projectId) {
  const sup = new Map(suppliers.register.all(db, projectId).map((s) => [s.id, s.name]));
  return deliveries
    .all(db, projectId)
    .sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }))
    .map((d) => ({ value: d.id, label: `${d.code} ${d.title} (${sup.get(d.supplier_id) || ''})` }));
}

// ---------- Mängel ----------
const M_LABELS = {
  delivery_id: 'Lieferung',
  title: 'Mangel / Abweichung',
  reported_on: 'Gemeldet am',
  fix_due: 'Frist Nachbesserung',
  status: 'Status',
  notes: 'Notizen',
};

const defectSchema = z
  .object({
    delivery_id: optionalId,
    title: required('Der Mangel', 500),
    reported_on: isoDate,
    fix_due: isoDate,
    status: choice(DEFECT_STATUSES, 'offen'),
    notes: text(2000),
  })
  .refine((d) => d.delivery_id !== null, {
    path: ['delivery_id'],
    message: 'Bitte eine Lieferung wählen.',
  });

const defects = createRegister({
  table: 'defects',
  type: 'defect',
  label: 'Mangel',
  prefix: 'MG',
  fields: Object.keys(M_LABELS),
  labels: M_LABELS,
  display: {
    delivery_id: (db, id) =>
      db.prepare('SELECT code FROM deliveries WHERE id = ?').get(id)?.code || '',
  },
});

function checkDelivery(db, projectId, deliveryId) {
  return deliveries.get(db, projectId, deliveryId) ? null : 'Diese Lieferung gibt es nicht.';
}

// Ein neuer Mangel an einer gelieferten Lieferung setzt deren Status auf "Mangel".
function createDefect(db, projectId, data, today) {
  return db.transaction(() => {
    const id = defects.create(db, projectId, { ...data, reported_on: data.reported_on || today });
    const del = deliveries.get(db, projectId, data.delivery_id);
    if (data.status !== 'behoben' && ['geliefert', 'in Prüfung'].includes(del.status))
      deliveries.patch(db, projectId, del.id, { status: 'Mangel' });
    return id;
  })();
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
const M_SORT_KEYS = Object.keys(M_CMPS);

function listDefects(
  db,
  projectId,
  today,
  { q = '', status = '', delivery = '', archived = false, sort = 'due', dir = 'asc' } = {},
) {
  const ctx = {
    today,
    deliveries: allRows(db, 'deliveries', projectId),
    suppliers: allRows(db, 'suppliers', projectId),
  };
  const rows = defects
    .all(db, projectId, { archived })
    .map((m) => enrichDefect(m, ctx))
    .filter(
      (m) =>
        (!status || m.status === status) &&
        (!delivery || String(m.delivery_id) === String(delivery)) &&
        matchesText(m, q, ['code', 'title', 'deliveryCode', 'supplierName']),
    );
  return sortRows(rows, sort, dir, M_CMPS, 'due');
}

module.exports = {
  STATUSES,
  DEFECT_STATUSES,
  DELIVERY_RECOMMENDED,
  DEFECT_RECOMMENDED,
  recommendedFields,
  D_SORT_KEYS,
  M_SORT_KEYS,
  deliverySchema,
  defectSchema,
  deliveries,
  defects,
  createDelivery,
  checkSupplier,
  checkDelivery,
  listDeliveries,
  deliveryStats,
  getDelivery,
  setDeliveryStatus,
  markAsked,
  deliveryOptions,
  createDefect,
  listDefects,
  updateDelivery: (db, pid, id, data) => deliveries.patch(db, pid, id, data),
  updateDefect: (db, pid, id, data) => defects.patch(db, pid, id, data),
  setDefectStatus: (db, pid, id, status) =>
    DEFECT_STATUSES.includes(status) && defects.patch(db, pid, id, { status }),
};
