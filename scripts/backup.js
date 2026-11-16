// npm run backup: konsistente Sicherung der Datenbank nach BACKUP_DIR (Zeitstempel im Dateinamen).
const fs = require('node:fs');
const { load } = require('../src/config');
const { openDb } = require('../src/db');
const { createBackup } = require('../src/services/backup');

const config = load();
if (!fs.existsSync(config.dbPath)) {
  console.error(`Keine Datenbank gefunden: ${config.dbPath}`);
  process.exit(1);
}
const db = openDb(config.dbPath);
try {
  const { file, bytes } = createBackup(db, config.backupDir);
  console.log(`Sicherung erstellt: ${file} (${Math.round(bytes / 1024)} KB)`);
} catch (err) {
  console.error(`Sicherung fehlgeschlagen: ${err.message}`);
  process.exitCode = 1;
} finally {
  db.close();
}
