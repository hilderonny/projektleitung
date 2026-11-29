// DB-Manager: eine Registry (app.db) und je Projekt eine eigene Datenbank
// (<dataDir>/projects/<uid>/project.db). Die Projektdatenbank ist maßgeblich, die Registry nur
// ein wiederherstellbarer Cache. Migrationen laufen beim ersten Öffnen einer Projektdatenbank.
// dataDir ':memory:' = Speichermodus für Tests (nichts liegt auf der Platte).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { openDb, withAudit } = require('./index');
const { migrate, latestVersion, appliedVersion } = require('./migrate');
const { getMeta, setMeta } = require('./meta');
const registry = require('../services/registry');

const UID = /^[0-9a-f]{16}$/;
const quiet = { info() {}, warn() {}, error() {} };
const NEWER =
  'Die Datenbank stammt aus einer neueren Programmversion. Bitte das Repository aktualisieren.';

const isUid = (uid) => typeof uid === 'string' && UID.test(uid);

function createManager({ dataDir, appMigrationsDir, projectMigrationsDir, logger = quiet }) {
  const memory = dataDir === ':memory:';
  const projectsDir = memory ? null : path.join(dataDir, 'projects');
  const handles = new Map(); // uid -> geöffnete Projektdatenbank
  const errors = new Map(); // uid -> Fehlertext (Anzeige in der Projektliste)
  const latest = latestVersion(projectMigrationsDir);
  // Gemeinsamer Kontext des Prüfprotokolls für alle Projektdatenbanken (setzt die Middleware je
  // Anfrage, Skripte einmal). Alles läuft synchron in einem Prozess.
  const audit = { actor: '', instance: '', action: '', origin: '' };
  const newAction = () => crypto.randomBytes(6).toString('hex');
  function openProject(file) {
    const db = openDb(file);
    db.audit = audit;
    return db;
  }
  // Migrationen erscheinen im Prüfprotokoll als „System“
  const runMigrations = (db) =>
    withAudit(db, { actor: 'System', origin: 'Migration', action: newAction() }, () =>
      migrate(db, projectMigrationsDir),
    );

  const reg = openDb(memory ? ':memory:' : path.join(dataDir, 'app.db'));
  try {
    migrate(reg, appMigrationsDir);
  } catch (err) {
    closeDb(reg);
    if (err.code !== 'SCHEMA_NEWER') throw err;
    // Meist die alte Einzel-Datenbank (alle Projekte in einer app.db) aus der Zeit vor M7
    const hint = new Error(
      `Die Datei ${path.join(dataDir, 'app.db')} passt nicht zu diesem Programmstand (vermutlich die alte Datenbank mit allen Projekten). Bitte umbenennen oder löschen; sie wird neu angelegt.`,
    );
    hint.code = 'REGISTRY_INCOMPATIBLE';
    throw hint;
  }

  const dirOf = (uid) => (memory ? null : path.join(projectsDir, uid));
  const fileOf = (uid) => (memory ? null : path.join(projectsDir, uid, 'project.db'));

  // Erstes Projekt der Datenbank (in jeder Projektdatenbank hat es die id 1)
  function readProject(db) {
    return db
      .prepare(
        'SELECT name, client, manager, start_date, end_date, archived_at, created_at FROM projects ORDER BY id LIMIT 1',
      )
      .get();
  }

  function closeDb(db) {
    try {
      db.pragma('wal_checkpoint(TRUNCATE)');
    } catch {
      /* nicht kritisch */
    }
    try {
      db.close();
    } catch {
      /* schon geschlossen */
    }
  }

  function get(uid) {
    if (!isUid(uid)) return null;
    if (handles.has(uid)) return handles.get(uid);
    if (memory || !fs.existsSync(fileOf(uid))) return null;
    let db = null;
    try {
      db = openProject(fileOf(uid));
      runMigrations(db);
      setMeta(db, 'uid', uid);
      handles.set(uid, db);
      errors.delete(uid);
      return db;
    } catch (err) {
      if (db) closeDb(db);
      errors.set(uid, err.message);
      logger.warn(`Projekt ${uid} lässt sich nicht öffnen: ${err.message}`);
      return null;
    }
  }

  // Gibt es das Projekt hier schon (geöffnet oder als Ordner, auch wenn nicht lesbar)?
  function exists(uid) {
    if (!isUid(uid)) return false;
    return handles.has(uid) || (!memory && fs.existsSync(dirOf(uid)));
  }

  // Freie UID (weder geöffnet noch als Ordner vorhanden)
  function newUid() {
    let uid;
    do uid = crypto.randomBytes(8).toString('hex');
    while (exists(uid));
    return uid;
  }

  // Neue, migrierte Projektdatenbank (noch nicht in der Registry)
  function provision() {
    const uid = newUid();
    if (!memory) fs.mkdirSync(dirOf(uid), { recursive: true });
    const db = openProject(memory ? ':memory:' : fileOf(uid));
    try {
      runMigrations(db);
      setMeta(db, 'uid', uid);
    } catch (err) {
      closeDb(db);
      if (!memory) fs.rmSync(dirOf(uid), { recursive: true, force: true });
      throw err;
    }
    handles.set(uid, db);
    return { uid, db };
  }

  // Spiegelt Name, Auftraggeber, PL und Archivstatus der Projektdatenbank in die Registry
  function register(uid) {
    const db = get(uid);
    if (!db) throw new Error(`Projekt ${uid} lässt sich nicht öffnen.`);
    const row = readProject(db);
    if (!row) throw new Error(`Projekt ${uid} enthält keine Projektdaten.`);
    registry.upsert(reg, { uid, ...row });
  }

  // Hängt eine bereits fertige Projektdatenbank ein (nur für Tests)
  function adopt(db) {
    const uid = crypto.randomBytes(8).toString('hex');
    db.audit = audit;
    handles.set(uid, db);
    setMeta(db, 'uid', uid);
    register(uid);
    return uid;
  }

  // Setzt eine geprüfte Projektdatei als Projekt <uid> ein (Import). replace = vorhandenes Projekt
  // ersetzen. Die alte Datei bleibt bis zum erfolgreichen Öffnen als .previous liegen; schlägt das
  // Öffnen (Migration) fehl, wird der vorherige Zustand wiederhergestellt.
  function install(source, { uid, replace = false }) {
    if (memory) throw new Error('Import ist ohne Datenordner nicht möglich.');
    if (!isUid(uid)) throw new Error('Ungültige Projekt-UID.');
    const target = fileOf(uid);
    const present = fs.existsSync(target);
    if (present && !replace) throw new Error(`Projekt ${uid} ist bereits vorhanden.`);
    const open = handles.get(uid);
    if (open) closeDb(open);
    handles.delete(uid);
    errors.delete(uid);
    fs.mkdirSync(dirOf(uid), { recursive: true });
    const incoming = `${target}.import`;
    const previous = `${target}.previous`;
    // Reste der früheren Datei (WAL) dürfen nie auf die neue angewendet werden
    const sidecars = () => {
      for (const s of ['-wal', '-shm', '-journal']) fs.rmSync(target + s, { force: true });
    };
    fs.copyFileSync(source, incoming);
    if (present) fs.renameSync(target, previous);
    sidecars();
    fs.renameSync(incoming, target);
    if (!get(uid)) {
      const reason = errors.get(uid) || 'Datenbank lässt sich nicht öffnen.';
      errors.delete(uid);
      fs.rmSync(target, { force: true });
      sidecars();
      if (present) fs.renameSync(previous, target);
      else fs.rmSync(dirOf(uid), { recursive: true, force: true });
      throw new Error(`Import fehlgeschlagen: ${reason}`);
    }
    fs.rmSync(previous, { force: true });
    register(uid);
    return handles.get(uid);
  }

  function discard(uid) {
    if (!isUid(uid)) return;
    const db = handles.get(uid);
    if (db) closeDb(db);
    handles.delete(uid);
    errors.delete(uid);
    registry.remove(reg, uid);
    if (!memory) fs.rmSync(dirOf(uid), { recursive: true, force: true });
  }

  function list(opts = {}) {
    return registry
      .list(reg, opts)
      .map((r) => (errors.has(r.uid) ? { ...r, error: errors.get(r.uid) } : r));
  }

  // Liest nur (ohne zu migrieren) und prüft, ob die Datenbank zu diesem Programmstand passt
  function peek(uid) {
    if (handles.has(uid)) {
      errors.delete(uid);
      return readProject(handles.get(uid));
    }
    let db = null;
    try {
      db = openDb(fileOf(uid));
      errors.delete(uid);
      if (appliedVersion(db) > latest) errors.set(uid, NEWER);
      return readProject(db);
    } catch (err) {
      errors.set(uid, err.message);
      return null;
    } finally {
      if (db) closeDb(db);
    }
  }

  // Registry aus den Projektordnern abgleichen (ergänzen, aktualisieren, entfernen)
  function scan() {
    const result = { added: 0, removed: 0, skipped: 0 };
    if (memory) return result;
    fs.mkdirSync(projectsDir, { recursive: true });
    const seen = new Set();
    for (const entry of fs.readdirSync(projectsDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !isUid(entry.name) || !fs.existsSync(fileOf(entry.name)))
        continue;
      const row = peek(entry.name);
      if (!row) {
        logger.warn(`Ordner ${entry.name} enthält keine lesbaren Projektdaten (übersprungen).`);
        result.skipped++;
        continue;
      }
      seen.add(entry.name);
      if (!registry.get(reg, entry.name)) result.added++;
      registry.upsert(reg, { uid: entry.name, ...row });
    }
    for (const r of registry.listAll(reg)) {
      if (!seen.has(r.uid)) {
        registry.remove(reg, r.uid);
        errors.delete(r.uid);
        result.removed++;
      }
    }
    return result;
  }

  // UID des ersten registrierten Projekts mit passendem Meta-Eintrag
  function findByMeta(key, value) {
    for (const r of registry.listAll(reg)) {
      const db = get(r.uid);
      if (db && getMeta(db, key) === String(value)) return r.uid;
    }
    return null;
  }

  function touchOpened(uid) {
    registry.touchOpened(reg, uid);
  }

  // Kontext für die folgenden Änderungen (Bearbeiter, Instanz, Herkunft) mit neuer Aktions-ID
  function setAuditContext({ actor = '', instance = '', origin = '' } = {}) {
    Object.assign(audit, { actor, instance, origin, action: newAction() });
  }

  function close() {
    for (const db of handles.values()) closeDb(db);
    handles.clear();
    closeDb(reg);
  }

  return {
    registry: reg,
    dataDir,
    memory,
    isUid,
    list,
    get,
    provision,
    newUid,
    exists,
    install,
    adopt,
    register,
    refresh: register,
    discard,
    scan,
    findByMeta,
    touchOpened,
    projectDir: dirOf,
    projectFile: fileOf,
    projectMigrationsDir,
    latestVersion: latest,
    audit,
    setAuditContext,
    close,
  };
}

module.exports = { createManager, isUid };
