const express = require('express');
const projects = require('../services/projects');
const { parseForm } = require('../lib/validate');
const { setCookie } = require('../middleware/context');

const router = express.Router();

// Die UID kommt aus der URL: nur gültige UIDs erreichen den Manager
router.param('uid', (req, res, next, uid) => {
  if (!req.projects.isUid(uid)) return next('route');
  return next();
});

router.get('/projekte', (req, res) => {
  res.render('projekt/list', {
    title: 'Projekte',
    active: req.projects.list(),
    archived: req.projects.list({ archived: true }),
  });
});

router.get('/projekte/neu', (req, res) => {
  res.render('projekt/new', {
    title: 'Neues Projekt',
    values: {},
    errors: {},
    first: !req.project,
  });
});

router.post('/projekte', (req, res) => {
  const { data, errors, values } = parseForm(projects.newProjectSchema, req.body);
  if (errors) {
    return res
      .status(422)
      .render('projekt/new', { title: 'Neues Projekt', values, errors, first: !req.project });
  }
  // Eigene Datenbank anlegen; bei einem Fehler bleibt nichts zurück
  const { uid, db } = req.projects.provision();
  try {
    projects.createProject(db, data);
    req.projects.register(uid);
  } catch (err) {
    req.projects.discard(uid);
    throw err;
  }
  setCookie(res, 'pid', uid);
  res.flash('Projekt angelegt. Ergänzen Sie jetzt die Eckdaten.');
  res.redirect('/projekt/bearbeiten');
});

router.post('/projekte/:uid/wechseln', (req, res) => {
  const db = req.projects.get(req.params.uid);
  const p = db && projects.current(db);
  if (p) setCookie(res, 'pid', req.params.uid);
  res.redirect('/');
});

function setArchived(archived) {
  return (req, res, next) => {
    const db = req.projects.get(req.params.uid);
    if (!db) return next();
    projects.setArchived(db, 1, archived);
    req.projects.refresh(req.params.uid);
    res.flash(
      archived
        ? 'Projekt archiviert. Es kann unter „Projekte“ wiederhergestellt werden.'
        : 'Projekt wiederhergestellt.',
    );
    return res.redirect('/projekte');
  };
}

router.post('/projekte/:uid/archivieren', setArchived(true));
router.post('/projekte/:uid/wiederherstellen', setArchived(false));

module.exports = router;
