// Manuelle Überschreibung von Dimensionsampeln (Pflichtbegründung, aufhebbar, mit Verlauf).
const { z, required } = require('../lib/validate');
const { logEvent } = require('./history');
const { DIMENSIONS } = require('./status');

const DIMENSION_KEYS = Object.keys(DIMENSIONS);
const AMPEL_LABEL = { gruen: 'Grün (im Plan)', gelb: 'Gelb (Gefahr)', rot: 'Rot (Plan verfehlt)' };

const overrideSchema = z.object({
  ampel: z.enum(['gruen', 'gelb', 'rot'], { error: 'Bitte eine Ampelfarbe wählen.' }),
  reason: required('Die Begründung', 500),
});
const liftSchema = z.object({ note: z.string().trim().max(500).default('') });

const isDimension = (key) => DIMENSION_KEYS.includes(key);

// Aktive Überschreibungen als Map Dimension -> Zeile
function listActive(db, projectId) {
  return new Map(
    db
      .prepare('SELECT * FROM status_overrides WHERE project_id = ? AND ended_at IS NULL')
      .all(projectId)
      .map((r) => [r.dimension, r]),
  );
}

// Alle Überschreibungen einer Dimension, neueste zuerst
function listHistory(db, projectId, dimension) {
  return db
    .prepare(
      `SELECT * FROM status_overrides WHERE project_id = ? AND dimension = ?
       ORDER BY id DESC`,
    )
    .all(projectId, dimension);
}

// Setzt oder ersetzt die aktive Überschreibung. Eine vorhandene wird beendet (bleibt im Verlauf).
function setOverride(db, projectId, dimension, data, computedAmpel = null) {
  if (!isDimension(dimension)) return false;
  return db.transaction(() => {
    const cur = db
      .prepare(
        'SELECT * FROM status_overrides WHERE project_id = ? AND dimension = ? AND ended_at IS NULL',
      )
      .get(projectId, dimension);
    if (cur)
      db.prepare(
        `UPDATE status_overrides SET ended_at = datetime('now'), end_note = 'ersetzt' WHERE id = ?`,
      ).run(cur.id);
    const info = db
      .prepare(
        `INSERT INTO status_overrides (project_id, dimension, ampel, reason, computed_ampel)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(projectId, dimension, data.ampel, data.reason, computedAmpel);
    logEvent(db, {
      projectId,
      type: 'status_override',
      entityId: Number(info.lastInsertRowid),
      field: `Ampel ${DIMENSIONS[dimension].label}`,
      oldValue: cur ? AMPEL_LABEL[cur.ampel] : 'berechnet',
      newValue: `${AMPEL_LABEL[data.ampel]}: ${data.reason}`,
    });
    return Number(info.lastInsertRowid);
  })();
}

// Hebt die aktive Überschreibung auf; danach gilt wieder der berechnete Wert.
function liftOverride(db, projectId, dimension, note = '') {
  const cur = db
    .prepare(
      'SELECT * FROM status_overrides WHERE project_id = ? AND dimension = ? AND ended_at IS NULL',
    )
    .get(projectId, dimension);
  if (!cur) return false;
  db.transaction(() => {
    db.prepare(
      `UPDATE status_overrides SET ended_at = datetime('now'), end_note = ? WHERE id = ?`,
    ).run(note || 'aufgehoben', cur.id);
    logEvent(db, {
      projectId,
      type: 'status_override',
      entityId: cur.id,
      field: `Ampel ${DIMENSIONS[dimension].label}`,
      oldValue: `${AMPEL_LABEL[cur.ampel]}: ${cur.reason}`,
      newValue: 'berechnet (Überschreibung aufgehoben)',
    });
  })();
  return true;
}

module.exports = {
  AMPEL_LABEL,
  DIMENSION_KEYS,
  overrideSchema,
  liftSchema,
  isDimension,
  listActive,
  listHistory,
  setOverride,
  liftOverride,
};
