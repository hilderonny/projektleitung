const express = require('express');
const deliveries = require('../services/deliveries');
const history = require('../services/history');
const references = require('../services/references');
const { todayIso } = require('../lib/format');
const { oneOf, str, idParam, sortLink } = require('../lib/url');
const { toOptions } = require('../lib/options');
const { mountRegister } = require('./crud');

const router = express.Router();
const BASE = '/maengel';

function listModel(req, raw) {
  const db = req.app.locals.db;
  const query = {
    q: str(raw.q),
    status: oneOf(raw.status, deliveries.DEFECT_STATUSES),
    lieferung: idParam(raw.lieferung),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, deliveries.M_SORT_KEYS, 'due'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'asc'),
  };
  const rows = deliveries.listDefects(db, req.project.id, todayIso(), {
    q: query.q,
    status: query.status,
    delivery: query.lieferung,
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    total: deliveries.defects.all(db, req.project.id).length,
    deliveryCount: deliveries.deliveries.all(db, req.project.id).length,
    deliveryOptions: [
      { value: '', label: 'alle' },
      ...deliveries.deliveryOptions(db, req.project.id),
    ],
    statusOptions: deliveries.DEFECT_STATUSES,
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(BASE, query),
  };
}

function formModel(req, extra = {}) {
  return {
    deliveryOptions: [
      { value: '', label: '– Lieferung wählen –' },
      ...deliveries.deliveryOptions(req.app.locals.db, req.project.id),
    ],
    statusOptions: toOptions(deliveries.DEFECT_STATUSES),
    ...extra,
  };
}

function showModel(req, extra = {}) {
  const db = req.app.locals.db;
  const item = deliveries
    .listDefects(db, req.project.id, todayIso(), { archived: Boolean(req.item.archived_at) })
    .find((m) => m.id === req.item.id);
  return {
    title: `${item.code} ${item.title}`,
    item,
    refs: references.forEntity(db, req.project.id, 'defect', item.id),
    refEntity: { type: 'defect', id: item.id },
    changes: history.getHistory(db, 'defect', item.id, 40),
    statusOptions: deliveries.DEFECT_STATUSES,
    ...extra,
  };
}

mountRegister(router, {
  base: BASE,
  view: 'maengel',
  tableId: 'defect-table',
  plural: 'Mängel',
  newTitle: 'Neuer Mangel',
  notFound: 'Diesen Mangel gibt es nicht.',
  msg: {
    created: 'Mangel angelegt.',
    saved: 'Mangel gespeichert.',
    archived: 'Mangel archiviert. Er lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Mangel wiederhergestellt.',
  },
  svc: { get: deliveries.defects.get, setArchived: deliveries.defects.setArchived },
  schema: deliveries.defectSchema,
  // Die Lieferung steht nach dem Erfassen fest
  body: (req, item) => (item ? { ...req.body, delivery_id: String(item.delivery_id) } : req.body),
  listModel,
  formModel,
  showModel,
  newValues: (req) => ({
    status: 'offen',
    delivery_id: idParam(req.query.lieferung),
    reported_on: todayIso(),
  }),
  toFormValues: (m) => ({ ...m }),
  validate: (req, data, item) => {
    if (item) return null;
    const err = deliveries.checkDelivery(req.app.locals.db, req.project.id, data.delivery_id);
    return err ? { delivery_id: err } : null;
  },
  create: (req, data) =>
    deliveries.createDefect(req.app.locals.db, req.project.id, data, todayIso()),
  update: (req, item, data) =>
    deliveries.updateDefect(req.app.locals.db, req.project.id, item.id, data),
  setStatus: (req, item, status) =>
    deliveries.setDefectStatus(req.app.locals.db, req.project.id, item.id, status),
});

module.exports = router;
