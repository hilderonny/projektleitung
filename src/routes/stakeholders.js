const express = require('express');
const sh = require('../services/stakeholders');
const history = require('../services/history');
const { QUADRANTS } = require('../services/status');
const { parseForm } = require('../lib/validate');
const { todayIso, formatNumber } = require('../lib/format');
const { qs, oneOf, str, currentQuery } = require('../lib/url');
const { notFound, isHtmx } = require('../lib/http');

const router = express.Router();

const SORT_KEYS = ['code', 'name', 'influence', 'interest', 'attitude', 'contact'];
const LEVEL_OPTIONS = [
  { value: 'H', label: 'H – hoch' },
  { value: 'M', label: 'M – mittel' },
  { value: 'N', label: 'N – niedrig' },
];
const ATTITUDE_OPTIONS = [
  { value: '+', label: '+ unterstützend' },
  { value: '0', label: '0 neutral' },
  { value: '-', label: '− skeptisch / ablehnend' },
];
const withPlaceholder = (options) => [{ value: '', label: '– bitte wählen –' }, ...options];
const formOptions = {
  levels: LEVEL_OPTIONS,
  attitudes: ATTITUDE_OPTIONS,
  quadrants: Object.values(QUADRANTS),
  statuses: sh.EXPECTATION_STATUS,
};

// --- Register ---
router.get('/stakeholder', (req, res) => {
  const db = req.app.locals.db;
  const query = {
    q: str(req.query.q),
    attitude: oneOf(req.query.attitude, sh.ATTITUDES),
    quadrant: oneOf(req.query.quadrant, Object.keys(QUADRANTS)),
    contact: oneOf(req.query.contact, ['1']),
    archiv: oneOf(req.query.archiv, ['1']),
    sort: oneOf(req.query.sort, SORT_KEYS, 'code'),
    dir: oneOf(req.query.dir, ['asc', 'desc'], 'asc'),
  };
  const list = sh.listStakeholders(db, req.project.id, todayIso(), {
    ...query,
    archived: query.archiv === '1',
  });
  const total = sh.listStakeholders(db, req.project.id, todayIso()).length;
  res.render('stakeholder/list', {
    title: 'Stakeholder',
    list,
    total,
    query,
    sort: query.sort,
    dir: query.dir,
    sortUrl: (key) =>
      '/stakeholder' +
      qs({ ...query, sort: key, dir: query.sort === key && query.dir === 'asc' ? 'desc' : 'asc' }),
    ...formOptions,
  });
});

router.get('/stakeholder/matrix', (req, res) => {
  const list = sh.listStakeholders(req.app.locals.db, req.project.id, todayIso());
  res.render('stakeholder/matrix', {
    title: 'Einfluss-Interesse-Matrix',
    groups: sh.groupByQuadrant(list),
    quadrants: QUADRANTS,
    count: list.length,
  });
});

// --- Erwartungsmanagement (Übersicht über alle Stakeholder) ---
function expectationsView(req, query) {
  const db = req.app.locals.db;
  const stakeholderId = Number(query.s) || null;
  return {
    expectations: sh.listExpectations(db, req.project.id, {
      stakeholderId,
      status: oneOf(query.status, sh.EXPECTATION_STATUS),
    }),
    statuses: sh.EXPECTATION_STATUS,
    scope: stakeholderId || '',
    showWho: !stakeholderId,
  };
}

router.get('/stakeholder/erwartungen', (req, res) => {
  res.render('stakeholder/erwartungen', {
    title: 'Erwartungsmanagement',
    query: { status: oneOf(req.query.status, sh.EXPECTATION_STATUS) },
    ...expectationsView(req, { status: req.query.status }),
    stakeholders: withPlaceholder(sh.stakeholderOptions(req.app.locals.db, req.project.id)),
    formValues: {},
    formErrors: {},
  });
});

router.post('/stakeholder/erwartungen/:eid/status', (req, res) => {
  const db = req.app.locals.db;
  const ok = sh.setExpectationStatus(
    db,
    req.project.id,
    Number(req.params.eid),
    String(req.body.status || ''),
  );
  if (!ok) throw notFound();
  if (!isHtmx(req)) return res.redirect(req.get('referer') || '/stakeholder/erwartungen');
  const cur = currentQuery(req);
  res.render('stakeholder/_erwartungen', {
    ...expectationsView(req, { s: req.query.s, status: cur.status }),
  });
});

router.post('/stakeholder/erwartungen/:eid/entfernen', (req, res) => {
  const row = sh.archiveExpectation(req.app.locals.db, req.project.id, Number(req.params.eid));
  if (!row) throw notFound();
  res.flash('Erwartung entfernt (im Änderungsverlauf nachvollziehbar).');
  res.redirect(req.get('referer') || `/stakeholder/${row.stakeholder_id}`);
});

router.post('/stakeholder/erwartungen', (req, res) => {
  const sid = Number(req.body.stakeholder_id);
  const s = sh.getStakeholder(req.app.locals.db, req.project.id, sid, todayIso());
  const { data, errors, values } = parseForm(sh.expectationSchema, req.body);
  if (!s || errors) {
    return res.status(422).render('stakeholder/erwartungen', {
      title: 'Erwartungsmanagement',
      query: {},
      ...expectationsView(req, {}),
      stakeholders: withPlaceholder(sh.stakeholderOptions(req.app.locals.db, req.project.id)),
      formValues: values,
      formErrors: {
        ...errors,
        ...(s ? {} : { stakeholder_id: 'Bitte einen Stakeholder wählen.' }),
      },
    });
  }
  sh.addExpectation(req.app.locals.db, req.project.id, sid, data);
  res.flash('Erwartung erfasst.');
  res.redirect('/stakeholder/erwartungen');
});

// --- Anlegen ---
router.get('/stakeholder/neu', (req, res) => {
  res.render('stakeholder/form', {
    title: 'Neuer Stakeholder',
    values: { influence: 'M', interest: 'M', attitude: '0' },
    errors: {},
    action: '/stakeholder/neu',
    ...formOptions,
  });
});

router.post('/stakeholder/neu', (req, res) => {
  const { data, errors, values } = parseForm(sh.stakeholderSchema, req.body);
  if (errors) {
    return res.status(422).render('stakeholder/form', {
      title: 'Neuer Stakeholder',
      values,
      errors,
      action: '/stakeholder/neu',
      ...formOptions,
    });
  }
  const id = sh.createStakeholder(req.app.locals.db, req.project.id, data);
  res.flash('Stakeholder angelegt.');
  res.redirect(`/stakeholder/${id}`);
});

// --- Einzelner Stakeholder ---
router.param('id', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const s = sh.getStakeholder(req.app.locals.db, req.project.id, Number(id), todayIso());
  if (!s) return next(notFound('Diesen Stakeholder gibt es nicht.'));
  req.stakeholder = s;
  next();
});

function showModel(req, extra = {}) {
  const db = req.app.locals.db;
  const s = req.stakeholder;
  return {
    title: `${s.code} ${s.label}`,
    s,
    contacts: sh.listContacts(db, s.id),
    changes: history.getHistory(db, 'stakeholder', s.id, 30),
    today: todayIso(),
    ...expectationsView(req, { s: s.id }),
    ...formOptions,
    ...extra,
  };
}

router.get('/stakeholder/:id', (req, res) => {
  res.render('stakeholder/show', showModel(req));
});

function formValues(s) {
  return { ...s, contact_interval_days: formatNumber(s.contact_interval_days) };
}

router.get('/stakeholder/:id/bearbeiten', (req, res) => {
  res.render('stakeholder/form', {
    title: `${req.stakeholder.code} bearbeiten`,
    s: req.stakeholder,
    values: formValues(req.stakeholder),
    errors: {},
    action: `/stakeholder/${req.stakeholder.id}/bearbeiten`,
    ...formOptions,
  });
});

router.post('/stakeholder/:id/bearbeiten', (req, res) => {
  const { data, errors, values } = parseForm(sh.stakeholderSchema, req.body);
  if (errors) {
    return res.status(422).render('stakeholder/form', {
      title: `${req.stakeholder.code} bearbeiten`,
      s: req.stakeholder,
      values,
      errors,
      action: `/stakeholder/${req.stakeholder.id}/bearbeiten`,
      ...formOptions,
    });
  }
  sh.updateStakeholder(req.app.locals.db, req.project.id, req.stakeholder.id, data);
  res.flash('Stakeholder gespeichert.');
  res.redirect(`/stakeholder/${req.stakeholder.id}`);
});

router.post('/stakeholder/:id/archivieren', (req, res) => {
  sh.setArchived(req.app.locals.db, req.project.id, req.stakeholder.id, true);
  res.flash('Stakeholder archiviert. Er lässt sich unter „Archiv“ wiederherstellen.');
  res.redirect('/stakeholder');
});

router.post('/stakeholder/:id/wiederherstellen', (req, res) => {
  sh.setArchived(req.app.locals.db, req.project.id, req.stakeholder.id, false);
  res.flash('Stakeholder wiederhergestellt.');
  res.redirect(`/stakeholder/${req.stakeholder.id}`);
});

router.post('/stakeholder/:id/kontakt', (req, res) => {
  const { data, errors, values } = parseForm(sh.contactSchema, req.body);
  if (errors) {
    return res
      .status(422)
      .render('stakeholder/show', showModel(req, { contactErrors: errors, contactValues: values }));
  }
  sh.addContact(req.app.locals.db, req.project.id, req.stakeholder.id, data);
  res.flash('Kontakt festgehalten.');
  res.redirect(`/stakeholder/${req.stakeholder.id}#kontakt`);
});

router.post('/stakeholder/:id/erwartungen', (req, res) => {
  const { data, errors, values } = parseForm(sh.expectationSchema, req.body);
  if (errors) {
    return res
      .status(422)
      .render('stakeholder/show', showModel(req, { expErrors: errors, expValues: values }));
  }
  sh.addExpectation(req.app.locals.db, req.project.id, req.stakeholder.id, data);
  res.flash('Erwartung erfasst.');
  res.redirect(`/stakeholder/${req.stakeholder.id}#erwartungen`);
});

module.exports = router;
