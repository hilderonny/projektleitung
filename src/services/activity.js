// Vorschläge aus den Daten für Texte in Statusbericht und Wochenrückblick:
// was wurde erledigt, was steht an. Reine Lesefunktionen, "heute" wird übergeben.
const { addDays, formatDate } = require('../lib/format');

const line = (code, title, extra = '') => `${code} ${title}${extra ? ` (${extra})` : ''}`;

// Erledigtes seit einem Datum (einschließlich): Aufgaben, abgenommene Meilensteine,
// getroffene Entscheidungen, genehmigte Änderungen. Datum aus updated_at bzw. Entscheidungsdatum.
function achievedSince(db, projectId, fromIso) {
  const out = [];
  const since = (col) => `date(${col}) >= date(?)`;
  for (const t of db
    .prepare(
      `SELECT code, title FROM tasks WHERE project_id = ? AND archived_at IS NULL
         AND status = 'erledigt' AND ${since('updated_at')} ORDER BY updated_at, id`,
    )
    .all(projectId, fromIso))
    out.push(line(t.code, t.title, 'Aufgabe erledigt'));
  for (const m of db
    .prepare(
      `SELECT code, title FROM milestones WHERE project_id = ? AND archived_at IS NULL
         AND status = 'abgenommen' AND ${since('updated_at')} ORDER BY updated_at, id`,
    )
    .all(projectId, fromIso))
    out.push(line(m.code, m.title, 'Meilenstein abgenommen'));
  for (const d of db
    .prepare(
      `SELECT code, title FROM decisions WHERE project_id = ? AND archived_at IS NULL
         AND status = 'beschlossen' AND decided_on >= ? ORDER BY decided_on, id`,
    )
    .all(projectId, fromIso))
    out.push(line(d.code, d.title, 'Entscheidung getroffen'));
  for (const c of db
    .prepare(
      `SELECT code, title FROM change_requests WHERE project_id = ? AND archived_at IS NULL
         AND status IN ('genehmigt', 'umgesetzt') AND decided_on >= ? ORDER BY decided_on, id`,
    )
    .all(projectId, fromIso))
    out.push(line(c.code, c.title, 'Änderung genehmigt'));
  return out;
}

// Überfälliges bis heute (Aufgaben)
function missedUntil(db, projectId, today) {
  return db
    .prepare(
      `SELECT t.code, t.title, t.due_date, s.name AS who FROM tasks t
       LEFT JOIN stakeholders s ON s.id = t.responsible_id
       WHERE t.project_id = ? AND t.archived_at IS NULL AND t.due_date < ?
         AND t.status NOT IN ('erledigt', 'abgebrochen') ORDER BY t.due_date, t.id`,
    )
    .all(projectId, today)
    .map((t) => line(t.code, t.title, `fällig seit ${formatDate(t.due_date)}`));
}

// Anstehendes in den nächsten Tagen: offene Aufgaben und Meilensteine
function plannedUntil(db, projectId, today, days = 14) {
  const to = addDays(today, days);
  const out = [];
  for (const m of db
    .prepare(
      `SELECT code, title, COALESCE(forecast_date, plan_date) AS due FROM milestones
       WHERE project_id = ? AND archived_at IS NULL AND status NOT IN ('abgenommen', 'abgebrochen')
         AND COALESCE(forecast_date, plan_date) BETWEEN ? AND ? ORDER BY due, id`,
    )
    .all(projectId, today, to))
    out.push(line(m.code, m.title, `Meilenstein am ${formatDate(m.due)}`));
  for (const t of db
    .prepare(
      `SELECT code, title, due_date FROM tasks WHERE project_id = ? AND archived_at IS NULL
         AND status NOT IN ('erledigt', 'abgebrochen') AND due_date BETWEEN ? AND ?
       ORDER BY due_date, id`,
    )
    .all(projectId, today, to))
    out.push(line(t.code, t.title, `bis ${formatDate(t.due_date)}`));
  return out;
}

// Neue Risiken und Issues seit einem Datum
function newRisksSince(db, projectId, fromIso) {
  return db
    .prepare(
      `SELECT code, title, type FROM raid_items WHERE project_id = ? AND archived_at IS NULL
         AND type IN ('risk', 'issue') AND date(created_at) >= date(?) ORDER BY created_at, id`,
    )
    .all(projectId, fromIso)
    .map((r) => line(r.code, r.title, r.type === 'risk' ? 'Risiko' : 'Issue'));
}

// Beschlossene Entscheidungen seit einem Datum
function decisionsSince(db, projectId, fromIso) {
  return db
    .prepare(
      `SELECT code, title FROM decisions WHERE project_id = ? AND archived_at IS NULL
         AND status = 'beschlossen' AND decided_on >= ? ORDER BY decided_on, id`,
    )
    .all(projectId, fromIso)
    .map((d) => line(d.code, d.title));
}

const asText = (lines) => lines.map((l) => `- ${l}`).join('\n');

module.exports = {
  achievedSince,
  missedUntil,
  plannedUntil,
  newRisksSince,
  decisionsSince,
  asText,
};
