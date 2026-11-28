const express = require('express');
const interfaces = require('../services/interfaces');
const sh = require('../services/stakeholders');
const history = require('../services/history');
const references = require('../services/references');
const { todayIso } = require('../lib/format');
const { oneOf, str, idParam, sortLink, currentQuery } = require('../lib/url');
const { toOptions, AMPEL_OPTIONS } = require('../lib/options');
const { notFound, isHtmx } = require('../lib/http');
const { mountRegister } = require('./crud');

const BASE = '/schnittstellen';
const QBASE = '/fragen';

// ---------- Schnittstellen ----------
const router = express.Router();

function listModel(req, raw) {
  const db = req.db;
  const query = {
    q: str(raw.q),
    spec: oneOf(raw.spec, interfaces.SPEC_STATUSES),
    impl: oneOf(raw.impl, interfaces.IMPL_STATUSES),
    ampel: oneOf(raw.ampel, ['gruen', 'gelb', 'rot']),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, interfaces.SORT_KEYS, 'code'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'asc'),
  };
  const rows = interfaces.listItems(db, req.project.id, todayIso(), {
    q: query.q,
    spec: query.spec,
    impl: query.impl,
    ampel: query.ampel,
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    total: interfaces.register.all(db, req.project.id).length,
    specStatuses: interfaces.SPEC_STATUSES,
    implStatuses: interfaces.IMPL_STATUSES,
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
    specOptions: toOptions(interfaces.SPEC_STATUSES),
    implOptions: toOptions(interfaces.IMPL_STATUSES),
    ampelOptions: AMPEL_OPTIONS,
    // Markierung „empfohlen“ für den Spezifikationsstatus, mit dem das Formular geöffnet wird
    recommended:
      interfaces.recommendedFields[extra.values?.spec_status] ||
      interfaces.recommendedFields.Entwurf,
    ...extra,
  };
}

function showModel(req, extra = {}) {
  const db = req.db;
  const today = todayIso();
  const item = interfaces.getDetail(db, req.project.id, req.item.id, today);
  return {
    title: `${item.code} ${item.name}`,
    item,
    questionRows: interfaces.listQuestions(db, req.project.id, today, {
      interfaceId: item.id,
      status: 'alle',
    }),
    refs: references.forEntity(db, req.project.id, 'interface', item.id),
    refEntity: { type: 'interface', id: item.id },
    changes: history.getHistory(db, 'interface', item.id, 40),
    implStatuses: interfaces.IMPL_STATUSES,
    specStatuses: interfaces.SPEC_STATUSES,
    ...extra,
  };
}

mountRegister(router, {
  base: BASE,
  view: 'schnittstellen',
  tableId: 'if-table',
  plural: 'Schnittstellen',
  newTitle: 'Neue Schnittstelle',
  notFound: 'Diese Schnittstelle gibt es nicht.',
  msg: {
    created: 'Schnittstelle angelegt.',
    saved: 'Schnittstelle gespeichert.',
    archived: 'Schnittstelle archiviert. Sie lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Schnittstelle wiederhergestellt.',
  },
  svc: interfaces,
  schema: interfaces.interfaceSchema,
  listModel,
  formModel,
  showModel,
  newValues: () => ({ spec_status: 'Entwurf', impl_status: 'offen', responsible_id: '' }),
  toFormValues: (i) => ({
    ...i,
    responsible_id: i.responsible_id ?? '',
    ampel_override: i.ampel_override ?? '',
  }),
  // Eingefrorene Spezifikation: Änderungen nur mit genehmigtem CR
  validate: (req, data, item) =>
    item ? interfaces.checkFrozen(req.db, req.project.id, item, data) : null,
  create: (req, data) => interfaces.create(req.db, req.project.id, data),
  update: (req, item, data) => interfaces.update(req.db, req.project.id, item.id, data),
  // Inline-Status in der Liste: Umsetzung
  setStatus: (req, item, status) =>
    interfaces.setImplStatus(req.db, req.project.id, item.id, status),
});

// Inline-Wechsel des Spezifikationsstatus; aus "eingefroren" heraus nur über das Formular mit CR
router.post(`${BASE}/:id/spezifikation`, (req, res) => {
  const result = interfaces.setSpecStatus(
    req.db,
    req.project.id,
    req.item.id,
    String(req.body.status || ''),
  );
  if (!result.ok) {
    if (!result.frozen) throw notFound('Ungültiger Status.');
    // Sichtbare Rückmeldung statt stiller Ablehnung
    res.flash(
      'Die Spezifikation ist eingefroren. Änderungen sind nur per genehmigtem Änderungsantrag möglich (Bearbeiten, CR-ID angeben).',
      'warn',
    );
    return isHtmx(req)
      ? res.set('HX-Refresh', 'true').status(204).end()
      : res.redirect(req.get('referer') || `${BASE}/${req.item.id}`);
  }
  if (!isHtmx(req)) return res.redirect(req.get('referer') || `${BASE}/${req.item.id}`);
  if (req.get('hx-target') === 'if-table')
    return res.render('schnittstellen/_table', listModel(req, currentQuery(req)));
  res.set('HX-Refresh', 'true').status(204).end();
});

// ---------- Offene Schnittstellenfragen ----------
const qRouter = express.Router();

function qListModel(req, raw) {
  const db = req.db;
  const query = {
    q: str(raw.q),
    status: oneOf(raw.status, [...interfaces.Q_STATUSES, 'alle']),
    schnittstelle: idParam(raw.schnittstelle),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, interfaces.Q_SORT_KEYS, 'due'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'asc'),
  };
  const rows = interfaces.listQuestions(db, req.project.id, todayIso(), {
    q: query.q,
    status: query.status,
    interfaceId: query.schnittstelle,
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    total: interfaces.questions.all(db, req.project.id).length,
    interfaceOptions: [
      { value: '', label: 'alle' },
      ...interfaces.interfaceOptions(db, req.project.id),
    ],
    statusOptions: interfaces.Q_STATUSES,
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(QBASE, query),
  };
}

function qFormModel(req, extra = {}) {
  return {
    interfaceOptions: [
      { value: '', label: '– keine bestimmte –' },
      ...interfaces.interfaceOptions(req.db, req.project.id),
    ],
    statusOptions: toOptions(interfaces.Q_STATUSES),
    recommended:
      interfaces.qRecommendedFields[extra.values?.status] || interfaces.qRecommendedFields.offen,
    ...extra,
  };
}

function qShowModel(req, extra = {}) {
  const db = req.db;
  const item = interfaces
    .listQuestions(db, req.project.id, todayIso(), {
      status: 'alle',
      archived: Boolean(req.item.archived_at),
    })
    .find((q) => q.id === req.item.id);
  return {
    title: `${item.code} ${item.question}`,
    item,
    refs: references.forEntity(db, req.project.id, 'interface_question', item.id),
    refEntity: { type: 'interface_question', id: item.id },
    changes: history.getHistory(db, 'interface_question', item.id, 40),
    statusOptions: interfaces.Q_STATUSES,
    ...extra,
  };
}

mountRegister(qRouter, {
  base: QBASE,
  view: 'fragen',
  tableId: 'question-table',
  plural: 'Offene Schnittstellenfragen',
  newTitle: 'Neue Schnittstellenfrage',
  notFound: 'Diese Frage gibt es nicht.',
  msg: {
    created: 'Frage angelegt.',
    saved: 'Frage gespeichert.',
    archived: 'Frage archiviert. Sie lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Frage wiederhergestellt.',
  },
  svc: { get: interfaces.questions.get, setArchived: interfaces.questions.setArchived },
  schema: interfaces.questionSchema,
  listModel: qListModel,
  formModel: qFormModel,
  showModel: qShowModel,
  newValues: (req) => ({ status: 'offen', interface_id: idParam(req.query.schnittstelle) }),
  toFormValues: (q) => ({ ...q, interface_id: q.interface_id ?? '' }),
  validate: (req, data) => {
    const err = interfaces.checkInterface(req.db, req.project.id, data.interface_id);
    return err ? { interface_id: err } : null;
  },
  create: (req, data) => interfaces.questions.create(req.db, req.project.id, data),
  update: (req, item, data) => interfaces.questions.patch(req.db, req.project.id, item.id, data),
  setStatus: (req, item, status) =>
    interfaces.setQuestionStatus(req.db, req.project.id, item.id, status),
});

module.exports = { router, qRouter };
