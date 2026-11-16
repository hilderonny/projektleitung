// Letzte abgeschlossene Wochenreview (eigene kleine Datei, damit Cockpit und Lücken-Sammler
// sie ohne Zyklus zum Review-Service lesen können).
function lastCompletedOn(db, projectId) {
  return (
    db
      .prepare(
        'SELECT MAX(completed_on) AS d FROM review_runs WHERE project_id = ? AND completed_on IS NOT NULL',
      )
      .get(projectId)?.d || null
  );
}

module.exports = { lastCompletedOn };
