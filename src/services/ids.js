// Vergabe fachlicher IDs (R-001, M-04, AP-2.1 ...). Zähler werden nie zurückgesetzt.
const WIDTH = {
  S: 2,
  R: 3,
  A: 3,
  I: 3,
  D: 3,
  E: 3,
  CR: 3,
  L: 2,
  IF: 2,
  M: 2,
  LL: 3,
  T: 3,
  P: 3,
  AB: 3,
  SB: 3,
  G: 3,
};

function format(prefix, n) {
  return `${prefix}-${String(n).padStart(WIDTH[prefix] ?? 3, '0')}`;
}

// Liefert die nächste Nummer (Zahl) für ein Präfix innerhalb eines Projekts.
function nextNumber(db, projectId, prefix) {
  const row = db
    .prepare(
      `INSERT INTO id_counters (project_id, prefix, last_value) VALUES (?, ?, 1)
       ON CONFLICT(project_id, prefix) DO UPDATE SET last_value = last_value + 1
       RETURNING last_value`,
    )
    .get(projectId, prefix);
  return row.last_value;
}

function nextId(db, projectId, prefix) {
  return format(prefix, nextNumber(db, projectId, prefix));
}

module.exports = { nextId, nextNumber, format };
