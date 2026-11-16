// Wöchentlicher Review-Assistent: Checkliste abhaken, abschließen, Wochenrückblick vorbereiten.
const express = require('express');
const { backupDirFor } = require('../services/backup');
const review = require('../services/review');
const status = require('../services/status');
const { todayIso } = require('../lib/format');
const { notFound, isHtmx } = require('../lib/http');

const router = express.Router();

function listModel(req, run) {
  const db = req.db;
  const today = todayIso();
  const figs = review.figures(db, req.project, today, {
    backupDir: backupDirFor(req.app.locals.config?.backupDir, req.project.uid),
  });
  return {
    run,
    items: review.ITEMS.map((i) => ({
      ...i,
      figure: figs[i.key],
      checked: Boolean(run?.checked.includes(i.key)),
    })),
    checkedCount: run?.checked.length ?? 0,
    total: review.ITEMS.length,
  };
}

router.get('/review', (req, res) => {
  const db = req.db;
  const today = todayIso();
  const run = review.currentRun(db, req.project.id);
  res.render('review/index', {
    title: 'Wöchentliche Review',
    state: status.weeklyReviewState(review.lastCompletedOn(db, req.project.id), today),
    runs: review.listRuns(db, req.project.id).filter((r) => !r.open),
    ...listModel(req, run),
  });
});

router.post('/review/start', (req, res) => {
  review.start(req.db, req.project.id, todayIso());
  res.redirect('/review');
});

router.param('id', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const run = review.getRun(req.db, req.project.id, Number(id));
  if (!run) return next(notFound('Diesen Review-Durchlauf gibt es nicht.'));
  req.run = run;
  next();
});

// Punkt abhaken (htmx: die Liste rendert sich neu)
router.post('/review/:id/punkt', (req, res) => {
  const db = req.db;
  if (!review.toggle(db, req.project.id, req.run.id, String(req.body.key || '')))
    throw notFound('Dieser Punkt kann nicht geändert werden.');
  if (!isHtmx(req)) return res.redirect('/review');
  const run = review.getRun(db, req.project.id, req.run.id);
  res.render('review/_list', listModel(req, run));
});

router.post('/review/:id/abschliessen', (req, res) => {
  const db = req.db;
  if (!req.run.open) throw notFound('Dieser Durchlauf ist bereits abgeschlossen.');
  review.complete(db, req.project, req.run.id, todayIso());
  res.flash(
    'Review abgeschlossen. Der Wochenrückblick ist vorbereitet: Bitte prüfen, ergänzen und speichern.',
  );
  res.redirect(`/tagebuch/neu?art=woche&review=${req.run.id}`);
});

router.get('/review/:id', (req, res) => {
  const items = review.ITEMS.map((i) => ({ ...i, checked: req.run.checked.includes(i.key) }));
  res.render('review/show', { title: 'Review-Durchlauf', run: req.run, items });
});

module.exports = router;
