const fs = require('node:fs');
const path = require('node:path');

// Höchste Versionsnummer der Migrationsdateien im Ordner
function latestVersion(dir) {
  const versions = fs
    .readdirSync(dir)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f))
    .map((f) => Number(f.slice(0, 3)));
  return versions.length ? Math.max(...versions) : 0;
}

// Höchste angewendete Version einer Datenbank (0 ohne Migrationstabelle)
function appliedVersion(db) {
  const has = db
    .prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
    .get();
  if (!has) return 0;
  return db.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM schema_migrations').get().v;
}

// Versionierte Migrationen: migrations/NNN_name.sql, nur vorwärts, jede in einer Transaktion.
// upTo: nur bis zu dieser Version (Vergleichsschema für den Import älterer Projektdateien).
function migrate(db, dir, { upTo = Infinity } = {}) {
  // Daten aus einer neueren Programmversion nie anfassen
  if (appliedVersion(db) > latestVersion(dir)) {
    const err = new Error(
      'Die Datenbank stammt aus einer neueren Programmversion. Bitte das Repository aktualisieren.',
    );
    err.code = 'SCHEMA_NEWER';
    throw err;
  }
  db.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  );
  const applied = new Set(
    db
      .prepare('SELECT version FROM schema_migrations')
      .all()
      .map((r) => r.version),
  );
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f))
    .sort();
  const ran = [];
  for (const file of files) {
    const version = Number(file.slice(0, 3));
    if (applied.has(version) || version > upTo) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(version, file);
    })();
    ran.push(file);
  }
  return ran;
}

module.exports = { migrate, latestVersion, appliedVersion };
