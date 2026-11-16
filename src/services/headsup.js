// Heads-up-Notizen: kurze Hinweise fürs Dashboard, optional mit Ablaufdatum, erledigbar.
const { z, required, isoDate } = require('../lib/validate');
const { logEvent, logChanges } = require('./history');

const headsUpSchema = z.object({
  text: required('Die Notiz', 500),
  valid_until: isoDate,
});

const LABELS = { text: 'Notiz', valid_until: 'Gültig bis' };

// Zustand einer Notiz: erledigt | abgelaufen | aktiv
function stateOf(n, today) {
  if (n.done_at) return 'erledigt';
  if (n.valid_until && n.valid_until < today) return 'abgelaufen';
  return 'aktiv';
}

const enrich = (n, today) => ({ ...n, state: stateOf(n, today) });

function get(db, projectId, id) {
  return db.prepare('SELECT * FROM heads_up WHERE id = ? AND project_id = ?').get(id, projectId);
}

// view: aktiv (Standard) | alle | erledigt | abgelaufen; archived = Archiv
function list(db, projectId, today, { view = 'aktiv', archived = false, q = '' } = {}) {
  const needle = q.toLowerCase();
  return db
    .prepare(
      `SELECT * FROM heads_up WHERE project_id = ? AND archived_at IS ${archived ? 'NOT' : ''} NULL
       ORDER BY valid_until IS NULL, valid_until, id DESC`,
    )
    .all(projectId)
    .map((n) => enrich(n, today))
    .filter((n) => (archived || view === 'alle' ? true : n.state === view))
    .filter((n) => !needle || n.text.toLowerCase().includes(needle));
}

// Fürs Dashboard: aktive Notizen
const listActive = (db, projectId, today) => list(db, projectId, today, { view: 'aktiv' });

function counts(db, projectId, today) {
  const all = list(db, projectId, today, { view: 'alle' });
  return {
    aktiv: all.filter((n) => n.state === 'aktiv').length,
    erledigt: all.filter((n) => n.state === 'erledigt').length,
    abgelaufen: all.filter((n) => n.state === 'abgelaufen').length,
    alle: all.length,
  };
}

function create(db, projectId, data) {
  return db.transaction(() => {
    const info = db
      .prepare('INSERT INTO heads_up (project_id, text, valid_until) VALUES (?, ?, ?)')
      .run(projectId, data.text, data.valid_until ?? null);
    const id = Number(info.lastInsertRowid);
    logEvent(db, {
      projectId,
      type: 'heads_up',
      entityId: id,
      field: 'Heads-up',
      newValue: 'angelegt',
    });
    return id;
  })();
}

function update(db, projectId, id, data) {
  const before = get(db, projectId, id);
  if (!before) return false;
  db.transaction(() => {
    db.prepare(
      `UPDATE heads_up SET text = ?, valid_until = ?, updated_at = datetime('now')
       WHERE id = ? AND project_id = ?`,
    ).run(data.text, data.valid_until ?? null, id, projectId);
    logChanges(db, {
      projectId,
      type: 'heads_up',
      entityId: id,
      before,
      after: { text: data.text, valid_until: data.valid_until ?? null },
      labels: LABELS,
    });
  })();
  return true;
}

// Erledigt-Markierung umschalten (done = true setzt das Datum, false öffnet wieder)
function setDone(db, projectId, id, done) {
  const before = get(db, projectId, id);
  if (!before) return false;
  db.prepare(
    `UPDATE heads_up SET done_at = ${done ? "datetime('now')" : 'NULL'}, updated_at = datetime('now')
     WHERE id = ? AND project_id = ?`,
  ).run(id, projectId);
  logEvent(db, {
    projectId,
    type: 'heads_up',
    entityId: id,
    field: 'Status',
    oldValue: before.done_at ? 'erledigt' : 'aktiv',
    newValue: done ? 'erledigt' : 'aktiv',
  });
  return true;
}

function setArchived(db, projectId, id, archived) {
  const info = db
    .prepare(
      `UPDATE heads_up SET archived_at = ${archived ? "datetime('now')" : 'NULL'}
       WHERE id = ? AND project_id = ?`,
    )
    .run(id, projectId);
  if (info.changes)
    logEvent(db, {
      projectId,
      type: 'heads_up',
      entityId: id,
      field: 'Archiv',
      newValue: archived ? 'archiviert' : 'wiederhergestellt',
    });
  return info.changes > 0;
}

module.exports = {
  headsUpSchema,
  get,
  list,
  listActive,
  counts,
  create,
  update,
  setDone,
  setArchived,
};
