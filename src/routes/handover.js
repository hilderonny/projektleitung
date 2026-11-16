// Einarbeitung und Vertretung: Übersicht, Übergabeprotokoll, Fundorte von Zugängen.
const express = require('express');
const handover = require('../services/handover');
const { warningText } = require('../lib/secrets');
const { parseForm } = require('../lib/validate');
const { todayIso } = require('../lib/format');
const { oneOf } = require('../lib/url');
const { notFound } = require('../lib/http');
const { lastCompletedOn } = require('../services/reviewlog');

const router = express.Router();
const BASE = '/einarbeitung';

router.get(BASE, (req, res) => {
  const db = req.app.locals.db;
  const archiv = oneOf(req.query.archiv, ['1']);
  const o = handover.overview(db, req.project, todayIso());
  res.render('einarbeitung/index', {
    title: 'Einarbeitung und Vertretung',
    o,
    archiv,
    archivedAccess: archiv ? handover.listAccess(db, req.project.id, { archived: true }) : [],
    archivedHandovers: archiv ? handover.listHandovers(db, req.project.id, { archived: true }) : [],
  });
});

// Nach dem Speichern: Hinweis (Passwort-Verdacht als Warnung, nie als Sperre)
function savedFlash(res, message, secretLabels) {
  if (secretLabels.length) res.flash(`${message} ${warningText(secretLabels)}`, 'warn');
  else res.flash(message);
}

// ---------- Übergabeprotokoll ----------
const handoverForm = (req, extra) => ({
  title: extra.item ? 'Übergabeprotokoll bearbeiten' : 'Übergabeprotokoll anlegen',
  errors: {},
  ...extra,
});

router.get(`${BASE}/uebergabe/neu`, (req, res) => {
  const today = todayIso();
  res.render(
    'einarbeitung/uebergabe_form',
    handoverForm(req, {
      action: `${BASE}/uebergabe/neu`,
      values: {
        handed_over_on: today,
        deputy: req.project.deputy || '',
        status_date: lastCompletedOn(req.app.locals.db, req.project.id) || today,
      },
    }),
  );
});

router.post(`${BASE}/uebergabe/neu`, (req, res) => {
  const { data, errors, values } = parseForm(handover.handoverSchema, req.body);
  if (errors)
    return res
      .status(422)
      .render(
        'einarbeitung/uebergabe_form',
        handoverForm(req, { action: `${BASE}/uebergabe/neu`, values, errors }),
      );
  handover.createHandover(req.app.locals.db, req.project.id, data);
  savedFlash(res, 'Übergabeprotokoll gespeichert.', handover.handoverSecrets(data));
  res.redirect(`${BASE}#uebergabe`);
});

router.param('hid', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const item = handover.getHandover(req.app.locals.db, req.project.id, Number(id));
  if (!item) return next(notFound('Dieses Übergabeprotokoll gibt es nicht.'));
  req.handover = item;
  next();
});

router.get(`${BASE}/uebergabe/:hid/bearbeiten`, (req, res) =>
  res.render(
    'einarbeitung/uebergabe_form',
    handoverForm(req, {
      item: req.handover,
      action: `${BASE}/uebergabe/${req.handover.id}/bearbeiten`,
      values: req.handover,
    }),
  ),
);

router.post(`${BASE}/uebergabe/:hid/bearbeiten`, (req, res) => {
  const { data, errors, values } = parseForm(handover.handoverSchema, req.body);
  if (errors)
    return res.status(422).render(
      'einarbeitung/uebergabe_form',
      handoverForm(req, {
        item: req.handover,
        action: `${BASE}/uebergabe/${req.handover.id}/bearbeiten`,
        values,
        errors,
      }),
    );
  handover.updateHandover(req.app.locals.db, req.project.id, req.handover.id, data);
  savedFlash(res, 'Übergabeprotokoll gespeichert.', handover.handoverSecrets(data));
  res.redirect(`${BASE}#uebergabe`);
});

router.post(`${BASE}/uebergabe/:hid/archivieren`, (req, res) => {
  handover.setHandoverArchived(req.app.locals.db, req.project.id, req.handover.id, true);
  res.flash('Übergabeprotokoll archiviert.');
  res.redirect(BASE);
});

router.post(`${BASE}/uebergabe/:hid/wiederherstellen`, (req, res) => {
  handover.setHandoverArchived(req.app.locals.db, req.project.id, req.handover.id, false);
  res.flash('Übergabeprotokoll wiederhergestellt.');
  res.redirect(`${BASE}#uebergabe`);
});

// ---------- Fundorte von Zugängen ----------
const accessForm = (req, extra) => ({
  title: extra.item ? 'Fundort bearbeiten' : 'Fundort eines Zugangs anlegen',
  errors: {},
  ...extra,
});

router.get(`${BASE}/zugaenge/neu`, (req, res) =>
  res.render(
    'einarbeitung/zugang_form',
    accessForm(req, { action: `${BASE}/zugaenge/neu`, values: {} }),
  ),
);

router.post(`${BASE}/zugaenge/neu`, (req, res) => {
  const { data, errors, values } = parseForm(handover.accessSchema, req.body);
  if (errors)
    return res
      .status(422)
      .render(
        'einarbeitung/zugang_form',
        accessForm(req, { action: `${BASE}/zugaenge/neu`, values, errors }),
      );
  handover.createAccess(req.app.locals.db, req.project.id, data);
  savedFlash(res, 'Fundort gespeichert.', handover.accessSecrets(data));
  res.redirect(`${BASE}#zugaenge`);
});

router.param('aid', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const item = handover.getAccess(req.app.locals.db, req.project.id, Number(id));
  if (!item) return next(notFound('Diesen Fundort gibt es nicht.'));
  req.access = item;
  next();
});

router.get(`${BASE}/zugaenge/:aid/bearbeiten`, (req, res) =>
  res.render(
    'einarbeitung/zugang_form',
    accessForm(req, {
      item: req.access,
      action: `${BASE}/zugaenge/${req.access.id}/bearbeiten`,
      values: req.access,
    }),
  ),
);

router.post(`${BASE}/zugaenge/:aid/bearbeiten`, (req, res) => {
  const { data, errors, values } = parseForm(handover.accessSchema, req.body);
  if (errors)
    return res.status(422).render(
      'einarbeitung/zugang_form',
      accessForm(req, {
        item: req.access,
        action: `${BASE}/zugaenge/${req.access.id}/bearbeiten`,
        values,
        errors,
      }),
    );
  handover.updateAccess(req.app.locals.db, req.project.id, req.access.id, data);
  savedFlash(res, 'Fundort gespeichert.', handover.accessSecrets(data));
  res.redirect(`${BASE}#zugaenge`);
});

router.post(`${BASE}/zugaenge/:aid/archivieren`, (req, res) => {
  handover.setAccessArchived(req.app.locals.db, req.project.id, req.access.id, true);
  res.flash('Fundort archiviert.');
  res.redirect(`${BASE}#zugaenge`);
});

router.post(`${BASE}/zugaenge/:aid/wiederherstellen`, (req, res) => {
  handover.setAccessArchived(req.app.locals.db, req.project.id, req.access.id, false);
  res.flash('Fundort wiederhergestellt.');
  res.redirect(`${BASE}#zugaenge`);
});

module.exports = router;
