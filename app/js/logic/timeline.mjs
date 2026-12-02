// Zeitleiste: chronologische Sicht auf Meilensteine, Terminverschiebungen, Abnahmen, Entscheidungen,
// Statusberichte, abgeschlossene Reviews, Wochenrückblicke und (optional) Besprechungen.
// `compose` und `milestoneGrid` sind rein (heute wird injiziert).
import * as milestones from './milestones.mjs';
import { formatDate } from '../lib/format.mjs';

// Reihenfolge = Sortierung bei gleichem Datum
export const TYPES = [
  { key: 'projekt', label: 'Projektrahmen', icon: 'flag' },
  { key: 'meilenstein', label: 'Meilensteine', icon: 'flag' },
  { key: 'verschiebung', label: 'Terminverschiebungen', icon: 'repeat' },
  { key: 'abnahme', label: 'Abnahmen', icon: 'stamp' },
  { key: 'entscheidung', label: 'Entscheidungen', icon: 'scale' },
  { key: 'bericht', label: 'Statusberichte', icon: 'file' },
  { key: 'review', label: 'Wochenreviews', icon: 'clipboard' },
  { key: 'tagebuch', label: 'Tagebuch (Auswahl)', icon: 'book' },
  { key: 'besprechung', label: 'Besprechungen', icon: 'message' },
];
export const TYPE_KEYS = TYPES.map((t) => t.key);
export const DEFAULT_TYPES = TYPE_KEYS.filter((k) => k !== 'besprechung');
const TYPE_BY_KEY = Object.fromEntries(TYPES.map((t) => [t.key, t]));
const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];
const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mär',
  'Apr',
  'Mai',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Okt',
  'Nov',
  'Dez',
];
const MAX_GRID_MONTHS = 24;

const monthKey = (iso) => iso.slice(0, 7);
const monthLabel = (key) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

function nextMonth(key) {
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

const event = (type, date, o) => ({
  type,
  typeLabel: TYPE_BY_KEY[type].label,
  icon: TYPE_BY_KEY[type].icon,
  date,
  code: '',
  status: '',
  ampel: null,
  detail: '',
  ...o,
});

/** Liest alle Quellen des Projekts. Rückgabe: { events, milestoneRows } (ungefiltert). */
export function collect(store, today) {
  const project = store.get('projects', 1) || {};
  const events = [];
  const active = (t) => store.active(t);

  if (project.start_date)
    events.push(event('projekt', project.start_date, { title: 'Projektstart', url: '/projekt' }));
  if (project.end_date)
    events.push(
      event('projekt', project.end_date, { title: 'Projektende (Plan)', url: '/projekt' }),
    );

  const ms = milestones.listWithMeta(store, today, {
    toleranceDays: project.tolerance_days ?? undefined,
  });
  const actual = new Map();
  for (const a of active('acceptances')) {
    if (!['abgenommen', 'mit Mängeln'].includes(a.result) || !a.acceptance_date) continue;
    if ((actual.get(a.milestone_id) || '') < a.acceptance_date)
      actual.set(a.milestone_id, a.acceptance_date);
  }
  const milestoneRows = ms.map((m) => ({
    id: m.id,
    code: m.code,
    title: m.title,
    status: m.status,
    ampel: m.ampel.value,
    plan: m.plan_date,
    forecast: m.forecast_date,
    actual: m.status === 'abgenommen' ? actual.get(m.id) || null : null,
  }));
  for (const m of milestoneRows) {
    const date = m.actual || m.forecast || m.plan;
    if (!date) continue;
    const parts = [];
    if (m.plan) parts.push(`Plan ${formatDate(m.plan)}`);
    if (m.forecast && m.forecast !== m.plan) parts.push(`Prognose ${formatDate(m.forecast)}`);
    if (m.actual) parts.push(`Ist ${formatDate(m.actual)}`);
    events.push(
      event('meilenstein', date, {
        code: m.code,
        title: m.title,
        url: `/meilensteine/${m.id}`,
        status: m.status,
        ampel: m.status === 'abgebrochen' ? null : m.ampel,
        detail: parts.join(' · '),
      }),
    );
  }

  // Terminverschiebungen (Terminhistorie)
  const byId = new Map(ms.map((m) => [m.id, m]));
  for (const h of store.all('milestone_history')) {
    const m = byId.get(h.milestone_id);
    if (!m) continue;
    const kind = h.date_kind === 'plan' ? 'Plantermin' : 'Prognose';
    const shift = Math.round((Date.parse(h.new_date) - Date.parse(h.old_date)) / 86400000);
    events.push(
      event('verschiebung', h.changed_on, {
        code: m.code,
        title: `${m.title}: ${kind} ${formatDate(h.old_date)} → ${formatDate(h.new_date)}`,
        url: `/meilensteine/${m.id}`,
        detail: `${shift > 0 ? '+' : ''}${shift} Tage. Grund: ${h.reason}`,
      }),
    );
  }

  for (const a of active('acceptances')) {
    const m = store.get('milestones', a.milestone_id);
    if (!m || !a.acceptance_date) continue;
    events.push(
      event('abnahme', a.acceptance_date, {
        code: a.code,
        title: `Abnahme ${m.code} ${m.title}`,
        url: `/abnahmen/${a.id}`,
        status: a.result,
      }),
    );
  }

  for (const d of active('decisions')) {
    const date = d.decided_on || d.due_date;
    if (!date) continue;
    events.push(
      event('entscheidung', date, {
        code: d.code,
        title: d.title,
        url: `/entscheidungen/${d.id}`,
        status: d.status,
        detail: d.decided_on ? '' : `Fällig am ${formatDate(d.due_date)}`,
      }),
    );
  }

  for (const r of active('status_reports'))
    events.push(
      event('bericht', r.report_date, {
        code: r.code,
        title: r.title,
        url: `/statusberichte/${r.id}`,
        detail: r.version > 1 ? `Version ${r.version}` : '',
      }),
    );

  for (const r of store.where('review_runs', (r) => r.completed_on))
    events.push(
      event('review', r.completed_on, {
        title: 'Wochenreview abgeschlossen',
        url: `/review/${r.id}`,
      }),
    );

  // Tagebuch als Auswahl: Wochenrückblicke und Tageseinträge mit Ampel gelb/rot
  for (const e of active('diary_entries').filter(
    (e) => e.kind === 'woche' || ['gelb', 'rot'].includes(e.ampel),
  ))
    events.push(
      event('tagebuch', e.entry_date, {
        code: e.code,
        title: e.kind === 'woche' ? 'Wochenrückblick' : 'Tageseintrag',
        url: `/tagebuch/${e.id}`,
        ampel: e.ampel || null,
        detail: ((e.kind === 'woche' ? e.achieved : e.body) || '').split('\n')[0].slice(0, 140),
      }),
    );

  for (const m of active('meetings'))
    events.push(
      event('besprechung', m.meeting_date, {
        code: m.code,
        title: m.title,
        url: `/besprechungen/${m.id}`,
        status: m.status,
      }),
    );

  return { events: events.filter((e) => isIso(e.date)), milestoneRows };
}

// Filter aus der URL: nur bekannte Typen, nur gültige ISO-Daten
export function normalizeFilter({ types, from, to } = {}) {
  const list = [].concat(types || []).filter((t) => TYPE_KEYS.includes(t));
  return {
    types: list.length ? TYPE_KEYS.filter((k) => list.includes(k)) : [...DEFAULT_TYPES],
    from: isIso(from) ? from : '',
    to: isIso(to) ? to : '',
  };
}

/**
 * Filtert, sortiert und gruppiert nach Monat; die "heute"-Marke steht an ihrer Stelle.
 * Rückgabe: { groups: [{key, label, items}], counts: {typ: n}, total }
 */
export function compose(events, { today, types, from = '', to = '' } = {}) {
  const f = normalizeFilter({ types, from, to });
  const inRange = events.filter((e) => (!f.from || e.date >= f.from) && (!f.to || e.date <= f.to));
  const counts = Object.fromEntries(TYPE_KEYS.map((k) => [k, 0]));
  for (const e of inRange) counts[e.type]++;
  const shown = inRange.filter((e) => f.types.includes(e.type));
  const rank = Object.fromEntries(TYPE_KEYS.map((k, i) => [k, i]));
  const items = shown
    .map((e) => ({ ...e, past: e.date < today, isToday: false }))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        rank[a.type] - rank[b.type] ||
        a.code.localeCompare(b.code, 'de', { numeric: true }) ||
        a.title.localeCompare(b.title, 'de'),
    );

  const todayInRange = (!f.from || today >= f.from) && (!f.to || today <= f.to);
  if (todayInRange) {
    const marker = { isToday: true, date: today, title: 'Heute', type: 'heute' };
    const at = items.findIndex((e) => e.date >= today);
    items.splice(at < 0 ? items.length : at, 0, marker);
  }

  const groups = [];
  for (const it of items) {
    const key = monthKey(it.date);
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      g = { key, label: monthLabel(key), items: [], current: key === monthKey(today) };
      groups.push(g);
    }
    g.items.push(it);
  }
  return { groups, counts, total: shown.length, filter: f };
}

/**
 * Meilenstein-Raster (Gantt-artig, aber als Tabelle): Zeilen = Meilensteine, Spalten = Monate.
 * Markierungen: Plan, Prognose (nur bei Abweichung), Ist. Alles mit Symbol und Text.
 */
export function milestoneGrid(rows, { today, from = '', to = '' } = {}) {
  const dated = rows.filter((m) => m.plan || m.forecast || m.actual);
  if (!dated.length) return { months: [], rows: [], capped: false };
  const all = dated.flatMap((m) => [m.plan, m.forecast, m.actual].filter(Boolean)).sort();
  let first = monthKey(all[0]);
  let last = monthKey(all[all.length - 1]);
  const t = monthKey(today);
  if (from) first = monthKey(from) > first ? monthKey(from) : first;
  if (to) last = monthKey(to) < last ? monthKey(to) : last;
  const months = [];
  let capped = false;
  for (let k = first; k <= last; k = nextMonth(k)) {
    if (months.length >= MAX_GRID_MONTHS) {
      capped = true;
      break;
    }
    months.push({
      key: k,
      label: `${MONTHS_SHORT[Number(k.slice(5, 7)) - 1]} ${k.slice(2, 4)}`,
      isToday: k === t,
    });
  }
  const index = new Map(months.map((m, i) => [m.key, i]));
  const out = dated
    .map((m) => {
      const cells = months.map(() => []);
      const put = (date, symbol, label) => {
        const i = index.get(monthKey(date));
        if (i !== undefined) cells[i].push({ symbol, label, date: formatDate(date) });
      };
      if (m.plan) put(m.plan, '◇', 'Plan');
      if (m.forecast && m.forecast !== m.plan) put(m.forecast, '▲', 'Prognose');
      if (m.actual) put(m.actual, '●', 'Ist');
      return { ...m, cells };
    })
    .filter((m) => m.cells.some((c) => c.length))
    .sort((a, b) => (a.plan || a.forecast || '').localeCompare(b.plan || b.forecast || ''));
  return { months, rows: out, capped };
}

export function build(store, today, query = {}) {
  const { events, milestoneRows } = collect(store, today);
  const list = compose(events, { today, ...query });
  const grid = milestoneGrid(milestoneRows, { today, from: list.filter.from, to: list.filter.to });
  return { ...list, grid, types: TYPES, totalAll: events.length };
}
