const express = require('express');
const glossary = require('../services/glossary');
const history = require('../services/history');
const references = require('../services/references');
const { oneOf, str } = require('../lib/url');
const { mountRegister } = require('./crud');

const router = express.Router();
const BASE = '/glossar';

function listModel(req, raw) {
  const db = req.app.locals.db;
  const letters = glossary.letters(db, req.project.id);
  const query = {
    q: str(raw.q),
    buchstabe: oneOf(raw.buchstabe, letters),
    archiv: oneOf(raw.archiv, ['1']),
  };
  const rows = glossary.listItems(db, req.project.id, {
    q: query.q,
    letter: query.buchstabe,
    archived: query.archiv === '1',
  });
  return {
    query,
    rows,
    groups: glossary.groupByLetter(rows),
    letters,
    total: glossary.register.all(db, req.project.id).length,
  };
}

function showModel(req, extra = {}) {
  const db = req.app.locals.db;
  const item = glossary.getDetail(db, req.project.id, req.item.id);
  return {
    title: `${item.code} ${item.term}`,
    item,
    refs: references.forEntity(db, req.project.id, 'glossary_term', item.id),
    refEntity: { type: 'glossary_term', id: item.id },
    changes: history.getHistory(db, 'glossary_term', item.id, 40),
    ...extra,
  };
}

mountRegister(router, {
  base: BASE,
  view: 'glossar',
  tableId: 'glossary-table',
  plural: 'Glossar',
  newTitle: 'Neuer Begriff',
  notFound: 'Diesen Begriff gibt es nicht.',
  msg: {
    created: 'Begriff angelegt.',
    saved: 'Begriff gespeichert.',
    archived: 'Begriff archiviert. Er lässt sich unter „Archiv“ wiederherstellen.',
    restored: 'Begriff wiederhergestellt.',
  },
  svc: glossary,
  schema: glossary.glossarySchema,
  listModel,
  formModel: (req, extra = {}) => ({ ...extra }),
  showModel,
  newValues: (req) => ({ term: str(req.query.begriff, 200) }),
  toFormValues: (g) => g,
  create: (req, data) => glossary.create(req.app.locals.db, req.project.id, data),
  update: (req, item, data) => glossary.update(req.app.locals.db, req.project.id, item.id, data),
  setStatus: () => false,
});

module.exports = router;
