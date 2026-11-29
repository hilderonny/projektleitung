// Änderungsverlauf je Seite aus dem Prüfprotokoll (services/auditview.js, /verlauf/:type/:id)
const test = require('node:test');
const assert = require('node:assert/strict');
const audit = require('../src/db/audit');
const auditview = require('../src/services/auditview');
const { REGISTRY } = require('../src/services/references');
const { createDemoProject } = require('../scripts/seed-demo');
const { createClient, createTestDb } = require('./helpers');

const htmx = (c, url) => c.agent.get(url).set('HX-Request', 'true');

test('Jede Tabelle und jede angezeigte Spalte hat einen deutschen Namen', () => {
  const { db } = createTestDb();
  const missing = [];
  for (const table of audit.auditedTables(db)) {
    if (!auditview.TABLE_LABELS[table]) missing.push(`Tabelle ${table}`);
    for (const { name } of db.prepare(`PRAGMA table_info(${table})`).all()) {
      if (auditview.HIDDEN.has(name)) continue;
      if (auditview.fieldLabel(table, name) === name) missing.push(`${table}.${name}`);
    }
  }
  assert.deepEqual(missing, [], 'Namen ergänzen in src/services/auditview.js (FIELDS/BY_TABLE)');
});

test('Alle Detailseiten binden den aufklappbaren Verlauf ein; er lädt per htmx', async () => {
  const c = await createClient();
  const { uid } = createDemoProject(c.manager);
  await c.post(`/projekte/${uid}/wechseln`);
  const db = c.manager.get(uid);
  const types = { ...REGISTRY, project: { table: 'projects', url: () => '/projekt' } };
  for (const [type, r] of Object.entries(types)) {
    const row = db.prepare(`SELECT id FROM ${r.table} ORDER BY id LIMIT 1`).get();
    assert.ok(row, `Demo hat keinen Eintrag für ${type}`);
    const page = await c.get(r.url(row.id));
    assert.equal(page.status, 200, r.url(row.id));
    assert.ok(
      page.text.includes(`hx-get="/verlauf/${type}/${row.id}"`),
      `${r.url(row.id)}: Verlauf fehlt`,
    );
    const frag = await htmx(c, `/verlauf/${type}/${row.id}`);
    assert.equal(frag.status, 200);
    assert.doesNotMatch(frag.text, /<html/, 'htmx bekommt nur den Inhalt');
    assert.match(frag.text, /Demo-Daten/, `${type}: Eintrag der Demo-Daten fehlt`);
  }
  // Teile erscheinen beim Objekt: Checklistenpunkte beim Arbeitspaket
  const wp = db.prepare('SELECT wp_id AS id FROM wp_checklist ORDER BY wp_id LIMIT 1').get();
  assert.ok(wp, 'Demo hat keine Checklistenpunkte');
  assert.match(
    (await htmx(c, `/verlauf/work_package/${wp.id}`)).text,
    /Checklistenpunkt „[^“]+“ hinzugefügt/,
  );
});

test('Darstellung: Bearbeiter, alt → neu, Verweise und Datum lesbar, Text escaped', async () => {
  const c = await createClient();
  await c.post('/einstellungen', { user_name: 'Erika Muster' });
  await c.post('/projekte', { name: 'Portal' });
  await c.post('/stakeholder/neu', { name: 'Max Beispiel' });
  const sid = c.db.prepare('SELECT id FROM stakeholders').get().id;
  await c.post('/aufgaben/neu', { title: 'Firewall <b>freischalten</b>' });
  const id = c.db.prepare('SELECT id FROM tasks').get().id;
  await c.post(`/aufgaben/${id}/bearbeiten`, {
    title: 'Firewall prüfen',
    responsible_id: String(sid),
    due_date: '2026-12-24',
  });
  const html = (await htmx(c, `/verlauf/task/${id}`)).text;
  assert.match(html, /Erika Muster/);
  assert.match(html, /<dt>Aufgabe<\/dt>/);
  assert.match(html, /<del class="history-old">Firewall &lt;b&gt;freischalten&lt;\/b&gt;<\/del>/);
  assert.match(html, /<dt>Verantwortlich<\/dt>\s*<dd>[^]*?S-01 Max Beispiel/);
  assert.match(html, /24\.12\.2026/);
  assert.doesNotMatch(html, /<b>freischalten/);
  // Neueste Aktion zuerst
  assert.ok(html.indexOf('Geändert') < html.indexOf('Angelegt'));
  // Keine Dopplung mit dem Altbestand (change_log wird weiter geschrieben)
  assert.doesNotMatch(html, /vor Einführung des Prüfprotokolls/);
});

test('Altbestand aus change_log erscheint mit „Unbekannt“, nur vor Einführung des Protokolls', () => {
  const { db } = createTestDb();
  db.prepare("INSERT INTO projects (name) VALUES ('P')").run();
  db.prepare(
    `INSERT INTO change_log (project_id, entity_type, entity_id, field, old_value, new_value, changed_at)
     VALUES (1, 'project', 1, 'Projektname', 'Alt', 'P', '2000-01-01 10:00:00'),
            (1, 'project', 1, 'Projektname', 'P', 'X', '2999-01-01 10:00:00')`,
  ).run();
  const { groups } = auditview.entityHistory(db, 'project', 1);
  const legacy = groups.filter((g) => g.legacy);
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].actor, 'Unbekannt');
  assert.deepEqual(
    [legacy[0].items[0].fields[0].label, legacy[0].items[0].fields[0].old.text],
    ['Projektname', 'Alt'],
  );
  // Das ältere Ereignis steht unten
  assert.equal(groups.at(-1), legacy[0]);
});

test('Verlaufsseite ohne JavaScript, unbekannte Typen und Objekte ergeben 404', async () => {
  const c = await createClient();
  await c.post('/projekte', { name: 'Portal' });
  await c.post('/aufgaben/neu', { title: 'Firewall' });
  const page = await c.get('/verlauf/task/1');
  assert.equal(page.status, 200);
  assert.match(page.text, /Änderungsverlauf: T-001 Firewall/);
  assert.match(page.text, /href="\/aufgaben\/1"/);
  assert.equal((await c.get('/verlauf/task/99')).status, 404);
  assert.equal((await c.get('/verlauf/unbekannt/1')).status, 404);
  assert.equal((await c.get('/verlauf/task/abc')).status, 404);
  assert.equal((await c.get('/verlauf/projects/1')).status, 404);
});
