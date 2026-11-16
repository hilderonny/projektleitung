const express = require('express');
const acc = require('../services/acceptances');
const sh = require('../services/stakeholders');
const ms = require('../services/milestones');
const history = require('../services/history');
const references = require('../services/references');
const { parseForm } = require('../lib/validate');
const { todayIso } = require('../lib/format');
const { oneOf, str, idParam, sortLink } = require('../lib/url');
const { notFound } = require('../lib/http');
const { mountRegister } = require('./crud');

const router = express.Router();
const BASE = '/abnahmen';

function listModel(req, raw) {
  const db = req.app.locals.db;
  const query = {
    q: str(raw.q),
    ergebnis: oneOf(raw.ergebnis, acc.RESULTS),
    meilenstein: idParam(raw.meilenstein),
    gruppe: oneOf(raw.gruppe, ['meilenstein']),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, acc.SORT_KEYS, 'date'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'desc'),
  };
  const rows = acc.listItems(db, req.project.id, todayIso(), {
    q: query.q,
    result: query.ergebnis,
    milestone: query.meilenstein,
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    groups: query.gruppe === 'meilenstein' ? acc.groupByMilestone(rows) : null,
    total: acc.register.all(db, req.project.id).length,
    resultOptions: acc.RESULTS,
    milestoneOptions: [{ value: '', label: 'alle' }, ...acc.milestoneOptions(db, req.project.id)],
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(BASE, query),
  };
}

function formModel(req, extra = {}) {
  const db = req.app.locals.db;
  const item = extra.item;
  return {
    milestone: item ? ms.getMilestone(db, req.project.id, item.milestone_id) : null,
    milestoneOptions: [
      { value: '', label: '– Meilenstein wählen –' },
      ...acc.milestoneOptions(db, req.project.id),
    ],
    resultOptions: acc.RESULTS.map((r) => ({ value: r, label: r })),
    ...extra,
  };
}

function showModel(req, extra = {}) {
  const db = req.app.locals.db;
  const a = acc.getDetail(db, req.project.id, req.item.id, todayIso());
  return {
    title: `${a.code} Abnahme ${a.milestone ? a.milestone.code : ''}`,
    item: a,
    personOptions: [
      { value: '', label: '– nicht festgelegt –' },
      ...sh.stakeholderOptions(db, req.project.id),
    ],
    criterionResults: acc.CRITERION_RESULTS,
    severities: acc.SEVERITIES,
    resultOptions: acc.RESULTS,
    refs: references.forEntity(db, req.project.id, 'acceptance', a.id),
    refEntity: { type: 'acceptance', id: a.id },
    changes: history.getHistory(db, 'acceptance', a.id, 40),
    ...extra,
  };
}

// Meldung zum geänderten Meilensteinstatus
const milestoneNote = (change) =>
  change ? ` Meilenstein ${change.code} steht jetzt auf „${change.to}“.` : '';

mountRegister(router, {
  base: BASE,
  view: 'abnahmen',
  tableId: 'acceptance-table',
  plural: 'Abnahmen',
  newTitle: 'Neue Abnahme',
  notFound: 'Diese Abnahme gibt es nicht.',
  msg: {
    created: (req) => `Abnahme angelegt.${milestoneNote(req.milestoneChange)}`,
    saved: (req) => `Abnahme gespeichert.${milestoneNote(req.milestoneChange)}`,
    archived: 'Abnahme archiviert. Sie lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Abnahme wiederhergestellt.',
  },
  svc: acc,
  schema: acc.acceptanceSchema,
  // Der Meilenstein steht nach dem Anlegen fest
  body: (req, item) => (item ? { ...req.body, milestone_id: String(item.milestone_id) } : req.body),
  listModel,
  formModel,
  showModel,
  newValues: (req) => {
    const m = ms.getMilestone(req.app.locals.db, req.project.id, idParam(req.query.meilenstein));
    const by = m?.acceptance_by_id
      ? sh
          .stakeholderOptions(req.app.locals.db, req.project.id)
          .find((o) => o.value === m.acceptance_by_id)
      : null;
    return {
      result: 'offen',
      milestone_id: m ? m.id : '',
      acceptance_date: todayIso(),
      acceptor: by ? by.label : '',
    };
  },
  toFormValues: (a) => a,
  validate: (req, data, item) => {
    if (item) return null;
    const err = acc.checkMilestone(req.app.locals.db, req.project.id, data.milestone_id);
    return err ? { milestone_id: err } : null;
  },
  create: (req, data) => {
    const r = acc.create(req.app.locals.db, req.project.id, data);
    req.milestoneChange = r.milestoneChange;
    return r.id;
  },
  update: (req, item, data) => {
    req.milestoneChange = acc.update(
      req.app.locals.db,
      req.project.id,
      item.id,
      data,
    ).milestoneChange;
  },
  setStatus: (req, item, status) =>
    acc.setStatus(req.app.locals.db, req.project.id, item.id, status),
});

// --- Prüfung, Kriterien, Mängel ---
const back = (req) => `${BASE}/${req.item.id}`;

function guard(req, res, next) {
  if (!req.item.archived_at) return next();
  res.flash('Die Abnahme ist archiviert. Bitte zuerst wiederherstellen.', 'warn');
  return res.redirect(back(req));
}

const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

router.post(`${BASE}/:id/pruefung`, guard, (req, res) => {
  const ids = arr(req.body.i_id);
  const rows = ids.map((id, i) => ({
    id: Number(id),
    result: String(arr(req.body.i_result)[i] ?? ''),
    evidence: String(arr(req.body.i_evidence)[i] ?? ''),
    remark: String(arr(req.body.i_remark)[i] ?? ''),
  }));
  const n = acc.saveCriteria(req.app.locals.db, req.project.id, req.item.id, rows);
  res.flash(n ? 'Prüfung gespeichert.' : 'Keine Änderung an der Prüfung.');
  res.redirect(`${back(req)}#pruefung`);
});

router.post(`${BASE}/:id/kriterien`, guard, (req, res) => {
  const { data, errors } = parseForm(acc.criterionSchema, req.body);
  if (errors) res.flash(errors.text, 'warn');
  else {
    acc.addCriterion(req.app.locals.db, req.project.id, req.item.id, data);
    res.flash('Kriterium ergänzt.');
  }
  res.redirect(`${back(req)}#pruefung`);
});

router.post(`${BASE}/:id/maengel`, guard, (req, res) => {
  const db = req.app.locals.db;
  const { data, errors } = parseForm(acc.defectSchema, req.body);
  const personErr = data ? acc.checkPerson(db, req.project.id, data.responsible_id) : null;
  if (errors || personErr) res.flash(Object.values(errors || {})[0] || personErr, 'warn');
  else {
    acc.addDefect(db, req.project.id, req.item.id, data);
    res.flash('Mangel erfasst.');
  }
  res.redirect(`${back(req)}#maengel`);
});

function itemId(req) {
  const id = req.params.iid;
  if (!/^\d+$/.test(id)) throw notFound('Diese Position gibt es nicht.');
  return Number(id);
}

router.post(`${BASE}/:id/maengel/:iid/behoben`, guard, (req, res) => {
  if (!acc.toggleDefect(req.app.locals.db, req.project.id, req.item.id, itemId(req)))
    throw notFound('Diesen Mangel gibt es nicht.');
  res.redirect(`${back(req)}#maengel`);
});

router.post(`${BASE}/:id/positionen/:iid/entfernen`, guard, (req, res) => {
  if (!acc.removeItem(req.app.locals.db, req.project.id, req.item.id, itemId(req)))
    throw notFound('Diese Position gibt es nicht.');
  res.flash('Position entfernt.');
  res.redirect(`${back(req)}#pruefung`);
});

module.exports = router;
