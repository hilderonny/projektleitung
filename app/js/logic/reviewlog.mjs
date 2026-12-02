// Datum der letzten abgeschlossenen Wochenreview
export function lastCompletedOn(store) {
  const dates = store
    .all('review_runs')
    .map((r) => r.completed_on)
    .filter(Boolean)
    .sort();
  return dates.at(-1) || null;
}
