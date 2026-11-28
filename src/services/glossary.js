// Glossar (G-001 …): Begriffe mit Definition, durchsuchbar. Reine Tabellen ohne Sonderstrukturen,
// damit die globale Volltextsuche (M6) sie ohne Umbau aufnehmen kann.
const { z, text, required } = require('../lib/validate');
const { groupBy, matchesText } = require('../lib/list');
const { createRegister } = require('./register');

const LABELS = {
  term: 'Begriff / Abkürzung',
  definition: 'Bedeutung',
  remark: 'Bemerkung',
};

const glossarySchema = z.object({
  term: required('Der Begriff', 200),
  definition: text(2000),
  remark: text(1000),
});

const register = createRegister({
  table: 'glossary',
  type: 'glossary_term',
  label: 'Glossar',
  prefix: 'G',
  fields: Object.keys(LABELS),
  labels: LABELS,
});

const norm = (s) => String(s).trim().toLocaleLowerCase('de');
const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

// Anfangsbuchstabe für die Gruppierung (Ä zählt zu A); Ziffern und Sonderzeichen unter "#"
function letterOf(term) {
  const c = String(term)
    .trim()
    .charAt(0)
    .toLocaleUpperCase('de')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
  return /^[A-Z]$/.test(c) ? c : '#';
}

// Empfohlene Angaben (Hinweise statt Hürden). Dieselbe Liste markiert die Felder im Formular.
const RECOMMENDED = { definition: 'Noch keine Bedeutung eingetragen.' };
const recommendedFields = Object.fromEntries(Object.keys(RECOMMENDED).map((k) => [k, true]));

const isEmpty = (v) => v == null || String(v).trim() === '';

function enrich(g, counts) {
  const out = Object.entries(RECOMMENDED)
    .filter(([k]) => isEmpty(g[k]))
    .map(([, msg]) => msg);
  if (counts.get(norm(g.term)) > 1) out.push('Dieser Begriff steht mehrfach im Glossar.');
  return { ...g, letter: letterOf(g.term), hints: out };
}

function listItems(db, projectId, { q = '', letter = '', archived = false } = {}) {
  const active = register.all(db, projectId);
  const counts = new Map();
  for (const g of active) counts.set(norm(g.term), (counts.get(norm(g.term)) || 0) + 1);
  return register
    .all(db, projectId, { archived })
    .map((g) => enrich(g, counts))
    .filter(
      (g) =>
        (!letter || g.letter === letter) &&
        matchesText(g, q, ['code', 'term', 'definition', 'remark']),
    )
    .sort((a, b) => collator.compare(a.term, b.term) || a.id - b.id);
}

function groupByLetter(rows) {
  return groupBy(rows, (g) => g.letter);
}

// Alle vorhandenen Anfangsbuchstaben der aktiven Begriffe (für die Buchstabenleiste)
function letters(db, projectId) {
  return [...new Set(register.all(db, projectId).map((g) => letterOf(g.term)))].sort((a, b) =>
    a === '#' ? 1 : b === '#' ? -1 : collator.compare(a, b),
  );
}

function getDetail(db, projectId, id) {
  const raw = register.get(db, projectId, id);
  if (!raw) return null;
  const counts = new Map();
  for (const g of register.all(db, projectId))
    counts.set(norm(g.term), (counts.get(norm(g.term)) || 0) + 1);
  return enrich(raw, counts);
}

module.exports = {
  RECOMMENDED,
  recommendedFields,
  glossarySchema,
  register,
  letterOf,
  listItems,
  groupByLetter,
  letters,
  getDetail,
  create: register.create,
  update: (db, pid, id, data) => register.patch(db, pid, id, data),
  get: register.get,
  setArchived: register.setArchived,
};
