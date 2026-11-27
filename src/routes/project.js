const express = require('express');
const projects = require('../services/projects');
const history = require('../services/history');
const { parseForm } = require('../lib/validate');
const { todayIso, formatNumber } = require('../lib/format');

const router = express.Router();

function viewModel(req) {
  const db = req.db;
  const p = projects.getProject(db, req.project.id);
  const criteria = projects.listCriteria(db, p.id);
  const constraints = projects.listConstraints(db, p.id);
  return {
    criteria,
    constraints,
    versions: projects.listVersions(db, p.id),
    changes: history.getHistory(db, 'project', p.id, 30),
    hints: projects.hints(p, criteria, constraints),
    recommended: projects.recommendedFields,
  };
}

const renderEdit = (res, values, errors) =>
  res.render('projekt/edit', {
    title: 'Projektauftrag bearbeiten',
    values,
    errors,
    recommended: projects.recommendedFields,
  });

router.get('/projekt', (req, res) => {
  res.render('projekt/show', { title: 'Projektauftrag', ...viewModel(req), today: todayIso() });
});

router.get('/projekt/bearbeiten', (req, res) => renderEdit(res, formValues(req.project), {}));

// Zahlen im deutschen Format ins Formular geben
const NUMERIC = [
  'budget_total',
  'budget_external',
  'effort_internal_pt',
  'tolerance_days',
  'tolerance_budget_pct',
];
function formValues(p) {
  const v = { ...p };
  for (const k of NUMERIC) v[k] = formatNumber(p[k]);
  return v;
}

router.post('/projekt/bearbeiten', (req, res) => {
  const { data, errors, values } = parseForm(projects.projectSchema, req.body);
  if (errors) return renderEdit(res.status(422), values, errors);
  projects.updateProject(req.db, req.project.id, data);
  req.projects.refresh(req.project.uid); // Name, Auftraggeber, PL und Zeitraum in die Registry spiegeln
  res.flash('Projektauftrag gespeichert.');
  res.redirect('/projekt');
});

function subForm(schema, add, label) {
  return (req, res) => {
    const { data, errors, values } = parseForm(schema, req.body);
    if (errors) {
      return res.status(422).render('projekt/show', {
        title: 'Projektauftrag',
        ...viewModel(req),
        today: todayIso(),
        formErrors: errors,
        formValues: values,
        formFor: label,
      });
    }
    add(req.db, req.project.id, data);
    res.flash('Gespeichert.');
    res.redirect('/projekt#' + label);
  };
}

router.post(
  '/projekt/kriterien',
  subForm(projects.criterionSchema, projects.addCriterion, 'kriterien'),
);
router.post(
  '/projekt/rahmen',
  subForm(projects.constraintSchema, projects.addConstraint, 'rahmen'),
);
router.post(
  '/projekt/versionen',
  subForm(projects.versionSchema, projects.addVersion, 'versionen'),
);

router.post('/projekt/kriterien/:id/entfernen', (req, res) => {
  projects.archiveCriterion(req.db, req.project.id, Number(req.params.id));
  res.flash('Kriterium entfernt (im Änderungsverlauf nachvollziehbar).');
  res.redirect('/projekt#kriterien');
});
router.post('/projekt/rahmen/:id/entfernen', (req, res) => {
  projects.archiveConstraint(req.db, req.project.id, Number(req.params.id));
  res.flash('Rahmenbedingung entfernt (im Änderungsverlauf nachvollziehbar).');
  res.redirect('/projekt#rahmen');
});

module.exports = router;
