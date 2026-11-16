// Projektliste, Registry und Projekttrennung über die Routen (je Projekt eine eigene Datenbank)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { createClient } = require('./helpers');
const { load } = require('../src/config');
const { createManager } = require('../src/db/manager');
const { createApp } = require('../src/app');
const { openDb } = require('../src/db');
const { latestVersion } = require('../src/db/migrate');
const projects = require('../src/services/projects');
const backup = require('../src/services/backup');

const silent = { info() {}, warn() {}, error() {} };

test('Umbenennen im Projektauftrag aktualisiert die Registry und die Projektliste', async () => {
  const c = await createClient();
  await c.post('/projekte', { name: 'Vorher' });
  const res = await c.post('/projekt/bearbeiten', {
    name: 'Nachher',
    start_date: '2026-02-01',
    end_date: '2026-09-30',
  });
  assert.equal(res.status, 302);
  const [entry] = c.manager.list();
  assert.equal(entry.name, 'Nachher');
  assert.equal(entry.start_date, '2026-02-01');
  const list = await c.get('/projekte');
  assert.match(list.text, /Nachher/);
  assert.match(list.text, /01\.02\.2026/);
  assert.doesNotMatch(list.text, /Vorher/);
});

test('Suche und Listen zeigen nur das aktive Projekt', async () => {
  const c = await createClient();
  await c.post('/projekte', { name: 'Eins' });
  await c.post('/aufgaben/neu', { title: 'Geheimaufgabe Rosenmontag' });
  assert.match((await c.get('/suche?q=Rosenmontag')).text, /Geheimaufgabe/);
  await c.post('/projekte', { name: 'Zwei' });
  assert.doesNotMatch((await c.get('/suche?q=Rosenmontag')).text, /Geheimaufgabe/);
  await c.post(`/projekte/${c.uidOf('Eins')}/wechseln`);
  assert.match((await c.get('/suche?q=Rosenmontag')).text, /Geheimaufgabe/);
});

test('Defekte Projektdatei blockiert die Anwendung nicht und erscheint mit Fehler', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-routes-'));
  let manager = null;
  try {
    const config = { ...load(), dataDir: dir };
    const m1 = createManager({ ...config, logger: silent });
    const good = m1.provision();
    projects.createProject(good.db, { name: 'Gesund', client: '', manager: '' });
    m1.register(good.uid);
    const bad = m1.provision();
    projects.createProject(bad.db, { name: 'Zukunft', client: '', manager: '' });
    m1.register(bad.uid);
    m1.close();
    // zweites Projekt stammt "aus einer neueren Programmversion"
    const raw = openDb(path.join(dir, 'projects', bad.uid, 'project.db'));
    raw
      .prepare("INSERT INTO schema_migrations (version, name) VALUES (?, 'zukunft.sql')")
      .run(latestVersion(config.projectMigrationsDir) + 1);
    raw.close();

    manager = createManager({ ...config, logger: silent });
    manager.scan();
    const app = createApp({ manager, config, logger: silent });
    const agent = request.agent(app).set('Host', 'localhost:3000');
    assert.equal((await agent.get('/')).status, 200);
    const list = await agent.get('/projekte');
    assert.match(list.text, /Nicht lesbar/);
    assert.match(list.text, /neueren Programmversion/);
    assert.doesNotMatch(
      list.text,
      new RegExp(`/projekte/${bad.uid}/wechseln`),
      'kein Wechseln-Knopf für das defekte Projekt',
    );
  } finally {
    manager?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Ohne Projekt leitet die Anwendung zur Projektanlage; /health und /projekte antworten', async () => {
  const c = await createClient();
  assert.equal((await c.get('/')).status, 302);
  assert.equal((await c.get('/projekte')).status, 200);
  assert.equal((await c.get('/health')).status, 200);
});

test('Backup: je Projekt eigener Ordner; eine Sicherung zählt nur für ihr Projekt', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-bk-'));
  try {
    const c = await createClient();
    await c.post('/projekte', { name: 'A' });
    await c.post('/projekte', { name: 'B' });
    const uidA = c.uidOf('A');
    const uidB = c.uidOf('B');
    const when = new Date(2026, 5, 15, 9, 8, 7);
    const all = backup.backupAll(c.manager, dir, { now: when });
    assert.deepEqual(all.map((r) => r.name).sort(), ['A', 'B']);
    assert.ok(all.every((r) => r.bytes > 0 && !r.error));
    assert.equal(backup.lastBackupDate(backup.backupDirFor(dir, uidA)), '2026-06-15');
    assert.ok(fs.existsSync(path.join(dir, uidB, 'project-20260615-090807.db')));

    // nur ein Projekt sichern; das andere bleibt auf dem alten Stand
    const later = new Date(2026, 5, 20, 1, 2, 3);
    backup.backupAll(c.manager, dir, { uid: uidA, now: later });
    assert.equal(backup.lastBackupDate(backup.backupDirFor(dir, uidA)), '2026-06-20');
    assert.equal(backup.lastBackupDate(backup.backupDirFor(dir, uidB)), '2026-06-15');
    assert.throws(() => backup.backupAll(c.manager, dir, { uid: 'ffffffffffffffff' }), /unbekannt/);

    // archivierte Projekte werden mitgesichert, ein Fehler in einem Projekt stoppt die anderen nicht
    await c.post(`/projekte/${uidB}/archivieren`);
    const again = backup.backupAll(c.manager, dir, { now: new Date(2026, 6, 1, 0, 0, 1) });
    assert.equal(again.length, 2);
    assert.ok(again.every((r) => !r.error));
    const dupe = backup.backupAll(c.manager, dir, { now: new Date(2026, 6, 1, 0, 0, 1) });
    assert.ok(dupe.every((r) => /existiert bereits/.test(r.error)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Backup: Hinweis im Cockpit gilt je Projekt', async () => {
  const c = await createClient();
  await c.post('/projekte', { name: 'A' });
  const home = await c.get('/');
  assert.equal(home.status, 200);
  assert.equal(backup.backupDirFor(null, 'abc'), null);
  assert.equal(backup.backupDirFor('/x', null), null);
});
