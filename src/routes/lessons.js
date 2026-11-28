const express = require('express');
const lessons = require('../services/lessons');
const ms = require('../services/milestones');
const history = require('../services/history');
const references = require('../services/references');
const { todayIso } = require('../lib/format');
const { oneOf, str, idParam, sortLink } = require('../lib/url');
const { mountRegister } = require('./crud');

const router = express.Router();
const BASE = '/lessons';

function listModel(req, raw) {
  const db = req.db;
  const query = {
    q: str(raw.q),
    art: oneOf(raw.art, lessons.KINDS),
    kategorie: oneOf(raw.kategorie, lessons.CATEGORIES),
    meilenstein: idParam(raw.meilenstein),
    gruppe: oneOf(raw.gruppe, ['meilenstein']),
    archiv: oneOf(raw.archiv, ['1']),
    sort: oneOf(raw.sort, lessons.SORT_KEYS, 'date'),
    dir: oneOf(raw.dir, ['asc', 'desc'], 'desc'),
  };
  const rows = lessons.listItems(db, req.project.id, {
    q: query.q,
    kind: query.art,
    category: query.kategorie,
    milestone: query.meilenstein,
    archived: query.archiv === '1',
    sort: query.sort,
    dir: query.dir,
  });
  return {
    query,
    rows,
    groups: query.gruppe === 'meilenstein' ? lessons.groupByMilestone(rows) : null,
    counts: lessons.counts(db, req.project.id),
    missingRetro: lessons.milestonesWithoutRetro(db, req.project.id),
    categories: lessons.CATEGORIES,
    milestoneOptions: [
      { value: '', label: 'alle' },
      ...lessons.milestoneOptions(db, req.project.id),
    ],
    sort: query.sort,
    dir: query.dir,
    sortUrl: sortLink(BASE, query),
  };
}

function formModel(req, extra = {}) {
  const db = req.db;
  return {
    kindOptions: lessons.KINDS.map((k) => ({ value: k, label: lessons.KIND_LABEL[k] })),
    categoryOptions: [
      { value: '', label: '– keine –' },
      ...lessons.CATEGORIES.map((c) => ({ value: c, label: c })),
    ],
    milestoneOptions: [
      { value: '', label: '– kein Meilenstein –' },
      ...lessons.milestoneOptions(db, req.project.id),
    ],
    // Markierung „empfohlen“ für die Art, mit der das Formular geöffnet wird
    recommended: lessons.recommendedFields[extra.values?.kind] || lessons.recommendedFields.lesson,
    ...extra,
  };
}

function showModel(req, extra = {}) {
  const db = req.db;
  const item = lessons.getDetail(db, req.project.id, req.item.id);
  return {
    title: `${item.code} ${item.title}`,
    item,
    refs: references.forEntity(db, req.project.id, 'lesson', item.id),
    refEntity: { type: 'lesson', id: item.id },
    changes: history.getHistory(db, 'lesson', item.id, 40),
    ...extra,
  };
}

mountRegister(router, {
  base: BASE,
  view: 'lessons',
  tableId: 'lesson-table',
  plural: 'Lessons Learned',
  newTitle: 'Neue Erkenntnis',
  notFound: 'Diesen Eintrag gibt es nicht.',
  msg: {
    created: 'Lessons-Learned-Eintrag angelegt.',
    saved: 'Lessons-Learned-Eintrag gespeichert.',
    archived: 'Lessons-Learned-Eintrag archiviert. Er lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Lessons-Learned-Eintrag wiederhergestellt.',
  },
  svc: lessons,
  schema: lessons.lessonSchema,
  listModel,
  formModel,
  showModel,
  newValues: (req) => {
    const db = req.db;
    const kind = oneOf(req.query.art, lessons.KINDS, 'lesson');
    const m = ms.getMilestone(db, req.project.id, idParam(req.query.meilenstein));
    return {
      kind,
      lesson_date: todayIso(),
      milestone_id: m ? m.id : '',
      title: m && kind === 'retro' ? `Retro ${m.code} ${m.title}` : '',
      category: '',
    };
  },
  toFormValues: (l) => ({ ...l, milestone_id: l.milestone_id ?? '' }),
  validate: (req, data) => {
    const err = lessons.checkMilestone(req.db, req.project.id, data.milestone_id);
    return err ? { milestone_id: err } : null;
  },
  create: (req, data) => lessons.create(req.db, req.project.id, data),
  update: (req, item, data) => lessons.update(req.db, req.project.id, item.id, data),
  setStatus: () => false,
});

module.exports = router;
