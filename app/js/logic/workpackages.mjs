// Arbeitspakete (AP-1, AP-2.1): Baum, Aufsummierung, Ampel, Checklisten, Abhängigkeiten
import {
  text,
  required,
  isoDate,
  number,
  integer,
  optionalId,
  choice,
  ampelOverride,
} from '../lib/validate.mjs';
import { workPackageAmpel, isOverdue } from './status.mjs';
import { buildTree, flatten, descendantIds, rollup, wouldCreateCycle } from './wptree.mjs';
import { assignmentsByWp } from './raci.mjs';
import { sources } from './references.mjs';

export const STATUSES = [
  'offen',
  'in Arbeit',
  'blockiert',
  'in Abnahme',
  'erledigt',
  'abgebrochen',
];

export const LABELS = {
  title: 'Titel',
  parent_id: 'Übergeordnet',
  start_date: 'Start',
  end_date: 'Ende',
  effort_plan: 'Aufwand Plan (PT)',
  effort_actual: 'Aufwand Ist (PT)',
  effort_rest: 'Aufwand Rest (PT)',
  status: 'Status',
  progress: 'Fortschritt (%)',
  goal: 'Ziel / Ergebnis',
  inputs: 'Eingaben / Voraussetzungen',
  open_points: 'Offene Punkte',
  risks_note: 'Risiken / Hinweise',
  ampel_override: 'Ampel (manuell)',
  override_reason: 'Begründung Ampel',
};
export const FIELDS = Object.keys(LABELS);

const progress = (raw) => {
  const r = integer(0, 100)(raw);
  return r.error ? r : { value: r.value ?? 0 };
};

export const workPackageSchema = {
  title: required('Titel'),
  parent_id: optionalId,
  start_date: isoDate,
  end_date: isoDate,
  effort_plan: number(),
  effort_actual: number(),
  effort_rest: number(),
  status: choice(STATUSES, 'offen'),
  progress,
  goal: text(2000),
  inputs: text(2000),
  open_points: text(2000),
  risks_note: text(500),
  ampel_override: ampelOverride,
  override_reason: text(500),
};

export function validate(d) {
  const e = {};
  if (d.start_date && d.end_date && d.end_date < d.start_date)
    e.end_date = 'Das Ende darf nicht vor dem Start liegen.';
  if (d.ampel_override && !d.override_reason)
    e.override_reason = 'Bitte die manuelle Ampel begründen.';
  return Object.keys(e).length ? e : null;
}

export const checklistSchema = {
  kind: choice(['deliverable', 'criterion'], undefined, 'Ungültige Liste.'),
  text: required('Eintrag', 500),
};

const allRows = (store, { archived = false } = {}) =>
  archived ? store.archived('work_packages') : store.active('work_packages');
export { allRows, descendantIds };

export const get = (store, id) => store.get('work_packages', id);

// Aktive Pakete als Auswahl (Elternpaket, Abhängigkeiten), optional ohne bestimmte IDs
export function options(store, excludeIds = new Set()) {
  return flatten(buildTree(allRows(store)))
    .filter((n) => !excludeIds.has(n.id))
    .map((n) => ({ value: String(n.id), label: `${'– '.repeat(n.depth)}${n.code} ${n.title}` }));
}

// Empfohlene Felder (nur Pakete ohne Unterpakete); A kommt aus der RACI-Matrix (eigener Hinweis)
export const RECOMMENDED = {
  goal: 'Kein Ziel / Ergebnis beschrieben',
  end_date: 'Kein Endtermin',
  effort_plan: 'Kein Planaufwand',
};

const isEmpty = (v) => v == null || String(v).trim() === '';

export function hintsFor(wp, { assignment, predecessors }) {
  const hints = [];
  if (!assignment.a.length) hints.push('Kein Verantwortlicher (A) in der RACI-Matrix');
  if (!wp.hasChildren) {
    for (const [k, msg] of Object.entries(RECOMMENDED)) if (isEmpty(wp[k])) hints.push(msg);
  }
  for (const p of predecessors) {
    if (p.end_date && wp.start_date && p.end_date > wp.start_date)
      hints.push(`Startet vor Ende des Vorgängers ${p.code}`);
  }
  return hints;
}

// Liste/Baum mit Kennzahlen: Aufsummierung, Ampel, Überfälligkeit, Verantwortliche aus RACI
export function listWithMeta(store, today, { tolerancePct } = {}) {
  const rows = allRows(store);
  const roots = buildTree(rows);
  const agg = rollup(roots);
  const raci = assignmentsByWp(store);
  const deps = store.all('wp_dependencies');
  const byId = new Map(rows.map((r) => [r.id, r]));
  return flatten(roots).map((n) => {
    const a = agg.get(n.id);
    const view = { ...n, ...a, hasChildren: n.children.length > 0 };
    const assignment = raci.get(n.id) || { a: [], r: [] };
    const predecessors = deps
      .filter((d) => d.wp_id === n.id)
      .map((d) => byId.get(d.depends_on_id))
      .filter(Boolean);
    return {
      ...view,
      children: undefined,
      responsible: assignment.a,
      executors: assignment.r,
      ampel: workPackageAmpel(view, { today, tolerancePct }),
      overdue: isOverdue(n.end_date, n.status, today),
      predecessors,
      hints: hintsFor(view, { assignment, predecessors }),
    };
  });
}

export function getWithMeta(store, id, today, opts) {
  return listWithMeta(store, today, opts).find((r) => r.id === id) || null;
}

export function listArchived(store) {
  return allRows(store, { archived: true }).sort((a, b) =>
    a.code.localeCompare(b.code, 'de', { numeric: true }),
  );
}

function nextPosition(store, parentId) {
  return (
    Math.max(
      0,
      ...store
        .where('work_packages', (w) => (w.parent_id ?? null) === (parentId ?? null))
        .map((w) => w.position || 0),
    ) + 1
  );
}

// Elternpaket: muss existieren und darf kein Nachfahre des Pakets selbst sein.
export function checkParent(store, parentId, selfId = null) {
  if (!parentId) return null;
  const parent = get(store, parentId);
  if (!parent || parent.archived_at) return 'Das übergeordnete Arbeitspaket gibt es nicht.';
  if (selfId) {
    if (parentId === selfId) return 'Ein Arbeitspaket kann nicht sich selbst untergeordnet sein.';
    if (descendantIds(allRows(store), selfId).has(parentId))
      return 'Das Paket kann nicht einem eigenen Unterpaket untergeordnet werden.';
  }
  return null;
}

// AP-1, AP-2 auf oberster Ebene, AP-2.1 darunter; Zähler je Elternpaket, nie zurückgesetzt
function nextCode(store, parentCode) {
  if (!parentCode) return `AP-${store.nextNumber('AP')}`;
  return `${parentCode}.${store.nextNumber(parentCode)}`;
}

export function create(store, data) {
  return store.action('Arbeitspaket anlegen', () => {
    const parent = data.parent_id ? get(store, data.parent_id) : null;
    return store.insert('work_packages', {
      ...data,
      code: nextCode(store, parent?.code ?? null),
      position: nextPosition(store, data.parent_id ?? null),
    }).id;
  });
}

export function update(store, id, data) {
  store.action('Arbeitspaket bearbeiten', () => {
    const before = get(store, id);
    if (!before) return;
    const changes = Object.fromEntries(FIELDS.map((k) => [k, data[k] ?? null]));
    if ((before.parent_id ?? null) !== (data.parent_id ?? null))
      changes.position = nextPosition(store, data.parent_id ?? null);
    store.update('work_packages', id, changes);
  });
}

// "erledigt" setzt den Fortschritt auf 100 %
export function setStatus(store, id, status) {
  if (!STATUSES.includes(status)) return false;
  const before = get(store, id);
  if (!before) return false;
  store.action('Arbeitspaket: Status ändern', () =>
    store.update('work_packages', id, {
      status,
      progress: status === 'erledigt' ? 100 : before.progress,
    }),
  );
  return true;
}

export function setArchived(store, id, archived) {
  store.action(archived ? 'Arbeitspaket archivieren' : 'Arbeitspaket wiederherstellen', () =>
    store.archive('work_packages', id, archived),
  );
}

// --- Checklisten (Lieferobjekte, Abnahmekriterien) ---
export function listChecklist(store, wpId) {
  const items = store
    .where('wp_checklist', (i) => i.wp_id === wpId && !i.archived_at)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id - b.id);
  return {
    deliverables: items.filter((i) => i.kind === 'deliverable'),
    criteria: items.filter((i) => i.kind === 'criterion'),
  };
}

export function addChecklistItem(store, wpId, { kind, text: t }) {
  const pos =
    Math.max(
      0,
      ...store
        .where('wp_checklist', (i) => i.wp_id === wpId && i.kind === kind)
        .map((i) => i.position || 0),
    ) + 1;
  store.action('Checkliste: Eintrag hinzufügen', () =>
    store.insert('wp_checklist', { wp_id: wpId, kind, text: t, position: pos, done: 0 }),
  );
}

export function toggleChecklistItem(store, itemId) {
  const item = store.get('wp_checklist', itemId);
  if (!item || item.archived_at) return null;
  store.action('Checkliste: abhaken', () =>
    store.update('wp_checklist', itemId, { done: item.done ? 0 : 1 }),
  );
  return item.wp_id;
}

export function archiveChecklistItem(store, itemId) {
  const item = store.get('wp_checklist', itemId);
  if (!item || item.archived_at) return null;
  store.action('Checkliste: Eintrag entfernen', () => store.archive('wp_checklist', itemId));
  return item.wp_id;
}

// --- Abhängigkeiten ---
export function listDependencies(store, wpId) {
  const deps = store.all('wp_dependencies');
  const pick = (d, key) => {
    const w = get(store, d[key]);
    return w && !w.archived_at ? { ...w, dep_id: d.id } : null;
  };
  const byCode = (a, b) => a.code.localeCompare(b.code, 'de', { numeric: true });
  return {
    predecessors: deps
      .filter((d) => d.wp_id === wpId)
      .map((d) => pick(d, 'depends_on_id'))
      .filter(Boolean)
      .sort(byCode),
    successors: deps
      .filter((d) => d.depends_on_id === wpId)
      .map((d) => pick(d, 'wp_id'))
      .filter(Boolean)
      .sort(byCode),
  };
}

export function addDependency(store, wpId, dependsOnId) {
  const a = get(store, wpId);
  const b = get(store, dependsOnId);
  if (!a || !b || b.archived_at) return { ok: false, error: 'Das Arbeitspaket gibt es nicht.' };
  if (a.id === b.id)
    return { ok: false, error: 'Ein Arbeitspaket kann nicht von sich selbst abhängen.' };
  const edges = store.all('wp_dependencies');
  if (edges.some((e) => e.wp_id === wpId && e.depends_on_id === dependsOnId))
    return { ok: false, error: 'Diese Abhängigkeit besteht schon.' };
  if (wouldCreateCycle(edges, wpId, dependsOnId))
    return {
      ok: false,
      error: `Zirkuläre Abhängigkeit: ${b.code} hängt (indirekt) schon von ${a.code} ab.`,
    };
  store.action('Abhängigkeit hinzufügen', () =>
    store.insert('wp_dependencies', { wp_id: wpId, depends_on_id: dependsOnId }),
  );
  return { ok: true };
}

export function removeDependency(store, depId) {
  const row = store.get('wp_dependencies', depId);
  if (!row) return null;
  store.action('Abhängigkeit entfernen', () => store.remove('wp_dependencies', depId));
  return row.wp_id;
}

// Meilensteine, die dieses Arbeitspaket als Voraussetzung haben
export function milestonesOf(store, wpId) {
  const ids = new Set(sources(store, 'work_package', wpId, 'milestone'));
  return store
    .active('milestones')
    .filter((m) => ids.has(m.id))
    .sort(
      (a, b) =>
        (a.plan_date || '').localeCompare(b.plan_date || '') || a.code.localeCompare(b.code),
    );
}
