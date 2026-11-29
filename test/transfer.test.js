// Export/Import einzelner Projekte (*.plprojekt) zwischen zwei Datenordnern („Rechnern“)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { DatabaseSync } = require('node:sqlite');
const { load } = require('../src/config');
const { openDb } = require('../src/db');
const { migrate } = require('../src/db/migrate');
const { getMeta } = require('../src/db/meta');
const { createManager } = require('../src/db/manager');
const { createApp } = require('../src/app');
const { parseForm } = require('../src/lib/validate');
const tasks = require('../src/services/tasks');
const transfer = require('../src/services/transfer');

const silent = { info() {}, warn() {}, error() {} };
const dirs = [];
const managers = [];
const tmp = (prefix) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  dirs.push(d);
  return d;
};

test.after(() => {
  for (const m of managers) m.close();
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

// Ein „Rechner“: eigener Datenordner, eigene App, Agent mit CSRF-Token
async function machine() {
  const root = tmp('pl-transfer-');
  const config = { ...load(), dataDir: path.join(root, 'data'), backupDir: path.join(root, 'bak') };
  const manager = createManager({ ...config, logger: silent });
  managers.push(manager);
  manager.scan();
  const app = createApp({ manager, config, logger: silent });
  const agent = request.agent(app);
  agent.set('Host', 'localhost:3000');
  const res = await agent.get('/health');
  const cookie = res.headers['set-cookie'].find((c) => c.startsWith('csrf='));
  const token = cookie.split(';')[0].slice('csrf='.length);
  const post = (url, body = {}) =>
    agent
      .post(url)
      .type('form')
      .send({ _csrf: token, ...body });
  const upload = (buffer) =>
    agent
      .post('/projekte/import')
      .set('X-CSRF-Token', token)
      .set('Content-Type', 'application/octet-stream')
      .send(buffer);
  return { config, manager, agent, token, post, upload };
}

async function createProject(m, name) {
  await m.post('/projekte', { name, client: 'ACME', manager: 'PL' });
  const uid = m.manager.list().find((p) => p.name === name).uid;
  return { uid, db: m.manager.get(uid) };
}

function addTask(db, title) {
  const r = parseForm(tasks.taskSchema, { title });
  assert.ok(r.data, JSON.stringify(r.errors));
  return tasks.create(db, 1, r.data);
}

const taskTitles = (db) =>
  db
    .prepare('SELECT title FROM tasks ORDER BY id')
    .all()
    .map((r) => r.title);

async function download(m, uid) {
  const res = await m.agent
    .get(`/projekte/${uid}/export`)
    .buffer(true)
    .parse((r, cb) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
  assert.equal(res.status, 200);
  return res;
}

const stagedFiles = (m) => {
  try {
    return fs.readdirSync(path.join(m.config.dataDir, 'import'));
  } catch {
    return [];
  }
};

test('Export liefert eine Projektdatei mit UID und Exportzeitpunkt', async () => {
  const a = await machine();
  const { uid, db } = await createProject(a, 'Auftragsverwaltung Süd');
  addTask(db, 'Server bestellen');
  const res = await download(a, uid);
  assert.match(res.headers['content-disposition'], /attachment/);
  assert.match(res.headers['content-disposition'], /\.plprojekt/);
  assert.equal(res.body.subarray(0, 15).toString('latin1'), 'SQLite format 3');
  const file = path.join(tmp('pl-exp-'), 'x.plprojekt');
  fs.writeFileSync(file, res.body);
  const copy = new DatabaseSync(file, { readOnly: true });
  assert.equal(getMeta(copy, 'uid'), uid);
  assert.ok(getMeta(copy, 'exported_at'));
  copy.close();
  // Die Quelle bleibt unverändert (kein exported_at im Original)
  assert.equal(getMeta(db, 'exported_at'), null);
  assert.equal(
    transfer.exportFileName('Ä/B: C*', new Date(2026, 10, 29)),
    'Ä-B-C-2026-11-29.plprojekt',
  );
  assert.equal((await a.agent.get('/projekte/0123456789abcdef/export')).status, 404);
  assert.equal((await a.agent.get('/projekte/..%2F..%2Fapp/export')).status, 404);
});

test('Import auf einem anderen Rechner: Vorschau, Bestätigung, gleiche UID, alle Daten', async () => {
  const a = await machine();
  const { uid, db } = await createProject(a, 'Portal');
  addTask(db, 'Firewall freischalten');
  const file = (await download(a, uid)).body;

  const b = await machine();
  const up = await b.upload(file);
  assert.equal(up.status, 200, JSON.stringify(up.body));
  assert.match(up.body.location, /^\/projekte\/import\/[0-9a-f]{16}$/);
  // Bis zur Bestätigung ist nichts angelegt
  assert.equal(b.manager.list().length, 0);

  const page = await b.agent.get(up.body.location);
  assert.equal(page.status, 200);
  assert.match(page.text, /Portal/);
  assert.doesNotMatch(page.text, /gibt es auf diesem Rechner bereits/);

  const done = await b.post(`${up.body.location}/neu`);
  assert.equal(done.status, 302);
  assert.equal(done.headers.location, '/');
  const row = b.manager.list().find((p) => p.name === 'Portal');
  assert.equal(row.uid, uid);
  assert.deepEqual(taskTitles(b.manager.get(uid)), ['Firewall freischalten']);
  assert.equal(getMeta(b.manager.get(uid), 'exported_at'), null);
  assert.deepEqual(stagedFiles(b), []);
  // Der Ordner bleibt nach Neustart (Scan) gültig
  assert.equal((await b.agent.get('/aufgaben')).status, 200);
  assert.match((await b.agent.get('/aufgaben')).text, /Firewall freischalten/);
});

test('Import im Prüfprotokoll: Verlauf des anderen Rechners bleibt, Import ist ein eigener Eintrag', async () => {
  const a = await machine();
  await a.post('/einstellungen', { user_name: 'Anna Alt' });
  const { uid } = await createProject(a, 'Portal');
  await a.post('/aufgaben/neu', { title: 'Firewall freischalten' });
  const file = (await download(a, uid)).body;

  const b = await machine();
  await b.post('/einstellungen', { user_name: 'Bernd Neu' });
  const up = await b.upload(file);
  await b.post(`${up.body.location}/neu`);
  const db = b.manager.get(uid);
  const log = db.prepare('SELECT * FROM audit_log ORDER BY id').all();
  const task = log.find((e) => e.tbl === 'tasks' && e.op === 'insert');
  assert.equal(task.actor, 'Anna Alt');
  const event = log.at(-1);
  assert.equal(event.op, 'event');
  assert.equal(event.actor, 'Bernd Neu');
  assert.ok(event.origin.startsWith('POST /projekte/import/'), event.origin);
  const details = JSON.parse(event.changes);
  assert.equal(details.Import, 'neu');
  assert.equal(details['Exportiert von'], 'Anna Alt');
  assert.match(details['Exportiert auf Instanz'], /^[0-9a-f]{16}$/);
  assert.notEqual(details['Exportiert auf Instanz'], event.instance_id);
  assert.equal(getMeta(db, 'exported_by'), null);
  assert.equal(getMeta(db, 'exported_instance'), null);
  // Der Import zählt nicht als Änderung (Vergleich „vorhandener Stand ist neuer“)
  assert.ok(transfer.lastChange(db) < event.at.replace('T', ' '));
});

test('Vorhandene UID: Warnung, Abbrechen ändert nichts', async () => {
  const a = await machine();
  const { uid, db } = await createProject(a, 'Portal');
  const file = (await download(a, uid)).body;
  addTask(db, 'Nach dem Export');
  // Vorhandener Stand eindeutig jünger als die Datei
  db.prepare("UPDATE tasks SET updated_at = '2999-01-01 00:00:00'").run();

  const up = await a.upload(file);
  const page = await a.agent.get(up.body.location);
  assert.match(page.text, /gibt es auf diesem Rechner bereits/);
  assert.match(page.text, /vorhandene Stand ist neuer als die Datei/);
  assert.match(page.text, /Als Kopie importieren/);

  const done = await a.post(`${up.body.location}/abbrechen`);
  assert.equal(done.headers.location, '/projekte');
  assert.deepEqual(taskTitles(a.manager.get(uid)), ['Nach dem Export']);
  assert.deepEqual(stagedFiles(a), []);
  assert.equal((await a.agent.get(up.body.location)).status, 404);
  // Ohne Konflikt-Entscheidung kein „neu“
  const again = await a.upload(file);
  const neu = await a.post(`${again.body.location}/neu`);
  assert.equal(neu.headers.location, '/projekte');
  assert.equal(a.manager.list().length, 1);
});

test('Überschreiben sichert den vorhandenen Stand und ersetzt ihn vollständig', async () => {
  const a = await machine();
  const { uid, db } = await createProject(a, 'Portal');
  addTask(db, 'Im Export');
  const file = (await download(a, uid)).body;
  addTask(db, 'Nur lokal');

  const up = await a.upload(file);
  const done = await a.post(`${up.body.location}/ueberschreiben`);
  assert.equal(done.status, 302);
  assert.deepEqual(taskTitles(a.manager.get(uid)), ['Im Export']);
  assert.equal(a.manager.list().length, 1);
  // Sicherung enthält den überschriebenen Stand
  const bakDir = path.join(a.config.backupDir, uid);
  const [bak] = fs.readdirSync(bakDir);
  const old = new DatabaseSync(path.join(bakDir, bak), { readOnly: true });
  assert.deepEqual(
    old
      .prepare('SELECT title FROM tasks ORDER BY id')
      .all()
      .map((r) => r.title),
    ['Im Export', 'Nur lokal'],
  );
  old.close();
  const files = fs.readdirSync(path.dirname(a.manager.projectFile(uid)));
  assert.deepEqual(
    files.filter((f) => /\.(import|previous)$/.test(f)),
    [],
  );
});

test('Als Kopie importieren: neue UID, Name mit Zusatz, Original unverändert', async () => {
  const a = await machine();
  const { uid, db } = await createProject(a, 'Portal');
  addTask(db, 'Aufgabe');
  const file = (await download(a, uid)).body;
  const up = await a.upload(file);
  await a.post(`${up.body.location}/kopie`);
  const list = a.manager.list();
  assert.equal(list.length, 2);
  const copy = list.find((p) => p.uid !== uid);
  assert.equal(copy.name, 'Portal (Kopie)');
  assert.equal(getMeta(a.manager.get(copy.uid), 'uid'), copy.uid);
  assert.deepEqual(taskTitles(a.manager.get(copy.uid)), ['Aufgabe']);
  assert.equal(list.find((p) => p.uid === uid).name, 'Portal');
});

test('Ungültige Dateien werden abgewiesen und nicht zwischengelagert', async () => {
  const a = await machine();
  const { uid } = await createProject(a, 'Portal');
  const good = (await download(a, uid)).body;
  const variant = (fn) => {
    const file = path.join(tmp('pl-bad-'), 'x.plprojekt');
    fs.writeFileSync(file, good);
    const db = new DatabaseSync(file);
    // Fremdes Werkzeug: kennt die Protokollfunktionen der Anwendung nicht, daher Ersatz
    for (const f of ['audit_actor', 'audit_instance', 'audit_action', 'audit_origin'])
      db.function(f, () => 'fremd');
    fn(db);
    db.close();
    return fs.readFileSync(file);
  };

  const cases = [
    [Buffer.from('kein sqlite'), /keine Projektdatei/],
    [Buffer.alloc(0), /leer/],
    [variant((db) => db.exec('CREATE TABLE evil (x)')), /Aufbau der Datei passt nicht/],
    [
      variant((db) =>
        db.exec('CREATE TRIGGER t AFTER INSERT ON tasks BEGIN DELETE FROM projects; END'),
      ),
      /Aufbau der Datei passt nicht/,
    ],
    [
      variant((db) =>
        db.exec("INSERT INTO schema_migrations (version, name) VALUES (999, '999_x.sql')"),
      ),
      /neueren Programmversion/,
    ],
    [
      variant((db) => db.exec('PRAGMA foreign_keys = OFF; DELETE FROM projects')),
      /keine Projektdaten/,
    ],
  ];
  for (const [buffer, message] of cases) {
    const res = await a.upload(buffer);
    assert.equal(res.status, 422, String(message));
    assert.match(res.body.error, message);
  }
  assert.deepEqual(stagedFiles(a), []);
  // Ohne CSRF-Token kein Upload
  const noCsrf = await a.agent
    .post('/projekte/import')
    .set('Content-Type', 'application/octet-stream')
    .send(good);
  assert.equal(noCsrf.status, 403);
  // Formular statt Rohdaten
  assert.equal((await a.post('/projekte/import', { x: '1' })).status, 415);
  // Unbekanntes Token
  assert.equal((await a.agent.get('/projekte/import/0123456789abcdef')).status, 404);
  assert.equal((await a.post('/projekte/import/0123456789abcdef/unsinn')).status, 404);
});

test('Datei aus älterer Programmversion wird beim Import migriert', async () => {
  const config = load();
  const file = path.join(tmp('pl-old-'), 'alt.plprojekt');
  const old = openDb(file);
  migrate(old, config.projectMigrationsDir, { upTo: 8 }); // vor meta (009): keine UID
  old.prepare("INSERT INTO projects (name, client, manager) VALUES ('Altprojekt', '', '')").run();
  old.pragma('wal_checkpoint(TRUNCATE)');
  old.exec('VACUUM');
  old.close();

  const b = await machine();
  const up = await b.upload(fs.readFileSync(file));
  assert.equal(up.status, 200, JSON.stringify(up.body));
  assert.match((await b.agent.get(up.body.location)).text, /wird beim Import aktualisiert/);
  await b.post(`${up.body.location}/neu`);
  const row = b.manager.list().find((p) => p.name === 'Altprojekt');
  assert.ok(row && b.manager.isUid(row.uid));
  assert.equal(getMeta(b.manager.get(row.uid), 'uid'), row.uid);
});

test('Schlägt das Einsetzen fehl, bleibt das vorhandene Projekt erhalten', async () => {
  const a = await machine();
  const { uid, db } = await createProject(a, 'Portal');
  addTask(db, 'Bleibt');
  const broken = path.join(tmp('pl-broken-'), 'x.plprojekt');
  fs.writeFileSync(broken, 'keine Datenbank');
  assert.throws(() => a.manager.install(broken, { uid, replace: true }), /Import fehlgeschlagen/);
  assert.deepEqual(taskTitles(a.manager.get(uid)), ['Bleibt']);
  const fresh = a.manager.newUid();
  assert.throws(() => a.manager.install(broken, { uid: fresh }), /Import fehlgeschlagen/);
  assert.equal(a.manager.exists(fresh), false);
  assert.throws(() => a.manager.install(broken, { uid }), /bereits vorhanden/);
});
