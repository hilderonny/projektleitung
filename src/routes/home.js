const express = require('express');
const projects = require('../services/projects');
const cockpit = require('../services/cockpit');
const { diffDays, todayIso } = require('../lib/format');

const router = express.Router();

router.get('/', (req, res) => {
  const p = req.project;
  const db = req.app.locals.db;
  const today = todayIso();
  const facts = {
    daysToEnd: p.end_date ? diffDays(today, p.end_date) : null,
    daysSinceStart: p.start_date ? diffDays(p.start_date, today) : null,
  };
  const criteria = projects.listCriteria(db, p.id);
  const steps = [
    {
      done: Boolean(p.client && p.manager && p.start_date && p.end_date),
      title: 'Eckdaten erfassen',
      text: 'Auftraggeber, Projektleitung, Start und Ende, Budgetrahmen.',
      href: '/projekt/bearbeiten',
    },
    {
      done: Boolean(p.main_goal) && criteria.length > 0,
      title: 'Ziel und Erfolgskriterien festhalten',
      text: 'Ein Satz Hauptziel und mindestens ein messbares Kriterium.',
      href: '/projekt/bearbeiten',
    },
    {
      done: Boolean(p.scope_in) && Boolean(p.scope_out),
      title: 'Umfang abgrenzen',
      text: 'Was ist enthalten, was ausdrücklich nicht?',
      href: '/projekt/bearbeiten',
    },
  ];
  const dash = cockpit.build(db, p, today, { backupDir: req.app.locals.config?.backupDir });
  res.render('home', {
    title: 'Startseite',
    facts,
    steps,
    stepsOpen: steps.some((s) => !s.done),
    dash,
  });
});

router.get('/hilfe', (req, res) => res.render('hilfe', { title: 'Hilfe' }));

module.exports = router;
