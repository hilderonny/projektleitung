// Heads-up-Notizen fürs Dashboard: anlegen, bearbeiten, erledigen (htmx), archivieren.
const express = require('express');
const headsup = require('../services/headsup');
const { parseForm } = require('../lib/validate');
const { todayIso } = require('../lib/format');
const { oneOf, str } = require('../lib/url');
const { notFound, isHtmx } = require('../lib/http');

const router = express.Router();
const BASE = '/heads-up';
const VIEWS = ['aktiv', 'erledigt', 'abgelaufen', 'alle'];

function listModel(req, query = req.query) {
  const db = req.app.locals.db;
  const q = {
    ansicht: oneOf(query.ansicht, VIEWS, 'aktiv'),
    archiv: oneOf(query.archiv, ['1']),
    q: str(query.q),
  };
  return {
    query: q,
    rows: headsup.list(db, req.project.id, todayIso(), {
      view: q.ansicht,
      archived: Boolean(q.archiv),
      q: q.q,
    }),
    counts: headsup.counts(db, req.project.id, todayIso()),
  };
}

router.get(BASE, (req, res) =>
  res.render('headsup/list', { title: 'Heads-up', values: {}, errors: {}, ...listModel(req) }),
);

router.post(BASE, (req, res) => {
  const { data, errors, values } = parseForm(headsup.headsUpSchema, req.body);
  if (errors)
    return res.status(422).render('headsup/list', {
      title: 'Heads-up',
      values,
      errors,
      ...listModel(req, {}),
    });
  headsup.create(req.app.locals.db, req.project.id, data);
  res.flash('Notiz angelegt. Sie steht jetzt im Dashboard.');
  res.redirect(BASE);
});

router.param('id', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const n = headsup.get(req.app.locals.db, req.project.id, Number(id));
  if (!n) return next(notFound('Diese Notiz gibt es nicht.'));
  req.note = n;
  next();
});

router.get(`${BASE}/:id/bearbeiten`, (req, res) =>
  res.render('headsup/form', {
    title: 'Notiz bearbeiten',
    note: req.note,
    values: req.note,
    errors: {},
  }),
);

router.post(`${BASE}/:id/bearbeiten`, (req, res) => {
  const { data, errors, values } = parseForm(headsup.headsUpSchema, req.body);
  if (errors)
    return res
      .status(422)
      .render('headsup/form', { title: 'Notiz bearbeiten', note: req.note, values, errors });
  headsup.update(req.app.locals.db, req.project.id, req.note.id, data);
  res.flash('Notiz gespeichert.');
  res.redirect(BASE);
});

// Erledigt-Schalter (htmx: Seite lädt mit gleichem Filter neu)
router.post(`${BASE}/:id/erledigt`, (req, res) => {
  const done = req.body.done !== '0';
  headsup.setDone(req.app.locals.db, req.project.id, req.note.id, done);
  if (!isHtmx(req)) return res.redirect(BASE);
  res.set('HX-Refresh', 'true').status(204).end(); // Tab-Zähler und Liste bleiben konsistent
});

router.post(`${BASE}/:id/archivieren`, (req, res) => {
  headsup.setArchived(req.app.locals.db, req.project.id, req.note.id, true);
  res.flash('Notiz archiviert.');
  res.redirect(BASE);
});

router.post(`${BASE}/:id/wiederherstellen`, (req, res) => {
  headsup.setArchived(req.app.locals.db, req.project.id, req.note.id, false);
  res.flash('Notiz wiederhergestellt.');
  res.redirect(BASE);
});

module.exports = router;
