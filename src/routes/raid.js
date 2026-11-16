const express = require('express');
const raid = require('../services/raid');
const sh = require('../services/stakeholders');
const history = require('../services/history');
const references = require('../services/references');
const { todayIso, formatDate } = require('../lib/format');
const { oneOf, str, sortLink, currentQuery } = require('../lib/url');
const { notFound, isHtmx } = require('../lib/http');
const { mountRegister } = require('./crud');

const router = express.Router();
const BASE = '/raid';
const KLASSEN = ['niedrig', 'mittel', 'hoch'];
const AMPEL_OPTIONS = [
  { value: '', label: 'automatisch berechnet' },
  { value: 'gruen', label: 'Grün – im Plan' },
  { value: 'gelb', label: 'Gelb – Gefahr' },
  { value: 'rot', label: 'Rot – Plan verfehlt' },
];

function listModel(req, raw) {
  const db = req.app.locals.db;
  const today = todayIso();
  const typ = oneOf(raw.typ, raid.TYPE_KEYS, 'risk');
  const query = {
    typ,
    q: str(raw.q),
    status: oneOf(raw.status, [...raid.TYPES[typ].statuses, 'alle']),
    klasse: oneOf(raw.klasse, KLASSEN),
    kategorie: oneOf(raw.kategorie, raid.CATEGORIES),
    stale: oneOf(raw.stale, ['1']),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, raid.SORT_KEYS, typ === 'risk' ? 'wert' : 'due'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'asc'),
  };
  const rows = raid.listItems(db, req.project.id, today, {
    type: typ,
    q: query.q,
    status: query.status,
    klasse: query.klasse,
    kategorie: query.kategorie,
    stale: query.stale === '1',
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    cfg: raid.TYPES[typ],
    types: raid.TYPES,
    counts: raid.typeCounts(db, req.project.id, today),
    categories: raid.CATEGORIES,
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(BASE, query),
  };
}

function formModel(req, extra = {}) {
  const db = req.app.locals.db;
  const type =
    extra.item?.type || oneOf(extra.values?.type ?? req.query.typ, raid.TYPE_KEYS, 'risk');
  const cfg = raid.TYPES[type];
  return {
    type,
    cfg,
    personOptions: [
      { value: '', label: '– nicht festgelegt –' },
      ...sh.stakeholderOptions(db, req.project.id),
    ],
    statusOptions: cfg.statuses.map((s) => ({ value: s, label: s })),
    scaleOptions: [{ value: '', label: '– nicht bewertet –' }, ...raid.SCALE],
    categoryOptions: [
      { value: '', label: '–' },
      ...raid.CATEGORIES.map((c) => ({ value: c, label: c })),
    ],
    priorityOptions: [
      { value: '', label: '–' },
      ...raid.PRIORITIES.map((p) => ({ value: p, label: p })),
    ],
    ampelOptions: AMPEL_OPTIONS,
    ...extra,
  };
}

function showModel(req, extra = {}) {
  const db = req.app.locals.db;
  const item = raid.getDetail(db, req.project.id, req.item.id, todayIso());
  const related = db
    .prepare('SELECT id, code FROM raid_items WHERE project_id = ? AND (id = ? OR origin_id = ?)')
    .all(req.project.id, item.origin_id ?? 0, item.id);
  return {
    title: `${item.code} ${item.title}`,
    item,
    cfg: raid.TYPES[item.type],
    statusOptions: raid.TYPES[item.type].statuses,
    // Risiko <-> Issue (Herkunft bzw. Ergebnis der Umwandlung)
    originItem: related.find((r) => r.id === item.origin_id) || null,
    convertedItem: related.find((r) => r.id !== item.origin_id) || null,
    refs: references.forEntity(db, req.project.id, 'raid_item', item.id),
    refEntity: { type: 'raid_item', id: item.id },
    changes: history.getHistory(db, 'raid_item', item.id, 40),
    ...extra,
  };
}

const NUM_FIELDS = ['probability', 'impact'];

mountRegister(router, {
  base: BASE,
  view: 'raid',
  tableId: 'raid-table',
  plural: 'RAID-Log',
  newTitle: 'Neuer RAID-Eintrag',
  notFound: 'Diesen RAID-Eintrag gibt es nicht.',
  msg: {
    created: 'RAID-Eintrag angelegt.',
    saved: 'RAID-Eintrag gespeichert.',
    archived: 'RAID-Eintrag archiviert. Er lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'RAID-Eintrag wiederhergestellt.',
  },
  svc: raid,
  schema: raid.raidSchema,
  // Der Typ steht nach dem Anlegen fest
  body: (req, item) => (item ? { ...req.body, type: item.type } : req.body),
  listModel,
  formModel,
  showModel,
  newValues: (req) => {
    const type = oneOf(req.query.typ, raid.TYPE_KEYS, 'risk');
    return { type, status: raid.TYPES[type].statuses[0] };
  },
  toFormValues: (r) => {
    const v = {
      ...r,
      responsible_id: r.responsible_id ?? '',
      priority: r.priority ?? '',
      ampel_override: r.ampel_override ?? '',
    };
    for (const k of NUM_FIELDS) v[k] = r[k] ?? '';
    return v;
  },
  create: (req, data) => raid.create(req.app.locals.db, req.project.id, data, todayIso()),
  update: (req, item, data) =>
    raid.update(req.app.locals.db, req.project.id, item.id, data, todayIso()),
  setStatus: (req, item, status) =>
    raid.setStatus(req.app.locals.db, req.project.id, item.id, status, todayIso()),
});

// "Jetzt geprüft": setzt das Prüfdatum auf heute (Liste: Neurendern, sonst zurück zur Seite)
router.post(`${BASE}/:id/geprueft`, (req, res) => {
  raid.markReviewed(req.app.locals.db, req.project.id, req.item.id, todayIso());
  if (!isHtmx(req)) {
    res.flash(`Als geprüft markiert (${formatDate(todayIso())}).`);
    return res.redirect(req.get('referer') || `${BASE}/${req.item.id}`);
  }
  if (req.get('hx-target') === 'raid-table')
    return res.render('raid/_table', listModel(req, currentQuery(req)));
  res.set('HX-Refresh', 'true').status(204).end();
});

router.post(`${BASE}/:id/umwandeln`, (req, res) => {
  const result = raid.convertToIssue(req.app.locals.db, req.project.id, req.item.id, todayIso());
  if (!result.ok) throw notFound(result.error);
  res.flash(
    result.existing
      ? `Aus diesem Risiko gibt es bereits das Issue ${result.code}.`
      : `Issue ${result.code} angelegt. Das Risiko steht jetzt auf „eingetreten“.`,
    result.existing ? 'warn' : 'ok',
  );
  res.redirect(`${BASE}/${result.issueId}`);
});

module.exports = router;
