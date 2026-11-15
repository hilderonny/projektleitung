const fs = require('node:fs');
const path = require('node:path');

// Einfaches Logging mit Zeitstempel auf Konsole und (optional) in Datei.
function createLogger(logDir) {
  let file = null;
  if (logDir) {
    fs.mkdirSync(logDir, { recursive: true });
    file = path.join(logDir, 'app.log');
  }
  function write(level, msg) {
    const line = `${new Date().toISOString()} [${level}] ${msg}`;
    if (level === 'ERROR') console.error(line);
    else console.log(line);
    if (file) {
      try {
        fs.appendFileSync(file, line + '\n');
      } catch {
        /* Logdatei nicht schreibbar: Konsole genügt */
      }
    }
  }
  return {
    info: (m) => write('INFO', m),
    warn: (m) => write('WARN', m),
    error: (m) => write('ERROR', m),
  };
}

module.exports = { createLogger };
