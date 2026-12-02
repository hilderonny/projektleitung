// Statusberichte (SB-001): eingefrorener Datenstand (snapshot), unveränderlich, Korrektur = neue Version
import { text, required, requiredDate, isoDate, optionalId, choice } from '../lib/validate.mjs';
import { sortRows, byText, matchesText } from '../lib/list.mjs';
import { addDays } from '../lib/format.mjs';
import * as status from './status.mjs';
import * as cockpit from './cockpit.mjs';
import * as activity from './activity.mjs';
import * as comm from './comm.mjs';
import { nextCode } from './register.mjs';
import { addLink } from './references.mjs';

const { DIMENSIONS, DIMENSION_KEYS } = status;
export const DIM_KEYS = ['gesamt', ...DIMENSION_KEYS];
export const COMMENT_FIELDS = DIM_KEYS.map((k) => `comment_${k}`);
export { DIMENSIONS };

export const schema = {
  title: required('Der Titel', 200),
  report_date: requiredDate('Das Berichtsdatum'),
  period_from: isoDate,
  period_to: isoDate,
  author: text(200),
  recipients: text(500),
  summary: text(2000),
  achieved: text(4000),
  planned: text(4000),
  other: text(4000),
  ...Object.fromEntries(COMMENT_FIELDS.map((f) => [f, text(500)])),
  comm_report_id: optionalId,
  mark_sent: choice(['1', ''], '', 'Ungültiger Wert.'),
  previous_id: optionalId,
};

export function validate(d) {
  if (d.period_from && d.period_to && d.period_from > d.period_to)
    return { period_to: 'Das Ende des Berichtszeitraums liegt vor dem Beginn.' };
  return null;
}

const impactText = (c) =>
  [
    c.effort_pt != null ? `${c.effort_pt} PT` : null,
    c.shift_days != null ? `${c.shift_days} Tage` : null,
    c.cost_eur != null ? `${c.cost_eur} €` : null,
  ]
    .filter(Boolean)
    .join(' / ') || 'noch nicht bewertet';

export const get = (store, id) => store.get('status_reports', id);

function latest(store) {
  return (
    store
      .active('status_reports')
      .sort((a, b) => b.report_date.localeCompare(a.report_date) || b.id - a.id)[0] || null
  );
}

function compareRef(store, basisId) {
  if (basisId) return get(store, basisId)?.snapshot?.previous || null;
  const row = latest(store);
  if (!row) return null;
  return { code: row.code, date: row.report_date, riskValues: row.snapshot?.riskValues || {} };
}

export function buildSnapshot(store, today, { basisId = null } = {}) {
  const g = cockpit.gather(store, today);
  const project = g.project;
  const { ampeln, baseline, bs } = cockpit.ampeln(store, today, g);
  const ref = compareRef(store, basisId);
  const risks = g.raidRows
    .filter((r) => r.type === 'risk')
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const prio = { hoch: 0, mittel: 1, niedrig: 2 };
  const issues = g.raidRows
    .filter((r) => r.type === 'issue')
    .sort((a, b) => (prio[a.priority] ?? 3) - (prio[b.priority] ?? 3));
  const top = [...risks.slice(0, 3), ...issues.slice(0, 2)].map((r) => ({
    code: r.code,
    type: r.type,
    title: r.title,
    value: r.value,
    rating: r.type === 'risk' ? r.cls.label : r.priority || 'offen',
    escalate: Boolean(r.cls?.escalate),
    measure: r.measure || '',
    responsible: r.responsible || '',
    change: ref && r.type === 'risk' ? status.riskChange(ref.riskValues?.[r.code], r.value) : null,
  }));
  const decisionsOpen = g.decRows
    .slice()
    .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'))
    .map((d) => ({
      code: d.code,
      title: d.title,
      decider: d.decider || '',
      due: d.due_date || null,
      overdue: d.due.state === 'ueberfaellig',
      recommendation: d.recommendation || '',
      consequence: d.consequence_if_late || '',
    }));
  const since = ref?.date || addDays(today, -28);
  const crs = g.crRows
    .filter((c) => c.open || (c.request_date || '') >= since || (c.decided_on || '') >= since)
    .map((c) => ({
      code: c.code,
      title: c.title,
      status: c.status,
      impact: impactText(c),
      overTolerance: c.tolerance.exceeds,
    }));
  return JSON.parse(
    JSON.stringify({
      generatedOn: today,
      project: { name: project.name, client: project.client, manager: project.manager },
      ampel: Object.fromEntries(
        DIM_KEYS.map((k) => {
          const a = ampeln[k];
          return [
            k,
            {
              value: a.value,
              computed: a.computed,
              manual: a.manual,
              overrideReason: a.overrideReason,
              trend: a.trend,
              reasons: a.reasons,
            },
          ];
        }),
      ),
      baseline,
      milestones: g.ms
        .filter((m) => m.status !== 'abgebrochen')
        .map((m) => ({
          code: m.code,
          title: m.title,
          plan: m.plan_date,
          forecast: m.forecast_date,
          status: m.status,
          ampel: m.ampel,
        })),
      risks: top,
      riskValues: Object.fromEntries(risks.map((r) => [r.code, r.value])),
      decisions: decisionsOpen,
      changes: crs,
      budget: bs.budget,
      effort: bs.effort,
      previous: ref ? { code: ref.code, date: ref.date, riskValues: ref.riskValues || {} } : null,
    }),
  );
}

export function draftFor(store, today, { basisId = null, author = '' } = {}) {
  const project = store.get('projects', 1) || {};
  const snapshot = buildSnapshot(store, today, { basisId });
  const basis = basisId ? getDetail(store, basisId) : null;
  const from = snapshot.previous?.date || addDays(today, -14);
  const values = {
    title: `Statusbericht ${project.name} – ${today}`,
    report_date: today,
    period_from: from,
    period_to: today,
    author: author || project.manager || '',
    recipients: '',
    summary: '',
    achieved: activity.asText(activity.achievedSince(store, from)),
    planned: activity.asText(activity.plannedUntil(store, today, 14)),
    other: '',
    ...Object.fromEntries(
      DIM_KEYS.map((k) => [`comment_${k}`, snapshot.ampel[k].reasons.join('; ')]),
    ),
    comm_report_id: '',
    mark_sent: '',
    previous_id: '',
  };
  if (basis) {
    Object.assign(values, {
      title: basis.title,
      period_from: basis.period_from || '',
      period_to: basis.period_to || '',
      author: basis.author || '',
      recipients: basis.recipients || '',
      summary: basis.summary || '',
      achieved: basis.achieved || '',
      planned: basis.planned || '',
      other: basis.other || '',
      previous_id: String(basis.id),
    });
    for (const k of DIM_KEYS) values[`comment_${k}`] = basis.comments?.[k] || '';
  }
  return { snapshot, values, basis };
}

const enrich = (r) => ({ ...r, gesamt: r.snapshot?.ampel?.gesamt || { value: null } });

export function getDetail(store, id) {
  const raw = get(store, id);
  if (!raw) return null;
  const previous = raw.previous_id ? get(store, raw.previous_id) : null;
  const report = raw.comm_report_id ? store.get('comm_reports', raw.comm_report_id) : null;
  return {
    ...enrich(raw),
    previousReport: previous
      ? { id: previous.id, code: previous.code, version: previous.version }
      : null,
    newerVersions: store
      .where('status_reports', (r) => r.previous_id === raw.id)
      .map((r) => ({ id: r.id, code: r.code, version: r.version })),
    commReport: report ? { id: report.id, code: report.code, title: report.title } : null,
  };
}

export function create(store, data, today) {
  return store.action('Statusbericht speichern', () => {
    const previous = data.previous_id ? get(store, data.previous_id) : null;
    if (data.previous_id && !previous)
      throw new Error('Der Bericht, der korrigiert wird, existiert nicht.');
    const report = data.comm_report_id ? comm.reports.get(store, data.comm_report_id) : null;
    if (data.comm_report_id && !report)
      throw new Error('Der Bericht im Kommunikationsplan existiert nicht.');
    const snapshot = buildSnapshot(store, today, { basisId: previous?.id ?? null });
    const sent = Boolean(data.mark_sent === '1' && report);
    const row = store.insert('status_reports', {
      code: nextCode(store, 'SB'),
      title: data.title,
      report_date: data.report_date,
      period_from: data.period_from ?? null,
      period_to: data.period_to ?? null,
      version: previous ? previous.version + 1 : 1,
      previous_id: previous?.id ?? null,
      author: data.author,
      recipients: data.recipients,
      summary: data.summary,
      achieved: data.achieved,
      planned: data.planned,
      other: data.other,
      comments: Object.fromEntries(DIM_KEYS.map((k) => [k, data[`comment_${k}`] || ''])),
      snapshot,
      comm_report_id: report?.id ?? null,
      sent_on: sent ? today : null,
    });
    if (report) {
      addLink(store, 'status_report', row.id, 'comm_report', report.id);
      if (sent) store.update('comm_reports', report.id, { last_sent: today });
    }
    return row.id;
  });
}

export function setArchived(store, id, archived) {
  store.action(archived ? 'Statusbericht archivieren' : 'Statusbericht wiederherstellen', () =>
    store.archive('status_reports', id, archived),
  );
}

const CMPS = {
  date: (a, b) => a.report_date.localeCompare(b.report_date) || a.id - b.id,
  code: (a, b) => a.id - b.id,
  title: byText('title'),
  ampel: (a, b) =>
    (status.AMPEL_RANK[a.gesamt.value] ?? 3) - (status.AMPEL_RANK[b.gesamt.value] ?? 3),
  version: (a, b) => a.version - b.version,
};

export function listItems(
  store,
  { q = '', ampel = '', aktuell = false, archived = false, sort, dir } = {},
) {
  const replaced = new Set(
    store
      .active('status_reports')
      .map((r) => r.previous_id)
      .filter(Boolean),
  );
  const rows = (archived ? store.archived('status_reports') : store.active('status_reports'))
    .map((r) => ({ ...enrich(r), replaced: replaced.has(r.id) }))
    .filter(
      (r) =>
        (!ampel || r.gesamt.value === ampel) &&
        (!aktuell || !r.replaced) &&
        matchesText(r, q, ['code', 'title', 'author', 'recipients', 'summary']),
    );
  return sortRows(rows, sort || 'date', dir || (sort ? 'asc' : 'desc'), CMPS, 'date');
}

export const countAll = (store) => store.active('status_reports').length;
