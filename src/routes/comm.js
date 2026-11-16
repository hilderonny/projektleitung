// Kommunikationsplan: drei Ansichten (Regeltermine, Berichtswesen, Stakeholder) mit eigenen Routern.
const express = require('express');
const comm = require('../services/comm');
const sh = require('../services/stakeholders');
const history = require('../services/history');
const references = require('../services/references');
const { parseForm } = require('../lib/validate');
const { todayIso, formatDate } = require('../lib/format');
const { oneOf, str, sortLink, currentQuery } = require('../lib/url');
const { notFound, isHtmx } = require('../lib/http');
const { mountRegister } = require('./crud');

// Gemeinsam für alle drei Tabs: fällige Berichte und Lücken bei Stakeholdern
function tabModel(req, active) {
  const db = req.app.locals.db;
  const due = comm.dueReports(db, req.project.id, todayIso());
  return {
    activeTab: active,
    dueReports: due,
    gapCount: comm.stakeholderGapCount(db, req.project.id),
  };
}

// --- Hub ---
const hub = express.Router();
hub.get('/kommunikation', (req, res) => res.redirect('/kommunikation/termine'));

// --- Regeltermine ---
const events = express.Router();
const EV = '/kommunikation/termine';

function eventListModel(req, raw) {
  const db = req.app.locals.db;
  const query = {
    q: str(raw.q),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, ['code', 'title', 'rhythm', 'last'], 'code'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'asc'),
  };
  const rows = comm.listEvents(db, req.project.id, {
    q: query.q,
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    total: comm.events.all(db, req.project.id).length,
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(EV, query),
    ...tabModel(req, 'termine'),
  };
}

mountRegister(events, {
  base: EV,
  view: 'kommunikation/termine',
  tableId: 'event-table',
  plural: 'Kommunikationsplan',
  newTitle: 'Neuer Regeltermin',
  notFound: 'Diesen Regeltermin gibt es nicht.',
  msg: {
    created: 'Regeltermin angelegt.',
    saved: 'Regeltermin gespeichert.',
    archived: 'Regeltermin archiviert. Er lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Regeltermin wiederhergestellt.',
  },
  svc: comm.events,
  schema: comm.eventSchema,
  listModel: eventListModel,
  formModel: (req, extra = {}) => ({ rhythmOptions: comm.rhythmOptions, ...extra }),
  showModel: (req, extra = {}) => {
    const db = req.app.locals.db;
    const item = comm.getEvent(db, req.project.id, req.item.id);
    return {
      title: `${item.code} ${item.title}`,
      item,
      refs: references.forEntity(db, req.project.id, 'comm_event', item.id),
      refEntity: { type: 'comm_event', id: item.id },
      changes: history.getHistory(db, 'comm_event', item.id, 40),
      ...extra,
    };
  },
  newValues: () => ({ rhythm: '' }),
  toFormValues: (e) => ({ ...e, duration_min: e.duration_min ?? '' }),
  create: (req, data) => comm.events.create(req.app.locals.db, req.project.id, data),
  update: (req, item, data) => comm.events.patch(req.app.locals.db, req.project.id, item.id, data),
  setStatus: () => false,
});

// --- Berichtswesen ---
const reports = express.Router();
const RP = '/kommunikation/berichte';

function reportListModel(req, raw) {
  const db = req.app.locals.db;
  const query = {
    q: str(raw.q),
    sicht: oneOf(raw.sicht, ['faellig']),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, comm.REPORT_SORT_KEYS, 'due'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'asc'),
  };
  const rows = comm.listReports(db, req.project.id, todayIso(), {
    q: query.q,
    view: query.sicht,
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    total: comm.reports.all(db, req.project.id).length,
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(RP, query),
    ...tabModel(req, 'berichte'),
  };
}

const reportForm = (req, extra = {}) => ({
  rhythmOptions: comm.rhythmOptions,
  personOptions: [
    { value: '', label: '– nicht festgelegt –' },
    ...sh.stakeholderOptions(req.app.locals.db, req.project.id),
  ],
  ...extra,
});

mountRegister(reports, {
  base: RP,
  view: 'kommunikation/berichte',
  tableId: 'report-table',
  plural: 'Berichtswesen',
  newTitle: 'Neuer Bericht',
  notFound: 'Diesen Bericht gibt es nicht.',
  msg: {
    created: 'Bericht angelegt.',
    saved: 'Bericht gespeichert.',
    archived: 'Bericht archiviert. Er lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Bericht wiederhergestellt.',
  },
  svc: comm.reports,
  schema: comm.reportSchema,
  listModel: reportListModel,
  formModel: reportForm,
  showModel: (req, extra = {}) => {
    const db = req.app.locals.db;
    const item = comm.getReport(db, req.project.id, req.item.id, todayIso());
    return {
      title: `${item.code} ${item.title}`,
      item,
      refs: references.forEntity(db, req.project.id, 'comm_report', item.id),
      refEntity: { type: 'comm_report', id: item.id },
      changes: history.getHistory(db, 'comm_report', item.id, 40),
      ...extra,
    };
  },
  newValues: () => ({ rhythm: '', sender_id: '' }),
  toFormValues: (r) => ({
    ...r,
    sender_id: r.sender_id ?? '',
    interval_days: r.interval_days ?? '',
  }),
  validate: (req, data) => {
    const err = comm.checkSender(req.app.locals.db, req.project.id, data.sender_id);
    return err ? { sender_id: err } : null;
  },
  create: (req, data) => comm.reports.create(req.app.locals.db, req.project.id, data),
  update: (req, item, data) => comm.reports.patch(req.app.locals.db, req.project.id, item.id, data),
  setStatus: () => false,
});

// "Jetzt versendet": letzter Versand = heute (Liste: Neurendern, sonst zurück zur Seite)
reports.post(`${RP}/:id/versendet`, (req, res) => {
  comm.markSent(req.app.locals.db, req.project.id, req.item.id, todayIso());
  if (!isHtmx(req)) {
    res.flash(`Versand vom ${formatDate(todayIso())} vermerkt.`);
    return res.redirect(req.get('referer') || `${RP}/${req.item.id}`);
  }
  if (req.get('hx-target') === 'report-table')
    return res.render('kommunikation/berichte/_table', reportListModel(req, currentQuery(req)));
  res.set('HX-Refresh', 'true').status(204).end();
});

// --- Kommunikation je Stakeholder ---
const stakeholders = express.Router();
const SK = '/kommunikation/stakeholder';

stakeholders.get(SK, (req, res) => {
  const db = req.app.locals.db;
  const query = { q: str(req.query.q), luecken: oneOf(req.query.luecken, ['1']) };
  res.render('kommunikation/stakeholder/list', {
    title: 'Kommunikation je Stakeholder',
    query,
    rows: comm.listStakeholders(db, req.project.id, {
      q: query.q,
      onlyGaps: query.luecken === '1',
    }),
    totalStakeholders: sh.stakeholderOptions(db, req.project.id).length,
    ...tabModel(req, 'stakeholder'),
  });
});

stakeholders.param('sid', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const row = comm.getStakeholderComm(req.app.locals.db, req.project.id, Number(id));
  if (!row) return next(notFound('Diesen Stakeholder gibt es nicht.'));
  req.stakeholderComm = row;
  next();
});

function skForm(req, res, values, errors, status = 200) {
  res.status(status).render('kommunikation/stakeholder/form', {
    title: `Kommunikation: ${req.stakeholderComm.label}`,
    row: req.stakeholderComm,
    values,
    errors,
    personOptions: [
      { value: '', label: '– nicht festgelegt –' },
      ...sh.stakeholderOptions(req.app.locals.db, req.project.id),
    ],
    changes: history
      .getHistory(req.app.locals.db, 'stakeholder', req.stakeholderComm.stakeholder.id, 30)
      .filter((c) => c.field.startsWith('Kommunikation')),
  });
}

stakeholders.get(`${SK}/:sid`, (req, res) => {
  const c = req.stakeholderComm.comm;
  skForm(
    req,
    res,
    c ? { ...c, responsible_id: c.responsible_id ?? '' } : { responsible_id: '' },
    {},
  );
});

stakeholders.post(`${SK}/:sid`, (req, res) => {
  const { data, errors, values } = parseForm(comm.stakeholderCommSchema, req.body);
  const personErr = data
    ? comm.checkSender(req.app.locals.db, req.project.id, data.responsible_id)
    : null;
  if (errors || personErr)
    return skForm(
      req,
      res,
      values ?? req.body,
      { ...errors, ...(personErr && { responsible_id: personErr }) },
      422,
    );
  comm.saveStakeholderComm(
    req.app.locals.db,
    req.project.id,
    req.stakeholderComm.stakeholder.id,
    data,
  );
  res.flash('Kommunikation gespeichert.');
  res.redirect(SK);
});

module.exports = { hub, events, reports, stakeholders };
