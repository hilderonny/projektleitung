// Export und Import einzelner Projekte als Datei (*.plprojekt). Die Datei ist eine konsistente
// Kopie der Projektdatenbank (VACUUM INTO); sie beschreibt sich selbst (meta.uid, Schema-Version).
// Import in zwei Schritten: hochladen und prüfen (Zwischenablage <dataDir>/import/<token>.plprojekt),
// danach bestätigen (neu, überschreiben mit vorheriger Sicherung oder als Kopie mit neuer UID).
// Kein Abgleich: Überschreiben ersetzt den vorhandenen Stand vollständig.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { openDb } = require('../db');
const { migrate, appliedVersion } = require('../db/migrate');
const { getMeta, setMeta } = require('../db/meta');
const { createBackup, backupDirFor, backupName } = require('./backup');
const { logAuditEvent } = require('../db/audit');

const EXT = '.plprojekt';
const MAX_BYTES = 100 * 1024 * 1024;
const MAX_AGE_MS = 24 * 3600 * 1000; // liegengebliebene Uploads
const TOKEN = /^[0-9a-f]{16}$/;
const MAGIC = Buffer.from('SQLite format 3\0', 'latin1');
const SCHEMA_SQL =
  "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name";
// Tabellen ohne fachliche Zeitstempel (Volltextindex, Verwaltung)
const SKIP_TABLES = /^(sqlite_|search_index|schema_migrations$|meta$|audit_log$)/;
const TIME_COLUMNS = ['updated_at', 'created_at', 'changed_at', 'archived_at'];

// Fehler mit Meldung für die Oberfläche
function importError(message) {
  const err = new Error(message);
  err.status = 422;
  err.publicMessage = message;
  return err;
}

const pad = (n) => String(n).padStart(2, '0');

// Dateiname: Projektname (nur unkritische Zeichen) und Datum, z. B. Auftragsverwaltung-2026-11-29.plprojekt
function exportFileName(name, now = new Date()) {
  const base =
    String(name || 'Projekt')
      .normalize('NFC')
      .replace(/[^\p{L}\p{N}_-]+/gu, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'Projekt';
  return `${base}-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}${EXT}`;
}

const sqlNow = (now) => now.toISOString().slice(0, 19).replace('T', ' ');

// Schreibt eine konsistente Kopie des Projekts nach target (auch bei laufender App sicher).
// user = { name, instanceId }: wer exportiert hat (erscheint beim Import im Prüfprotokoll)
function exportProject(db, target, { now = new Date(), user = null } = {}) {
  fs.rmSync(target, { force: true });
  // VACUUM INTO kennt keine Parameter: Pfad als SQL-Literal mit verdoppelten Hochkommas
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  const copy = new DatabaseSync(target);
  try {
    setMeta(copy, 'exported_at', sqlNow(now));
    if (user?.name) setMeta(copy, 'exported_by', user.name);
    if (user?.instanceId) setMeta(copy, 'exported_instance', user.instanceId);
  } finally {
    copy.close();
  }
  return target;
}

// Jüngster Zeitstempel aller Fachtabellen (Näherung für „zuletzt geändert“), UTC 'JJJJ-MM-TT HH:MM:SS'
function lastChange(db) {
  const quote = (id) => `"${String(id).replace(/"/g, '""')}"`;
  let max = null;
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all()
    .map((r) => r.name)
    .filter((n) => !SKIP_TABLES.test(n));
  for (const table of tables) {
    const cols = db
      .prepare(`PRAGMA table_info(${quote(table)})`)
      .all()
      .map((c) => c.name)
      .filter((c) => TIME_COLUMNS.includes(c));
    for (const col of cols) {
      const v = db.prepare(`SELECT MAX(${quote(col)}) AS v FROM ${quote(table)}`).get()?.v;
      if (v && (!max || String(v) > max)) max = String(v);
    }
  }
  // Prüfprotokoll (ab Migration 010): erfasst auch Teile ohne eigenen Zeitstempel (Teilnehmer,
  // RACI …). Ereignisse wie der Import selbst zählen nicht als Änderung.
  if (db.prepare("SELECT 1 AS x FROM sqlite_master WHERE name = 'audit_log'").get()) {
    const at = db.prepare("SELECT MAX(at) AS v FROM audit_log WHERE op != 'event'").get()?.v;
    const v = at ? at.slice(0, 19).replace('T', ' ') : null;
    if (v && (!max || v > max)) max = v;
  }
  return max;
}

function readProjectRow(db) {
  return db
    .prepare(
      'SELECT name, client, manager, start_date, end_date, archived_at FROM projects ORDER BY id LIMIT 1',
    )
    .get();
}

// Schema der Datei muss exakt dem entsprechen, das die Migrationen bis zu ihrer Version erzeugen.
// So gelangen keine fremden Tabellen, Trigger oder Views in den Datenbestand.
function expectedSchema(migrationsDir, version) {
  const ref = openDb(':memory:');
  try {
    migrate(ref, migrationsDir, { upTo: version });
    return JSON.stringify(ref.prepare(SCHEMA_SQL).all());
  } finally {
    ref.close();
  }
}

function migrationNames(dir, version) {
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f) && Number(f.slice(0, 3)) <= version)
    .sort();
}

// Prüft eine Projektdatei und liefert ihre Eckdaten. Wirft importError mit lesbarer Meldung.
function inspect(file, { migrationsDir, latest, isUid }) {
  const fd = fs.openSync(file, 'r');
  const head = Buffer.alloc(MAGIC.length);
  try {
    fs.readSync(fd, head, 0, MAGIC.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (!head.equals(MAGIC)) {
    throw importError('Die Datei ist keine Projektdatei dieser Anwendung (*.plprojekt).');
  }
  let db;
  try {
    db = new DatabaseSync(file);
  } catch {
    throw importError('Die Datei lässt sich nicht öffnen.');
  }
  try {
    // Fremde Datei: keine Funktionen aus dem Schema ausführen, keine Schemamanipulation
    if (typeof db.enableDefensive === 'function') db.enableDefensive(true);
    db.exec('PRAGMA trusted_schema = OFF');
    let ok;
    try {
      ok = db.prepare('PRAGMA integrity_check').get();
    } catch {
      ok = null;
    }
    if (!ok || Object.values(ok)[0] !== 'ok') {
      throw importError('Die Datei ist beschädigt und kann nicht importiert werden.');
    }
    let version;
    try {
      version = appliedVersion(db);
    } catch {
      version = 0;
    }
    if (!version) throw importError('Die Datei enthält kein Projekt dieser Anwendung.');
    if (version > latest) {
      throw importError(
        'Die Datei stammt aus einer neueren Programmversion. Bitte aktualisieren Sie zuerst die Anwendung auf diesem Rechner.',
      );
    }
    const applied = db
      .prepare('SELECT name FROM schema_migrations ORDER BY version')
      .all()
      .map((r) => r.name);
    const schemaOk =
      JSON.stringify(applied) === JSON.stringify(migrationNames(migrationsDir, version)) &&
      JSON.stringify(db.prepare(SCHEMA_SQL).all()) === expectedSchema(migrationsDir, version);
    if (!schemaOk) {
      throw importError(
        'Der Aufbau der Datei passt nicht zu dieser Anwendung. Sie wurde verändert oder stammt aus einer anderen Anwendung.',
      );
    }
    const project = readProjectRow(db);
    if (!project) throw importError('Die Datei enthält keine Projektdaten.');
    const hasMeta = version >= 9;
    const uid = hasMeta ? getMeta(db, 'uid') : null;
    return {
      uid: isUid(uid) ? uid : null,
      demo: hasMeta && getMeta(db, 'demo') === '1',
      exportedAt: hasMeta ? getMeta(db, 'exported_at') : null,
      exportedBy: hasMeta ? getMeta(db, 'exported_by') : null,
      schema: version,
      outdated: version < latest,
      project,
      lastChange: lastChange(db),
    };
  } finally {
    db.close();
  }
}

// --- Zwischenablage für hochgeladene Dateien ---

function stagingDir(manager) {
  if (manager.memory) throw importError('Der Import braucht einen Datenordner.');
  return path.join(manager.dataDir, 'import');
}

function stagedFile(manager, token) {
  if (!TOKEN.test(String(token))) return null;
  const file = path.join(stagingDir(manager), `${token}${EXT}`);
  return fs.existsSync(file) ? file : null;
}

function removeStaged(file) {
  for (const s of ['', '-wal', '-shm', '-journal']) fs.rmSync(file + s, { force: true });
}

function cleanupStaging(dir, now = Date.now()) {
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const file = path.join(dir, name);
    try {
      if (now - fs.statSync(file).mtimeMs > MAX_AGE_MS) fs.rmSync(file, { force: true });
    } catch {
      /* nicht kritisch */
    }
  }
}

const checkOptions = (manager) => ({
  migrationsDir: manager.projectMigrationsDir,
  latest: manager.latestVersion,
  isUid: manager.isUid,
});

// Speichert einen Upload in der Zwischenablage, prüft ihn und liefert das Token.
function stage(manager, buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw importError('Die Datei ist leer.');
  if (buffer.length > MAX_BYTES) throw importError('Die Datei ist zu groß.');
  const dir = stagingDir(manager);
  fs.mkdirSync(dir, { recursive: true });
  cleanupStaging(dir);
  const token = crypto.randomBytes(8).toString('hex');
  const file = path.join(dir, `${token}${EXT}`);
  fs.writeFileSync(file, buffer);
  try {
    inspect(file, checkOptions(manager));
  } catch (err) {
    removeStaged(file);
    throw err;
  }
  return token;
}

// Vorschau: Inhalt der Datei und, falls die UID hier schon existiert, das vorhandene Projekt
function preview(manager, token) {
  const file = stagedFile(manager, token);
  if (!file) return null;
  const info = inspect(file, checkOptions(manager));
  let existing = null;
  if (info.uid && manager.exists(info.uid)) {
    const db = manager.get(info.uid);
    const row = [...manager.list(), ...manager.list({ archived: true })].find(
      (r) => r.uid === info.uid,
    );
    existing = {
      uid: info.uid,
      name: db ? readProjectRow(db)?.name : row?.name || '',
      readable: Boolean(db),
      error: db ? null : row?.error || 'Die vorhandene Datenbank lässt sich nicht öffnen.',
      lastChange: db ? lastChange(db) : null,
    };
    existing.newer =
      existing.lastChange && info.lastChange
        ? existing.lastChange > info.lastChange
          ? 'existing'
          : existing.lastChange < info.lastChange
            ? 'import'
            : 'same'
        : null;
  }
  return { token, ...info, existing };
}

// Sichert das vorhandene Projekt vor dem Überschreiben (bei unlesbarer Datenbank als Dateikopie)
function backupExisting(manager, uid, backupDir, now) {
  const dir = backupDirFor(backupDir, uid);
  if (!dir) throw new Error('Kein Sicherungsordner konfiguriert.');
  const db = manager.get(uid);
  if (db) return createBackup(db, dir, now).file;
  const source = manager.projectFile(uid);
  if (!fs.existsSync(source)) return null;
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, backupName(now));
  fs.copyFileSync(source, target);
  return target;
}

const EXPORT_KEYS = "'exported_at', 'exported_by', 'exported_instance'";

// Eintrag im Prüfprotokoll: wer hat wann was importiert, von wem stammt die Datei
function logImport(db, mode, backup) {
  logAuditEvent(db, {
    details: {
      Import: {
        neu: 'neu',
        ueberschreiben: 'überschreibt vorhandenes Projekt',
        kopie: 'als Kopie',
      }[mode],
      'Exportiert am': getMeta(db, 'exported_at') ?? '',
      'Exportiert von': getMeta(db, 'exported_by') ?? '',
      'Exportiert auf Instanz': getMeta(db, 'exported_instance') ?? '',
      'Sicherung vorher': backup ? path.basename(backup) : '',
    },
  });
}

// Führt den Import aus. mode: 'neu' | 'ueberschreiben' | 'kopie'
function commit(manager, token, mode, { backupDir, now = new Date() } = {}) {
  const file = stagedFile(manager, token);
  if (!file)
    throw importError('Die hochgeladene Datei ist nicht mehr vorhanden. Bitte erneut hochladen.');
  const info = inspect(file, checkOptions(manager));
  const conflict = Boolean(info.uid && manager.exists(info.uid));
  let uid;
  let backup = null;
  if (mode === 'neu') {
    if (conflict)
      throw importError(
        'Dieses Projekt ist hier bereits vorhanden. Bitte wählen Sie, wie Sie fortfahren möchten.',
      );
    uid = info.uid || manager.newUid();
    logImport(manager.install(file, { uid }), mode, backup);
  } else if (mode === 'ueberschreiben') {
    if (!conflict)
      throw importError('Es gibt kein vorhandenes Projekt, das überschrieben werden könnte.');
    uid = info.uid;
    backup = backupExisting(manager, uid, backupDir, now);
    logImport(manager.install(file, { uid, replace: true }), mode, backup);
  } else if (mode === 'kopie') {
    uid = manager.newUid();
    const db = manager.install(file, { uid });
    logImport(db, mode, backup);
    // Eine Kopie ist kein Demo-Projekt (seed:demo --force ersetzt nur das eine) und erkennbar benannt
    db.transaction(() => {
      db.prepare(`DELETE FROM meta WHERE key IN ('demo', ${EXPORT_KEYS})`).run();
      db.prepare("UPDATE projects SET name = name || ' (Kopie)' WHERE id = 1").run();
    })();
    manager.refresh(uid);
  } else {
    throw importError('Unbekannte Importart.');
  }
  // Bewusst kein Eintrag im Änderungsverlauf: Er wäre die jüngste Änderung und verfälschte beim
  // nächsten Import den Vergleich, welcher Stand neuer ist (das Prüfprotokoll zählt dort nicht).
  if (mode !== 'kopie')
    manager.get(uid).prepare(`DELETE FROM meta WHERE key IN (${EXPORT_KEYS})`).run();
  removeStaged(file);
  const project = readProjectRow(manager.get(uid));
  return { uid, backup, project };
}

function discardStaged(manager, token) {
  const file = stagedFile(manager, token);
  if (file) removeStaged(file);
}

module.exports = {
  EXT,
  MAX_BYTES,
  exportFileName,
  exportProject,
  lastChange,
  inspect,
  stage,
  preview,
  commit,
  discardStaged,
};
