// Abnahmen (AB-001) je Meilenstein: Kriterien aus dem Meilenstein, Mängel, Ergebnis setzt den
// Meilensteinstatus (status.milestoneStatusFor) in derselben Aktion.
import { text, required, isoDate, optionalId, choice } from '../lib/validate.mjs';
import { sortRows, byDate, byText, matchesText, groupBy } from '../lib/list.mjs';
import { createRegister } from './register.mjs';
import { personMap } from './stakeholders.mjs';
import { milestoneStatusFor } from './status.mjs';
import { addLink } from './references.mjs';

export const RESULTS = ['offen', 'abgenommen', 'mit Mängeln', 'nicht abgenommen'];
export const CRITERION_RESULTS = ['offen', 'erfüllt', 'teilweise', 'nicht erfüllt'];
export const SEVERITIES = ['kritisch', 'wesentlich', 'geringfügig'];

export const LABELS = {
  acceptance_date: 'Datum',
  contractor: 'Auftragnehmer / Lieferer',
  acceptor: 'Abnehmende Person(en)',
  participants: 'Teilnehmer',
  basis: 'Grundlage',
  result: 'Ergebnis',
  reservation_until: 'Nachbesserung bis',
  reject_reason: 'Begründung (nicht abgenommen)',
  new_date: 'Neutermin',
  notes: 'Notizen',
};
export const FIELDS = ['milestone_id', ...Object.keys(LABELS)];

export const schema = {
  milestone_id: optionalId,
  acceptance_date: isoDate,
  contractor: text(300),
  acceptor: text(300),
  participants: text(1000),
  basis: text(1000),
  result: choice(RESULTS, 'offen'),
  reservation_until: isoDate,
  reject_reason: text(1000),
  new_date: isoDate,
  notes: text(3000),
};
export const criterionSchema = { text: required('Das Kriterium', 500) };
export const defectSchema = {
  text: required('Die Beschreibung', 1000),
  severity: choice(['', ...SEVERITIES], '', 'Bitte einen gültigen Schweregrad wählen.'),
  due_date: isoDate,
  responsible_id: optionalId,
};

export const register = createRegister({
  table: 'acceptances',
  type: 'acceptance',
  label: 'Abnahme',
  prefix: 'AB',
  fields: FIELDS,
  statuses: RESULTS,
});

// Kriterien des Meilensteins (eine Zeile je Kriterium, Aufzählungszeichen entfernt)
export function criteriaOf(milestone) {
  return String(milestone.acceptance_criteria || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*(?:\[[ xX]?\]\s*)?/, '').trim())
    .filter(Boolean);
}

// Innerhalb einer Aktion: Meilensteinstatus passend zum Ergebnis setzen
function syncMilestone(store, milestoneId, result, { creating = false } = {}) {
  const m = store.get('milestones', milestoneId);
  if (!m) return null;
  if (creating && result === 'offen' && !['offen', 'in Arbeit'].includes(m.status)) return null;
  const from = m.status;
  const target = milestoneStatusFor(result, from);
  if (!target) return null;
  store.update('milestones', m.id, { status: target });
  return { code: m.code, from, to: target };
}

export function checkMilestone(store, milestoneId) {
  if (!milestoneId) return 'Bitte einen Meilenstein wählen.';
  return store.get('milestones', milestoneId) ? null : 'Diesen Meilenstein gibt es nicht.';
}

const pick = (d) => Object.fromEntries(FIELDS.filter((f) => f in d).map((f) => [f, d[f] ?? null]));

export function create(store, data) {
  return store.action('Abnahme anlegen', () => {
    const row = register.insert(store, pick(data));
    const m = store.get('milestones', data.milestone_id);
    criteriaOf(m).forEach((t, i) =>
      store.insert('acceptance_items', {
        acceptance_id: row.id,
        kind: 'criterion',
        position: i + 1,
        text: t,
        result: 'offen',
      }),
    );
    addLink(store, 'acceptance', row.id, 'milestone', m.id);
    const change = syncMilestone(store, m.id, data.result, { creating: true });
    return { id: row.id, milestoneChange: change };
  });
}

export function update(store, id, data) {
  const before = register.get(store, id);
  if (!before) return { ok: false };
  // Werte vorher sichern: register.get liefert die lebende Zeile, die update verändert
  const { result: oldResult, milestone_id: milestoneId } = before;
  return store.action('Abnahme bearbeiten', () => {
    const rest = pick(data);
    delete rest.milestone_id;
    store.update('acceptances', id, rest);
    const change =
      rest.result && rest.result !== oldResult
        ? syncMilestone(store, milestoneId, rest.result)
        : null;
    return { ok: true, milestoneChange: change };
  });
}

export function setStatus(store, id, result) {
  if (!RESULTS.includes(result) || !register.get(store, id)) return false;
  return update(store, id, { result }).ok;
}

export function getItems(store, acceptanceId) {
  const rows = store
    .where('acceptance_items', (i) => i.acceptance_id === acceptanceId)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id - b.id);
  return {
    criteria: rows.filter((r) => r.kind === 'criterion'),
    defects: rows.filter((r) => r.kind === 'defect'),
  };
}

const ownItem = (store, acceptanceId, itemId) => {
  const i = store.get('acceptance_items', itemId);
  return i && i.acceptance_id === acceptanceId ? i : null;
};

const nextPosition = (store, acceptanceId, kind) =>
  Math.max(
    0,
    ...store
      .where('acceptance_items', (i) => i.acceptance_id === acceptanceId && i.kind === kind)
      .map((i) => i.position || 0),
  ) + 1;

// rows: [{ id, result, evidence, remark }]
export function saveCriteria(store, acceptanceId, rows) {
  let changed = 0;
  store.action('Abnahmekriterien prüfen', () => {
    for (const r of rows) {
      const item = ownItem(store, acceptanceId, r.id);
      if (!item || item.kind !== 'criterion' || !CRITERION_RESULTS.includes(r.result)) continue;
      const evidence = String(r.evidence ?? '').slice(0, 500) || null;
      const remark = String(r.remark ?? '').slice(0, 500) || null;
      if (
        item.result === r.result &&
        (item.evidence ?? null) === evidence &&
        (item.remark ?? null) === remark
      )
        continue;
      store.update('acceptance_items', item.id, { result: r.result, evidence, remark });
      changed++;
    }
  });
  return changed;
}

export function addCriterion(store, acceptanceId, data) {
  store.action('Abnahmekriterium hinzufügen', () =>
    store.insert('acceptance_items', {
      acceptance_id: acceptanceId,
      kind: 'criterion',
      position: nextPosition(store, acceptanceId, 'criterion'),
      text: data.text,
      result: 'offen',
    }),
  );
}

export function checkPerson(store, personId) {
  if (!personId) return null;
  return store.get('stakeholders', personId) ? null : 'Diese Person gibt es nicht.';
}

export function addDefect(store, acceptanceId, data) {
  store.action('Abnahme: Mangel erfassen', () =>
    store.insert('acceptance_items', {
      acceptance_id: acceptanceId,
      kind: 'defect',
      position: nextPosition(store, acceptanceId, 'defect'),
      text: data.text,
      severity: data.severity || null,
      due_date: data.due_date,
      responsible_id: data.responsible_id,
      done: 0,
    }),
  );
}

export function toggleDefect(store, acceptanceId, itemId) {
  const item = ownItem(store, acceptanceId, itemId);
  if (!item || item.kind !== 'defect') return false;
  store.action('Abnahme: Mangel behoben', () =>
    store.update('acceptance_items', item.id, { done: item.done ? 0 : 1 }),
  );
  return true;
}

export function removeItem(store, acceptanceId, itemId) {
  const item = ownItem(store, acceptanceId, itemId);
  if (!item) return false;
  store.action('Abnahme: Eintrag entfernen', () => store.remove('acceptance_items', item.id));
  return true;
}

export function stats(items) {
  const c = items.criteria;
  const count = (r) => c.filter((x) => x.result === r).length;
  return {
    criteria: c.length,
    met: count('erfüllt'),
    partial: count('teilweise'),
    failed: count('nicht erfüllt'),
    open: count('offen'),
    defects: items.defects.length,
    defectsOpen: items.defects.filter((d) => !d.done).length,
  };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const RECOMMENDED_BASE = { acceptor: 'Keine abnehmende Person angegeben.' };
const RECOMMENDED_BY_RESULT = {
  offen: { acceptance_date: 'Noch kein Abnahmedatum.' },
  abgenommen: {},
  'mit Mängeln': { reservation_until: 'Keine Frist für die Nachbesserung angegeben.' },
  'nicht abgenommen': {
    reject_reason: 'Keine Begründung für die Nicht-Abnahme.',
    new_date: 'Kein Neutermin genannt.',
  },
};
export const recommendedFor = (result) => ({
  ...(RECOMMENDED_BY_RESULT[result] || {}),
  ...RECOMMENDED_BASE,
});

const isEmpty = (v) => v == null || String(v).trim() === '';

function hintsFor(a, s, items, today) {
  const out = [];
  const fieldHints = Object.entries(recommendedFor(a.result))
    .filter(([k]) => isEmpty(a[k]))
    .map(([, msg]) => msg);
  if (a.result === 'offen') {
    if (s.open)
      out.push(`${plural(s.open, 'Kriterium ist', 'Kriterien sind')} noch nicht geprüft.`);
    out.push('Ergebnis noch nicht festgehalten.');
  }
  if (a.result === 'abgenommen' && s.criteria && s.met < s.criteria)
    out.push(
      `Abgenommen, aber ${plural(s.criteria - s.met, 'Kriterium ist', 'Kriterien sind')} nicht als erfüllt markiert.`,
    );
  if (a.result === 'mit Mängeln') {
    if (!s.defects) out.push('„Mit Mängeln“ gewählt, aber keine Mängel erfasst.');
    if (a.reservation_until && a.reservation_until < today && s.defectsOpen)
      out.push(
        `Nachbesserungsfrist abgelaufen, ${plural(s.defectsOpen, 'Mangel', 'Mängel')} offen.`,
      );
  }
  out.unshift(...fieldHints);
  const missing = items.defects.filter((d) => !d.done && !d.due_date).length;
  if (missing)
    out.push(`${plural(missing, 'offener Mangel hat', 'offene Mängel haben')} keine Frist.`);
  return [...new Set(out)];
}

export function retroCount(store, milestoneId) {
  return store.where(
    'lessons',
    (l) => l.milestone_id === milestoneId && l.kind === 'retro' && !l.archived_at,
  ).length;
}

function enrich(store, a, today) {
  const items = getItems(store, a.id);
  const s = stats(items);
  return {
    ...a,
    milestone: store.get('milestones', a.milestone_id) || null,
    stats: s,
    hints: hintsFor(a, s, items, today),
    needsRetro:
      ['abgenommen', 'mit Mängeln'].includes(a.result) && !retroCount(store, a.milestone_id),
  };
}

const RANK = Object.fromEntries(RESULTS.map((r, i) => [r, i]));
const CMPS = {
  date: byDate('acceptance_date'),
  code: () => 0,
  milestone: (a, b) =>
    String(a.milestone?.code ?? '').localeCompare(String(b.milestone?.code ?? ''), 'de', {
      numeric: true,
    }),
  result: (a, b) => RANK[a.result] - RANK[b.result],
  title: byText('title'),
};

export function listItems(
  store,
  today,
  { q = '', result = '', milestone = '', archived = false, sort, dir } = {},
) {
  const rows = register
    .all(store, { archived })
    .map((a) => enrich(store, a, today))
    .filter(
      (a) =>
        (!result || a.result === result) &&
        (!milestone || String(a.milestone_id) === String(milestone)) &&
        matchesText({ ...a, mtitle: `${a.milestone?.code} ${a.milestone?.title}` }, q, [
          'code',
          'mtitle',
          'acceptor',
          'notes',
        ]),
    );
  return sortRows(rows, sort || 'date', dir || (sort ? 'asc' : 'desc'), CMPS, 'date');
}

export function groupByMilestone(rows) {
  return groupBy(
    rows,
    (a) => a.milestone_id,
    (k, a) => (a.milestone ? `${a.milestone.code} ${a.milestone.title}` : 'Ohne Meilenstein'),
  );
}

export function getDetail(store, id, today) {
  const raw = register.get(store, id);
  if (!raw) return null;
  const items = getItems(store, raw.id);
  const people = personMap(store);
  return {
    ...enrich(store, raw, today),
    criteria: items.criteria,
    defects: items.defects.map((d) => ({ ...d, responsible: people.get(d.responsible_id) || '' })),
  };
}

export function milestoneOptions(store) {
  return store
    .active('milestones')
    .sort(
      (a, b) =>
        (a.plan_date ? 0 : 1) - (b.plan_date ? 0 : 1) ||
        (a.plan_date || '').localeCompare(b.plan_date || '') ||
        a.id - b.id,
    )
    .map((m) => ({ value: String(m.id), label: `${m.code} ${m.title}` }));
}
