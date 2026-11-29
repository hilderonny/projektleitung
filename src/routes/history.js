// Änderungsverlauf je Objekt aus dem Prüfprotokoll. htmx lädt nur den Inhalt der aufklappbaren
// Sektion (partials/_history.njk); ohne JavaScript öffnet der Link die eigene Seite.
const express = require('express');
const auditview = require('../services/auditview');
const { REGISTRY } = require('../services/references');

const router = express.Router();

// Rücksprung auf die Detailseite des Objekts
function backUrl(type, id) {
  if (REGISTRY[type]) return REGISTRY[type].url(id);
  return { project: '/projekt' }[type] ?? '/';
}

router.get('/verlauf/:type/:id', (req, res, next) => {
  const { type } = req.params;
  const id = Number(req.params.id);
  if (!auditview.tableOf(type) || !/^\d+$/.test(req.params.id)) return next();
  const label = auditview.objectLabel(req.db, type, id);
  if (!label) return next();
  const history = auditview.entityHistory(req.db, type, id);
  if (req.get('HX-Request')) return res.render('partials/_history_body.njk', history);
  return res.render('verlauf', {
    title: `Änderungsverlauf ${label}`,
    objectLabel: label,
    backUrl: backUrl(type, id),
    ...history,
  });
});

module.exports = router;
