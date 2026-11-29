// Das eingebaute node:sqlite braucht eine aktuelle Node-Version (siehe engines in package.json)
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Node.js 22.13 oder neuer wird benötigt (gefunden: ${process.versions.node}).`);
  process.exit(1);
}

const { load } = require('./config');
const { createLogger } = require('./logger');
const { start } = require('./start');

const config = load();
const logger = createLogger(config.logDir);

start(config, { logger }).then(
  ({ close }) => {
    const shutdown = () => close().then(() => process.exit(0));
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  },
  (e) => {
    logger.error(e.message || String(e));
    process.exit(1);
  },
);
