// Was ist seit … passiert, was steht an? (Textbausteine für Statusbericht und Review)
import { addDays, formatDate } from '../lib/format.mjs';
import { stakeholderLabel } from './stakeholders.mjs';

const line = (code, title, extra = '') => `${code} ${title}${extra ? ` (${extra})` : ''}`;
const day = (iso) => (iso ? String(iso).slice(0, 10) : '');
const byKey = (k) => (a, b) => String(a[k] || '').localeCompare(String(b[k] || '')) || a.id - b.id;

export function achievedSince(store, fromIso) {
  const out = [];
  for (const t of store
    .active('tasks')
    .filter((t) => t.status === 'erledigt' && day(t.updated_at) >= fromIso)
    .sort(byKey('updated_at')))
    out.push(line(t.code, t.title, 'Aufgabe erledigt'));
  for (const m of store
    .active('milestones')
    .filter((m) => m.status === 'abgenommen' && day(m.updated_at) >= fromIso)
    .sort(byKey('updated_at')))
    out.push(line(m.code, m.title, 'Meilenstein abgenommen'));
  for (const d of store
    .active('decisions')
    .filter((d) => d.status === 'beschlossen' && (d.decided_on || '') >= fromIso)
    .sort(byKey('decided_on')))
    out.push(line(d.code, d.title, 'Entscheidung getroffen'));
  for (const c of store
    .active('change_requests')
    .filter((c) => ['genehmigt', 'umgesetzt'].includes(c.status) && (c.decided_on || '') >= fromIso)
    .sort(byKey('decided_on')))
    out.push(line(c.code, c.title, 'Änderung genehmigt'));
  return out;
}

export function missedUntil(store, today) {
  return store
    .active('tasks')
    .filter(
      (t) => t.due_date && t.due_date < today && !['erledigt', 'abgebrochen'].includes(t.status),
    )
    .sort(byKey('due_date'))
    .map((t) => line(t.code, t.title, `fällig seit ${formatDate(t.due_date)}`));
}

export function plannedUntil(store, today, days = 14) {
  const to = addDays(today, days);
  const out = [];
  const due = (m) => m.forecast_date || m.plan_date;
  for (const m of store
    .active('milestones')
    .filter(
      (m) =>
        !['abgenommen', 'abgebrochen'].includes(m.status) &&
        due(m) &&
        due(m) >= today &&
        due(m) <= to,
    )
    .sort((a, b) => due(a).localeCompare(due(b)) || a.id - b.id))
    out.push(line(m.code, m.title, `Meilenstein am ${formatDate(due(m))}`));
  for (const t of store
    .active('tasks')
    .filter(
      (t) =>
        !['erledigt', 'abgebrochen'].includes(t.status) &&
        t.due_date &&
        t.due_date >= today &&
        t.due_date <= to,
    )
    .sort(byKey('due_date')))
    out.push(line(t.code, t.title, `bis ${formatDate(t.due_date)}`));
  return out;
}

export function newRisksSince(store, fromIso) {
  return store
    .active('raid_items')
    .filter((r) => ['risk', 'issue'].includes(r.type) && day(r.created_at) >= fromIso)
    .sort(byKey('created_at'))
    .map((r) => line(r.code, r.title, r.type === 'risk' ? 'Risiko' : 'Issue'));
}

export function decisionsSince(store, fromIso) {
  return store
    .active('decisions')
    .filter((d) => d.status === 'beschlossen' && (d.decided_on || '') >= fromIso)
    .sort(byKey('decided_on'))
    .map((d) => line(d.code, d.title));
}

export const asText = (lines) => lines.map((l) => `- ${l}`).join('\n');
export { stakeholderLabel };
