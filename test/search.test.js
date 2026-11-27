const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestDb, createClient } = require('./helpers');
const search = require('../src/services/search');
const projects = require('../src/services/projects');
const tasks = require('../src/services/tasks');
const glossary = require('../src/services/glossary');
const { REGISTRY } = require('../src/services/references');
const { markHtml, stripMarkers, OPEN, CLOSE } = require('../src/lib/highlight');

const taskData = (over = {}) => ({
  title: 'Aufgabe',
  outcome: '',
  responsible_id: null,
  due_date: null,
  status: 'offen',
  notes: '',
  ...over,
});

function setup() {
  const { db } = createTestDb();
  const pid = projects.createProject(db, { name: 'Test', client: '', manager: '' });
  return { db, pid };
}

const names = (res) => res.groups.flatMap((g) => g.hits.map((h) => stripMarkers(h.title)));

test('Index: jede REGISTRY-Tabelle hat Trigger für Anlegen, Ändern und Löschen', () => {
  const { db } = createTestDb();
  const have = new Set(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'search_%'")
      .all()
      .map((r) => r.name),
  );
  for (const spec of Object.values(REGISTRY)) {
    for (const suffix of ['ai', 'au', 'ad']) {
      assert.ok(have.has(`search_${spec.table}_${suffix}`), `${spec.table} ${suffix}`);
    }
  }
});

test('buildMatch: gefährliche Eingaben werden zu sicheren Ausdrücken', () => {
  const { db } = createTestDb();
  assert.equal(search.buildMatch(''), null);
  assert.equal(search.buildMatch('   '), null);
  assert.equal(search.buildMatch('"*()'), null);
  assert.equal(search.buildMatch('AND'), '"and"*');
  for (const q of [
    'AND',
    'NEAR',
    '*',
    '"',
    '(',
    'a OR',
    'x NEAR/2 y',
    "'; DROP TABLE tasks;--",
    'title:foo',
    '^a',
    '-a',
    '"unfertig',
  ]) {
    const m = search.buildMatch(q);
    if (m) db.prepare('SELECT * FROM search_index WHERE search_index MATCH ?').all(m);
  }
  assert.equal(search.buildMatch('Prüfung'), '"prüfung"*');
  assert.equal(search.buildMatch('Pruefung'), '("pruefung"* OR "prufung"*)');
});

test('Suche findet Treffer in Aufgaben, Glossar und RAID und gruppiert nach Typ', () => {
  const { db, pid } = setup();
  tasks.create(
    db,
    pid,
    taskData({ title: 'Schnittstelle abstimmen', notes: 'Mit dem Lieferanten' }),
  );
  glossary.create(db, pid, { term: 'Schnittstelle', definition: 'Übergabepunkt', remark: '' });
  const res = search.search(db, pid, 'schnittst');
  assert.deepEqual(
    res.groups.map((g) => g.type),
    ['task', 'glossary_term'],
  );
  assert.equal(res.total, 2);
  assert.ok(res.groups[0].hits[0].code.startsWith('T-') || res.groups[0].hits[0].code);
  assert.match(res.groups[0].hits[0].title, new RegExp(OPEN));
});

test('Suche: Umlaute, Groß-/Kleinschreibung und ae-Schreibweise', () => {
  const { db, pid } = setup();
  tasks.create(db, pid, taskData({ title: 'Abnahmeprüfung vorbereiten' }));
  for (const q of [
    'abnahmeprüfung',
    'ABNAHMEPRÜFUNG',
    'abnahmepruefung',
    'abnahmeprufung',
    'abnah',
  ]) {
    assert.equal(search.search(db, pid, q).total, 1, q);
  }
  assert.equal(search.search(db, pid, 'prüfungen').total, 0);
});

test('Suche: ID-Treffer steht zuerst und ist nicht doppelt', () => {
  const { db, pid } = setup();
  const tid = tasks.create(db, pid, taskData({ title: 'Erste' }));
  const first = tasks.get(db, pid, tid);
  tasks.create(db, pid, taskData({ title: 'Verweis auf die Erste', notes: `siehe ${first.code}` }));
  const code = db.prepare('SELECT code FROM tasks WHERE project_id = ? ORDER BY id').get(pid).code;
  const res = search.search(db, pid, code.toLowerCase());
  assert.equal(res.exact.code, code);
  assert.equal(res.exact.title, 'Erste');
  const all = res.groups.flatMap((g) => g.hits);
  assert.ok(!all.some((h) => h.code === code));
});

test('Suche: gefährliche Eingaben liefern keinen Fehler', () => {
  const { db, pid } = setup();
  tasks.create(db, pid, taskData({ title: 'Test and near' }));
  for (const q of [
    'AND',
    'NEAR',
    '*',
    '"',
    '(',
    ')',
    'a AND',
    'OR OR',
    '"unbalanced',
    '\\',
    "o'brien",
    '',
    '   ',
    '%',
    '_',
    'x'.repeat(5000),
  ]) {
    assert.doesNotThrow(() => search.search(db, pid, q), q);
  }
  assert.equal(search.search(db, pid, 'and').total, 1);
  assert.equal(search.search(db, pid, '').empty, true);
});

test('Suche: Archiv ausgeschlossen, mit Schalter enthalten; Index folgt Ändern und Archivieren', () => {
  const { db, pid } = setup();
  const tid = tasks.create(db, pid, taskData({ title: 'Zeitplan prüfen' }));
  assert.equal(search.search(db, pid, 'zeitplan').total, 1);

  tasks.update(db, pid, tid, { title: 'Budget prüfen' });
  assert.equal(search.search(db, pid, 'zeitplan').total, 0);
  assert.equal(search.search(db, pid, 'budget').total, 1);

  tasks.setArchived(db, pid, tid, true);
  assert.equal(search.search(db, pid, 'budget').total, 0);
  const withArchive = search.search(db, pid, 'budget', { archived: true });
  assert.equal(withArchive.total, 1);
  assert.equal(withArchive.groups[0].hits[0].archived, true);

  tasks.setArchived(db, pid, tid, false);
  assert.equal(search.search(db, pid, 'budget').total, 1);

  db.prepare('DELETE FROM tasks WHERE id = ?').run(tid);
  assert.equal(search.search(db, pid, 'budget', { archived: true }).total, 0);
});

test('Suche: Projekte sind getrennt', () => {
  const { db, pid } = setup();
  const other = projects.createProject(db, { name: 'Zweit', client: '', manager: '' });
  tasks.create(db, pid, taskData({ title: 'Geheimnis Alpha' }));
  tasks.create(db, other, taskData({ title: 'Geheimnis Beta' }));
  assert.deepEqual(names(search.search(db, pid, 'geheimnis')), ['Geheimnis Alpha']);
  assert.deepEqual(names(search.search(db, other, 'geheimnis')), ['Geheimnis Beta']);
});

test('Markierung: Eingaben werden escaped, nur Platzhalter werden zu <mark>', () => {
  assert.equal(markHtml(`<b>${OPEN}x${CLOSE}</b>`), '&lt;b&gt;<mark>x</mark>&lt;/b&gt;');
  assert.equal(markHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
});

test('Route /suche: Treffer, markiert und ohne unsicheres HTML; leere und seltsame Eingaben', async () => {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  await c.post('/aufgaben/neu', { title: '<img src=x onerror=alert(1)> Rollout planen' });
  await c.post('/raid/neu', { type: 'risk', title: 'Rollout verzögert sich' });

  const res = await c.get('/suche?q=rollout');
  assert.equal(res.status, 200);
  assert.match(res.text, /<mark>Rollout<\/mark>/);
  assert.ok(!res.text.includes('<img src=x'));
  assert.match(res.text, /Aufgabe/);
  assert.match(res.text, /RAID-Eintrag/);

  assert.equal((await c.get('/suche')).status, 200);
  assert.match((await c.get('/suche')).text, /Wonach suchen Sie/);
  for (const q of ['*', '"', 'AND', '(', encodeURIComponent('<script>')]) {
    const r = await c.get(`/suche?q=${q}`);
    assert.equal(r.status, 200, q);
  }
  assert.match((await c.get('/suche?q=zzzzqq')).text, /Nichts gefunden/);
  assert.match((await c.get('/suche?q=rollout&typ=task')).text, /Aufgabe/);
  assert.ok(!(await c.get('/suche?q=rollout&typ=task')).text.includes('Rollout verzögert'));
});

test('Layout enthält das Suchfeld (Tastaturkürzel: id global-search)', async () => {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  const res = await c.get('/');
  assert.match(res.text, /id="global-search"/);
  assert.match(res.text, /role="search"/);
});
