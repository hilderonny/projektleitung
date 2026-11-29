const express = require('express');
const auditview = require('../services/auditview');
const meetings = require('../services/meetings');
const sh = require('../services/stakeholders');
const references = require('../services/references');
const { todayIso } = require('../lib/format');
const { oneOf, str, idParam, sortLink } = require('../lib/url');
const { mountRegister } = require('./crud');
const { TYPE_KEYS, TYPES } = require('../services/raid');

const router = express.Router();
const BASE = '/besprechungen';

function listModel(req, raw) {
  const db = req.db;
  const today = todayIso();
  const query = {
    q: str(raw.q),
    status: oneOf(raw.status, meetings.STATUSES),
    termin: idParam(raw.termin),
    sicht: oneOf(raw.sicht, meetings.VIEWS),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, meetings.SORT_KEYS, 'date'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'desc'),
  };
  const rows = meetings.listItems(db, req.project.id, today, {
    q: query.q,
    status: query.status,
    event: query.termin,
    view: query.sicht,
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    groups: query.sort === 'date' ? meetings.groupByMonth(rows) : null,
    counts: meetings.viewCounts(db, req.project.id, today),
    statusOptions: meetings.STATUSES,
    eventOptions: [{ value: '', label: 'alle' }, ...meetings.eventOptions(db, req.project.id)],
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(BASE, query),
  };
}

// Auswahl der Checkboxen: Werte kommen als String, Liste oder gar nicht
const picked = (v) => new Set([].concat(v ?? []).map(String));

function formModel(req, extra = {}) {
  const db = req.db;
  return {
    people: sh.stakeholderOptions(db, req.project.id),
    presentSet: picked(extra.values?.attendee),
    excusedSet: picked(extra.values?.excused),
    eventOptions: [
      { value: '', label: '– kein Regeltermin –' },
      ...meetings.eventOptions(db, req.project.id),
    ],
    statusOptions: meetings.STATUSES.map((s) => ({ value: s, label: s })),
    recommended: meetings.recommendedFields,
    ...extra,
  };
}

function showModel(req, extra = {}) {
  const db = req.db;
  const m = meetings.getDetail(db, req.project.id, req.item.id, todayIso());
  return {
    title: `${m.code} ${m.title}`,
    item: m,
    produced: meetings.producedObjects(db, req.project.id, m.id),
    textRefs: references
      .extractRefs(db, req.project.id, [m.agenda, m.results, m.open_points].join('\n'))
      .filter((r) => !(r.type === 'meeting' && r.id === m.id)),
    refs: references.forEntity(db, req.project.id, 'meeting', m.id),
    refEntity: { type: 'meeting', id: m.id },
    historyRef: { type: 'meeting', id: m.id },
    statusOptions: meetings.STATUSES,
    ...extra,
  };
}

mountRegister(router, {
  base: BASE,
  view: 'besprechungen',
  tableId: 'meeting-table',
  plural: 'Besprechungen',
  newTitle: 'Neues Protokoll',
  notFound: 'Dieses Protokoll gibt es nicht.',
  msg: {
    created: 'Protokoll angelegt.',
    saved: 'Protokoll gespeichert.',
    archived: 'Protokoll archiviert. Es lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Protokoll wiederhergestellt.',
  },
  svc: {
    // Teilnehmer gehören zum Formular und stehen deshalb schon am geladenen Objekt
    get: (db, pid, id) => {
      const m = meetings.get(db, pid, id);
      if (!m) return m;
      const att = meetings.getAttendees(db, id);
      return {
        ...m,
        attendee: att.filter((a) => !a.excused).map((a) => String(a.stakeholder_id)),
        excused: att.filter((a) => a.excused).map((a) => String(a.stakeholder_id)),
      };
    },
    setArchived: meetings.setArchived,
  },
  schema: meetings.meetingSchema,
  listModel,
  formModel,
  showModel,
  newValues: (req) => {
    const db = req.db;
    const ev = idParam(req.query.termin)
      ? db
          .prepare('SELECT * FROM comm_events WHERE id = ? AND project_id = ?')
          .get(idParam(req.query.termin), req.project.id)
      : null;
    return {
      status: 'Entwurf',
      meeting_date: str(req.query.datum, 10) || todayIso(),
      event_id: ev ? ev.id : '',
      title: ev ? ev.title : '',
      leader: ev ? ev.leader : '',
      // Ohne Vorgabe des Regeltermins schreibt der Bearbeiter selbst Protokoll
      recorder: (ev && ev.recorder) || req.user?.name || '',
      participants_text: ev ? ev.participants : '',
      // „Ziel / Agenda“ des Regeltermins als Vorlage für die Agenda
      agenda: ev ? ev.purpose : '',
    };
  },
  toFormValues: (m) => ({ ...m, event_id: m.event_id ?? '' }),
  validate: (req, data) => {
    const err = meetings.checkEvent(req.db, req.project.id, data.event_id);
    return err ? { event_id: err } : null;
  },
  create: (req, data) => meetings.create(req.db, req.project.id, data, todayIso()),
  update: (req, item, data) => meetings.update(req.db, req.project.id, item.id, data, todayIso()),
  setStatus: (req, item, status) =>
    meetings.setStatus(req.db, req.project.id, item.id, status, todayIso()),
});

// --- Protokoll → Aufgaben, Entscheidungen, RAID in einem Schritt ---
const START_ROWS = { tasks: 4, decisions: 2, raid: 3 };

function takeoverModel(req, rows, errors = []) {
  const db = req.db;
  const pad = (list, n, blank) => [
    ...list,
    ...Array.from({ length: Math.max(0, n - list.length) }, () => ({ ...blank })),
  ];
  return {
    title: `${req.item.code}: Aus dem Protokoll übernehmen`,
    item: req.item,
    errors,
    people: [{ value: '', label: '– offen –' }, ...sh.stakeholderOptions(db, req.project.id)],
    raidTypes: TYPE_KEYS.map((k) => ({ value: k, label: TYPES[k].label })),
    rows: {
      tasks: pad(rows.tasks, START_ROWS.tasks, { title: '', responsible_id: '', due_date: '' }),
      decisions: pad(rows.decisions, START_ROWS.decisions, {
        title: '',
        decider_id: '',
        decision: '',
      }),
      raid: pad(rows.raid, START_ROWS.raid, {
        type: 'risk',
        title: '',
        responsible_id: '',
        due_date: '',
      }),
    },
  };
}

// Archivierte Protokolle nehmen keine neuen Objekte mehr auf
function notArchived(req, res, next) {
  if (!req.item.archived_at) return next();
  res.flash('Das Protokoll ist archiviert. Bitte zuerst wiederherstellen.', 'warn');
  return res.redirect(`${BASE}/${req.item.id}`);
}

router.get(`${BASE}/:id/uebernehmen`, notArchived, (req, res) => {
  res.render(
    'besprechungen/uebernehmen',
    takeoverModel(req, { tasks: [], decisions: [], raid: [] }),
  );
});

router.post(`${BASE}/:id/uebernehmen`, notArchived, (req, res) => {
  const db = req.db;
  const input = meetings.formRows(req.body);
  const result = meetings.createFromProtocol(db, req.project.id, req.item, input, todayIso());
  if (result.ok) {
    res.flash(meetings.createdSummary(result.created));
    return res.redirect(`${BASE}/${req.item.id}#entstanden`);
  }
  if (result.empty) {
    res.flash('Es war keine Zeile ausgefüllt. Es wurde nichts angelegt.', 'warn');
    return res.redirect(`${BASE}/${req.item.id}/uebernehmen`);
  }
  res.status(422).render('besprechungen/uebernehmen', takeoverModel(req, input, result.errors));
});

// Druck- und Kopieransicht: vorab als Einladung mit Agenda, danach als fertiges Protokoll
router.get(`${BASE}/:id/druck`, (req, res) => {
  const db = req.db;
  const today = todayIso();
  const m = meetings.getDetail(db, req.project.id, req.item.id, today);
  res.render('besprechungen/druck', {
    title: `${m.code} ${m.title}`,
    item: m,
    project: req.project,
    ...meetings.printModel(db, req.project.id, m, today),
    createdBy: auditview.createdBy(db, 'meeting', m.id),
    backUrl: `${BASE}/${m.id}`,
  });
});

module.exports = router;
