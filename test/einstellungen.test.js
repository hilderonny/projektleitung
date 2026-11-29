const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { load } = require('../src/config');
const { createManager } = require('../src/db/manager');
const appsettings = require('../src/services/appsettings');
const { createClient, createTestManager } = require('./helpers');

test('Instanz: Kennung wird einmal vergeben, Name ist zunächst leer', () => {
  const m = createTestManager();
  const u = appsettings.currentUser(m.registry);
  assert.match(u.instanceId, /^[0-9a-f]{16}$/);
  assert.equal(u.name, '');
  appsettings.setUserName(m.registry, '  Erika Muster ');
  assert.deepEqual(appsettings.currentUser(m.registry), {
    name: 'Erika Muster',
    instanceId: u.instanceId,
  });
  assert.throws(() => appsettings.setUserName(m.registry, '   '));
});

test('Instanz: Name und Kennung bleiben über einen Neustart erhalten', () => {
  const config = load();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-settings-'));
  const make = () =>
    createManager({
      dataDir: dir,
      appMigrationsDir: config.appMigrationsDir,
      projectMigrationsDir: config.projectMigrationsDir,
    });
  try {
    const a = make();
    appsettings.setUserName(a.registry, 'Erika Muster');
    const before = appsettings.currentUser(a.registry);
    a.close();
    const b = make();
    assert.deepEqual(appsettings.currentUser(b.registry), before);
    b.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Einstellungen: ohne Projekt erreichbar, Hinweis bis der Name gesetzt ist', async () => {
  const c = await createClient();
  let res = await c.get('/einstellungen');
  assert.equal(res.status, 200);
  assert.match(res.text, /Bearbeitername festlegen/);

  res = await c.post('/einstellungen', { user_name: '' });
  assert.equal(res.status, 422);
  assert.match(res.text, /Ihr Name ist ein Pflichtfeld/);

  res = await c.post('/einstellungen', { user_name: 'Erika <Muster>' });
  assert.equal(res.status, 302);
  res = await c.get('/einstellungen');
  assert.match(res.text, /Bearbeiter: Erika &lt;Muster&gt;/);
  assert.doesNotMatch(res.text, /Bearbeitername festlegen/);
  assert.equal(appsettings.currentUser(c.manager.registry).name, 'Erika <Muster>');
});

test('Einstellungen: Speichern ohne CSRF-Token wird abgelehnt', async () => {
  const c = await createClient();
  const res = await c.agent.post('/einstellungen').type('form').send({ user_name: 'X' });
  assert.equal(res.status, 403);
  assert.equal(appsettings.currentUser(c.manager.registry).name, '');
});
