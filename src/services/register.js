// Gemeinsame Grundlage für Register-Objekte (Aufgaben, RAID, Entscheidungen, …):
// Lesen, Anlegen, Teiländerung, Archivieren (Verlauf: Prüfprotokoll per Trigger). Tabellen- und Spaltennamen
// stammen ausschließlich aus Code (nie aus Benutzereingaben); Werte sind immer parametrisiert.
const { nextId } = require('./ids');
const { stakeholderLabel } = require('./stakeholders');

// Map id -> Anzeigename für alle Stakeholder des Projekts (für Listen)
function personMap(db, projectId) {
  return new Map(
    db
      .prepare('SELECT * FROM stakeholders WHERE project_id = ?')
      .all(projectId)
      .map((s) => [s.id, stakeholderLabel(s)]),
  );
}

// fields: alle schreibbaren Spalten
function createRegister({ table, type, label, prefix, fields }) {
  const get = (db, projectId, id) =>
    db.prepare(`SELECT * FROM ${table} WHERE id = ? AND project_id = ?`).get(id, projectId);

  function create(db, projectId, data, { code } = {}) {
    return db.transaction(() => {
      const cols = fields.filter((f) => f in data);
      const params = Object.fromEntries(cols.map((c) => [c, data[c] ?? null]));
      const info = db
        .prepare(
          `INSERT INTO ${table} (project_id, code, ${cols.join(', ')})
           VALUES (@project_id, @code, ${cols.map((c) => '@' + c).join(', ')})`,
        )
        .run({ ...params, project_id: projectId, code: code || nextId(db, projectId, prefix) });
      return Number(info.lastInsertRowid);
    })();
  }

  // Ändert nur die übergebenen Spalten (aus fields)
  function patch(db, projectId, id, changes) {
    if (!get(db, projectId, id)) return false;
    const cols = Object.keys(changes).filter((c) => fields.includes(c));
    if (!cols.length) return true;
    db.prepare(
      `UPDATE ${table} SET ${cols.map((c) => `${c} = @${c}`).join(', ')},
           updated_at = datetime('now') WHERE id = @id AND project_id = @project_id`,
    ).run({
      ...Object.fromEntries(cols.map((c) => [c, changes[c] ?? null])),
      id,
      project_id: projectId,
    });
    return true;
  }

  function setArchived(db, projectId, id, archived) {
    const info = db
      .prepare(
        `UPDATE ${table} SET archived_at = ${archived ? "datetime('now')" : 'NULL'}
         WHERE id = ? AND project_id = ?`,
      )
      .run(id, projectId);
    return info.changes > 0;
  }

  // Alle (aktiven oder archivierten) Zeilen des Projekts
  function all(db, projectId, { archived = false } = {}) {
    return db
      .prepare(
        `SELECT * FROM ${table} WHERE project_id = ? AND archived_at IS ${archived ? 'NOT' : ''} NULL`,
      )
      .all(projectId);
  }

  return { table, type, label, get, create, patch, setArchived, all };
}

module.exports = { createRegister, personMap };
