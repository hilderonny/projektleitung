// Ampel-Details mit Überschreibung und die Seite "Lücken & Hinweise".
const express = require('express');
const { backupDirFor } = require('../services/backup');
const cockpit = require('../services/cockpit');
const overrides = require('../services/overrides');
const gaps = require('../services/gaps');
const { DIMENSIONS } = require('../services/status');
const { parseForm } = require('../lib/validate');
const { todayIso } = require('../lib/format');
const { oneOf, str } = require('../lib/url');
const { notFound } = require('../lib/http');

const router = express.Router();

const AMPEL_OPTIONS = [
  { value: 'gruen', label: 'Grün – im Plan' },
  { value: 'gelb', label: 'Gelb – Gefahr, Gegenmaßnahme läuft' },
  { value: 'rot', label: 'Rot – Plan verfehlt, Entscheidung nötig' },
];

router.param('dim', (req, res, next, dim) => {
  if (!overrides.isDimension(dim)) return next(notFound('Diese Ampel gibt es nicht.'));
  req.dim = dim;
  next();
});

function showModel(req, extra = {}) {
  const db = req.db;
  const { ampeln, baseline } = cockpit.ampeln(db, req.project, todayIso());
  const a = ampeln[req.dim];
  return {
    title: `Ampel ${DIMENSIONS[req.dim].label}`,
    dim: a,
    baseline,
    history: overrides.listHistory(db, req.project.id, req.dim),
    ampelOptions: AMPEL_OPTIONS,
    values: { ampel: a.manual ? a.value : a.computed || '', reason: '' },
    errors: {},
    ...extra,
  };
}

router.get('/ampel/:dim', (req, res) => res.render('cockpit/ampel', showModel(req)));

router.post('/ampel/:dim/ueberschreiben', (req, res) => {
  const { data, errors, values } = parseForm(overrides.overrideSchema, req.body);
  if (errors) return res.status(422).render('cockpit/ampel', showModel(req, { errors, values }));
  const db = req.db;
  const { ampeln } = cockpit.ampeln(db, req.project, todayIso());
  overrides.setOverride(db, req.project.id, req.dim, data, ampeln[req.dim].computed);
  res.flash('Ampel überschrieben. Die Begründung steht jetzt im Dashboard.');
  res.redirect(`/ampel/${req.dim}`);
});

router.post('/ampel/:dim/aufheben', (req, res) => {
  const { data } = parseForm(overrides.liftSchema, req.body);
  const ok = overrides.liftOverride(req.db, req.project.id, req.dim, data?.note);
  res.flash(
    ok
      ? 'Überschreibung aufgehoben. Es gilt wieder der berechnete Wert.'
      : 'Es gab keine Überschreibung.',
  );
  res.redirect(`/ampel/${req.dim}`);
});

router.get('/luecken', (req, res) => {
  const query = {
    modul: oneOf(
      req.query.modul,
      gaps.MODULES.map((m) => m.key),
    ),
    q: str(req.query.q),
  };
  const db = req.db;
  const all = gaps.collect(db, req.project, todayIso(), {
    q: query.q,
    backupDir: backupDirFor(req.app.locals.config?.backupDir, req.project.uid),
  });
  const shown = {
    ...all,
    modules: all.modules.filter((m) => !query.modul || m.key === query.modul),
  };
  res.render('cockpit/luecken', { title: 'Lücken & Hinweise', query, all, shown });
});

module.exports = router;
