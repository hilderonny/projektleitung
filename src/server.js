// Das eingebaute node:sqlite braucht eine aktuelle Node-Version (siehe engines in package.json)
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Node.js 22.13 oder neuer wird benötigt (gefunden: ${process.versions.node}).`);
  process.exit(1);
}

const { load } = require('./config');
const { createLogger } = require('./logger');
const { createManager } = require('./db/manager');
const { createApp } = require('./app');

const config = load();
const logger = createLogger(config.logDir);
const manager = createManager({ ...config, logger });
const scan = manager.scan();
logger.info(
  `Datenordner ${config.dataDir}: ${manager.list().length + manager.list({ archived: true }).length} Projekt(e)` +
    (scan.removed ? `, ${scan.removed} verwaiste Registry-Einträge entfernt` : ''),
);

const app = createApp({ manager, config, logger });
const server = app.listen(config.port, config.host, () => {
  logger.info(`Projektleitung läuft auf http://${config.host}:${config.port}`);
});
server.on('error', (e) => {
  logger.error(
    e.code === 'EADDRINUSE' ? `Port ${config.port} ist belegt (PORT setzen).` : String(e),
  );
  process.exit(1);
});

// Beim Beenden Checkpoint schreiben, damit der Ordner data/ sauber kopierbar ist
function shutdown() {
  server.close(() => {
    manager.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
