// Server starten und sauber beenden; genutzt von src/server.js (npm start) und desktop/main.js (Electron).
const { createLogger } = require('./logger');
const { createManager } = require('./db/manager');
const { createApp } = require('./app');

// port 0 = freien Port wählen lassen. Liefert { port, url, manager, close }.
function start(config, { logger = createLogger(config.logDir) } = {}) {
  const manager = createManager({ ...config, logger });
  const scan = manager.scan();
  logger.info(
    `Datenordner ${config.dataDir}: ${manager.list().length + manager.list({ archived: true }).length} Projekt(e)` +
      (scan.removed ? `, ${scan.removed} verwaiste Registry-Einträge entfernt` : ''),
  );

  const app = createApp({ manager, config, logger });
  return new Promise((resolve, reject) => {
    const server = app.listen(config.port, config.host);
    server.once('error', (e) => {
      manager.close();
      if (e.code === 'EADDRINUSE') e.message = `Port ${config.port} ist belegt (PORT setzen).`;
      reject(e);
    });
    server.once('listening', () => {
      const { port } = server.address();
      const url = `http://${config.host}:${port}`;
      logger.info(`Projektleitung läuft auf ${url}`);
      let closing = null;
      // Checkpoint schreiben, damit der Datenordner sauber kopierbar ist
      const close = () =>
        (closing ||= new Promise((done) => {
          server.closeAllConnections();
          server.close(() => {
            manager.close();
            done();
          });
        }));
      resolve({ port, url, manager, close });
    });
  });
}

module.exports = { start };
