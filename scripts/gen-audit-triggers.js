// Erzeugt SQL für die Trigger des Prüfprotokolls (src/db/audit.js) aus dem aktuellen Schema.
//   node scripts/gen-audit-triggers.js <tabelle> [...]   DROP + CREATE für diese Tabellen
//   node scripts/gen-audit-triggers.js --all            CREATE für alle Tabellen
// Ausgabe nach stdout; in eine neue Migration übernehmen (Migrationen nie nachträglich ändern).
const { load } = require('../src/config');
const { openDb } = require('../src/db');
const { migrate } = require('../src/db/migrate');
const audit = require('../src/db/audit');

const args = process.argv.slice(2);
if (!args.length) {
  console.error('Aufruf: node scripts/gen-audit-triggers.js <tabelle> [...] | --all');
  process.exit(1);
}
const db = openDb(':memory:');
migrate(db, load().projectMigrationsDir);
if (args[0] === '--all') {
  for (const t of audit.generateTriggers(db)) console.log(`${t.sql}\n`);
} else {
  for (const table of args) console.log(`${audit.regenerateSql(db, table)}\n`);
}
db.close();
