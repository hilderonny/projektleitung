const express = require('express');
const ms = require('../services/milestones');
const sh = require('../services/stakeholders');
const wps = require('../services/workpackages');
const history = require('../services/history');
const references = require('../services/references');
const acceptances = require('../services/acceptances');
const { parseForm } = require('../lib/validate');
const { todayIso } = require('../lib/format');
const { qs, oneOf, currentQuery } = require('../lib/url');
const { notFound, isHtmx } = require('../lib/http');

const router = express.Router();

const SORT_KEYS = ['plan', 'code', 'title', 'deviation', 'ampel'];
const AMPEL_OPTIONS = [
  { value: '', label: 'automatisch berechnet' },
  { value: 'gruen', label: 'Grün – im Plan' },
  { value: 'gelb', label: 'Gelb – Gefahr' },
  { value: 'rot', label: 'Rot – Plan verfehlt' },
];
const STATUS_OPTIONS = ms.STATUSES.map((s) => ({ value: s, label: s }));
const toleranceOf = (req) => req.project.tolerance_days ?? undefined;

// --- Liste ---
function listModel(req, raw) {
  const query = {
    status: oneOf(raw.status, ms.STATUSES),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, SORT_KEYS, 'plan'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'asc'),
  };
  const db = req.app.locals.db;
  const today = todayIso();
  const opts = { toleranceDays: toleranceOf(req) };
  const rows = ms.listWithMeta(db, req.project.id, today, {
    ...opts,
    ...query,
    archived: query.archiv === '1',
  });
  const activeCount = ms.listWithMeta(db, req.project.id, today, opts).length;
  return {
    query,
    rows,
    activeCount,
    recommended: ms.RECOMMENDED,
    statusOptions: ms.STATUSES,
    sort: query.sort,
    dir: query.dir,
    sortUrl: (key) =>
      '/meilensteine' +
      qs({ ...query, sort: key, dir: query.sort === key && query.dir === 'asc' ? 'desc' : 'asc' }),
  };
}

router.get('/meilensteine', (req, res) => {
  res.render('meilensteine/list', { title: 'Meilensteine', ...listModel(req, req.query) });
});

router.get('/meilensteine/historie', (req, res) => {
  res.render('meilensteine/historie', {
    title: 'Terminhistorie',
    history: ms.listHistory(req.app.locals.db, req.project.id),
  });
});

// --- Anlegen ---
function formModel(req, extra = {}) {
  const people = sh.stakeholderOptions(req.app.locals.db, req.project.id);
  return {
    personOptions: [{ value: '', label: '– nicht festgelegt –' }, ...people],
    statusOptions: STATUS_OPTIONS,
    ampelOptions: AMPEL_OPTIONS,
    ...extra,
  };
}

router.get('/meilensteine/neu', (req, res) => {
  res.render(
    'meilensteine/form',
    formModel(req, {
      title: 'Neuer Meilenstein',
      values: { status: 'offen' },
      errors: {},
      action: '/meilensteine/neu',
    }),
  );
});

router.post('/meilensteine/neu', (req, res) => {
  const { data, errors, values } = parseForm(ms.milestoneSchema, req.body);
  if (errors) {
    return res.status(422).render(
      'meilensteine/form',
      formModel(req, {
        title: 'Neuer Meilenstein',
        values,
        errors,
        action: '/meilensteine/neu',
      }),
    );
  }
  const id = ms.createMilestone(req.app.locals.db, req.project.id, data);
  res.flash('Meilenstein angelegt.');
  res.redirect(`/meilensteine/${id}`);
});

// --- Einzelner Meilenstein ---
router.param('id', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const m = ms.getMilestone(req.app.locals.db, req.project.id, Number(id));
  if (!m) return next(notFound('Diesen Meilenstein gibt es nicht.'));
  req.milestone = m;
  next();
});

function showModel(req, extra = {}) {
  const db = req.app.locals.db;
  const m = req.milestone;
  const meta = ms
    .listWithMeta(db, req.project.id, todayIso(), {
      toleranceDays: toleranceOf(req),
      archived: Boolean(m.archived_at),
    })
    .find((r) => r.id === m.id);
  const linked = ms.listLinkedWorkPackages(db, req.project.id, m.id);
  const taken = new Set(linked.map((w) => w.id));
  return {
    title: `${m.code} ${m.title}`,
    m: meta,
    criteriaLines: m.acceptance_criteria,
    linked: wps.listWithMeta(db, req.project.id, todayIso()).filter((w) => taken.has(w.id)),
    wpOptions: [
      { value: '', label: '– Arbeitspaket wählen –' },
      ...wps.workPackageOptions(db, req.project.id, taken),
    ],
    shifts: ms.listHistory(db, req.project.id, m.id),
    acceptances: acceptances.forMilestone(db, req.project.id, m.id, todayIso()),
    retroCount: acceptances.retroCount(db, req.project.id, m.id),
    refs: references.forEntity(db, req.project.id, 'milestone', m.id),
    refEntity: { type: 'milestone', id: m.id },
    changes: history.getHistory(db, 'milestone', m.id, 40),
    statusOptions: ms.STATUSES,
    ...extra,
  };
}

router.get('/meilensteine/:id', (req, res) => {
  res.render('meilensteine/show', showModel(req));
});

function toFormValues(m) {
  return {
    ...m,
    responsible_id: m.responsible_id ?? '',
    acceptance_by_id: m.acceptance_by_id ?? '',
    ampel_override: m.ampel_override ?? '',
    shift_reason: '',
    shift_approved_by: '',
  };
}

router.get('/meilensteine/:id/bearbeiten', (req, res) => {
  res.render(
    'meilensteine/form',
    formModel(req, {
      title: `${req.milestone.code} bearbeiten`,
      m: req.milestone,
      values: toFormValues(req.milestone),
      errors: {},
      action: `/meilensteine/${req.milestone.id}/bearbeiten`,
    }),
  );
});

router.post('/meilensteine/:id/bearbeiten', (req, res) => {
  const fail = (errors, values) =>
    res.status(422).render(
      'meilensteine/form',
      formModel(req, {
        title: `${req.milestone.code} bearbeiten`,
        m: req.milestone,
        values,
        errors,
        action: `/meilensteine/${req.milestone.id}/bearbeiten`,
      }),
    );
  const { data, errors, values } = parseForm(ms.milestoneSchema, req.body);
  if (errors) return fail(errors, values);
  const result = ms.updateMilestone(
    req.app.locals.db,
    req.project.id,
    req.milestone.id,
    data,
    todayIso(),
  );
  if (!result.ok) return fail(result.errors, req.body);
  res.flash(
    result.shifts
      ? 'Meilenstein gespeichert. Die Terminverschiebung steht in der Terminhistorie.'
      : 'Meilenstein gespeichert.',
  );
  res.redirect(`/meilensteine/${req.milestone.id}`);
});

router.post('/meilensteine/:id/status', (req, res) => {
  const ok = ms.setStatus(
    req.app.locals.db,
    req.project.id,
    req.milestone.id,
    String(req.body.status || ''),
  );
  if (!ok) throw notFound('Ungültiger Status.');
  if (!isHtmx(req)) return res.redirect(req.get('referer') || `/meilensteine/${req.milestone.id}`);
  if (req.get('hx-target') === 'ms-table') {
    return res.render('meilensteine/_table', listModel(req, currentQuery(req)));
  }
  res.set('HX-Refresh', 'true').status(204).end();
});

router.post('/meilensteine/:id/archivieren', (req, res) => {
  ms.setArchived(req.app.locals.db, req.project.id, req.milestone.id, true);
  res.flash('Meilenstein archiviert. Er lässt sich unter „Archiv“ wiederherstellen.');
  res.redirect('/meilensteine');
});

router.post('/meilensteine/:id/wiederherstellen', (req, res) => {
  ms.setArchived(req.app.locals.db, req.project.id, req.milestone.id, false);
  res.flash('Meilenstein wiederhergestellt.');
  res.redirect(`/meilensteine/${req.milestone.id}`);
});

router.post('/meilensteine/:id/arbeitspakete', (req, res) => {
  const wpId = Number(req.body.wp_id);
  const ok =
    Number.isInteger(wpId) &&
    wpId > 0 &&
    ms.linkWorkPackage(req.app.locals.db, req.project.id, req.milestone.id, wpId);
  if (ok) res.flash('Voraussetzung verknüpft.');
  else res.flash('Bitte ein Arbeitspaket wählen.', 'warn');
  res.redirect(`/meilensteine/${req.milestone.id}#voraussetzungen`);
});

router.post('/meilensteine/:id/arbeitspakete/:wid/entfernen', (req, res) => {
  ms.unlinkWorkPackage(req.app.locals.db, req.project.id, req.milestone.id, Number(req.params.wid));
  res.flash('Verknüpfung entfernt.');
  res.redirect(`/meilensteine/${req.milestone.id}#voraussetzungen`);
});

module.exports = router;
