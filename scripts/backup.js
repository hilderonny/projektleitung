// npm run backup [-- <uid>]: konsistente Sicherung aller Projekte (oder eines) nach BACKUP_DIR/<uid>/.
const { load } = require('../src/config');
const { createManager } = require('../src/db/manager');
const { backupAll } = require('../src/services/backup');

function main() {
  const config = load();
  const manager = createManager({ ...config, logger: console });
  try {
    manager.scan();
    const uid = process.argv[2] || null;
    const results = backupAll(manager, config.backupDir, { uid });
    if (!results.length) {
      console.log('Keine Projekte vorhanden, nichts zu sichern.');
      return;
    }
    for (const r of results) {
      if (r.error) {
        console.error(`Sicherung fehlgeschlagen: ${r.name} (${r.uid}): ${r.error}`);
        process.exitCode = 1;
      } else {
        console.log(`Sicherung erstellt: ${r.name} → ${r.file} (${Math.round(r.bytes / 1024)} KB)`);
      }
    }
  } catch (err) {
    console.error(`Sicherung fehlgeschlagen: ${err.message}`);
    process.exitCode = 1;
  } finally {
    manager.close();
  }
}

main();
