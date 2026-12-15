// Test-Helfer: Store mit einem Backend, das die Server-Module direkt auf einer
// SQLite-Datenbank im Speicher aufruft (ohne HTTP), feste Uhr, Projekt anlegen.
import { openDatabase } from '../server/database.mjs';
import * as P from '../server/projects.mjs';
import { Store } from '../app/js/core/store.mjs';

// JSON-Rundreise wie über HTTP; Fehler des Servers bekommen ihren Status
async function call(fn) {
  try {
    return JSON.parse(JSON.stringify(fn() ?? {}));
  } catch (err) {
    if (err.status) {
      const e = new Error(err.message);
      e.status = err.status;
      throw e;
    }
    throw err;
  }
}

export class LocalBackend {
  constructor(db, user) {
    this.db = db;
    this.user = user;
  }
  me() {
    const { id, name, display_name, role } = this.user;
    return call(() => ({ id, name, display_name, role }));
  }
  listProjects() {
    return call(() => P.listProjects(this.db));
  }
  createProject(uid, meta) {
    return call(() => P.createProject(this.db, uid, meta, this.user));
  }
  loadProject(uid) {
    return call(() => P.loadProject(this.db, uid));
  }
  installProject(uid, body) {
    return call(() => P.installProject(this.db, uid, JSON.parse(JSON.stringify(body)), this.user));
  }
  deleteProject(uid) {
    return call(() => P.deleteProject(this.db, uid));
  }
  commit(uid, body) {
    return call(() => P.commit(this.db, uid, JSON.parse(JSON.stringify(body)), this.user));
  }
  patchMeta(uid, changes) {
    return call(() => P.patchMeta(this.db, uid, changes));
  }
  migrate(uid, body) {
    return call(() => P.replaceTables(this.db, uid, JSON.parse(JSON.stringify(body)), this.user));
  }
  audit(uid, query = {}) {
    return call(() => P.readAudit(this.db, uid, query));
  }
}

let n = 0;

// Neuer Store. now: ISO-Datum/-Zeit; user: Anzeigename; db: gemeinsame Datenbank (sonst neu)
export async function createStore({ now = '2026-03-02T09:00:00Z', user = 'Test', db } = {}) {
  const database = db ?? openDatabase(':memory:');
  const login = `user${++n}`;
  const backend = new LocalBackend(database, {
    id: login,
    name: login,
    display_name: user,
    role: 'author',
  });
  const clock = { date: new Date(now) };
  const store = new Store({ backend, clock: () => new Date(clock.date) });
  store.setNow = (v) => (clock.date = new Date(v));
  store.db = database;
  await store.init();
  return store;
}

// Store mit geöffnetem Projekt
export async function createProjectStore(opts = {}) {
  const store = await createStore(opts);
  const uid = await store.createProject({
    name: 'Testprojekt',
    client: 'Auftraggeber',
    manager: 'PL',
    start_date: '2026-01-01',
    end_date: '2026-12-31',
    ...(opts.project || {}),
  });
  await store.openProject(uid);
  return store;
}

// Prüfprotokoll eines Objekts, älteste zuerst
export async function auditOf(store, type, id) {
  return (await store.auditFor(type, id)).reverse();
}
