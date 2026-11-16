const path = require('node:path');

const root = path.resolve(__dirname, '..');

function load(env = process.env) {
  const dataDir = env.DATA_DIR ? path.resolve(env.DATA_DIR) : path.join(root, 'data');
  return {
    root,
    host: '127.0.0.1', // bewusst nicht konfigurierbar
    port: Number(env.PORT) || 3000,
    dataDir,
    backupDir: env.BACKUP_DIR ? path.resolve(env.BACKUP_DIR) : path.join(dataDir, 'backups'),
    logDir: env.LOG_DIR ? path.resolve(env.LOG_DIR) : path.join(dataDir, 'logs'),
    appMigrationsDir: path.join(root, 'migrations', 'app'),
    projectMigrationsDir: path.join(root, 'migrations', 'project'),
  };
}

module.exports = { load };
