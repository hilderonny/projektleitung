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
