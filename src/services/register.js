// Gemeinsame Grundlage für Register-Objekte (Aufgaben, RAID, Entscheidungen, …):
// Lesen, Anlegen, Teiländerung mit Änderungsverlauf, Archivieren. Tabellen- und Spaltennamen
// stammen ausschließlich aus Code (nie aus Benutzereingaben); Werte sind immer parametrisiert.
const { nextId } = require('./ids');
const { logChanges, logEvent } = require('./history');
const { stakeholderLabel } = require('./stakeholders');

// Anzeigename einer Person für Verlauf und Listen ("S-01 Erika Muster")
function personName(db, id) {
  if (!id) return '';
  const s = db.prepare('SELECT * FROM stakeholders WHERE id = ?').get(id);
  return s ? `${s.code} ${stakeholderLabel(s)}` : '';
}

// Map id -> Anzeigename für alle Stakeholder des Projekts (für Listen)
function personMap(db, projectId) {
  return new Map(
    db
      .prepare('SELECT * FROM stakeholders WHERE project_id = ?')
      .all(projectId)
      .map((s) => [s.id, stakeholderLabel(s)]),
  );
}

// fields: alle schreibbaren Spalten; labels: Spalte -> deutscher Name (nur diese landen im Verlauf);
// display: Spalte -> (db, wert) => Anzeigewert für den Verlauf (z. B. Personen-IDs).
function createRegister({ table, type, label, prefix, fields, labels, display = {} }) {
  const get = (db, projectId, id) =>
    db.prepare(`SELECT * FROM ${table} WHERE id = ? AND project_id = ?`).get(id, projectId);

  const shown = (db, row) => {
    const out = { ...row };
    for (const [k, fn] of Object.entries(display)) if (k in out) out[k] = fn(db, out[k]);
    return out;
  };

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
      const id = Number(info.lastInsertRowid);
      logEvent(db, { projectId, type, entityId: id, field: label, newValue: 'angelegt' });
      return id;
    })();
  }

  // Ändert nur die übergebenen Spalten (aus fields) und protokolliert die Unterschiede.
  function patch(db, projectId, id, changes) {
    const before = get(db, projectId, id);
    if (!before) return false;
    const cols = Object.keys(changes).filter((c) => fields.includes(c));
    if (!cols.length) return true;
    db.transaction(() => {
      db.prepare(
        `UPDATE ${table} SET ${cols.map((c) => `${c} = @${c}`).join(', ')},
           updated_at = datetime('now') WHERE id = @id AND project_id = @project_id`,
      ).run({
        ...Object.fromEntries(cols.map((c) => [c, changes[c] ?? null])),
        id,
        project_id: projectId,
      });
      const after = Object.fromEntries(cols.filter((c) => c in labels).map((c) => [c, changes[c]]));
      logChanges(db, {
        projectId,
        type,
        entityId: id,
        before: shown(db, before),
        after: shown(db, after),
        labels,
      });
    })();
    return true;
  }

  function setArchived(db, projectId, id, archived) {
    const info = db
      .prepare(
        `UPDATE ${table} SET archived_at = ${archived ? "datetime('now')" : 'NULL'}
         WHERE id = ? AND project_id = ?`,
      )
      .run(id, projectId);
    if (info.changes) {
      logEvent(db, {
        projectId,
        type,
        entityId: id,
        field: 'Archiv',
        newValue: archived ? 'archiviert' : 'wiederhergestellt',
      });
    }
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

module.exports = { createRegister, personName, personMap };
