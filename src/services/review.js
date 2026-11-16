// Wöchentlicher Review-Assistent: Durchläufe (review_runs), Checkliste, Tagebuch-Vorbelegung.

// Datum der letzten abgeschlossenen Review oder null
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
