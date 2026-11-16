// Datensicherung: konsistente Kopie der SQLite-Datei per VACUUM INTO (auch bei laufender App
// und WAL-Modus sicher) in einen Zielordner mit Zeitstempel im Dateinamen.
const fs = require('node:fs');
const path = require('node:path');

const FILE = /^app-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.db$/;

const pad = (n) => String(n).padStart(2, '0');

// app-JJJJMMTT-HHMMSS.db (lokale Zeit)
function backupName(now = new Date()) {
  return (
    `app-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.db`
  );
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

module.exports = { backupName, createBackup, listBackups, lastBackupDate };
