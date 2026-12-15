// SQLite-Datenbank des Servers (eingebautes node:sqlite, keine Pakete).
//   project  Metadaten je Projekt (Zähler, Sequenzen, Kopfdaten) und Revision
//   row      alle Fachzeilen: Projekt-UID (p), Tabelle (t), numerische ID, Zeile als JSON
//   audit    Prüfprotokoll (nur hinzufügen)
//   user, session  Benutzer und Anmeldungen
// node:sqlite ist synchron: Eine Anfrage läuft ohne Unterbrechung; mehrteilige Schreibvorgänge
// laufen trotzdem in inTransaction (alles oder nichts).
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(path = ':memory:') {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS project (
      uid TEXT PRIMARY KEY,
      revision INTEGER NOT NULL DEFAULT 0,
      data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS row (
      p TEXT NOT NULL,
      t TEXT NOT NULL,
      id INTEGER NOT NULL,
      data TEXT NOT NULL,
      PRIMARY KEY (p, t, id)
    );
    CREATE TABLE IF NOT EXISTS audit (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      p TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      action_id TEXT,
      data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS audit_entity ON audit (p, entity_type, entity_id);
    CREATE INDEX IF NOT EXISTS audit_action ON audit (p, action_id);
    CREATE TABLE IF NOT EXISTS user (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS session (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );
  `);
  return db;
}

// Führt work() in einer Transaktion aus; wirft work, wird alles zurückgerollt.
export function inTransaction(db, work) {
  db.exec('BEGIN');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
