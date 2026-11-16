const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('../src/db');
const { migrate } = require('../src/db/migrate');
const { createTestDb } = require('./helpers');
const { nextId, format } = require('../src/services/ids');
const { logChanges, getHistory } = require('../src/services/history');
const fmt = require('../src/lib/format');
const projects = require('../src/services/projects');

test('Migrationen: laufen vorwärts und sind idempotent', () => {
  const { db, config } = createTestDb();
  assert.deepEqual(migrate(db, config.projectMigrationsDir), []);
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all()
    .map((r) => r.name);
  for (const t of ['projects', 'change_log', 'id_counters', 'links', 'schema_migrations']) {
    assert.ok(tables.includes(t), `Tabelle ${t} fehlt`);
  }
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
});

test('Migrationen: neue Datei wird genau einmal ausgeführt', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
  fs.writeFileSync(path.join(dir, '001_a.sql'), 'CREATE TABLE a (x INTEGER);');
  const db = openDb(':memory:');
  assert.deepEqual(migrate(db, dir), ['001_a.sql']);
  fs.writeFileSync(path.join(dir, '002_b.sql'), 'CREATE TABLE b (x INTEGER);');
  assert.deepEqual(migrate(db, dir), ['002_b.sql']);
  assert.deepEqual(migrate(db, dir), []);
});

test('FTS5 ist verfügbar', () => {
  const { db } = createTestDb();
  db.exec('CREATE VIRTUAL TABLE t USING fts5(a)');
  db.prepare('INSERT INTO t(a) VALUES (?)').run('Schnittstelle');
  assert.equal(db.prepare("SELECT count(*) c FROM t WHERE t MATCH 'Schnittstelle'").get().c, 1);
});

test('IDs: fortlaufend, formatiert, je Projekt getrennt und nie wiederverwendet', () => {
  const { db } = createTestDb();
  const p1 = projects.createProject(db, { name: 'A' });
  const p2 = projects.createProject(db, { name: 'B' });
  assert.equal(nextId(db, p1, 'R'), 'R-001');
  assert.equal(nextId(db, p1, 'R'), 'R-002');
  assert.equal(nextId(db, p2, 'R'), 'R-001');
  assert.equal(nextId(db, p1, 'M'), 'M-01');
  assert.equal(format('CR', 3), 'CR-003');
  assert.equal(format('IF', 4), 'IF-04');
});

test('Verlauf: nur geänderte Felder werden protokolliert', () => {
  const { db } = createTestDb();
  const id = projects.createProject(db, { name: 'A' });
  const n = logChanges(db, {
    projectId: id,
    type: 'x',
    entityId: 1,
    before: { a: 'alt', b: 'gleich', c: null },
    after: { a: 'neu', b: 'gleich', c: '' },
    labels: { a: 'Feld A' },
  });
  assert.equal(n, 1);
  const h = getHistory(db, 'x', 1);
  assert.equal(h[0].field, 'Feld A');
  assert.equal(h[0].old_value, 'alt');
  assert.equal(h[0].new_value, 'neu');
});

test('Format: Datum und Zahlen', () => {
  assert.equal(fmt.formatDate('2026-03-07'), '07.03.2026');
  assert.equal(fmt.formatDate(''), '');
  assert.equal(fmt.parseNumber('1.234,5'), 1234.5);
  assert.equal(fmt.parseNumber('250.000'), 250000);
  assert.equal(fmt.parseNumber('12,5'), 12.5);
  assert.equal(fmt.parseNumber(''), null);
  assert.ok(Number.isNaN(fmt.parseNumber('abc')));
  assert.equal(fmt.addDays('2026-01-30', 3), '2026-02-02');
  assert.equal(fmt.diffDays('2026-01-01', '2026-01-15'), 14);
});
