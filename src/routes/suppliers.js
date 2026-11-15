const express = require('express');
const suppliers = require('../services/suppliers');
const deliveries = require('../services/deliveries');
const sh = require('../services/stakeholders');
const history = require('../services/history');
const references = require('../services/references');
const { todayIso, formatNumber } = require('../lib/format');
const { oneOf, str, sortLink } = require('../lib/url');
const { notFound } = require('../lib/http');
const { mountRegister } = require('./crud');

const router = express.Router();
const BASE = '/lieferanten';

function listModel(req, raw) {
  const db = req.app.locals.db;
  const today = todayIso();
  const query = {
    q: str(raw.q),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, suppliers.SORT_KEYS, 'code'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'asc'),
  };
  const stats = deliveries.deliveryStats(db, req.project.id, today);
  const rows = suppliers.listItems(db, req.project.id, today, stats, {
    q: query.q,
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    total: suppliers.register.all(db, req.project.id).length,
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(BASE, query),
  };
}

function formModel(req, extra = {}) {
  return {
    personOptions: [
      { value: '', label: '– nicht festgelegt –' },
      ...sh.stakeholderOptions(req.app.locals.db, req.project.id),
    ],
    ...extra,
  };
}

function showModel(req, extra = {}) {
  const db = req.app.locals.db;
  const today = todayIso();
  const stats = deliveries.deliveryStats(db, req.project.id, today);
  const item = suppliers
    .listItems(db, req.project.id, today, stats, { archived: Boolean(req.item.archived_at) })
    .find((s) => s.id === req.item.id);
  return {
    title: `${item.code} ${item.name}`,
    item,
    deliveryRows: deliveries.listDeliveries(db, req.project.id, today, { supplier: item.id }),
    checklist: suppliers.listChecklist(db, item.id),
    refs: references.forEntity(db, req.project.id, 'supplier', item.id),
    refEntity: { type: 'supplier', id: item.id },
    changes: history.getHistory(db, 'supplier', item.id, 40),
    ...extra,
  };
}

mountRegister(router, {
  base: BASE,
  view: 'lieferanten',
  tableId: 'supplier-table',
  plural: 'Lieferanten',
  newTitle: 'Neuer Lieferant',
  notFound: 'Diesen Lieferanten gibt es nicht.',
  msg: {
    created:
      'Lieferant angelegt. Die Checkliste „neuer Lieferant“ steht auf der Detailseite bereit.',
    saved: 'Lieferant gespeichert.',
    archived: 'Lieferant archiviert. Er lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Lieferant wiederhergestellt.',
  },
  svc: suppliers,
  schema: suppliers.supplierSchema,
  listModel,
  formModel,
  showModel,
  newValues: () => ({ responsible_id: '' }),
  toFormValues: (s) => ({
    ...s,
    responsible_id: s.responsible_id ?? '',
    contract_value: formatNumber(s.contract_value),
  }),
  create: (req, data) => suppliers.create(req.app.locals.db, req.project.id, data),
  update: (req, item, data) => suppliers.update(req.app.locals.db, req.project.id, item.id, data),
  // Lieferanten haben keinen Status
  setStatus: () => false,
});

router.post(`${BASE}/checkliste/:iid/umschalten`, (req, res) => {
  const supplierId = /^\d+$/.test(req.params.iid)
    ? suppliers.toggleChecklistItem(req.app.locals.db, req.project.id, Number(req.params.iid))
    : null;
  if (!supplierId) throw notFound();
  res.redirect(`${BASE}/${supplierId}#checkliste`);
});

module.exports = router;
