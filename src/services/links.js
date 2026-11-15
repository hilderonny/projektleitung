// Allgemeine Verknüpfungen zwischen Objekten (Tabelle links). Gerichtet: from -> to.
function addLink(db, projectId, fromType, fromId, toType, toId) {
  const info = db
    .prepare(
      `INSERT OR IGNORE INTO links (project_id, from_type, from_id, to_type, to_id)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(projectId, fromType, fromId, toType, toId);
  return info.changes > 0;
}

function removeLink(db, projectId, fromType, fromId, toType, toId) {
  return (
    db
      .prepare(
        `DELETE FROM links WHERE project_id = ? AND from_type = ? AND from_id = ?
         AND to_type = ? AND to_id = ?`,
      )
      .run(projectId, fromType, fromId, toType, toId).changes > 0
  );
}

// IDs der Ziele, auf die (fromType, fromId) zeigt
function targets(db, fromType, fromId, toType) {
  return db
    .prepare('SELECT to_id AS id FROM links WHERE from_type = ? AND from_id = ? AND to_type = ?')
    .all(fromType, fromId, toType)
    .map((r) => r.id);
}

// IDs der Quellen, die auf (toType, toId) zeigen
function sources(db, toType, toId, fromType) {
  return db
    .prepare('SELECT from_id AS id FROM links WHERE to_type = ? AND to_id = ? AND from_type = ?')
    .all(toType, toId, fromType)
    .map((r) => r.id);
}

module.exports = { addLink, removeLink, targets, sources };
