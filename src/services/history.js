// Generischer Änderungsverlauf: Feld, alt → neu (ohne Benutzer).
function norm(v) {
  return v === undefined || v === null ? '' : String(v);
}

// Vergleicht alte und neue Werte und schreibt je geändertem Feld einen Eintrag.
// labels: optionale Zuordnung Feldname -> deutscher Anzeigename.
function logChanges(db, { projectId, type, entityId, before, after, labels = {} }) {
  const stmt = db.prepare(
    `INSERT INTO change_log (project_id, entity_type, entity_id, field, old_value, new_value)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  let count = 0;
  for (const key of Object.keys(after)) {
    if (!(key in before)) continue;
    if (norm(before[key]) === norm(after[key])) continue;
    stmt.run(projectId, type, entityId, labels[key] ?? key, norm(before[key]), norm(after[key]));
    count++;
  }
  return count;
}

function logEvent(db, { projectId, type, entityId, field, oldValue = '', newValue = '' }) {
  db.prepare(
    `INSERT INTO change_log (project_id, entity_type, entity_id, field, old_value, new_value)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(projectId, type, entityId, field, oldValue, newValue);
}

function getHistory(db, type, entityId, limit = 50) {
  return db
    .prepare(
      `SELECT * FROM change_log WHERE entity_type = ? AND entity_id = ?
       ORDER BY id DESC LIMIT ?`,
    )
    .all(type, entityId, limit);
}

module.exports = { logChanges, logEvent, getHistory };
