// Server: Konflikte zwischen Benutzern, Bearbeiter im Prüfprotokoll, Regeln des Servers, HTTP-API
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, createProjectStore, auditOf } from './helpers.mjs';
import { startServer } from '../server/server.mjs';
import { HttpBackend } from '../app/js/core/backend.mjs';
import { Store } from '../app/js/core/store.mjs';
import * as P from '../server/projects.mjs';

// Zwei Benutzer auf derselben Datenbank, beide mit geöffnetem Projekt
async function twoUsers() {
  const a = await createProjectStore({ user: 'Anna' });
  const b = await createStore({ user: 'Bert', db: a.db });
  await b.openProject(a.uid);
  return { a, b };
}

test('Konflikt: spätere Änderung auf veraltetem Stand wird abgelehnt und verworfen', async () => {
  const { a, b } = await twoUsers();
  a.action('A', () => a.insert('tasks', { code: 'T-001', title: 'von Anna' }));
  await a.flush();
  b.action('B1', () => b.insert('tasks', { code: 'T-001', title: 'von Bert' }));
  b.action('B2', () => b.update('projects', 1, { name: 'Bert benennt um' }));
  await b.flush();
  assert.match(b.state.conflict, /inzwischen von Anna geändert/);
  // Bert sieht jetzt den Stand des Servers: Annas Aufgabe, keine eigene Änderung
  assert.deepEqual(
    b.all('tasks').map((t) => t.title),
    ['von Anna'],
  );
  assert.equal(b.get('projects', 1).name, 'Testprojekt');
  // Danach kann Bert normal weiterarbeiten
  b.action('B3', () => b.insert('tasks', { title: 'zweiter Versuch' }));
  await b.flush();
  await a.openProject(a.uid);
  assert.deepEqual(
    a.all('tasks').map((t) => t.title),
    ['von Anna', 'zweiter Versuch'],
  );
});

test('refresh lädt Änderungen anderer Benutzer nach', async () => {
  const { a, b } = await twoUsers();
  assert.equal(await b.refresh(), null);
  a.action('A', () => a.insert('tasks', { title: 'neu' }));
  await a.flush();
  assert.deepEqual(await b.refresh(), { changedBy: 'Anna' });
  assert.equal(b.all('tasks').length, 1);
  assert.equal(b.state.projects[0].updated_by, 'Anna');
});

test('Bearbeiter im Prüfprotokoll kommt aus der Anmeldung', async () => {
  const store = await createProjectStore({ user: 'Erika Muster' });
  // Ein manipulierter Bearbeiter wird vom Server ersetzt
  store.action('x', () => store.insert('tasks', { title: 'A' }), { actor: 'Jemand anderes' });
  await store.flush();
  const audit = await auditOf(store, 'task', 1);
  assert.equal(audit[0].actor, 'Erika Muster');
  assert.equal(audit[0].instance_id, store.state.user.login);
});

test('Server prüft Unveränderlichkeit, Tabellen und Revision selbst', async () => {
  const store = await createProjectStore();
  store.action('Bericht', () => store.insert('status_reports', { title: 'SB', summary: 'alt' }));
  await store.flush();
  const { db } = store;
  const user = { name: 'x', display_name: 'X' };
  const rev = P.loadProject(db, store.uid).meta.revision;
  const row = { ...store.get('status_reports', 1), summary: 'neu' };
  assert.throws(
    () => P.commit(db, store.uid, { base: rev, puts: [{ t: 'status_reports', row }] }, user),
    /unveränderlich/,
  );
  assert.throws(
    () => P.commit(db, store.uid, { base: rev, dels: [['status_reports', 1]] }, user),
    /unveränderlich/,
  );
  assert.throws(
    () => P.commit(db, store.uid, { base: rev, puts: [{ t: 'gibtsnicht', row: { id: 1 } }] }, user),
    /Unbekannte Tabelle/,
  );
  assert.throws(
    () => P.commit(db, store.uid, { base: rev - 1 }, user),
    (e) => e.status === 409,
  );
  assert.equal(P.loadProject(db, store.uid).tables.status_reports[0].summary, 'alt');
});

// ---------- HTTP ----------
async function http() {
  const { server } = await startServer({ port: 0, dbPath: ':memory:', adminPassword: 'geheim123' });
  const base = `http://127.0.0.1:${server.address().port}/`;
  // Browser-Ersatz mit Cookie
  const client = () => {
    let cookie = '';
    const fetchFn = async (url, opts = {}) => {
      const res = await fetch(url, { ...opts, headers: { ...opts.headers, cookie } });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return res;
    };
    const backend = new HttpBackend({ base: base + 'api/', fetchFn });
    backend.cookie = () => cookie;
    return backend;
  };
  return { server, base, client };
}

test('HTTP: Anmeldung, Rollen, CSRF-Schutz, Auslieferung der App', async () => {
  const { server, base, client } = await http();
  try {
    const admin = client();
    await assert.rejects(admin.me(), (e) => e.status === 401);
    await assert.rejects(admin.login('admin', 'falsch'), /falsch/);
    const me = await admin.login('admin', 'geheim123');
    assert.equal(me.role, 'admin');
    assert.equal(me.password_hash, undefined);
    await admin.saveUser({
      name: 'erika',
      display_name: 'Erika Muster',
      role: 'author',
      password: 'passwort1',
    });
    assert.equal((await admin.listUsers()).length, 2);

    const author = client();
    await author.login('erika', 'passwort1');
    await assert.rejects(author.listUsers(), (e) => e.status === 403);

    // Schreiben ohne JSON-Kopf (z. B. Formular einer fremden Seite) wird abgewiesen
    const res = await fetch(base + 'api/projects', {
      method: 'POST',
      headers: { cookie: author.cookie(), 'content-type': 'application/x-www-form-urlencoded' },
      body: 'uid=0123456789abcdef',
    });
    assert.equal(res.status, 415);
    const index = await fetch(base);
    assert.match(await index.text(), /<div id="app">/);
    assert.equal((await fetch(base + '../package.json')).status, 404);
    assert.equal((await fetch(base + 'sub/api/me')).status, 401); // Unterpfad hinter Proxy
  } finally {
    server.close();
  }
});

test('HTTP: Store arbeitet über die API (anlegen, ändern, Verlauf, Export-Zeitpunkt, löschen)', async () => {
  const { server, client } = await http();
  try {
    const backend = client();
    await backend.login('admin', 'geheim123');
    const store = new Store({ backend });
    await store.init();
    assert.equal(store.state.user.name, 'Administrator');
    const uid = await store.createProject({ name: 'Über HTTP' });
    store.action('x', () => store.insert('tasks', { title: 'A' }));
    await store.flush();
    assert.equal(store.state.saveError, null);
    await store.openProject(uid);
    assert.equal(store.all('tasks')[0].title, 'A');
    assert.equal((await store.auditFor('task', 1))[0].actor, 'Administrator');
    await store.patchMeta(uid, { last_export_at: '2026-03-01T10:00:00Z' });
    assert.equal(store.state.projects[0].last_export_at, '2026-03-01T10:00:00Z');
    await store.deleteProject(uid);
    assert.equal(store.state.projects.length, 0);
  } finally {
    server.close();
  }
});
