const express = require('express');
const deliveries = require('../services/deliveries');
const suppliers = require('../services/suppliers');
const history = require('../services/history');
const references = require('../services/references');
const { todayIso, formatDate } = require('../lib/format');
const { oneOf, str, idParam, sortLink, currentQuery } = require('../lib/url');
const { toOptions, AMPEL_OPTIONS } = require('../lib/options');
const { isHtmx } = require('../lib/http');
const { mountRegister } = require('./crud');

const router = express.Router();
const BASE = '/lieferungen';

function listModel(req, raw) {
  const db = req.app.locals.db;
  const today = todayIso();
  const query = {
    q: str(raw.q),
    status: oneOf(raw.status, deliveries.STATUSES),
    lieferant: idParam(raw.lieferant),
    nachfragen: oneOf(raw.nachfragen, ['1']),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, deliveries.D_SORT_KEYS, 'due'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'asc'),
  };
  const rows = deliveries.listDeliveries(db, req.project.id, today, {
    q: query.q,
    status: query.status,
    supplier: query.lieferant,
    nachfragen: query.nachfragen === '1',
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    total: deliveries.deliveries.all(db, req.project.id).length,
    askCount: deliveries.listDeliveries(db, req.project.id, today, { nachfragen: true }).length,
    supplierCount: suppliers.register.all(db, req.project.id).length,
    supplierOptions: [
      { value: '', label: 'alle' },
      ...suppliers.supplierOptions(db, req.project.id),
    ],
    statusOptions: deliveries.STATUSES,
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(BASE, query),
  };
}

function formModel(req, extra = {}) {
  const db = req.app.locals.db;
  return {
    supplier: extra.item ? suppliers.get(db, req.project.id, extra.item.supplier_id) : null,
    supplierOptions: [
      { value: '', label: '– Lieferant wählen –' },
      ...suppliers.supplierOptions(req.app.locals.db, req.project.id),
    ],
    statusOptions: toOptions(deliveries.STATUSES),
    ampelOptions: AMPEL_OPTIONS,
    ...extra,
  };
}

function showModel(req, extra = {}) {
  const db = req.app.locals.db;
  const today = todayIso();
  const detail = deliveries.getDelivery(db, req.project.id, req.item.id, today);
  const supplier = suppliers.get(db, req.project.id, detail.supplier_id);
  return {
    title: `${detail.code} ${detail.title}`,
    item: detail,
    supplier,
    defectRows: deliveries.listDefects(db, req.project.id, today, { delivery: detail.id }),
    defectStatuses: deliveries.DEFECT_STATUSES,
    refs: references.forEntity(db, req.project.id, 'delivery', detail.id),
    refEntity: { type: 'delivery', id: detail.id },
    changes: history.getHistory(db, 'delivery', detail.id, 40),
    statusOptions: deliveries.STATUSES,
    ...extra,
  };
}

mountRegister(router, {
  base: BASE,
  view: 'lieferungen',
  tableId: 'delivery-table',
  plural: 'Lieferungen',
  newTitle: 'Neue Lieferung',
  notFound: 'Diese Lieferung gibt es nicht.',
  msg: {
    created: 'Lieferung angelegt.',
    saved: 'Lieferung gespeichert.',
    archived: 'Lieferung archiviert. Sie lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Lieferung wiederhergestellt.',
  },
  svc: { get: deliveries.deliveries.get, setArchived: deliveries.deliveries.setArchived },
  schema: deliveries.deliverySchema,
  // Der Lieferant steht nach dem Anlegen fest (die Nummer L-01.x hängt an ihm)
  body: (req, item) => (item ? { ...req.body, supplier_id: String(item.supplier_id) } : req.body),
  listModel,
  formModel,
  showModel,
  newValues: (req) => ({ status: 'bestellt', supplier_id: idParam(req.query.lieferant) }),
  toFormValues: (d) => ({ ...d, ampel_override: d.ampel_override ?? '' }),
  validate: (req, data, item) => {
    if (item) return null;
    const err = deliveries.checkSupplier(req.app.locals.db, req.project.id, data.supplier_id);
    return err ? { supplier_id: err } : null;
  },
  create: (req, data) => deliveries.createDelivery(req.app.locals.db, req.project.id, data),
  update: (req, item, data) =>
    deliveries.updateDelivery(req.app.locals.db, req.project.id, item.id, data),
  setStatus: (req, item, status) =>
    deliveries.setDeliveryStatus(req.app.locals.db, req.project.id, item.id, status),
});

// "Jetzt nachgefragt": Datum auf heute (Liste: Neurendern, sonst zurück zur Seite)
router.post(`${BASE}/:id/nachgefragt`, (req, res) => {
  deliveries.markAsked(req.app.locals.db, req.project.id, req.item.id, todayIso());
  if (!isHtmx(req)) {
    res.flash(`Nachfrage vom ${formatDate(todayIso())} vermerkt.`);
    return res.redirect(req.get('referer') || `${BASE}/${req.item.id}`);
  }
  if (req.get('hx-target') === 'delivery-table')
    return res.render('lieferungen/_table', listModel(req, currentQuery(req)));
  res.set('HX-Refresh', 'true').status(204).end();
});

module.exports = router;
