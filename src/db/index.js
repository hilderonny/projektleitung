// SQLite über das in Node.js enthaltene Modul node:sqlite (keine native Zusatzbibliothek).
// Die kleine Hülle ergänzt, was die Services brauchen: transaction() mit Verschachtelung,
// pragma(), Array-Parameter und Named-Parameter, die das Statement gar nicht benutzt.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const plain = (row) => (row ? Object.assign({}, row) : row);

// Namen der benannten Parameter (@name, :name, $name) eines Statements
function namedParams(sql) {
  const names = new Set();
  for (const m of sql.matchAll(/[@:$]([A-Za-z_]\w*)/g)) names.add(m[1]);
  return names;
}

function normalizeArgs(args, names) {
  if (args.length === 1 && Array.isArray(args[0])) return args[0];
  if (args.length === 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
    // nur Schlüssel, die im SQL vorkommen (node:sqlite weist unbekannte ab)
    return [Object.fromEntries(Object.entries(args[0]).filter(([k]) => names.has(k)))];
  }
  return args;
}

function wrapStatement(stmt, sql) {
  const names = namedParams(sql);
  const norm = (args) => normalizeArgs(args, names);
  return {
    run: (...a) => stmt.run(...norm(a)),
    get: (...a) => plain(stmt.get(...norm(a))),
    all: (...a) => stmt.all(...norm(a)).map(plain),
  };
}

// Kontext des Prüfprotokolls (src/db/audit.js): wer, welche Instanz, welche Aktion, woher.
// Der Manager ersetzt das Objekt durch ein gemeinsames für alle Projektdatenbanken.
const emptyAudit = () => ({ actor: '', instance: '', action: '', origin: '' });

class Database extends DatabaseSync {
  #depth = 0;
  #savepoint = 0;
  audit = emptyAudit();

  prepare(sql) {
    return wrapStatement(super.prepare(sql), sql);
  }

  // db.pragma('foreign_keys = ON') bzw. db.pragma('foreign_keys', { simple: true })
  pragma(text, { simple = false } = {}) {
    const rows = super.prepare(`PRAGMA ${text}`).all();
    if (!simple) return rows.map(plain);
    const first = rows[0];
    return first ? Object.values(first)[0] : undefined;
  }

  // Transaktion als Funktion; verschachtelte Aufrufe nutzen Savepoints (alles oder nichts).
  transaction(fn) {
    return (...args) => {
      const outer = this.#depth === 0;
      const name = `sp_${++this.#savepoint}`;
      this.exec(outer ? 'BEGIN' : `SAVEPOINT ${name}`);
      this.#depth++;
      try {
        const result = fn(...args);
        this.#depth--;
        this.exec(outer ? 'COMMIT' : `RELEASE ${name}`);
        return result;
      } catch (err) {
        this.#depth--;
        try {
          this.exec(outer ? 'ROLLBACK' : `ROLLBACK TO ${name}; RELEASE ${name}`);
        } catch {
          // Transaktion wurde von SQLite bereits beendet
        }
        throw err;
      }
    };
  }
}

function openDb(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    // Für die Trigger des Prüfprotokolls; Werte kommen aus db.audit (zum Aufrufzeitpunkt)
    for (const [fn, key] of [
      ['audit_actor', 'actor'],
      ['audit_instance', 'instance'],
      ['audit_action', 'action'],
      ['audit_origin', 'origin'],
    ]) {
      db.function(fn, () => String(db.audit[key] ?? ''));
    }
  } catch (err) {
    // z. B. keine SQLite-Datei: Handle schließen, sonst bleibt die Datei (Windows) gesperrt
    db.close();
    throw err;
  }
  return db;
}

// Führt fn mit vorübergehend geändertem Protokollkontext aus (z. B. Migration, Import, Demo-Daten)
function withAudit(db, ctx, fn) {
  const saved = { ...db.audit };
  Object.assign(db.audit, ctx);
  try {
    return fn();
  } finally {
    Object.assign(db.audit, saved);
  }
}

module.exports = { openDb, withAudit };
