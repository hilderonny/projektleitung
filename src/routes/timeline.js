const express = require('express');
const timeline = require('../services/timeline');
const { todayIso } = require('../lib/format');
const { str } = require('../lib/url');

const router = express.Router();

// /zeitleiste?typ=meilenstein&typ=abnahme&von=2026-01-01&bis=2026-12-31
router.get('/zeitleiste', (req, res) => {
  const today = todayIso();
  const raw = req.query.typ;
  const result = timeline.build(req.app.locals.db, req.project, today, {
    types: (Array.isArray(raw) ? raw : [raw]).filter((t) => typeof t === 'string'),
    from: str(req.query.von, 10),
    to: str(req.query.bis, 10),
  });
  res.render('zeitleiste', { title: 'Zeitleiste', today, tl: result });
});

module.exports = router;
