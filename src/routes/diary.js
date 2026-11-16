const express = require('express');
const diary = require('../services/diary');
const history = require('../services/history');
const references = require('../services/references');
const review = require('../services/review');
const { parseForm } = require('../lib/validate');
const { todayIso } = require('../lib/format');
const { oneOf, str, idParam } = require('../lib/url');
const { notFound } = require('../lib/http');

const router = express.Router();
const BASE = '/tagebuch';

const AMPEL_OPTIONS = [
  { value: '', label: '– nicht angegeben –' },
  { value: 'gruen', label: 'Grün – im Plan' },
  { value: 'gelb', label: 'Gelb – Gefahr' },
  { value: 'rot', label: 'Rot – Plan verfehlt' },
];
const KIND_OPTIONS = diary.KINDS.map((k) => ({ value: k, label: diary.KIND_LABEL[k] }));

router.get(BASE, (req, res) => {
  const db = req.app.locals.db;
  const query = {
    q: str(req.query.q),
    art: oneOf(req.query.art, diary.KINDS),
    archiv: oneOf(req.query.archiv, ['1']),
  };
  const rows = diary.listItems(db, req.project.id, {
    q: query.q,
    kind: query.art,
    archived: query.archiv === '1',
  });
  const total = diary.register.all(db, req.project.id).length;
  res.render('tagebuch/list', {
    title: 'Projekttagebuch',
    query,
    total,
    groups: diary.groupWeeks(rows),
    rowCount: rows.length,
    gaps: query.archiv ? [] : diary.reviewGaps(db, req.project.id, todayIso()),
  });
});

const formModel = (extra) => ({
  kindOptions: KIND_OPTIONS,
  ampelOptions: AMPEL_OPTIONS,
  action: `${BASE}/neu`,
  ...extra,
});

router.get(`${BASE}/neu`, (req, res) => {
  // Vorbelegung aus einer abgeschlossenen Wochenreview (Review-Assistent), bleibt editierbar
  const run = idParam(req.query.review)
    ? review.getRun(req.app.locals.db, req.project.id, idParam(req.query.review))
    : null;
  const prefill = run?.draft || {};
  res.render(
    'tagebuch/form',
    formModel({
      title: 'Neuer Tagebucheintrag',
      errors: {},
      values: {
        kind: oneOf(req.query.art, diary.KINDS, 'tag'),
        entry_date: str(req.query.datum, 10) || todayIso(),
        ampel: '',
        ...prefill,
      },
      fromReview: Boolean(run?.draft),
    }),
  );
});

router.post(`${BASE}/neu`, (req, res) => {
  const { data, errors, values } = parseForm(diary.diarySchema, req.body);
  if (errors) {
    return res
      .status(422)
      .render('tagebuch/form', formModel({ title: 'Neuer Tagebucheintrag', errors, values }));
  }
  const id = diary.create(req.app.locals.db, req.project.id, data);
  res.flash('Eintrag gespeichert. Er lässt sich ab jetzt nur noch ergänzen.');
  res.redirect(`${BASE}/${id}`);
});

router.param('id', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const e = diary.getDetail(req.app.locals.db, req.project.id, Number(id));
  if (!e) return next(notFound('Diesen Eintrag gibt es nicht.'));
  req.item = e;
  next();
});

function showModel(req, extra = {}) {
  const db = req.app.locals.db;
  return {
    title: `${req.item.code} ${req.item.kindLabel}`,
    item: req.item,
    additionKinds: diary.ADDITION_KINDS,
    refs: references.forEntity(db, req.project.id, 'diary_entry', req.item.id),
    refEntity: { type: 'diary_entry', id: req.item.id },
    changes: history.getHistory(db, 'diary_entry', req.item.id, 40),
    ...extra,
  };
}

router.get(`${BASE}/:id`, (req, res) => res.render('tagebuch/show', showModel(req)));

router.post(`${BASE}/:id/ergaenzen`, (req, res) => {
  const { data, errors } = parseForm(diary.additionSchema, req.body);
  if (errors || req.item.archived_at) {
    return res
      .status(422)
      .render(
        'tagebuch/show',
        showModel(req, { additionErrors: errors || {}, additionValues: req.body }),
      );
  }
  diary.addAddition(req.app.locals.db, req.project.id, req.item.id, data);
  res.flash(`${data.kind} gespeichert. Der ursprüngliche Eintrag bleibt unverändert.`);
  res.redirect(`${BASE}/${req.item.id}#ergaenzungen`);
});

router.post(`${BASE}/:id/archivieren`, (req, res) => {
  const { data, errors } = parseForm(diary.archiveSchema, req.body);
  if (errors) {
    return res.status(422).render('tagebuch/show', showModel(req, { archiveErrors: errors }));
  }
  diary.archive(req.app.locals.db, req.project.id, req.item.id, data.reason);
  res.flash(
    'Eintrag archiviert. Er bleibt mit Begründung erhalten und lässt sich wiederherstellen.',
  );
  res.redirect(BASE);
});

router.post(`${BASE}/:id/wiederherstellen`, (req, res) => {
  diary.restore(req.app.locals.db, req.project.id, req.item.id);
  res.flash('Eintrag wiederhergestellt.');
  res.redirect(`${BASE}/${req.item.id}`);
});

module.exports = router;
