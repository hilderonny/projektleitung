const express = require('express');
const raci = require('../services/raci');
const sh = require('../services/stakeholders');
const { z, text, optionalId, parseForm } = require('../lib/validate');
const { notFound, isHtmx } = require('../lib/http');

const router = express.Router();

const columnSchema = z
  .object({ stakeholder_id: optionalId, label: text(100) })
  .refine((d) => d.stakeholder_id || d.label, {
    path: ['label'],
    message: 'Bitte einen Stakeholder wählen oder eine Rolle benennen.',
  });

const CELL_OPTIONS = [
  { value: '', label: '–' },
  { value: 'R', label: 'R' },
  { value: 'A', label: 'A' },
  { value: 'A/R', label: 'A/R' },
  { value: 'C', label: 'C' },
  { value: 'I', label: 'I' },
];

function model(req, extra = {}) {
  const db = req.app.locals.db;
  return {
    ...raci.getMatrix(db, req.project.id),
    cellOptions: CELL_OPTIONS,
    stakeholderOptions: [
      { value: '', label: '– Stakeholder wählen (optional) –' },
      ...sh.stakeholderOptions(db, req.project.id),
    ],
    ...extra,
  };
}

router.get('/raci', (req, res) => {
  res.render('raci/index', { title: 'RACI-Matrix', ...model(req) });
});

// Zelle setzen: htmx rendert nur die Matrix neu, sonst Weiterleitung
router.post('/raci/zelle/:wp/:col', (req, res) => {
  const result = raci.setCell(
    req.app.locals.db,
    req.project.id,
    Number(req.params.wp),
    Number(req.params.col),
    String(req.body.value ?? ''),
  );
  if (!result.ok) throw notFound(result.error);
  if (isHtmx(req)) return res.render('raci/_matrix', model(req));
  res.redirect('/raci');
});

router.post('/raci/spalten', (req, res) => {
  const db = req.app.locals.db;
  const { data, errors, values } = parseForm(columnSchema, req.body);
  let problem = errors;
  if (!problem && data.stakeholder_id) {
    const s = sh.getStakeholder(db, req.project.id, data.stakeholder_id, '1970-01-01');
    if (!s || s.archived_at) problem = { label: 'Diesen Stakeholder gibt es nicht.' };
    else if (raci.listColumns(db, req.project.id).some((c) => c.stakeholder_id === s.id))
      problem = { stakeholder_id: `${s.code} steht schon als Spalte in der Matrix.` };
  }
  if (problem) {
    return res.status(422).render('raci/index', {
      title: 'RACI-Matrix',
      ...model(req, { colErrors: problem, colValues: values }),
    });
  }
  raci.addColumn(db, req.project.id, data);
  res.flash('Spalte hinzugefügt.');
  res.redirect('/raci');
});

router.post('/raci/spalten/:id/entfernen', (req, res) => {
  if (!raci.archiveColumn(req.app.locals.db, req.project.id, Number(req.params.id)))
    throw notFound('Diese Spalte gibt es nicht.');
  res.flash('Spalte aus der Matrix entfernt.');
  res.redirect('/raci');
});

module.exports = router;
