const express = require('express');
const decisions = require('../services/decisions');
const sh = require('../services/stakeholders');
const history = require('../services/history');
const references = require('../services/references');
const { todayIso } = require('../lib/format');
const { oneOf, str, sortLink } = require('../lib/url');
const { mountRegister, sourceModel, linkSource } = require('./crud');

const router = express.Router();
const BASE = '/entscheidungen';

function listModel(req, raw) {
  const db = req.db;
  const query = {
    ansicht: oneOf(raw.ansicht, Object.keys(decisions.VIEWS), 'offen'),
    q: str(raw.q),
    faellig: oneOf(raw.faellig, ['1']),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, decisions.SORT_KEYS, 'due'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'asc'),
  };
  const rows = decisions.listItems(db, req.project.id, todayIso(), {
    view: query.ansicht,
    q: query.q,
    faellig: query.faellig === '1',
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    counts: decisions.viewCounts(db, req.project.id),
    statusOptions: decisions.STATUSES,
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(BASE, query),
  };
}

function formModel(req, extra = {}) {
  const db = req.db;
  return {
    personOptions: [
      { value: '', label: '– nicht festgelegt –' },
      ...sh.stakeholderOptions(db, req.project.id),
    ],
    statusOptions: decisions.STATUSES.map((s) => ({ value: s, label: s })),
    // Markierung „empfohlen“ für den Status, mit dem das Formular geöffnet wird
    recommended:
      decisions.recommendedFields[extra.values?.status] ||
      decisions.recommendedFields.vorgeschlagen,
    supersedeOptions: [
      { value: '', label: '– keine –' },
      ...decisions.decisionOptions(db, req.project.id, extra.item?.id ?? null),
    ],
    ...sourceModel(req),
    ...extra,
  };
}

function showModel(req, extra = {}) {
  const db = req.db;
  const item = decisions
    .listItems(db, req.project.id, todayIso(), {
      view: 'alle',
      archived: Boolean(req.item.archived_at),
    })
    .find((d) => d.id === req.item.id);
  // Entscheidungen, die durch diese hier ersetzt wurden
  const replaced = db
    .prepare(
      'SELECT id, code, title FROM decisions WHERE project_id = ? AND superseded_by_id = ? ORDER BY id',
    )
    .all(req.project.id, item.id);
  return {
    title: `${item.code} ${item.title}`,
    item,
    replaced,
    refs: references.forEntity(db, req.project.id, 'decision', item.id),
    refEntity: { type: 'decision', id: item.id },
    changes: history.getHistory(db, 'decision', item.id, 40),
    statusOptions: decisions.STATUSES,
    ...extra,
  };
}

mountRegister(router, {
  base: BASE,
  view: 'entscheidungen',
  tableId: 'decision-table',
  plural: 'Entscheidungslog',
  newTitle: 'Neue Entscheidung',
  notFound: 'Diese Entscheidung gibt es nicht.',
  msg: {
    created: 'Entscheidung angelegt.',
    saved: 'Entscheidung gespeichert.',
    archived: 'Entscheidung archiviert. Sie lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Entscheidung wiederhergestellt.',
  },
  svc: decisions,
  schema: decisions.decisionSchema,
  listModel,
  formModel,
  showModel,
  newValues: () => ({ status: 'vorgeschlagen', decider_id: '', superseded_by_id: '' }),
  toFormValues: (d) => ({
    ...d,
    decider_id: d.decider_id ?? '',
    superseded_by_id: d.superseded_by_id ?? '',
  }),
  validate: (req, data, item) => {
    const err = decisions.checkSuperseded(
      req.db,
      req.project.id,
      item?.id ?? null,
      data.superseded_by_id,
    );
    return err ? { superseded_by_id: err } : null;
  },
  create: (req, data) => decisions.create(req.db, req.project.id, data, todayIso()),
  update: (req, item, data) => decisions.update(req.db, req.project.id, item.id, data, todayIso()),
  setStatus: (req, item, status) =>
    decisions.setStatus(req.db, req.project.id, item.id, status, todayIso()),
  afterCreate: (req, id) => linkSource(req, 'decision', id),
});

module.exports = router;
