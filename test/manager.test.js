const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { load } = require('../src/config');
const { createManager } = require('../src/db/manager');
const { openDb } = require('../src/db');
const { getMeta } = require('../src/db/meta');
const { latestVersion } = require('../src/db/migrate');
const projects = require('../src/services/projects');

const config = load();
const make = (dataDir, extra = {}) =>
  createManager({
    dataDir,
    appMigrationsDir: config.appMigrationsDir,
    projectMigrationsDir: config.projectMigrationsDir,
    ...extra,
  });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pl-manager-'));

// Projekt anlegen wie die Route: provision, Projektdaten, register
function addProject(m, name) {
  const { uid, db } = m.provision();
  projects.createProject(db, { name, client: 'Kunde', manager: 'PL' });
  m.register(uid);
  return { uid, db };
}

test('Manager: anlegen, registrieren, auflisten, Handle wird wiederverwendet', () => {
  const m = make(':memory:');
  const a = addProject(m, 'Beta');
  addProject(m, 'alpha');
  assert.deepEqual(
    m.list().map((r) => r.name),
    ['alpha', 'Beta'],
  );
  assert.equal(m.get(a.uid), a.db);
  assert.equal(m.get(a.uid), m.get(a.uid));
  assert.equal(getMeta(a.db, 'uid'), a.uid);
  assert.equal(m.list()[1].client, 'Kunde');
  m.close();
});

test('Manager: ungültige und unbekannte UIDs liefern null', () => {
  const m = make(':memory:');
  for (const bad of ['', '../x', 'ABCDEF0123456789', 'abc', null, undefined, 123, 'a'.repeat(17)]) {
    assert.equal(m.get(bad), null);
  }
  assert.equal(m.get('0123456789abcdef'), null);
  m.close();
});

test('Manager: refresh spiegelt Umbenennen und Archivieren in die Registry', () => {
  const m = make(':memory:');
  const { uid, db } = addProject(m, 'Alt');
  projects.updateProject(db, 1, { ...projects.getProject(db, 1), name: 'Neu', client: 'K2' });
  m.refresh(uid);
  assert.equal(m.list()[0].name, 'Neu');
  projects.setArchived(db, 1, true);
  m.refresh(uid);
  assert.equal(m.list().length, 0);
  assert.equal(m.list({ archived: true })[0].uid, uid);
  m.close();
});

test('Manager: Projekt hat in seiner Datenbank immer die id 1', () => {
  const m = make(':memory:');
  const a = addProject(m, 'A');
  const b = addProject(m, 'B');
  assert.equal(projects.getProject(a.db, 1).name, 'A');
  assert.equal(projects.getProject(b.db, 1).name, 'B');
  m.close();
});

test('Manager: discard entfernt Datenbank und Registry-Eintrag', () => {
  const dir = tmp();
  const m = make(dir);
  const { uid } = addProject(m, 'Weg');
  assert.ok(fs.existsSync(m.projectDir(uid)));
  m.discard(uid);
  assert.equal(fs.existsSync(m.projectDir(uid)), false);
  assert.equal(m.list().length, 0);
  assert.equal(m.get(uid), null);
  m.close();
});

test('Manager (Dateien): Scan baut die Registry nach Verlust von app.db neu auf', () => {
  const dir = tmp();
  const m = make(dir);
  const a = addProject(m, 'Eins');
  const b = addProject(m, 'Zwei');
  m.close();
  for (const s of ['', '-wal', '-shm']) fs.rmSync(path.join(dir, `app.db${s}`), { force: true });

  const again = make(dir);
  assert.equal(again.list().length, 0);
  const res = again.scan();
  assert.equal(res.added, 2);
  assert.deepEqual(
    again
      .list()
      .map((r) => r.uid)
      .sort(),
    [a.uid, b.uid].sort(),
  );
  assert.equal(projects.getProject(again.get(a.uid), 1).name, 'Eins');
  again.close();
});

test('Manager (Dateien): Scan entfernt Einträge ohne Ordner und überspringt leere Ordner', () => {
  const dir = tmp();
  const m = make(dir);
  const a = addProject(m, 'Bleibt');
  const b = addProject(m, 'Verschwindet');
  m.close();
  fs.rmSync(path.join(dir, 'projects', b.uid), { recursive: true, force: true });
  // Ordner ohne Projektzeile (z. B. Absturz zwischen provision und register)
  const orphan = make(dir).provision();
  const warnings = [];
  const m2 = make(dir, { logger: { info() {}, error() {}, warn: (x) => warnings.push(x) } });
  const res = m2.scan();
  assert.equal(res.removed, 1);
  assert.equal(res.skipped, 1);
  assert.deepEqual(
    m2.list().map((r) => r.uid),
    [a.uid],
  );
  assert.ok(warnings.some((w) => w.includes(orphan.uid)));
  m2.close();
});

test('Manager (Dateien): Datenbank aus neuerer Programmversion wird nicht angefasst', () => {
  const dir = tmp();
  const m = make(dir);
  const { uid } = addProject(m, 'Neuer');
  m.close();
  const file = path.join(dir, 'projects', uid, 'project.db');
  const raw = openDb(file);
  raw
    .prepare("INSERT INTO schema_migrations (version, name) VALUES (?, 'zukunft.sql')")
    .run(latestVersion(config.projectMigrationsDir) + 1);
  raw.pragma('wal_checkpoint(TRUNCATE)');
  raw.close();
  const before = fs.readFileSync(file);

  const m2 = make(dir);
  m2.scan();
  assert.match(m2.list()[0].error, /neueren Programmversion/);
  assert.equal(m2.get(uid), null);
  m2.close();
  assert.ok(before.equals(fs.readFileSync(file)), 'Datei bleibt unverändert');
});

test('Manager (Dateien): defekte Datei blockiert die anderen Projekte nicht', () => {
  const dir = tmp();
  const m = make(dir);
  const ok = addProject(m, 'Gut');
  const bad = addProject(m, 'Kaputt');
  m.close();
  fs.writeFileSync(path.join(dir, 'projects', bad.uid, 'project.db'), 'kein sqlite');
  for (const s of ['-wal', '-shm'])
    fs.rmSync(path.join(dir, 'projects', bad.uid, `project.db${s}`), { force: true });

  const m2 = make(dir);
  assert.doesNotThrow(() => m2.scan());
  assert.ok(m2.get(ok.uid));
  assert.equal(m2.get(bad.uid), null);
  m2.close();
});

test('Manager (Dateien): alte Schemastufe wird beim ersten Öffnen migriert', () => {
  const dir = tmp();
  const uid = '0123456789abcdef';
  fs.mkdirSync(path.join(dir, 'projects', uid), { recursive: true });
  // Nur die ersten fünf Migrationen anwenden
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-old-'));
  for (const f of fs.readdirSync(config.projectMigrationsDir).slice(0, 5)) {
    fs.copyFileSync(path.join(config.projectMigrationsDir, f), path.join(old, f));
  }
  const raw = openDb(path.join(dir, 'projects', uid, 'project.db'));
  require('../src/db/migrate').migrate(raw, old);
  raw.prepare("INSERT INTO projects (name) VALUES ('Altbestand')").run();
  raw.pragma('wal_checkpoint(TRUNCATE)');
  raw.close();

  const m = make(dir);
  m.scan();
  assert.equal(m.list()[0].name, 'Altbestand');
  const db = m.get(uid);
  assert.ok(db);
  assert.equal(
    db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v,
    latestVersion(config.projectMigrationsDir),
  );
  m.close();
});

test('Manager (Dateien): nach close() bleibt keine WAL-Datei zurück', () => {
  const dir = tmp();
  const m = make(dir);
  const { uid } = addProject(m, 'WAL');
  m.close();
  const base = path.join(dir, 'projects', uid, 'project.db');
  assert.equal(fs.existsSync(`${base}-wal`), false);
  assert.ok(fs.existsSync(base));
});

test('Manager (Dateien): findByMeta findet das markierte Projekt', () => {
  const dir = tmp();
  const m = make(dir);
  addProject(m, 'Normal');
  const demo = addProject(m, 'Demo');
  require('../src/db/meta').setMeta(demo.db, 'demo', '1');
  assert.equal(m.findByMeta('demo', '1'), demo.uid);
  assert.equal(m.findByMeta('demo', '0'), null);
  m.close();
});

test('Manager (Dateien): kopierter Datenordner funktioniert auf einem anderen Pfad', () => {
  const src = tmp();
  const m = make(src);
  const a = addProject(m, 'Portabel');
  m.close();

  const dst = path.join(tmp(), 'data');
  fs.cpSync(src, dst, { recursive: true });
  fs.rmSync(path.join(dst, 'app.db'), { force: true });
  for (const s of ['-wal', '-shm']) fs.rmSync(path.join(dst, `app.db${s}`), { force: true });

  const m2 = make(dst);
  m2.scan();
  assert.equal(m2.list()[0].name, 'Portabel');
  assert.equal(projects.getProject(m2.get(a.uid), 1).name, 'Portabel');
  m2.close();
});

test('Manager (Dateien): alte Einzel-Datenbank als app.db wird mit klarer Meldung abgelehnt', () => {
  const dir = tmp();
  const old = openDb(path.join(dir, 'app.db'));
  require('../src/db/migrate').migrate(old, config.projectMigrationsDir);
  old.close();
  assert.throws(
    () => make(dir),
    (err) => err.code === 'REGISTRY_INCOMPATIBLE' && /umbenennen oder löschen/.test(err.message),
  );
});
