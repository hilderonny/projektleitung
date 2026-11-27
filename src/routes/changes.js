const express = require('express');
const changes = require('../services/changes');
const sh = require('../services/stakeholders');
const history = require('../services/history');
const references = require('../services/references');
const { todayIso, formatNumber } = require('../lib/format');
const { oneOf, str, sortLink } = require('../lib/url');
const { toOptions } = require('../lib/options');
const { mountRegister } = require('./crud');

const router = express.Router();
const BASE = '/aenderungen';

function listModel(req, raw) {
  const db = req.db;
  const today = todayIso();
  const query = {
    q: str(raw.q),
    status: oneOf(raw.status, changes.STATUSES),
    prio: oneOf(raw.prio, changes.PRIORITIES),
    offen: oneOf(raw.offen, ['1']),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, changes.SORT_KEYS, 'status'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'asc'),
  };
  const rows = changes.listItems(db, req.project.id, today, req.project, {
    q: query.q,
    status: query.status,
    priority: query.prio,
    open: query.offen === '1',
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    total: changes.register.all(db, req.project.id).length,
    summary: changes.summary(db, req.project.id, today, req.project),
    statusOptions: changes.STATUSES,
    priorityOptions: changes.PRIORITIES,
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(BASE, query),
  };
}

function formModel(req, extra = {}) {
  return {
    personOptions: [
      { value: '', label: '– nicht festgelegt –' },
      ...sh.stakeholderOptions(req.db, req.project.id),
    ],
    statusOptions: toOptions(changes.STATUSES),
    priorityOptions: toOptions(changes.PRIORITIES),
    // Markierung „empfohlen“ für den Status, mit dem das Formular geöffnet wird
    recommended:
      changes.recommendedFields[extra.values?.status] || changes.recommendedFields.beantragt,
    ...extra,
  };
}

function showModel(req, extra = {}) {
  const db = req.db;
  const item = changes.getDetail(db, req.project.id, req.item.id, todayIso(), req.project);
  return {
    title: `${item.code} ${item.title}`,
    item,
    refs: references.forEntity(db, req.project.id, 'change_request', item.id),
    refEntity: { type: 'change_request', id: item.id },
    changes: history.getHistory(db, 'change_request', item.id, 40),
    statusOptions: changes.STATUSES,
    ...extra,
  };
}

const NUMERIC = ['effort_pt', 'effort_external_pt', 'cost_eur', 'shift_days'];

mountRegister(router, {
  base: BASE,
  view: 'aenderungen',
  tableId: 'cr-table',
  plural: 'Änderungsliste',
  newTitle: 'Neuer Änderungsantrag',
  notFound: 'Diesen Änderungsantrag gibt es nicht.',
  msg: {
    created: 'Änderungsantrag angelegt.',
    saved: 'Änderungsantrag gespeichert.',
    archived: 'Änderungsantrag archiviert. Er lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Änderungsantrag wiederhergestellt.',
  },
  svc: changes,
  schema: changes.changeSchema,
  listModel,
  formModel,
  showModel,
  newValues: () => ({
    status: 'beantragt',
    priority: 'mittel',
    request_date: todayIso(),
    decider_id: '',
  }),
  toFormValues: (cr) => {
    const v = { ...cr, decider_id: cr.decider_id ?? '' };
    for (const k of NUMERIC) v[k] = formatNumber(cr[k]);
    return v;
  },
  create: (req, data) => changes.create(req.db, req.project.id, data, todayIso()),
  update: (req, item, data) => changes.update(req.db, req.project.id, item.id, data, todayIso()),
  setStatus: (req, item, status) =>
    changes.setStatus(req.db, req.project.id, item.id, status, todayIso()),
});

module.exports = router;
