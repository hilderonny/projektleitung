const express = require('express');
const search = require('../services/search');
const { oneOf, str } = require('../lib/url');

const router = express.Router();

// Globale Suche: /suche?q=…&archiv=1&typ=task
router.get('/suche', (req, res) => {
  const types = search.typeOptions();
  const query = {
    q: str(req.query.q, 200),
    archiv: oneOf(req.query.archiv, ['1']),
    typ: oneOf(
      req.query.typ,
      types.map((t) => t.value),
    ),
  };
  const result = search.search(req.app.locals.db, req.project.id, query.q, {
    archived: query.archiv === '1',
    type: query.typ,
  });
  res.render('suche', { title: query.q ? `Suche: ${query.q}` : 'Suche', query, result, types });
});

module.exports = router;
