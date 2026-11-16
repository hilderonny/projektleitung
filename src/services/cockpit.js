// Cockpit: Gesamt- und Dimensionsampeln (berechnet, überschreibbar, mit Trend) und die
// Kennzahlen fürs Dashboard. Die Regeln selbst stehen in services/status.js; hier werden nur
// die Signale aus den Modulen gesammelt. "Heute" wird übergeben.
const { addDays } = require('../lib/format');
const status = require('./status');
const overrides = require('./overrides');
const milestones = require('./milestones');
const workpackages = require('./workpackages');
const tasks = require('./tasks');
const raid = require('./raid');
const decisions = require('./decisions');
const changes = require('./changes');
const suppliers = require('./suppliers');
const deliveries = require('./deliveries');
const interfaces = require('./interfaces');
const acceptances = require('./acceptances');
const meetings = require('./meetings');
const stakeholders = require('./stakeholders');
const comm = require('./comm');
const headsup = require('./headsup');
const { lastCompletedOn } = require('./reviewlog');
const backup = require('./backup');
const gaps = require('./gaps');

const DIMENSION_KEYS = status.DIMENSION_KEYS;

const sum = (rows, f) => rows.reduce((n, r) => n + (Number(f(r)) || 0), 0);
const pct = (delta, base) => (base > 0 ? Math.round((delta / base) * 1000) / 10 : null);
const PRIORITY_RANK = { hoch: 0, mittel: 1, niedrig: 2 };

// Vergleichsstand für den Trend: neuester gespeicherter Statusbericht oder abgeschlossene Review
function baseline(db, projectId) {
  const valueOf = (x) => (typeof x === 'string' ? x : (x?.value ?? null));
  const parse = (json) => {
    try {
      return JSON.parse(json);
    } catch {
      return null;
    }
  };
  const rep = db
    .prepare(
      `SELECT code, report_date AS date, snapshot FROM status_reports
       WHERE project_id = ? AND archived_at IS NULL ORDER BY report_date DESC, id DESC LIMIT 1`,
    )
    .get(projectId);
  const run = db
    .prepare(
      `SELECT completed_on AS date, snapshot FROM review_runs
       WHERE project_id = ? AND completed_on IS NOT NULL AND snapshot IS NOT NULL
       ORDER BY completed_on DESC, id DESC LIMIT 1`,
    )
    .get(projectId);
  const cands = [];
  if (rep) {
    const snap = parse(rep.snapshot);
    if (snap?.ampel)
      cands.push({
        date: rep.date,
        rank: 1,
        label: `Statusbericht ${rep.code}`,
        values: Object.fromEntries(Object.entries(snap.ampel).map(([k, v]) => [k, valueOf(v)])),
      });
  }
  if (run) {
    const snap = parse(run.snapshot);
    if (snap)
      cands.push({
        date: run.date,
        rank: 0,
        label: 'Wochenreview',
        values: Object.fromEntries(Object.entries(snap).map(([k, v]) => [k, valueOf(v)])),
      });
  }
  cands.sort((a, b) => b.date.localeCompare(a.date) || b.rank - a.rank);
  return cands[0] || null;
}

// Signale aus den Modulen; liefert auch die Rohlisten für die Dashboard-Karten.
function gather(db, project, today) {
  const pid = project.id;
  const tolDays = project.tolerance_days ?? undefined;
  const tolPct = project.tolerance_budget_pct ?? undefined;
  const ms = milestones.listWithMeta(db, pid, today, { toleranceDays: tolDays });
  const wps = workpackages.listWithMeta(db, pid, today, { tolerancePct: tolPct });
  const taskRows = tasks.listItems(db, pid, today);
  const raidRows = raid.listItems(db, pid, today, { type: '' });
  const decRows = decisions.listItems(db, pid, today, { view: 'offen' });
  const crRows = changes.listItems(db, pid, today, project, {});
  const accRows = acceptances.listItems(db, pid, today);
  const ifRows = interfaces.listItems(db, pid, today);
  const stats = deliveries.deliveryStats(db, pid, today);
  const supplierRows = suppliers.listItems(db, pid, today, stats);
  const deliveryRows = deliveries.listDeliveries(db, pid, today);
  const overdueAcceptanceDefects = db
    .prepare(
      `SELECT COUNT(*) AS n FROM acceptance_items i JOIN acceptances a ON a.id = i.acceptance_id
       WHERE i.project_id = ? AND i.kind = 'defect' AND i.done = 0 AND a.archived_at IS NULL
         AND i.due_date IS NOT NULL AND i.due_date < ?`,
    )
    .get(pid, today).n;
  return {
    ms,
    wps,
    taskRows,
    raidRows,
    decRows,
    crRows,
    impact: changes.impactSummary(crRows, project),
    accRows,
    ifRows,
    stats,
    supplierRows,
    deliveryRows,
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
    leaves,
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

// Berechnet Dimensionsampeln inkl. Überschreibungen und Trend.
function ampeln(db, project, today, g = gather(db, project, today)) {
  const bs = budgetSignals(project, g);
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
  const active = overrides.listActive(db, project.id);
  const base = baseline(db, project.id);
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

// Ampelwerte als einfache Map (für Snapshots von Review und Statusbericht)
const ampelValues = (a) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k].value]));

// Gesamtmodell fürs Dashboard
function build(db, project, today, { backupDir = null } = {}) {
  const pid = project.id;
  const g = gather(db, project, today);
  const { ampeln: dims, baseline: base, bs } = ampeln(db, project, today, g);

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
  const lastBackup = backupDir ? backup.lastBackupDate(backupDir) : null;
  const gapInfo = gaps.collect(db, project, today, { backupDir });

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
    reports: comm.dueReports(db, pid, today),
    lastReport: db
      .prepare(
        `SELECT id, code, report_date, version FROM status_reports
         WHERE project_id = ? AND archived_at IS NULL ORDER BY report_date DESC, id DESC LIMIT 1`,
      )
      .get(pid),
    protocolsToSend: meetings.viewCounts(db, pid, today)['zu-versenden'],
    contactsOverdue: stakeholders
      .listStakeholders(db, pid, today)
      .filter((s) => s.contact.state === 'ueberfaellig').length,
    headsUp: headsup.listActive(db, pid, today),
    gaps: { total: gapInfo.total, hints: gapInfo.hintTotal },
    review: status.weeklyReviewState(lastCompletedOn(db, pid), today),
    lastReviewOn: lastCompletedOn(db, pid),
    backup: backupDir ? status.backupState(lastBackup, today) : null,
  };
}

module.exports = { baseline, gather, ampeln, ampelValues, build };
