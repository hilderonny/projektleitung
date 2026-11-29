// Statusberichte: Liste, Generator (neu), Detail, Druckansicht, Archiv.
// Es gibt bewusst keine Bearbeiten-Route: gespeicherte Berichte bleiben unverändert.
const express = require('express');
const auditview = require('../services/auditview');
const reports = require('../services/statusreports');
const comm = require('../services/comm');
const references = require('../services/references');
const { parseForm } = require('../lib/validate');
const { todayIso } = require('../lib/format');
const { oneOf, str, sortLink, idParam } = require('../lib/url');
const { notFound } = require('../lib/http');

const router = express.Router();
const BASE = '/statusberichte';

router.get(BASE, (req, res) => {
  const db = req.db;
  const query = {
    q: str(req.query.q),
    ampel: oneOf(req.query.ampel, ['gruen', 'gelb', 'rot']),
    aktuell: oneOf(req.query.aktuell, ['1']),
    archiv: oneOf(req.query.archiv, ['1']),
    sort: oneOf(req.query.sort, reports.SORT_KEYS, 'date'),
    dir: oneOf(req.query.dir, ['asc', 'desc'], 'desc'),
  };
  const rows = reports.listItems(db, req.project.id, {
    q: query.q,
    ampel: query.ampel,
    aktuell: Boolean(query.aktuell),
    archived: Boolean(query.archiv),
    sort: query.sort,
    dir: query.dir,
  });
  res.render('statusberichte/list', {
    title: 'Statusberichte',
    query,
    rows,
    total: reports.countAll(db, req.project.id),
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(BASE, query),
  });
});

function commOptions(db, projectId) {
  return [
    { value: '', label: '– keiner –' },
    ...comm.reports.all(db, projectId).map((r) => ({ value: r.id, label: `${r.code} ${r.title}` })),
  ];
}

function formModel(req, { values, errors = {}, snapshot, basis = null }) {
  return {
    title: basis ? `Neue Version von ${basis.code}` : 'Statusbericht erzeugen',
    values,
    errors,
    snapshot,
    basis,
    commOptions: commOptions(req.db, req.project.id),
  };
}

router.get(`${BASE}/neu`, (req, res) => {
  const db = req.db;
  const basisId = idParam(req.query.basis);
  if (basisId && !reports.get(db, req.project.id, basisId))
    throw notFound('Der Bericht, der korrigiert werden soll, existiert nicht.');
  const draft = reports.draftFor(db, req.project, todayIso(), {
    basisId: basisId || null,
    author: req.user.name,
  });
  res.render(
    'statusberichte/form',
    formModel(req, { values: draft.values, snapshot: draft.snapshot, basis: draft.basis }),
  );
});

router.post(`${BASE}/neu`, (req, res) => {
  const db = req.db;
  const { data, errors, values } = parseForm(reports.reportSchema, req.body);
  const previousId = idParam(req.body.previous_id) || null;
  const previous = previousId ? reports.getDetail(db, req.project.id, previousId) : null;
  if (previousId && !previous)
    throw notFound('Der Bericht, der korrigiert werden soll, existiert nicht.');
  if (errors) {
    return res.status(422).render(
      'statusberichte/form',
      formModel(req, {
        values,
        errors,
        snapshot: reports.buildSnapshot(db, req.project, todayIso(), { basisId: previousId }),
        basis: previous,
      }),
    );
  }
  // gewählter Bericht im Kommunikationsplan muss zum Projekt gehören
  if (data.comm_report_id && !comm.reports.get(db, req.project.id, data.comm_report_id)) {
    return res.status(422).render(
      'statusberichte/form',
      formModel(req, {
        values,
        errors: { comm_report_id: 'Diesen Bericht gibt es im Kommunikationsplan nicht.' },
        snapshot: reports.buildSnapshot(db, req.project, todayIso(), { basisId: previousId }),
        basis: previous,
      }),
    );
  }
  const id = reports.create(db, req.project, data, todayIso());
  const saved = reports.get(db, req.project.id, id);
  res.flash(
    `Statusbericht ${saved.code} (Version ${saved.version}) gespeichert. Er ist jetzt eingefroren; Korrekturen gehen über „Neue Version“.`,
  );
  res.redirect(`${BASE}/${id}`);
});

router.param('id', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const r = reports.getDetail(req.db, req.project.id, Number(id));
  if (!r) return next(notFound('Diesen Statusbericht gibt es nicht.'));
  req.item = r;
  next();
});

router.get(`${BASE}/:id`, (req, res) => {
  const db = req.db;
  res.render('statusberichte/show', {
    title: `${req.item.code} ${req.item.title}`,
    r: req.item,
    refs: references.forEntity(db, req.project.id, 'status_report', req.item.id),
    refEntity: { type: 'status_report', id: req.item.id },
    historyRef: { type: 'status_report', id: req.item.id },
    savedBy: auditview.createdBy(db, 'status_report', req.item.id),
    readonly: Boolean(req.item.archived_at),
  });
});

router.get(`${BASE}/:id/druck`, (req, res) => {
  res.render('statusberichte/druck', {
    title: `${req.item.code} ${req.item.title}`,
    r: req.item,
    savedBy: auditview.createdBy(req.db, 'status_report', req.item.id),
    backUrl: `${BASE}/${req.item.id}`,
  });
});

router.post(`${BASE}/:id/archivieren`, (req, res) => {
  reports.setArchived(req.db, req.project.id, req.item.id, true);
  res.flash(
    'Statusbericht archiviert. Er bleibt unverändert erhalten und lässt sich wiederherstellen.',
  );
  res.redirect(BASE);
});

router.post(`${BASE}/:id/wiederherstellen`, (req, res) => {
  reports.setArchived(req.db, req.project.id, req.item.id, false);
  res.flash('Statusbericht wiederhergestellt.');
  res.redirect(`${BASE}/${req.item.id}`);
});

module.exports = router;
