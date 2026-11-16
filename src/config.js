const path = require('node:path');

const root = path.resolve(__dirname, '..');

function load(env = process.env) {
  return {
    root,
    host: '127.0.0.1', // bewusst nicht konfigurierbar
    port: Number(env.PORT) || 3000,
    dbPath: env.DB_PATH ? path.resolve(env.DB_PATH) : path.join(root, 'data', 'app.db'),
    demoDbPath: env.DEMO_DB_PATH
      ? path.resolve(env.DEMO_DB_PATH)
      : path.join(root, 'data', 'demo.db'),
    backupDir: env.BACKUP_DIR ? path.resolve(env.BACKUP_DIR) : path.join(root, 'data', 'backups'),
    logDir: env.LOG_DIR ? path.resolve(env.LOG_DIR) : path.join(root, 'data', 'logs'),
    migrationsDir: path.join(root, 'migrations'),
  };
}

module.exports = { load };
