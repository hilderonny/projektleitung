const express = require('express');
const wps = require('../services/workpackages');
const history = require('../services/history');
const references = require('../services/references');
const { parseForm } = require('../lib/validate');
const { todayIso, formatNumber } = require('../lib/format');
const { oneOf, str, currentQuery } = require('../lib/url');
const { notFound, isHtmx } = require('../lib/http');

const router = express.Router();

const AMPEL_OPTIONS = [
  { value: '', label: 'automatisch berechnet' },
  { value: 'gruen', label: 'Grün – im Plan' },
  { value: 'gelb', label: 'Gelb – Gefahr' },
  { value: 'rot', label: 'Rot – Plan verfehlt' },
];
const STATUS_OPTIONS = wps.STATUSES.map((s) => ({ value: s, label: s }));
const metaOpts = (req) => ({ tolerancePct: req.project.tolerance_budget_pct ?? undefined });

// --- Liste / Baum ---
function listModel(req, rawQuery) {
  const db = req.app.locals.db;
  const query = {
    q: str(rawQuery.q),
    status: oneOf(rawQuery.status, wps.STATUSES),
    ampel: oneOf(rawQuery.ampel, ['gruen', 'gelb', 'rot']),
    luecken: oneOf(rawQuery.luecken, ['1']),
    archiv: oneOf(rawQuery.archiv, ['1']),
  };
  if (query.archiv) return { query, archived: wps.listArchived(db, req.project.id), rows: [] };
  const all = wps.listWithMeta(db, req.project.id, todayIso(), metaOpts(req));
  const filtered = Boolean(query.q || query.status || query.ampel || query.luecken);
  const q = query.q.toLowerCase();
  const rows = all
    .filter(
      (r) =>
        (!query.status || r.status === query.status) &&
        (!query.ampel || r.ampel.value === query.ampel) &&
        (!query.luecken || r.hints.length) &&
        (!q || `${r.code} ${r.title} ${r.responsible.join(' ')}`.toLowerCase().includes(q)),
    )
    .map((r) => ({ ...r, indent: filtered ? 0 : Math.min(r.depth, 5) }));
  return { query, rows, total: all.length, filtered, statusOptions: wps.STATUSES };
}

router.get('/arbeitspakete', (req, res) => {
  res.render('arbeitspakete/list', { title: 'Arbeitspakete', ...listModel(req, req.query) });
});

// --- Anlegen ---
function formModel(req, extra = {}) {
  const db = req.app.locals.db;
  const selfId = extra.wp?.id;
  const exclude = selfId
    ? new Set([selfId, ...wps.descendantIds(wps.allRows(db, req.project.id), selfId)])
    : new Set();
  return {
    parentOptions: [
      { value: '', label: '– oberste Ebene –' },
      ...wps.workPackageOptions(db, req.project.id, exclude),
    ],
    statusOptions: STATUS_OPTIONS,
    ampelOptions: AMPEL_OPTIONS,
    ...extra,
  };
}

const NUMERIC = ['effort_plan', 'effort_actual', 'effort_rest'];
function toFormValues(wp) {
  const v = { ...wp, parent_id: wp.parent_id ?? '', ampel_override: wp.ampel_override ?? '' };
  for (const k of NUMERIC) v[k] = formatNumber(wp[k]);
  return v;
}

router.get('/arbeitspakete/neu', (req, res) => {
  const parent = /^\d+$/.test(String(req.query.parent)) ? Number(req.query.parent) : '';
  res.render(
    'arbeitspakete/form',
    formModel(req, {
      title: 'Neues Arbeitspaket',
      values: { status: 'offen', progress: '0', parent_id: parent },
      errors: {},
      action: '/arbeitspakete/neu',
    }),
  );
});

router.post('/arbeitspakete/neu', (req, res) => {
  const db = req.app.locals.db;
  const { data, errors, values } = parseForm(wps.workPackageSchema, req.body);
  const parentError = data ? wps.checkParent(db, req.project.id, data.parent_id) : null;
  if (errors || parentError) {
    return res.status(422).render(
      'arbeitspakete/form',
      formModel(req, {
        title: 'Neues Arbeitspaket',
        values: values ?? req.body,
        errors: { ...errors, ...(parentError ? { parent_id: parentError } : {}) },
        action: '/arbeitspakete/neu',
      }),
    );
  }
  const id = wps.createWorkPackage(db, req.project.id, data);
  res.flash('Arbeitspaket angelegt.');
  res.redirect(`/arbeitspakete/${id}`);
});

// --- Checklisten, Abhängigkeiten (feste Pfade vor :id) ---
function checklistModel(req, wpId) {
  const db = req.app.locals.db;
  return { wp: { id: wpId }, ...wps.listChecklist(db, wpId) };
}

router.post('/arbeitspakete/checkliste/:iid/umschalten', (req, res) => {
  const wpId = wps.toggleChecklistItem(req.app.locals.db, req.project.id, Number(req.params.iid));
  if (!wpId) throw notFound();
  if (!isHtmx(req)) return res.redirect(`/arbeitspakete/${wpId}#checklisten`);
  res.render('arbeitspakete/_checklisten', checklistModel(req, wpId));
});

router.post('/arbeitspakete/checkliste/:iid/entfernen', (req, res) => {
  const wpId = wps.archiveChecklistItem(req.app.locals.db, req.project.id, Number(req.params.iid));
  if (!wpId) throw notFound();
  res.flash('Eintrag entfernt (im Änderungsverlauf nachvollziehbar).');
  res.redirect(`/arbeitspakete/${wpId}#checklisten`);
});

router.post('/arbeitspakete/abhaengigkeiten/:did/entfernen', (req, res) => {
  const wpId = wps.removeDependency(req.app.locals.db, req.project.id, Number(req.params.did));
  if (!wpId) throw notFound();
  res.flash('Abhängigkeit entfernt.');
  res.redirect(`/arbeitspakete/${wpId}#abhaengigkeiten`);
});

// --- Einzelnes Arbeitspaket ---
router.param('id', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const wp = wps.getWorkPackage(req.app.locals.db, req.project.id, Number(id));
  if (!wp) return next(notFound('Dieses Arbeitspaket gibt es nicht.'));
  req.wp = wp;
  next();
});

function showModel(req, extra = {}) {
  const db = req.app.locals.db;
  const today = todayIso();
  const all = wps.listWithMeta(db, req.project.id, today, metaOpts(req));
  const meta = all.find((r) => r.id === req.wp.id);
  const wp = meta || {
    ...req.wp,
    hints: [],
    ampel: { value: null },
    responsible: [],
    executors: [],
  };
  const deps = wps.listDependencies(db, req.project.id, req.wp.id);
  const taken = new Set([req.wp.id, ...deps.predecessors.map((p) => p.id)]);
  return {
    title: `${req.wp.code} ${req.wp.title}`,
    wp,
    parent: all.find((r) => r.id === req.wp.parent_id) || null,
    children: all.filter((r) => r.parent_id === req.wp.id),
    ...wps.listChecklist(db, req.wp.id),
    ...deps,
    milestones: wps.milestonesOf(db, req.project.id, req.wp.id),
    dependencyOptions: [
      { value: '', label: '– Arbeitspaket wählen –' },
      ...wps.workPackageOptions(db, req.project.id, taken),
    ],
    refs: references.forEntity(db, req.project.id, 'work_package', req.wp.id),
    refEntity: { type: 'work_package', id: req.wp.id },
    changes: history.getHistory(db, 'work_package', req.wp.id, 40),
    statusOptions: wps.STATUSES,
    ...extra,
  };
}

router.get('/arbeitspakete/:id', (req, res) => {
  res.render('arbeitspakete/show', showModel(req));
});

router.get('/arbeitspakete/:id/bearbeiten', (req, res) => {
  res.render(
    'arbeitspakete/form',
    formModel(req, {
      title: `${req.wp.code} bearbeiten`,
      wp: req.wp,
      values: toFormValues(req.wp),
      errors: {},
      action: `/arbeitspakete/${req.wp.id}/bearbeiten`,
    }),
  );
});

router.post('/arbeitspakete/:id/bearbeiten', (req, res) => {
  const db = req.app.locals.db;
  const { data, errors, values } = parseForm(wps.workPackageSchema, req.body);
  const parentError = data ? wps.checkParent(db, req.project.id, data.parent_id, req.wp.id) : null;
  if (errors || parentError) {
    return res.status(422).render(
      'arbeitspakete/form',
      formModel(req, {
        title: `${req.wp.code} bearbeiten`,
        wp: req.wp,
        values: values ?? req.body,
        errors: { ...errors, ...(parentError ? { parent_id: parentError } : {}) },
        action: `/arbeitspakete/${req.wp.id}/bearbeiten`,
      }),
    );
  }
  wps.updateWorkPackage(db, req.project.id, req.wp.id, data);
  res.flash('Arbeitspaket gespeichert.');
  res.redirect(`/arbeitspakete/${req.wp.id}`);
});

// Inline-Statuswechsel: Liste rendert sich neu, die Detailseite lädt komplett neu (viele abgeleitete Werte)
router.post('/arbeitspakete/:id/status', (req, res) => {
  const ok = wps.setStatus(
    req.app.locals.db,
    req.project.id,
    req.wp.id,
    String(req.body.status || ''),
  );
  if (!ok) throw notFound('Ungültiger Status.');
  if (!isHtmx(req)) return res.redirect(req.get('referer') || `/arbeitspakete/${req.wp.id}`);
  if (req.get('hx-target') === 'wp-table') {
    return res.render('arbeitspakete/_table', listModel(req, currentQuery(req)));
  }
  res.set('HX-Refresh', 'true').status(204).end();
});

router.post('/arbeitspakete/:id/archivieren', (req, res) => {
  wps.setArchived(req.app.locals.db, req.project.id, req.wp.id, true);
  res.flash('Arbeitspaket archiviert. Es lässt sich unter „Archiv“ wiederherstellen.');
  res.redirect('/arbeitspakete');
});

router.post('/arbeitspakete/:id/wiederherstellen', (req, res) => {
  wps.setArchived(req.app.locals.db, req.project.id, req.wp.id, false);
  res.flash('Arbeitspaket wiederhergestellt.');
  res.redirect(`/arbeitspakete/${req.wp.id}`);
});

router.post('/arbeitspakete/:id/checkliste', (req, res) => {
  const { data, errors, values } = parseForm(wps.checklistSchema, req.body);
  if (errors) {
    return res
      .status(422)
      .render(
        'arbeitspakete/show',
        showModel(req, { listErrors: errors, listValues: values, listKind: req.body.kind }),
      );
  }
  wps.addChecklistItem(req.app.locals.db, req.project.id, req.wp.id, data);
  res.flash('Eintrag hinzugefügt.');
  res.redirect(`/arbeitspakete/${req.wp.id}#checklisten`);
});

router.post('/arbeitspakete/:id/abhaengigkeiten', (req, res) => {
  const target = Number(req.body.depends_on_id);
  const result =
    Number.isInteger(target) && target > 0
      ? wps.addDependency(req.app.locals.db, req.project.id, req.wp.id, target)
      : { ok: false, error: 'Bitte ein Arbeitspaket wählen.' };
  if (result.ok) res.flash('Abhängigkeit hinzugefügt.');
  else res.flash(result.error, 'warn');
  res.redirect(`/arbeitspakete/${req.wp.id}#abhaengigkeiten`);
});

module.exports = router;
