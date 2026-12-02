// Glossar (G-001): Begriffe und Abkürzungen, alphabetisch
import { text, required } from '../lib/validate.mjs';
import { groupBy, matchesText } from '../lib/list.mjs';
import { createRegister } from './register.mjs';

export const LABELS = { term: 'Begriff / Abkürzung', definition: 'Bedeutung', remark: 'Bemerkung' };
export const FIELDS = Object.keys(LABELS);

export const schema = {
  term: required('Der Begriff', 200),
  definition: text(2000),
  remark: text(1000),
};

export const register = createRegister({
  table: 'glossary',
  type: 'glossary_term',
  label: 'Glossar',
  prefix: 'G',
  fields: FIELDS,
});

const norm = (s) => String(s).trim().toLocaleLowerCase('de');
const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

export function letterOf(term) {
  const c = String(term)
    .trim()
    .charAt(0)
    .toLocaleUpperCase('de')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
  return /^[A-Z]$/.test(c) ? c : '#';
}

export const RECOMMENDED = { definition: 'Noch keine Bedeutung eingetragen.' };

const isEmpty = (v) => v == null || String(v).trim() === '';

function counts(store) {
  const m = new Map();
  for (const g of register.all(store)) m.set(norm(g.term), (m.get(norm(g.term)) || 0) + 1);
  return m;
}

function enrich(g, c) {
  const out = Object.entries(RECOMMENDED)
    .filter(([k]) => isEmpty(g[k]))
    .map(([, msg]) => msg);
  if (c.get(norm(g.term)) > 1) out.push('Dieser Begriff steht mehrfach im Glossar.');
  return { ...g, letter: letterOf(g.term), hints: out };
}

export function listItems(store, { q = '', letter = '', archived = false } = {}) {
  const c = counts(store);
  return register
    .all(store, { archived })
    .map((g) => enrich(g, c))
    .filter(
      (g) =>
        (!letter || g.letter === letter) &&
        matchesText(g, q, ['code', 'term', 'definition', 'remark']),
    )
    .sort((a, b) => collator.compare(a.term, b.term) || a.id - b.id);
}

export const groupByLetter = (rows) => groupBy(rows, (g) => g.letter);

export function letters(store) {
  return [...new Set(register.all(store).map((g) => letterOf(g.term)))].sort((a, b) =>
    a === '#' ? 1 : b === '#' ? -1 : collator.compare(a, b),
  );
}

export function getDetail(store, id) {
  const raw = register.get(store, id);
  return raw ? enrich(raw, counts(store)) : null;
}
