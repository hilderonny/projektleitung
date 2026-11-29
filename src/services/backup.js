// Datensicherung je Projekt: konsistente Kopie der Projektdatenbank per VACUUM INTO (auch bei
// laufender App und WAL-Modus sicher) in <backupDir>/<uid>/ mit Zeitstempel im Dateinamen.
// app.db wird nicht gesichert: Die Registry lässt sich aus den Projekten neu aufbauen, die
// Einstellungen (Bearbeitername, Instanz-ID) sind keine Projektdaten.
const fs = require('node:fs');
const path = require('node:path');

const FILE = /^project-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.db$/;

const pad = (n) => String(n).padStart(2, '0');

// project-JJJJMMTT-HHMMSS.db (lokale Zeit)
function backupName(now = new Date()) {
  return (
    `project-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.db`
  );
}

// Sicherungsordner eines Projekts (null, wenn kein Basisordner bekannt ist)
function backupDirFor(backupDir, uid) {
  return backupDir && uid ? path.join(backupDir, uid) : null;
}

// Legt eine Sicherung im Zielordner an und gibt Pfad und Größe zurück.
function createBackup(db, dir, now = new Date()) {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, backupName(now));
  if (fs.existsSync(target)) throw new Error(`Die Sicherung ${target} existiert bereits.`);
  // VACUUM INTO kennt keine Parameter: Pfad als SQL-Literal mit verdoppelten Hochkommas
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  return { file: target, bytes: fs.statSync(target).size };
}

// Vorhandene Sicherungen (neueste zuerst) mit Datum (ISO) aus dem Dateinamen
function listBackups(dir) {
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .map((name) => {
      const m = FILE.exec(name);
      return m ? { name, date: `${m[1]}-${m[2]}-${m[3]}`, stamp: m.slice(1, 7).join('') } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.stamp.localeCompare(a.stamp));
}

// ISO-Datum der letzten Sicherung oder null
function lastBackupDate(dir) {
  return listBackups(dir)[0]?.date ?? null;
}

// Sichert alle Projekte (oder nur eines) des Managers. Fehler je Projekt werden gemeldet,
// ohne die übrigen Projekte zu blockieren.
function backupAll(manager, backupDir, { uid = null, now = new Date() } = {}) {
  const rows = [...manager.list(), ...manager.list({ archived: true })].filter(
    (r) => !uid || r.uid === uid,
  );
  if (uid && !rows.length) throw new Error(`Projekt ${uid} ist unbekannt.`);
  return rows.map((r) => {
    const db = manager.get(r.uid);
    if (!db)
      return { uid: r.uid, name: r.name, error: r.error || 'Datenbank lässt sich nicht öffnen.' };
    try {
      return { uid: r.uid, name: r.name, ...createBackup(db, backupDirFor(backupDir, r.uid), now) };
    } catch (err) {
      return { uid: r.uid, name: r.name, error: err.message };
    }
  });
}

module.exports = { backupName, backupDirFor, createBackup, listBackups, lastBackupDate, backupAll };
