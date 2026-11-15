const express = require('express');
const projects = require('../services/projects');
const { parseForm } = require('../lib/validate');
const { setCookie } = require('../middleware/context');

const router = express.Router();

router.get('/projekte', (req, res) => {
  const db = req.app.locals.db;
  res.render('projekt/list', {
    title: 'Projekte',
    active: projects.listProjects(db),
    archived: projects.listProjects(db, { archived: true }),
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
  const id = projects.createProject(req.app.locals.db, data);
  setCookie(res, 'pid', String(id));
  res.flash('Projekt angelegt. Ergänze jetzt die Eckdaten.');
  res.redirect('/projekt/bearbeiten');
});

router.post('/projekte/:id/wechseln', (req, res) => {
  const p = projects.getProject(req.app.locals.db, Number(req.params.id));
  if (p && !p.archived_at) setCookie(res, 'pid', String(p.id));
  res.redirect('/');
});

router.post('/projekte/:id/archivieren', (req, res) => {
  projects.setArchived(req.app.locals.db, Number(req.params.id), true);
  res.flash('Projekt archiviert. Es kann unter „Projekte“ wiederhergestellt werden.');
  res.redirect('/projekte');
});

router.post('/projekte/:id/wiederherstellen', (req, res) => {
  projects.setArchived(req.app.locals.db, Number(req.params.id), false);
  res.flash('Projekt wiederhergestellt.');
  res.redirect('/projekte');
});

module.exports = router;
