// Projekttagebuch: Einträge sind nach dem Speichern nur ergänzbar (Ergänzung/Korrektur mit Zeitstempel),
// nie überschreibbar. Löschen gibt es nicht; Archivieren braucht eine Begründung.
const { z, text, required, requiredDate, choice } = require('../lib/validate');
const { groupBy, matchesText } = require('../lib/list');
const { isoWeek } = require('../lib/format');
const { createRegister } = require('./register');
const { logEvent } = require('./history');
const { missingWeekReviews } = require('./status');
const references = require('./references');

const KINDS = ['tag', 'woche'];
const KIND_LABEL = { tag: 'Tageseintrag', woche: 'Wochenrückblick' };
const ADDITION_KINDS = ['Ergänzung', 'Korrektur'];
const WEEK_FIELDS = ['achieved', 'missed', 'new_risks', 'decisions_note', 'next_week', 'mood'];

const ampelField = z
  .enum(['', 'gruen', 'gelb', 'rot'], { error: 'Bitte eine gültige Ampel wählen.' })
  .default('')
  .transform((v) => v || null);

const diarySchema = z
  .object({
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
  })
  .superRefine((d, ctx) => {
    if (d.kind === 'tag' && !d.body)
      ctx.addIssue({
        code: 'custom',
        path: ['body'],
        message: 'Bitte mindestens einen Stichpunkt eintragen.',
      });
    if (d.kind === 'woche' && !d.body && !WEEK_FIELDS.some((f) => d[f]) && !d.ampel)
      ctx.addIssue({
        code: 'custom',
        path: ['achieved'],
        message: 'Bitte den Wochenrückblick wenigstens teilweise ausfüllen.',
      });
  })
  // Rückblick-Felder gehören nur zum Wochenrückblick
  .transform((d) =>
    d.kind === 'tag'
      ? { ...d, ampel: null, ...Object.fromEntries(WEEK_FIELDS.map((f) => [f, ''])) }
      : d,
  );

const additionSchema = z.object({
  kind: choice(ADDITION_KINDS, 'Ergänzung'),
  body: required('Der Text', 2000),
});

const archiveSchema = z.object({ reason: required('Die Begründung', 500) });

const FIELDS = ['kind', 'entry_date', 'body', 'ampel', ...WEEK_FIELDS];
const register = createRegister({
  table: 'diary_entries',
  type: 'diary_entry',
  label: 'Tagebucheintrag',
  prefix: 'TB',
  fields: [...FIELDS, 'archive_reason'],
  labels: {},
});

// Es gibt absichtlich kein update: ein gespeicherter Eintrag bleibt, wie er war.
const create = (db, projectId, data) => register.create(db, projectId, data);

function addAddition(db, projectId, id, data) {
  const entry = register.get(db, projectId, id);
  if (!entry || entry.archived_at) return false;
  db.transaction(() => {
    db.prepare(
      'INSERT INTO diary_additions (project_id, entry_id, kind, body) VALUES (?, ?, ?, ?)',
    ).run(projectId, id, data.kind, data.body);
    logEvent(db, {
      projectId,
      type: 'diary_entry',
      entityId: id,
      field: data.kind,
      newValue: data.body.slice(0, 120),
    });
  })();
  return true;
}

function archive(db, projectId, id, reason) {
  const entry = register.get(db, projectId, id);
  if (!entry || entry.archived_at) return false;
  db.transaction(() => {
    db.prepare(
      `UPDATE diary_entries SET archived_at = datetime('now'), archive_reason = ?
       WHERE id = ? AND project_id = ?`,
    ).run(reason, id, projectId);
    logEvent(db, {
      projectId,
      type: 'diary_entry',
      entityId: id,
      field: 'Archiv',
      newValue: `archiviert: ${reason}`,
    });
  })();
  return true;
}

function restore(db, projectId, id) {
  return register.setArchived(db, projectId, id, false);
}

function additionsByEntry(db, projectId) {
  const map = new Map();
  for (const a of db
    .prepare('SELECT * FROM diary_additions WHERE project_id = ? ORDER BY id')
    .all(projectId)) {
    if (!map.has(a.entry_id)) map.set(a.entry_id, []);
    map.get(a.entry_id).push(a);
  }
  return map;
}

function enrich(e, additions, cache, db, projectId) {
  const text = [e.body, e.achieved, e.missed, e.new_risks, e.decisions_note, e.next_week]
    .concat((additions.get(e.id) || []).map((a) => a.body))
    .join('\n');
  return {
    ...e,
    kindLabel: KIND_LABEL[e.kind],
    week: isoWeek(e.entry_date),
    additions: additions.get(e.id) || [],
    refs: references
      .extractRefs(db, projectId, text, cache)
      .filter((r) => !(r.type === 'diary_entry' && r.id === e.id)),
  };
}

// Neueste Einträge oben: Datum absteigend, bei gleichem Datum der zuletzt angelegte zuerst
const newestFirst = (a, b) => b.entry_date.localeCompare(a.entry_date) || b.id - a.id;

function listItems(db, projectId, { q = '', kind = '', archived = false } = {}) {
  const additions = additionsByEntry(db, projectId);
  const cache = new Map();
  return register
    .all(db, projectId, { archived })
    .sort(newestFirst)
    .map((e) => enrich(e, additions, cache, db, projectId))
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

// Nach Kalenderwoche gruppieren; der Wochenrückblick steht je Woche oben
function groupWeeks(rows) {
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

function getDetail(db, projectId, id) {
  const raw = register.get(db, projectId, id);
  if (!raw) return null;
  return enrich(raw, additionsByEntry(db, projectId), new Map(), db, projectId);
}

// Hinweis: Wochen ohne Rückblick (nur aktive Einträge zählen)
function reviewGaps(db, projectId, today) {
  return missingWeekReviews(register.all(db, projectId), today);
}

module.exports = {
  KINDS,
  KIND_LABEL,
  ADDITION_KINDS,
  diarySchema,
  additionSchema,
  archiveSchema,
  register,
  create,
  addAddition,
  archive,
  restore,
  listItems,
  groupWeeks,
  getDetail,
  reviewGaps,
  get: register.get,
};
