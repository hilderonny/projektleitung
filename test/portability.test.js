// Portabilität: der Ordner data/ lässt sich auf einen anderen Rechner (anderen Pfad) kopieren.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { load } = require('../src/config');
const { createManager } = require('../src/db/manager');
const { createApp } = require('../src/app');
const { seedDemo } = require('../scripts/seed-demo');
const projects = require('../src/services/projects');

const silent = { info() {}, warn() {}, error() {} };
const tmp = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

test('Kopierter data-Ordner läuft auf einem anderen Pfad mit allen Projekten', async () => {
  const a = tmp('pl-port-a-');
  const b = path.join(tmp('pl-port-b-'), 'data');
  let m2 = null;
  try {
    const m1 = createManager({ ...load(), dataDir: a, logger: silent });
    const demo = m1.provision();
    seedDemo(demo.db);
    m1.register(demo.uid);
    const own = m1.provision();
    projects.createProject(own.db, { name: 'Eigenes Projekt', client: '', manager: '' });
    m1.register(own.uid);
    m1.close(); // Checkpoint: keine -wal-Dateien, der Ordner ist kopierbar
    const leftovers = fs
      .readdirSync(a, { recursive: true })
      .filter((f) => /-(wal|shm)$/.test(String(f)));
    assert.deepEqual(leftovers, []);

    fs.cpSync(a, b, { recursive: true });
    // Die Registry ist nur ein Cache: ohne sie baut der Start sie aus den Projekten neu auf
    for (const s of ['', '-wal', '-shm']) fs.rmSync(path.join(b, `app.db${s}`), { force: true });

    const config = { ...load(), dataDir: b };
    m2 = createManager({ ...config, logger: silent });
    assert.equal(m2.scan().added, 2);
    const app = createApp({ manager: m2, config, logger: silent });
    const agent = request.agent(app).set('Host', 'localhost:3000');
    const list = await agent.get('/projekte');
    assert.equal(list.status, 200);
    assert.match(list.text, /Eigenes Projekt/);
    assert.match(list.text, /Auftragsverwaltung/);

    for (const url of ['/', '/zeitleiste', '/suche?q=Firewall', '/aufgaben', '/luecken']) {
      assert.equal((await agent.get(url)).status, 200, url);
    }
    assert.match((await agent.get('/suche?q=Firewall')).text, /Firewall/);
  } finally {
    m2?.close();
    fs.rmSync(a, { recursive: true, force: true });
    fs.rmSync(path.dirname(b), { recursive: true, force: true });
  }
});
