// IndexedDB über Dexie. Eine Datenbank für alle Projekte:
//   projects  Registry und Metadaten je Projekt (Name, Zeitraum, Zähler für IDs, Schema-Version)
//   rows      alle Fachdaten: Schlüssel [p (Projekt-UID), t (Tabelle), id]
//   audit     Prüfprotokoll, unveränderlich (nur hinzufügen)
//   settings  Einstellungen dieser Installation (Bearbeitername, Instanz-ID); nicht im Export
import Dexie from '../../vendor/dexie.mjs';

export const DB_NAME = 'projektleitung';

// deps: { indexedDB, IDBKeyRange } für Tests (fake-indexeddb)
export function openStorage(name = DB_NAME, deps) {
  const db = deps ? new Dexie(name, deps) : new Dexie(name);
  db.version(1).stores({
    projects: '&uid',
    rows: '[p+t+id], p',
    audit: '++seq, p, [p+entity_type+entity_id], [p+action_id]',
    settings: '&key',
  });
  return db;
}
