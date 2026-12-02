// Meilensteine (M-01) mit Terminhistorie und Voraussetzungen (Arbeitspakete über links)
import { text, required, isoDate, optionalId, choice, ampelOverride } from '../lib/validate.mjs';
import { milestoneAmpel, milestoneDeviation, isOverdue } from './status.mjs';
import { personMap } from './stakeholders.mjs';
import { targets, addLink } from './references.mjs';

export const STATUSES = ['offen', 'in Arbeit', 'in Abnahme', 'abgenommen', 'abgebrochen'];
const CLOSED = ['abgenommen', 'abgebrochen'];
// Empfohlene Anzahl laut Handbuch
export const RECOMMENDED_COUNT = { min: 5, max: 10 };

export const RECOMMENDED = {
  plan_date: 'Kein Plantermin.',
  responsible_id: 'Kein Verantwortlicher festgelegt.',
  acceptance_by_id: 'Nicht festgelegt, wer abnimmt.',
  acceptance_criteria: 'Keine Abnahmekriterien beschrieben.',
};

const isEmpty = (v) => v == null || String(v).trim() === '';

export function hints(m) {
  if (CLOSED.includes(m.status)) return [];
  return Object.entries(RECOMMENDED)
    .filter(([k]) => isEmpty(m[k]))
    .map(([, msg]) => msg);
}

export const LABELS = {
  title: 'Titel',
  plan_date: 'Plantermin',
  forecast_date: 'Prognose',
  status: 'Status',
  responsible_id: 'Verantwortlich',
  acceptance_by_id: 'Abnahme durch',
  acceptance_criteria: 'Abnahmekriterien',
  notes: 'Notizen',
  ampel_override: 'Ampel (manuell)',
  override_reason: 'Begründung Ampel',
};
export const FIELDS = Object.keys(LABELS);

export const milestoneSchema = {
  title: required('Titel', 300),
  plan_date: isoDate,
  forecast_date: isoDate,
  status: choice(STATUSES, 'offen'),
  responsible_id: optionalId,
  acceptance_by_id: optionalId,
  acceptance_criteria: text(3000),
  notes: text(2000),
  ampel_override: ampelOverride,
  override_reason: text(500),
  // Nur bei Terminverschiebung relevant
  shift_reason: text(500),
  shift_approved_by: text(200),
};

export function validate(d) {
  if (d.ampel_override && !d.override_reason)
    return { override_reason: 'Bitte die manuelle Ampel begründen.' };
  return null;
}

export const get = (store, id) => store.get('milestones', id);

const dateKey = (m) => m.plan_date || '9999-12-31';

export function listWithMeta(
  store,
  today,
  { toleranceDays, status, archived = false, sort = 'plan', dir = 'asc' } = {},
) {
  const people = personMap(store);
  const wpCounts = new Map();
  for (const l of store.where(
    'links',
    (x) => x.from_type === 'milestone' && x.to_type === 'work_package',
  )) {
    const w = store.get('work_packages', l.to_id);
    if (w && !w.archived_at) wpCounts.set(l.from_id, (wpCounts.get(l.from_id) || 0) + 1);
  }
  const rows = (archived ? store.archived('milestones') : store.active('milestones'))
    .filter((m) => !status || m.status === status)
    .map((m) => ({
      ...m,
      deviation: milestoneDeviation(m.plan_date, m.forecast_date),
      ampel: milestoneAmpel(m, { today, toleranceDays }),
      overdue: isOverdue(m.forecast_date || m.plan_date, m.status, today),
      responsible: people.get(m.responsible_id) || '',
      acceptance_by: people.get(m.acceptance_by_id) || '',
      wp_count: wpCounts.get(m.id) || 0,
      hints: hints(m),
    }));
  const codeNum = (m) => Number(m.code.replace(/\D/g, '')) || 0;
  const ampelRank = { rot: 0, gelb: 1, gruen: 2 };
  const cmps = {
    plan: (a, b) => dateKey(a).localeCompare(dateKey(b)),
    code: (a, b) => codeNum(a) - codeNum(b),
    title: (a, b) => a.title.localeCompare(b.title, 'de'),
    deviation: (a, b) => (b.deviation ?? -1) - (a.deviation ?? -1),
    ampel: (a, b) => (ampelRank[a.ampel.value] ?? 3) - (ampelRank[b.ampel.value] ?? 3),
  };
  const cmp = cmps[sort] || cmps.plan;
  rows.sort((a, b) => (cmp(a, b) || codeNum(a) - codeNum(b)) * (dir === 'desc' ? -1 : 1));
  return rows;
}

const pick = (data) => Object.fromEntries(FIELDS.map((k) => [k, data[k] ?? null]));

export function create(store, data) {
  return store.action('Meilenstein anlegen', () => {
    const code = `M-${String(store.nextNumber('M')).padStart(2, '0')}`;
    return store.insert('milestones', { ...pick(data), status: data.status || 'offen', code }).id;
  });
}

// Verschiebungen: Termin war gesetzt und ändert sich (Erstvergabe oder Löschen zählt nicht).
export function detectShifts(before, after) {
  const out = [];
  for (const [kind, field] of [
    ['plan', 'plan_date'],
    ['forecast', 'forecast_date'],
  ]) {
    if (before[field] && after[field] && before[field] !== after[field])
      out.push({ kind, oldDate: before[field], newDate: after[field] });
  }
  return out;
}

// Jede Terminverschiebung braucht eine Begründung und landet in der Terminhistorie.
export function update(store, id, data, today) {
  const before = get(store, id);
  if (!before) return { ok: false, notFound: true };
  const shifts = detectShifts(before, data);
  if (shifts.length && !data.shift_reason) {
    return {
      ok: false,
      errors: {
        shift_reason:
          'Bitte die Terminverschiebung begründen (wird in der Terminhistorie festgehalten).',
      },
    };
  }
  store.action('Meilenstein bearbeiten', () => {
    store.update('milestones', id, pick(data));
    for (const s of shifts) {
      store.insert('milestone_history', {
        milestone_id: id,
        changed_on: today,
        date_kind: s.kind,
        old_date: s.oldDate,
        new_date: s.newDate,
        reason: data.shift_reason,
        approved_by: data.shift_approved_by,
      });
    }
  });
  return { ok: true, shifts: shifts.length };
}

// Innerhalb oder außerhalb einer Aktion nutzbar (Abnahmen setzen den Status mit)
export function setStatus(store, id, status) {
  if (!STATUSES.includes(status)) return false;
  if (!get(store, id)) return false;
  store.action('Meilenstein: Status ändern', () => store.update('milestones', id, { status }));
  return true;
}

export function setArchived(store, id, archived) {
  store.action(archived ? 'Meilenstein archivieren' : 'Meilenstein wiederherstellen', () =>
    store.archive('milestones', id, archived),
  );
}

// Terminhistorie (alle Meilensteine oder einer), neueste zuerst
export function listHistory(store, milestoneId = null) {
  return store
    .where('milestone_history', (h) => !milestoneId || h.milestone_id === milestoneId)
    .map((h) => {
      const m = get(store, h.milestone_id) || {};
      return { ...h, code: m.code, title: m.title };
    })
    .sort((a, b) => b.changed_on.localeCompare(a.changed_on) || b.id - a.id);
}

export function listLinkedWorkPackages(store, milestoneId) {
  const ids = new Set(targets(store, 'milestone', milestoneId, 'work_package'));
  return store
    .active('work_packages')
    .filter((w) => ids.has(w.id))
    .sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }));
}

export function linkWorkPackage(store, milestoneId, wpId) {
  const wp = store.get('work_packages', wpId);
  if (!wp || wp.archived_at || !get(store, milestoneId)) return false;
  store.action(`Voraussetzung ${wp.code} hinzufügen`, () =>
    addLink(store, 'milestone', milestoneId, 'work_package', wpId),
  );
  return true;
}

export function unlinkWorkPackage(store, milestoneId, wpId) {
  const l = store
    .all('links')
    .find(
      (x) =>
        x.from_type === 'milestone' &&
        x.from_id === milestoneId &&
        x.to_type === 'work_package' &&
        x.to_id === wpId,
    );
  if (l) store.action('Voraussetzung entfernen', () => store.remove('links', l.id));
}
