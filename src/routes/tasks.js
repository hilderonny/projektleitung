const express = require('express');
const tasks = require('../services/tasks');
const sh = require('../services/stakeholders');
const history = require('../services/history');
const references = require('../services/references');
const { todayIso } = require('../lib/format');
const { oneOf, str, idParam, sortLink } = require('../lib/url');
const { mountRegister } = require('./crud');

const router = express.Router();
const BASE = '/aufgaben';

function listModel(req, raw) {
  const db = req.app.locals.db;
  const today = todayIso();
  const query = {
    q: str(raw.q),
    sicht: oneOf(raw.sicht, tasks.VIEWS),
    status: oneOf(raw.status, tasks.STATUSES),
    verantwortlich: idParam(raw.verantwortlich),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, tasks.SORT_KEYS, 'due'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'asc'),
  };
  const rows = tasks.listItems(db, req.project.id, today, {
    q: query.q,
    status: query.status,
    view: query.sicht,
    responsible: query.verantwortlich,
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    groups: query.sicht === 'verantwortlich' ? tasks.groupByResponsible(rows) : null,
    counts: tasks.viewCounts(db, req.project.id, today),
    statusOptions: tasks.STATUSES,
    personOptions: [{ value: '', label: 'alle' }, ...sh.stakeholderOptions(db, req.project.id)],
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(BASE, query),
  };
}

// "Aufgabe anlegen" aus einem anderen Objekt: ?von=raid_item:12
function parseSource(req, raw) {
  const m = /^([a-z_]+):(\d+)$/.exec(String(raw || ''));
  return m ? references.describe(req.app.locals.db, req.project.id, m[1], Number(m[2])) : null;
}

function formModel(req, extra = {}) {
  const sourceRaw = req.body?.von ?? req.query.von ?? '';
  return {
    personOptions: [
      { value: '', label: '– nicht festgelegt –' },
      ...sh.stakeholderOptions(req.app.locals.db, req.project.id),
    ],
    statusOptions: tasks.STATUSES.map((s) => ({ value: s, label: s })),
    source: parseSource(req, sourceRaw),
    sourceRaw: String(sourceRaw),
    ...extra,
  };
}

function showModel(req, extra = {}) {
  const db = req.app.locals.db;
  const t = tasks
    .listItems(db, req.project.id, todayIso(), { archived: Boolean(req.item.archived_at) })
    .find((r) => r.id === req.item.id);
  return {
    title: `${req.item.code} ${req.item.title}`,
    item: t,
    refs: references.forEntity(db, req.project.id, 'task', req.item.id),
    refEntity: { type: 'task', id: req.item.id },
    changes: history.getHistory(db, 'task', req.item.id, 40),
    statusOptions: tasks.STATUSES,
    ...extra,
  };
}

mountRegister(router, {
  base: BASE,
  view: 'aufgaben',
  tableId: 'task-table',
  plural: 'Aufgaben',
  newTitle: 'Neue Aufgabe',
  notFound: 'Diese Aufgabe gibt es nicht.',
  msg: {
    created: 'Aufgabe angelegt.',
    saved: 'Aufgabe gespeichert.',
    archived: 'Aufgabe archiviert. Sie lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Aufgabe wiederhergestellt.',
  },
  svc: tasks,
  schema: tasks.taskSchema,
  listModel,
  formModel,
  showModel,
  newValues: (req) => ({
    status: 'offen',
    responsible_id: '',
    due_date: str(req.query.faellig, 10),
  }),
  toFormValues: (t) => ({ ...t, responsible_id: t.responsible_id ?? '' }),
  create: (req, data) => tasks.create(req.app.locals.db, req.project.id, data),
  update: (req, item, data) => tasks.update(req.app.locals.db, req.project.id, item.id, data),
  setStatus: (req, item, status) =>
    tasks.setStatus(req.app.locals.db, req.project.id, item.id, status),
  afterCreate: (req, id) => {
    const source = parseSource(req, req.body.von);
    if (source) references.linkByCode(req.app.locals.db, req.project.id, 'task', id, source.code);
  },
});

module.exports = router;
