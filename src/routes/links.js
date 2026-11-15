// Verknüpfungen setzen und entfernen (gemeinsam für alle Objekte mit Detailseite).
const express = require('express');
const references = require('../services/references');
const { notFound } = require('../lib/http');

const router = express.Router();

// Nur interne Rücksprungziele zulassen (kein Open Redirect)
function safeBack(back, fallback = '/') {
  const b = String(back || '');
  return b.startsWith('/') && !b.startsWith('//') && !b.includes('\\') ? b : fallback;
}

router.post('/verknuepfungen', (req, res) => {
  const { from_type: type, from_id: id, code, back } = req.body;
  if (!references.REGISTRY[type] || !/^\d+$/.test(String(id)))
    throw notFound('Das Ausgangsobjekt gibt es nicht.');
  const result = references.linkByCode(req.app.locals.db, req.project.id, type, Number(id), code);
  if (result.ok) res.flash(`Verknüpft mit ${result.target.code}.`);
  else res.flash(result.error, 'warn');
  res.redirect(safeBack(back) + '#verknuepfungen');
});

router.post('/verknuepfungen/:linkId/entfernen', (req, res) => {
  if (
    !/^\d+$/.test(req.params.linkId) ||
    !references.unlink(req.app.locals.db, req.project.id, Number(req.params.linkId))
  )
    throw notFound('Diese Verknüpfung gibt es nicht.');
  res.flash('Verknüpfung entfernt.');
  res.redirect(safeBack(req.body.back) + '#verknuepfungen');
});

module.exports = { router, safeBack };
