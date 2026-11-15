const { load } = require('./config');
const { createLogger } = require('./logger');
const { openDb } = require('./db');
const { migrate } = require('./db/migrate');
const { createApp } = require('./app');

const config = load();
const logger = createLogger(config.logDir);
const db = openDb(config.dbPath);
const ran = migrate(db, config.migrationsDir);
if (ran.length) logger.info(`Migrationen ausgeführt: ${ran.join(', ')}`);

const app = createApp({ db, config, logger });
const server = app.listen(config.port, config.host, () => {
  logger.info(
    `Projektleitung läuft auf http://${config.host}:${config.port} (DB: ${config.dbPath})`,
  );
});
server.on('error', (e) => {
  logger.error(
    e.code === 'EADDRINUSE' ? `Port ${config.port} ist belegt (PORT setzen).` : String(e),
  );
  process.exit(1);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
