// Test-Helfer: Store auf fake-indexeddb, feste Uhr, Projekt anlegen.
import { indexedDB, IDBKeyRange } from 'fake-indexeddb';
import { openStorage } from '../app/js/core/storage.mjs';
import { Store } from '../app/js/core/store.mjs';

let n = 0;

// Neuer Store mit eigener (leerer) Datenbank. now: ISO-Datum/-Zeit oder Date
export async function createStore({ now = '2026-03-02T09:00:00Z', user = 'Test' } = {}) {
  const storage = openStorage(`test-${process.pid}-${++n}`, { indexedDB, IDBKeyRange });
  const clock = { date: new Date(now) };
  const store = new Store({ storage, clock: () => new Date(clock.date) });
  store.setNow = (v) => (clock.date = new Date(v));
  await store.init();
  if (user) await store.setUserName(user);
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
