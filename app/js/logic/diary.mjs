// Projekttagebuch (TB-001): Tageseinträge und Wochenrückblicke. Kein Bearbeiten, nur ergänzen;
// Archivieren mit Begründung.
import { text, required, requiredDate, choice } from '../lib/validate.mjs';
import { groupBy, matchesText } from '../lib/list.mjs';
import { isoWeek } from '../lib/format.mjs';
import { createRegister } from './register.mjs';
import { missingWeekReviews } from './status.mjs';
import { extractRefs } from './references.mjs';

export const KINDS = ['tag', 'woche'];
export const KIND_LABEL = { tag: 'Tageseintrag', woche: 'Wochenrückblick' };
export const ADDITION_KINDS = ['Ergänzung', 'Korrektur'];
const WEEK_FIELDS = ['achieved', 'missed', 'new_risks', 'decisions_note', 'next_week', 'mood'];

const ampelField = choice(['', 'gruen', 'gelb', 'rot'], '', 'Bitte eine gültige Ampel wählen.');

export const schema = {
  kind: choice(KINDS, 'tag'),
  entry_date: requiredDate(),
  body: text(5000),
  ampel: ampelField,
  achieved: text(2000),
  missed: text(2000),
  new_risks: text(2000),
  decisions_note: text(1000),
  next_week: text(2000),
  mood: text(500),
};

// Prüft und bereinigt (verändert d): Tageseinträge verwerfen die Wochenfelder
export function validate(d) {
  d.ampel = d.ampel || null;
  if (d.kind === 'tag' && !d.body) return { body: 'Bitte mindestens einen Stichpunkt eintragen.' };
  if (d.kind === 'woche' && !d.body && !WEEK_FIELDS.some((f) => d[f]) && !d.ampel)
    return { achieved: 'Bitte den Wochenrückblick wenigstens teilweise ausfüllen.' };
  if (d.kind === 'tag')
    Object.assign(d, { ampel: null }, Object.fromEntries(WEEK_FIELDS.map((f) => [f, null])));
  return null;
}

export const additionSchema = {
  kind: choice(ADDITION_KINDS, 'Ergänzung'),
  body: required('Der Text', 2000),
};
export const archiveSchema = { reason: required('Die Begründung', 500) };

export const FIELDS = ['kind', 'entry_date', 'body', 'ampel', ...WEEK_FIELDS];

export const register = createRegister({
  table: 'diary_entries',
  type: 'diary_entry',
  label: 'Tagebucheintrag',
  prefix: 'TB',
  fields: [...FIELDS, 'archive_reason'],
});

export const create = (store, data) => register.create(store, data);

export function addAddition(store, id, data) {
  const entry = register.get(store, id);
  if (!entry || entry.archived_at) return false;
  store.action(`Tagebuch: ${data.kind}`, () =>
    store.insert('diary_additions', { entry_id: id, kind: data.kind, body: data.body }),
  );
  return true;
}

export function archive(store, id, reason) {
  const entry = register.get(store, id);
  if (!entry || entry.archived_at) return false;
  store.action('Tagebucheintrag archivieren', () =>
    store.update('diary_entries', id, { archived_at: store.now(), archive_reason: reason }),
  );
  return true;
}

export const restore = (store, id) => register.setArchived(store, id, false);

function additionsByEntry(store) {
  const map = new Map();
  for (const a of store.all('diary_additions')) {
    if (!map.has(a.entry_id)) map.set(a.entry_id, []);
    map.get(a.entry_id).push(a);
  }
  return map;
}

function enrich(store, e, additions, cache) {
  const txt = [e.body, e.achieved, e.missed, e.new_risks, e.decisions_note, e.next_week]
    .concat((additions.get(e.id) || []).map((a) => a.body))
    .join('\n');
  return {
    ...e,
    kindLabel: KIND_LABEL[e.kind],
    week: isoWeek(e.entry_date),
    additions: additions.get(e.id) || [],
    refs: extractRefs(store, txt, cache).filter(
      (r) => !(r.type === 'diary_entry' && r.id === e.id),
    ),
  };
}

const newestFirst = (a, b) => b.entry_date.localeCompare(a.entry_date) || b.id - a.id;

export function listItems(store, { q = '', kind = '', archived = false } = {}) {
  const additions = additionsByEntry(store);
  const cache = new Map();
  return register
    .all(store, { archived })
    .sort(newestFirst)
    .map((e) => enrich(store, e, additions, cache))
    .filter(
      (e) =>
        (!kind || e.kind === kind) &&
        (matchesText(e, q, [
          'code',
          'body',
          'achieved',
          'missed',
          'new_risks',
          'decisions_note',
          'next_week',
        ]) ||
          e.additions.some((a) => matchesText(a, q, ['body']))),
    );
}

export function groupWeeks(rows) {
  return groupBy(
    rows,
    (e) => `${e.week.year}-${String(e.week.week).padStart(2, '0')}`,
    (key, e) => `KW ${e.week.week} / ${e.week.year}`,
  ).map((g) => ({
    ...g,
    reviews: g.items.filter((e) => e.kind === 'woche'),
    days: g.items.filter((e) => e.kind === 'tag'),
  }));
}

export function getDetail(store, id) {
  const raw = register.get(store, id);
  return raw ? enrich(store, raw, additionsByEntry(store), new Map()) : null;
}

export const reviewGaps = (store, today) => missingWeekReviews(register.all(store), today);
