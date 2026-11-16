// Registry der Projekte in app.db (nur ein wiederherstellbarer Cache, SQL ohne Fachlogik).
const COLUMNS =
  'uid, name, client, manager, start_date, end_date, archived_at, created_at, opened_at';

function list(db, { archived = false } = {}) {
  return db
    .prepare(
      `SELECT ${COLUMNS} FROM project_registry
       WHERE archived_at IS ${archived ? 'NOT' : ''} NULL ORDER BY name COLLATE NOCASE, uid`,
    )
    .all();
}

function listAll(db) {
  return db.prepare(`SELECT ${COLUMNS} FROM project_registry`).all();
}

function get(db, uid) {
  return db.prepare(`SELECT ${COLUMNS} FROM project_registry WHERE uid = ?`).get(uid);
}

// Legt den Eintrag an oder aktualisiert die gespiegelten Felder (opened_at bleibt erhalten)
function upsert(db, row) {
  db.prepare(
    `INSERT INTO project_registry
       (uid, name, client, manager, start_date, end_date, archived_at, created_at)
     VALUES (@uid, @name, @client, @manager, @start_date, @end_date, @archived_at,
       COALESCE(@created_at, datetime('now')))
     ON CONFLICT(uid) DO UPDATE SET
       name = excluded.name, client = excluded.client, manager = excluded.manager,
       start_date = excluded.start_date, end_date = excluded.end_date, archived_at = excluded.archived_at`,
  ).run({
    uid: row.uid,
    name: row.name,
    client: row.client ?? '',
    manager: row.manager ?? '',
    start_date: row.start_date ?? null,
    end_date: row.end_date ?? null,
    archived_at: row.archived_at ?? null,
    created_at: row.created_at ?? null,
  });
}

function remove(db, uid) {
  db.prepare('DELETE FROM project_registry WHERE uid = ?').run(uid);
}

function touchOpened(db, uid) {
  db.prepare("UPDATE project_registry SET opened_at = datetime('now') WHERE uid = ?").run(uid);
}

module.exports = { list, listAll, get, upsert, remove, touchOpened };
