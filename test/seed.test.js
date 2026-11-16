const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { createTestDb } = require('./helpers');
const { createApp } = require('../src/app');
const { openDb } = require('../src/db');
const { migrate } = require('../src/db/migrate');
const { load } = require('../src/config');
const { todayIso } = require('../src/lib/format');
const { seedDemo, createDemoDatabase } = require('../scripts/seed-demo');
const projects = require('../src/services/projects');
const cockpit = require('../src/services/cockpit');
const search = require('../src/services/search');
const { buildNav } = require('../src/nav');

const silent = { info() {}, warn() {}, error() {} };

// Mindestmengen je Modul (die Demo muss jedes Modul sichtbar füllen)
const MINIMUM = {
  stakeholder: 8,
  workPackages: 10,
  milestones: 6,
  tasks: 10,
  raid: 10,
  decisions: 5,
  changes: 3,
  suppliers: 2,
  deliveries: 4,
  defects: 1,
  interfaces: 3,
  questions: 2,
  meetings: 3,
  diary: 5,
  acceptances: 2,
  lessons: 2,
  glossary: 6,
  commEvents: 2,
  commReports: 2,
  statusReports: 1,
  reviews: 1,
  headsUp: 1,
  handover: 1,
  access: 2,
};

function seeded() {
  const { db, config } = createTestDb();
  const result = seedDemo(db);
  return { db, config, result };
}

test('Seed: läuft auf leerer Datenbank durch und erzeugt die Mindestmengen', () => {
  const { result } = seeded();
  for (const [key, min] of Object.entries(MINIMUM)) {
    assert.ok(result[key] >= min, `${key}: ${result[key]} < ${min}`);
  }
  assert.ok(result.searchIndex > 80);
});

test('Seed: Ampeln sind gemischt (nicht nur grün) und Termine liegen relativ zu heute', () => {
  const { db } = seeded();
  const p = projects.listProjects(db)[0];
  const { ampeln } = cockpit.ampeln(db, p, todayIso());
  const values = new Set(Object.values(ampeln).map((a) => a.value));
  assert.ok(values.has('rot'));
  assert.ok(values.has('gelb'));
  const overdue = db
    .prepare(
      "SELECT COUNT(*) AS n FROM tasks WHERE due_date < ? AND status NOT IN ('erledigt','abgebrochen')",
    )
    .get(todayIso()).n;
  assert.ok(overdue >= 2, 'überfällige Aufgaben');
  const ms = db.prepare('SELECT status, COUNT(*) AS n FROM milestones GROUP BY status').all();
  assert.ok(ms.length >= 3, 'verschiedene Meilensteinstatus');
});

test('Seed: Schreibweisen hängen am Bezugstag (andere Tage → andere Termine)', () => {
  const a = createTestDb().db;
  const b = createTestDb().db;
  seedDemo(a, { today: '2026-01-10' });
  seedDemo(b, { today: '2026-03-10' });
  const end = (db) => db.prepare('SELECT end_date FROM projects').get().end_date;
  assert.notEqual(end(a), end(b));
  assert.equal(end(a), '2026-06-09');
});

test('Seed: Seiten, Cockpit, Lücken, Zeitleiste und Suche antworten ohne Fehler', async () => {
  const { db, config } = seeded();
  const app = createApp({ db, config, logger: silent });
  const agent = request.agent(app).set('Host', 'localhost:3000');
  const urls = new Set([
    '/',
    '/luecken',
    '/zeitleiste',
    '/suche?q=Firewall',
    '/suche?q=R-001',
    '/statusberichte',
    '/statusberichte/1',
    '/statusberichte/1/druck',
    '/review',
    '/einarbeitung',
    '/heads-up',
    '/ampel/gesamt',
    '/ampel/termine',
    '/ampel/zulieferer',
    '/lieferungen',
    '/maengel',
    '/fragen',
    '/besprechungen/1',
    '/abnahmen/1',
    '/kommunikation/berichte',
    '/kommunikation/stakeholder',
    '/stakeholder/matrix',
    '/meilensteine/historie',
    '/hilfe',
  ]);
  for (const g of buildNav('/')) for (const i of g.items) urls.add(i.href);
  for (const url of urls) {
    const res = await agent.get(url);
    assert.equal(res.status, 200, url);
  }
  const home = await agent.get('/');
  assert.match(home.text, /Einführung Auftragsverwaltung/);
});

test('Seed: Suche findet Seed-Inhalte und ID-Treffer; Index passt zur Datenmenge', () => {
  const { db } = seeded();
  const pid = projects.listProjects(db)[0].id;
  assert.ok(search.search(db, pid, 'Firewall').total >= 1);
  assert.equal(search.search(db, pid, 'R-001').exact.code, 'R-001');
  assert.ok(search.search(db, pid, 'Betriebsrat').groups.length >= 2);
  const other = projects.createProject(db, { name: 'Leer', client: '', manager: '' });
  assert.equal(search.search(db, other, 'Firewall').total, 0);
});

test('Seed: Protokollübernahme hat Aufgaben, Entscheidung und Risiko erzeugt (mit Verknüpfung)', () => {
  const { db } = seeded();
  const n = db
    .prepare(
      "SELECT COUNT(*) AS n FROM links WHERE from_type IN ('task','decision','raid_item') AND to_type = 'meeting'",
    )
    .get().n;
  assert.ok(n >= 4);
});

test('createDemoDatabase: Datei wird angelegt, ohne --force nicht überschrieben, mit force wiederholbar', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-seed-'));
  try {
    const config = { ...load(), dbPath: path.join(dir, 'app.db') };
    const demo = path.join(dir, 'demo.db');
    const first = createDemoDatabase({ dbPath: demo, config });
    assert.ok(fs.existsSync(demo));
    assert.ok(first.tasks >= 10);
    assert.throws(() => createDemoDatabase({ dbPath: demo, config }), /--force/);
    const again = createDemoDatabase({ dbPath: demo, config, force: true });
    assert.equal(again.tasks, first.tasks);
    // genau ein Projekt in der Datei (Neuaufbau, nicht angehängt)
    const db = openDb(demo);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM projects').get().n, 1);
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('createDemoDatabase: die produktive Datenbank wird nie angefasst', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-seed-'));
  try {
    const appDb = path.join(dir, 'app.db');
    const prod = openDb(appDb);
    migrate(prod, load().migrationsDir);
    projects.createProject(prod, { name: 'Echtes Projekt', client: '', manager: '' });
    prod.close();
    const before = fs.readFileSync(appDb);
    const config = { ...load(), dbPath: appDb };

    assert.throws(
      () => createDemoDatabase({ dbPath: appDb, config, force: true }),
      /produktive Datenbank/,
    );
    createDemoDatabase({ dbPath: path.join(dir, 'demo.db'), config, force: true });
    assert.ok(before.equals(fs.readFileSync(appDb)), 'app.db unverändert');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('createDemoDatabase: bei Fehler bleibt keine halbfertige Datei zurück', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-seed-'));
  try {
    const demo = path.join(dir, 'demo.db');
    const config = { ...load(), migrationsDir: path.join(dir, 'gibt-es-nicht') };
    assert.throws(() => createDemoDatabase({ dbPath: demo, config }));
    assert.ok(!fs.existsSync(demo));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
