// Desktop-Betrieb: Serverstart als Funktion (freier Port, sauberes Beenden) und Zugangssperre per Token
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { load } = require('../src/config');
const { start } = require('../src/start');
const { createApp } = require('../src/app');
const { createTestManager } = require('./helpers');

const silent = { info() {}, warn() {}, error() {} };

test('start: freier Port, Health-Check, close schreibt Checkpoint und ist mehrfach aufrufbar', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-desktop-'));
  try {
    const config = { ...load({ DATA_DIR: dir }), port: 0 };
    const srv = await start(config, { logger: silent });
    assert.ok(srv.port > 0);
    assert.match(srv.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    const res = await fetch(srv.url + '/health');
    assert.deepStrictEqual(await res.json(), { ok: true });
    await Promise.all([srv.close(), srv.close()]);
    assert.ok(fs.existsSync(path.join(dir, 'app.db')));
    assert.ok(!fs.existsSync(path.join(dir, 'app.db-wal')), 'WAL nach Checkpoint aufgeräumt');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('start: belegter Port liefert verständlichen Fehler', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-desktop-'));
  try {
    const first = await start({ ...load({ DATA_DIR: dir }), port: 0 }, { logger: silent });
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-desktop-'));
    try {
      await assert.rejects(
        start({ ...load({ DATA_DIR: dir2 }), port: first.port }, { logger: silent }),
        /Port \d+ ist belegt/,
      );
    } finally {
      fs.rmSync(dir2, { recursive: true, force: true });
    }
    await first.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Zugangssperre: ohne passendes Cookie 403, mit Cookie normal; ohne Token keine Sperre', async () => {
  const token = 'a'.repeat(64);
  const config = { ...load(), accessToken: token };
  const app = createApp({ manager: createTestManager(config), config, logger: silent });
  const get = (cookie) => {
    const r = request(app).get('/health').set('Host', '127.0.0.1:3000');
    return cookie ? r.set('Cookie', cookie) : r;
  };
  assert.strictEqual((await get()).status, 403);
  assert.strictEqual((await get('pl_access=' + 'b'.repeat(64))).status, 403);
  assert.strictEqual((await get('pl_access=kurz')).status, 403);
  assert.strictEqual((await get('pl_access=' + token)).status, 200);
  assert.strictEqual((await request(app).get('/css/app.css').set('Host', 'localhost')).status, 403);

  const open = load();
  const plain = createApp({ manager: createTestManager(open), config: open, logger: silent });
  assert.strictEqual((await request(plain).get('/health').set('Host', 'localhost')).status, 200);
});
