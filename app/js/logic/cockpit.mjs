// Cockpit: sammelt die Signale aller Module, berechnet die Ampeln (Regeln in status.mjs)
import { addDays } from '../lib/format.mjs';
import * as status from './status.mjs';
import * as overrides from './overrides.mjs';
import * as milestones from './milestones.mjs';
import * as workpackages from './workpackages.mjs';
import * as tasks from './tasks.mjs';
import * as raid from './raid.mjs';
import * as decisions from './decisions.mjs';
import * as changes from './changes.mjs';
import * as suppliers from './suppliers.mjs';
import * as deliveries from './deliveries.mjs';
import * as interfaces from './interfaces.mjs';
import * as acceptances from './acceptances.mjs';
import * as meetings from './meetings.mjs';
import * as stakeholders from './stakeholders.mjs';
import * as comm from './comm.mjs';
import * as headsup from './headsup.mjs';
import * as gaps from './gaps.mjs';
import { lastCompletedOn } from './reviewlog.mjs';

const DIMENSION_KEYS = status.DIMENSION_KEYS;
const sum = (rows, f) => rows.reduce((n, r) => n + (Number(f(r)) || 0), 0);
const pct = (delta, base) => (base > 0 ? Math.round((delta / base) * 1000) / 10 : null);
const PRIORITY_RANK = { hoch: 0, mittel: 1, niedrig: 2 };

// Vergleichsstand für den Trend: jüngster Statusbericht oder jüngste Wochenreview
export function baseline(store) {
  const valueOf = (x) => (typeof x === 'string' ? x : (x?.value ?? null));
  const rep = store
    .active('status_reports')
    .sort((a, b) => b.report_date.localeCompare(a.report_date) || b.id - a.id)[0];
  const run = store
    .where('review_runs', (r) => r.completed_on && r.snapshot)
    .sort((a, b) => b.completed_on.localeCompare(a.completed_on) || b.id - a.id)[0];
  const cands = [];
  if (rep?.snapshot?.ampel)
    cands.push({
      date: rep.report_date,
      rank: 1,
      label: `Statusbericht ${rep.code}`,
      values: Object.fromEntries(
        Object.entries(rep.snapshot.ampel).map(([k, v]) => [k, valueOf(v)]),
      ),
    });
  if (run?.snapshot)
    cands.push({
      date: run.completed_on,
      rank: 0,
      label: 'Wochenreview',
      values: Object.fromEntries(Object.entries(run.snapshot).map(([k, v]) => [k, valueOf(v)])),
    });
  cands.sort((a, b) => b.date.localeCompare(a.date) || b.rank - a.rank);
  return cands[0] || null;
}

export function gather(store, today) {
  const project = store.get('projects', 1) || {};
  const ms = milestones.listWithMeta(store, today, {
    toleranceDays: project.tolerance_days ?? undefined,
  });
  const wps = workpackages.listWithMeta(store, today, {
    tolerancePct: project.tolerance_budget_pct ?? undefined,
  });
  const crRows = changes.listItems(store, today, {});
  const stats = deliveries.deliveryStats(store, today);
  const overdueAcceptanceDefects = store.where('acceptance_items', (i) => {
    if (i.kind !== 'defect' || i.done || !i.due_date || i.due_date >= today) return false;
    const a = store.get('acceptances', i.acceptance_id);
    return a && !a.archived_at;
  }).length;
  return {
    project,
    ms,
    wps,
    taskRows: tasks.listItems(store, today),
    raidRows: raid.listItems(store, today, { type: '' }),
    decRows: decisions.listItems(store, today, { view: 'offen' }),
    crRows,
    impact: changes.impactSummary(crRows, project),
    accRows: acceptances.listItems(store, today),
    ifRows: interfaces.listItems(store, today),
    stats,
    supplierRows: suppliers.listItems(store, today, stats),
    deliveryRows: deliveries.listDeliveries(store, today),
    overdueAcceptanceDefects,
  };
}

function budgetSignals(project, g) {
  const leaves = g.wps.filter((w) => !w.hasChildren && w.status !== 'abgebrochen');
  const actual = sum(leaves, (w) => w.effort_actual);
  const rest = sum(leaves, (w) => w.effort_rest);
  const wpPlan = sum(leaves, (w) => w.effort_plan);
  const planPt = g.impact.effort.current ?? (wpPlan > 0 ? wpPlan : null);
  const forecastPt = actual + rest > 0 ? actual + rest : null;
  return {
    ampel: {
      budgetTotal: project.budget_total,
      approvedCost: g.impact.budget.delta,
      pendingCost: g.impact.pending.cost,
      tolerancePct: project.tolerance_budget_pct ?? undefined,
      effortPlan: planPt,
      effortForecast: forecastPt,
    },
    budget: {
      plan: project.budget_total ?? null,
      approved: g.impact.budget.delta,
      current: g.impact.budget.current,
      pending: g.impact.pending.cost,
      deviationPct: pct(g.impact.budget.delta, project.budget_total),
    },
    effort: {
      plan: g.impact.effort.original,
      approved: g.impact.effort.delta,
      current: planPt,
      actual,
      rest,
      forecast: forecastPt,
      external: g.impact.externalPt,
      deviationPct: planPt && forecastPt != null ? pct(forecastPt - planPt, planPt) : null,
    },
  };
}

export function ampeln(store, today, g = gather(store, today)) {
  const bs = budgetSignals(g.project, g);
  const leaves = g.wps.filter(
    (w) => !w.hasChildren && !['erledigt', 'abgebrochen'].includes(w.status),
  );
  const openTasks = g.taskRows.filter((t) => t.open);
  const personnel = g.raidRows.filter((r) => r.type === 'risk' && r.category === 'Personal');
  const computed = {
    termine: status.termineAmpel({
      milestoneAmpels: g.ms.filter((m) => m.status !== 'abgebrochen').map((m) => m.ampel.value),
      overdueWorkPackages: leaves.filter((w) => w.overdue).length,
    }),
    budget: status.budgetAmpel(bs.ampel),
    umfang: status.umfangAmpel({
      hasData: g.crRows.length + g.accRows.length + g.ifRows.length > 0,
      crOverTolerance: g.crRows.filter((c) => c.open && c.tolerance.exceeds).length,
      crUnevaluated: g.crRows.filter((c) => c.pending.pending).length,
      rejectedAcceptances: g.accRows.filter(
        (a) => a.result === 'nicht abgenommen' && a.milestone?.status !== 'abgenommen',
      ).length,
      acceptanceDefectsOverdue: g.overdueAcceptanceDefects,
      acceptanceDefectsOpen: sum(
        g.accRows.filter((a) => a.result === 'mit Mängeln'),
        (a) => a.stats.defectsOpen,
      ),
      interfaceAmpels: g.ifRows.map((i) => i.ampel.value),
    }),
    ressourcen: status.ressourcenAmpel({
      hasData: openTasks.length + leaves.length > 0,
      openTasks: openTasks.length,
      overdueTasks: openTasks.filter((t) => t.overdue).length,
      blockedWorkPackages: leaves.filter((w) => w.status === 'blockiert').length,
      unassignedWorkPackages: leaves.filter((w) => !w.responsible.length).length,
      resourceRisksHigh: personnel.filter((r) => r.cls?.key === 'hoch').length,
      resourceRisksMedium: personnel.filter((r) => r.cls?.key === 'mittel').length,
    }),
    zulieferer: status.zuliefererAmpel({
      supplierAmpels: [...g.stats.values()].map((s) => s.ampel).filter(Boolean),
      dependencyAmpels: g.raidRows
        .filter((r) => r.type === 'dependency')
        .map((r) => r.ampel?.value)
        .filter(Boolean),
    }),
  };
  const active = overrides.listActive(store);
  const base = baseline(store);
  const result = {};
  for (const key of DIMENSION_KEYS)
    result[key] = status.applyOverride(computed[key], active.get(key));
  result.gesamt = status.applyOverride(
    status.overallAmpel(DIMENSION_KEYS.map((k) => result[k].value)),
    active.get('gesamt'),
  );
  for (const key of ['gesamt', ...DIMENSION_KEYS]) {
    result[key] = {
      ...result[key],
      key,
      label: status.DIMENSIONS[key].label,
      trend: base ? status.ampelTrend(result[key].value, base.values[key]) : null,
      comment: result[key].reasons.join('; '),
    };
  }
  return { ampeln: result, baseline: base ? { date: base.date, label: base.label } : null, bs };
}

export const ampelValues = (a) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k].value]));

export function build(store, today) {
  const g = gather(store, today);
  const { ampeln: dims, baseline: base, bs } = ampeln(store, today, g);
  const msOpen = g.ms.filter((m) => !['abgenommen', 'abgebrochen'].includes(m.status));
  const risks = g.raidRows
    .filter((r) => r.type === 'risk')
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const issues = g.raidRows
    .filter((r) => r.type === 'issue')
    .sort((a, b) => (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3));
  const openTasks = g.taskRows.filter((t) => t.open);
  const tasksDue = openTasks
    .filter((t) => t.due_date && t.due_date <= addDays(today, 7))
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const decDue = g.decRows
    .filter((d) => ['ueberfaellig', 'bald'].includes(d.due.state))
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const openDeliveries = g.deliveryRows
    .filter((d) => !d.delivered)
    .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'));
  const gapInfo = gaps.collect(store, today);
  const lastReport =
    store
      .active('status_reports')
      .sort((a, b) => b.report_date.localeCompare(a.report_date) || b.id - a.id)[0] || null;
  return {
    today,
    ampeln: dims,
    baseline: base,
    overrides: DIMENSION_KEYS.concat('gesamt')
      .filter((k) => dims[k].manual)
      .map((k) => dims[k]),
    milestones: {
      rows: msOpen.slice(0, 6),
      open: msOpen.length,
      red: msOpen.filter((m) => m.ampel.value === 'rot').length,
      yellow: msOpen.filter((m) => m.ampel.value === 'gelb').length,
      done: g.ms.filter((m) => m.status === 'abgenommen').length,
    },
    risks: {
      top: [...risks.slice(0, 3), ...issues.slice(0, 2)],
      openRisks: risks.length,
      openIssues: issues.length,
      escalate: risks.filter((r) => r.cls?.escalate).length,
    },
    decisions: { rows: decDue.slice(0, 5), due: decDue.length, open: g.decRows.length },
    changes: {
      rows: g.crRows.filter((c) => c.open).slice(0, 5),
      open: g.crRows.filter((c) => c.open).length,
      impact: g.impact,
    },
    budget: bs.budget,
    effort: bs.effort,
    suppliers: {
      rows: g.supplierRows
        .filter((s) => s.stats.total)
        .sort(
          (a, b) =>
            (status.AMPEL_RANK[a.stats.ampel] ?? 3) - (status.AMPEL_RANK[b.stats.ampel] ?? 3),
        )
        .slice(0, 5),
      deliveries: openDeliveries.slice(0, 5),
      openDeliveries: openDeliveries.length,
      ask: g.deliveryRows.filter((d) => d.ask.state === 'jetzt').length,
      total: g.supplierRows.length,
    },
    tasks: {
      rows: tasksDue.slice(0, 8),
      due: tasksDue.length,
      overdue: openTasks.filter((t) => t.overdue).length,
      open: openTasks.length,
    },
    reports: comm.dueReports(store, today),
    lastReport,
    protocolsToSend: meetings.viewCounts(store, today)['zu-versenden'],
    contactsOverdue: stakeholders
      .list(store, today)
      .filter((s) => s.contact.state === 'ueberfaellig').length,
    headsUp: headsup.listActive(store, today),
    gaps: { total: gapInfo.total, hints: gapInfo.hintTotal },
    review: status.weeklyReviewState(lastCompletedOn(store), today),
    lastReviewOn: lastCompletedOn(store),
    backup: status.backupState(gaps.lastExportDate(store), today),
  };
}
