// Wöchentlicher Review-Assistent: geführte Checkliste (Handbuch, README "Wöchentliche
// Review-Checkliste"), Durchläufe (review_runs) und Vorbelegung des Wochenrückblicks.
const { addDays } = require('../lib/format');
const status = require('./status');
const cockpit = require('./cockpit');
const activity = require('./activity');
const tasks = require('./tasks');
const raid = require('./raid');
const diary = require('./diary');
const backup = require('./backup');
const { lastCompletedOn } = require('./reviewlog');

// Die zehn Punkte des Handbuchs. Der Punkt "committed und gepusht" ist für die App durch die
// Datensicherung ersetzt (Annahme 56).
const ITEMS = [
  {
    key: 'tasks14',
    label:
      'Alle Aufgaben mit Fälligkeit in den nächsten 14 Tagen geprüft, Verantwortliche kontaktiert',
    url: '/aufgaben?sicht=14tage',
    linkLabel: 'Aufgaben der nächsten 14 Tage',
  },
  {
    key: 'suppliers',
    label: 'Zulieferer-Status abgefragt',
    url: '/lieferungen',
    linkLabel: 'Lieferungen',
  },
  {
    key: 'raid',
    label: 'RAID-Log: neue Risiken erfasst, Bewertungen angepasst, Maßnahmen nachverfolgt',
    url: '/raid?typ=risk',
    linkLabel: 'RAID-Log',
  },
  {
    key: 'overdue',
    label: 'Überfällige Punkte eskaliert oder neu terminiert (mit Begründung im Tagebuch)',
    url: '/aufgaben?sicht=heute',
    linkLabel: 'Überfällige Aufgaben',
  },
  {
    key: 'decisions',
    label: 'Offene Entscheidungen: Wer entscheidet bis wann?',
    url: '/entscheidungen',
    linkLabel: 'Entscheidungen',
  },
  {
    key: 'changes',
    label: 'Änderungsliste: Gibt es unbewertete Änderungswünsche?',
    url: '/aenderungen?status=beantragt',
    linkLabel: 'Beantragte Änderungen',
  },
  {
    key: 'milestones',
    label: 'Meilensteine: Termine noch haltbar? Ampel aktualisiert?',
    url: '/meilensteine',
    linkLabel: 'Meilensteine',
  },
  {
    key: 'status',
    label: 'Projektstatus aktualisiert (Dashboard): Ampeln geprüft, Überschreibungen noch gültig?',
    url: '/',
    linkLabel: 'Startseite',
  },
  {
    key: 'diary',
    label: 'Wöchentliche Zusammenfassung im Projekttagebuch eingetragen',
    url: '/tagebuch/neu?art=woche',
    linkLabel: 'Wochenrückblick',
  },
  {
    key: 'backup',
    label: 'Datensicherung geprüft (statt „Änderungen committed und gepusht“)',
    url: '/',
    linkLabel: 'Startseite',
  },
];
const ITEM_KEYS = ITEMS.map((i) => i.key);

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const fig = (level, text) => ({ level, text });

// Aktuelle Zahlen je Punkt. level: ok | warn | danger (Symbol und Text, nie nur Farbe)
function figures(db, project, today, { backupDir = null } = {}) {
  const pid = project.id;
  const g = cockpit.gather(db, project, today);
  const { ampeln } = cockpit.ampeln(db, project, today, g);
  const openTasks = g.taskRows.filter((t) => t.open);
  const counts = tasks.viewCounts(db, pid, today);
  const overdueTasks = openTasks.filter((t) => t.overdue).length;
  const risks = raid.typeCounts(db, pid, today);
  const msOverdue = g.ms.filter((m) => m.overdue).length;
  const deliveriesOverdue = g.deliveryRows.filter((d) => d.overdue && !d.delivered).length;
  const decOverdue = g.decRows.filter((d) => d.due.state === 'ueberfaellig').length;
  const askNow = g.deliveryRows.filter((d) => d.ask.state === 'jetzt').length;
  const openDeliveries = g.deliveryRows.filter((d) => !d.delivered).length;
  const crNew = g.crRows.filter((c) => c.status === 'beantragt');
  const crStale = g.crRows.filter((c) => c.pending.pending).length;
  const overdueTotal = overdueTasks + msOverdue + deliveriesOverdue + decOverdue;
  const missing = diary.reviewGaps(db, pid, today);
  const bk = backupDir ? status.backupState(backup.lastBackupDate(backupDir), today) : null;
  const redMs = g.ms.filter((m) => m.ampel.value === 'rot').length;
  const yellowMs = g.ms.filter((m) => m.ampel.value === 'gelb').length;
  const manual = Object.values(ampeln).filter((a) => a.manual);

  return {
    tasks14: fig(
      counts['14tage'] + counts.heute ? 'warn' : 'ok',
      `${plural(counts['14tage'], 'Aufgabe', 'Aufgaben')} in den nächsten 14 Tagen fällig, ${plural(overdueTasks, 'Aufgabe', 'Aufgaben')} überfällig`,
    ),
    suppliers: fig(
      askNow || deliveriesOverdue ? 'warn' : 'ok',
      `${plural(openDeliveries, 'offene Lieferung', 'offene Lieferungen')}, ${askNow} jetzt nachfragen, ${deliveriesOverdue} überfällig`,
    ),
    raid: fig(
      risks.risk.high || risks.risk.stale ? 'warn' : 'ok',
      `${plural(risks.risk.open, 'offenes Risiko', 'offene Risiken')}, ${risks.risk.stale} länger als 14 Tage nicht geprüft, ${risks.risk.high} mit Risikowert ab 9; ${plural(risks.issue.open, 'offenes Issue', 'offene Issues')}`,
    ),
    overdue: fig(
      overdueTotal ? 'danger' : 'ok',
      overdueTotal
        ? `${overdueTotal} überfällig: ${plural(overdueTasks, 'Aufgabe', 'Aufgaben')}, ${plural(msOverdue, 'Meilenstein', 'Meilensteine')}, ${plural(deliveriesOverdue, 'Lieferung', 'Lieferungen')}, ${plural(decOverdue, 'Entscheidung', 'Entscheidungen')}`
        : 'Nichts überfällig',
    ),
    decisions: fig(
      g.decRows.length && (decOverdue || g.decRows.some((d) => !d.due_date)) ? 'warn' : 'ok',
      `${plural(g.decRows.length, 'offene Entscheidung', 'offene Entscheidungen')}, ${decOverdue} überfällig, ${g.decRows.filter((d) => !d.due_date).length} ohne Frist, ${g.decRows.filter((d) => !d.decider_id).length} ohne Entscheider`,
    ),
    changes: fig(
      crNew.length ? 'warn' : 'ok',
      `${plural(crNew.length, 'beantragte Änderung', 'beantragte Änderungen')} unbewertet${crStale ? `, ${crStale} davon länger als 7 Tage` : ''}`,
    ),
    milestones: fig(
      redMs ? 'danger' : yellowMs ? 'warn' : 'ok',
      `${plural(redMs, 'Meilenstein', 'Meilensteine')} rot, ${yellowMs} gelb, ${msOverdue} überfällig`,
    ),
    status: fig(
      ampeln.gesamt.value === 'rot' ? 'danger' : ampeln.gesamt.value === 'gelb' ? 'warn' : 'ok',
      `Gesamtampel: ${{ gruen: 'im Plan', gelb: 'Gefahr', rot: 'Plan verfehlt' }[ampeln.gesamt.value] || 'nicht bewertet'}${manual.length ? `; ${plural(manual.length, 'manuelle Überschreibung', 'manuelle Überschreibungen')} aktiv` : ''}`,
    ),
    diary: fig(
      missing.length ? 'warn' : 'ok',
      missing.length
        ? `Wochenrückblick fehlt für ${missing.map((m) => m.label).join(', ')}`
        : 'Kein Wochenrückblick offen',
    ),
    backup: bk
      ? fig(bk.state === 'ok' ? 'ok' : 'warn', bk.text)
      : fig('ok', 'Sicherungsordner nicht konfiguriert'),
  };
}

// --- Durchläufe ---
const parse = (s, fallback) => {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
};

function enrich(r) {
  if (!r) return null;
  const checked = parse(r.checked, []).filter((k) => ITEM_KEYS.includes(k));
  return {
    ...r,
    checked,
    snapshot: parse(r.snapshot, null),
    draft: parse(r.draft, null),
    open: !r.completed_on,
  };
}

function getRun(db, projectId, id) {
  return enrich(
    db.prepare('SELECT * FROM review_runs WHERE id = ? AND project_id = ?').get(id, projectId),
  );
}

// Der offene Durchlauf (höchstens einer je Projekt) oder null
function currentRun(db, projectId) {
  return enrich(
    db
      .prepare('SELECT * FROM review_runs WHERE project_id = ? AND completed_on IS NULL')
      .get(projectId),
  );
}

function listRuns(db, projectId, limit = 12) {
  return db
    .prepare('SELECT * FROM review_runs WHERE project_id = ? ORDER BY id DESC LIMIT ?')
    .all(projectId, limit)
    .map(enrich);
}

// Startet einen Durchlauf (oder liefert den offenen)
function start(db, projectId, today) {
  const cur = currentRun(db, projectId);
  if (cur) return cur.id;
  const info = db
    .prepare('INSERT INTO review_runs (project_id, started_on) VALUES (?, ?)')
    .run(projectId, today);
  return Number(info.lastInsertRowid);
}

// Hakt einen Punkt ab oder nimmt das Häkchen zurück; nur im offenen Durchlauf
function toggle(db, projectId, runId, key) {
  const run = getRun(db, projectId, runId);
  if (!run || !run.open || !ITEM_KEYS.includes(key)) return false;
  const checked = run.checked.includes(key)
    ? run.checked.filter((k) => k !== key)
    : [...run.checked, key];
  db.prepare(
    `UPDATE review_runs SET checked = ?, updated_at = datetime('now') WHERE id = ? AND project_id = ?`,
  ).run(JSON.stringify(checked), runId, projectId);
  return true;
}

// Vorbelegung des Wochenrückblicks (Tagebuch, Art "woche") aus den Daten der letzten 7 Tage
function diaryDraft(db, project, today, ampelValue) {
  const from = addDays(today, -7);
  const pid = project.id;
  return {
    kind: 'woche',
    entry_date: today,
    ampel: ampelValue || '',
    achieved: activity.asText(activity.achievedSince(db, pid, from)),
    missed: activity.asText(activity.missedUntil(db, pid, today)),
    new_risks: activity.asText(activity.newRisksSince(db, pid, from)),
    decisions_note: activity.asText(activity.decisionsSince(db, pid, from)),
    next_week: activity.asText(activity.plannedUntil(db, pid, today, 7)),
    mood: '',
  };
}

// Schließt den Durchlauf ab: Datum ("zuletzt aktualisiert"), Ampel-Snapshot für den Trend und
// vorbereiteter Tagebucheintrag. Unvollständige Checklisten sind erlaubt (Hinweise statt Hürden).
function complete(db, project, runId, today) {
  const run = getRun(db, project.id, runId);
  if (!run || !run.open) return null;
  const { ampeln } = cockpit.ampeln(db, project, today);
  const values = cockpit.ampelValues(ampeln);
  const draft = diaryDraft(db, project, today, values.gesamt);
  db.prepare(
    `UPDATE review_runs SET completed_on = ?, snapshot = ?, draft = ?, updated_at = datetime('now')
     WHERE id = ? AND project_id = ?`,
  ).run(today, JSON.stringify(values), JSON.stringify(draft), runId, project.id);
  return getRun(db, project.id, runId);
}

module.exports = {
  ITEMS,
  ITEM_KEYS,
  figures,
  getRun,
  currentRun,
  listRuns,
  lastCompletedOn,
  start,
  toggle,
  diaryDraft,
  complete,
};
