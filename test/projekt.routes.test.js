const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient, recommendedIn } = require('./helpers');
const { auditValues } = require('./helpers');

test('ohne Projekt wird zur Anlage weitergeleitet', async () => {
  const c = await createClient();
  const res = await c.get('/');
  assert.equal(res.status, 302);
  assert.equal(res.headers.location, '/projekte/neu');
  const page = await c.get('/projekte/neu');
  assert.equal(page.status, 200);
  assert.match(page.text, /Wie möchten Sie beginnen\?/);
  assert.match(page.text, /href="\/projekte\/neu\?start=neu"/);
  assert.match(page.text, /href="\/projekte\/neu\?start=import"/);
  assert.doesNotMatch(page.text, /action="\/projekte"/, 'erst wählen, dann Formular');
});

test('Einstieg ohne Projekt: Schritt „neu“ zeigt das Formular, Schritt „import“ den Upload', async () => {
  const c = await createClient();
  const neu = await c.get('/projekte/neu?start=neu');
  assert.match(neu.text, /<h1>Neues Projekt anlegen<\/h1>/);
  assert.match(neu.text, /action="\/projekte"/);
  assert.match(neu.text, /href="\/projekte\/neu">Zurück/);

  const imp = await c.get('/projekte/neu?start=import');
  assert.match(imp.text, /<h1>Bestehendes Projekt importieren<\/h1>/);
  assert.match(imp.text, /action="\/projekte\/import"[^>]*data-upload/);
  assert.match(imp.text, /type="file" name="file" accept="\.plprojekt"/);

  // Unbekannter Schritt: wieder die Auswahl
  const other = await c.get('/projekte/neu?start=<x>');
  assert.match(other.text, /Wie möchten Sie beginnen\?/);

  // Fehler im Formular bleibt im Schritt „neu“
  const bad = await c.post('/projekte', { name: '' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /<h1>Neues Projekt anlegen<\/h1>/);
});

test('mit Projekt: /projekte/neu zeigt direkt das Formular ohne Auswahl', async () => {
  const c = await createClient();
  await c.post('/projekte', { name: 'Erstes' });
  const page = await c.get('/projekte/neu');
  assert.match(page.text, /<h1>Neues Projekt<\/h1>/);
  assert.doesNotMatch(page.text, /Wie möchten Sie beginnen/);
});

test('CSRF: POST ohne Token wird abgelehnt', async () => {
  const c = await createClient();
  const res = await c.agent.post('/projekte').type('form').send({ name: 'X' });
  assert.equal(res.status, 403);
});

test('ungültiger Host wird abgelehnt', async () => {
  const c = await createClient();
  const res = await c.agent.get('/health').set('Host', 'evil.example');
  assert.equal(res.status, 400);
});

test('Projekt anlegen, bearbeiten, Kriterien, Version, archivieren', async () => {
  const c = await createClient();

  const bad = await c.post('/projekte', { name: '   ' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Projektname ist ein Pflichtfeld/);

  const created = await c.post('/projekte', { name: 'Rollout Alpha', client: 'Fr. Muster' });
  assert.equal(created.status, 302);
  const home = await c.get('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /Rollout Alpha/);
  assert.match(home.text, /Erste Schritte/);
  assert.ok(home.headers['content-security-policy'].includes("script-src 'self'"));

  // Validierung: Datum/Zahl, Eingaben bleiben erhalten
  const invalid = await c.post('/projekt/bearbeiten', {
    name: 'Rollout Alpha',
    start_date: '2026-05-01',
    end_date: '2026-04-01',
    budget_total: 'viel',
  });
  assert.equal(invalid.status, 422);
  assert.match(invalid.text, /Projektende darf nicht vor dem Start/);
  assert.match(invalid.text, /gültige Zahl/);
  assert.match(invalid.text, /value="viel"/);

  const ok = await c.post('/projekt/bearbeiten', {
    name: 'Rollout Alpha',
    start_date: '2026-01-01',
    end_date: '2026-12-31',
    budget_total: '250.000',
    main_goal: 'Neues System live',
    scope_in: 'Server\nClient',
  });
  assert.equal(ok.status, 302);
  const row = c.db.prepare('SELECT * FROM projects WHERE name = ?').get('Rollout Alpha');
  assert.equal(row.budget_total, 250000);
  assert.equal(row.start_date, '2026-01-01');

  const show = await c.get('/projekt');
  assert.match(show.text, /01\.01\.2026/);
  assert.match(show.text, /250\.000 €/);
  assert.match(show.text, /Budgetrahmen/);

  // Änderungsverlauf enthält Feld alt -> neu
  assert.equal(auditValues(c.db, 'project', 1, 'main_goal').at(-1)[1], 'Neues System live');

  // Kriterium hinzufügen / entfernen
  assert.equal((await c.post('/projekt/kriterien', { criterion: '' })).status, 422);
  await c.post('/projekt/kriterien', { criterion: 'Verfügbarkeit', target: '99,5 %' });
  const crit = c.db.prepare('SELECT * FROM project_criteria').get();
  assert.equal(crit.criterion, 'Verfügbarkeit');
  await c.post(`/projekt/kriterien/${crit.id}/entfernen`);
  assert.ok(c.db.prepare('SELECT archived_at FROM project_criteria').get().archived_at);

  // Version
  await c.post('/projekt/versionen', {
    version: '1.1',
    version_date: '2026-02-01',
    description: 'Budget erhöht',
  });
  assert.equal(c.db.prepare('SELECT doc_version FROM projects').get().doc_version, '1.1');

  // Archivieren und Wiederherstellen
  const id = row.id;
  const uid = c.uidOf('Rollout Alpha');
  await c.post(`/projekte/${uid}/archivieren`);
  assert.ok(c.db.prepare('SELECT archived_at FROM projects WHERE id=?').get(id).archived_at);
  assert.equal((await c.get('/')).status, 302);
  assert.equal(c.manager.list().length, 0, 'Registry spiegelt das Archivieren');
  await c.post(`/projekte/${uid}/wiederherstellen`);
  assert.equal(
    c.db.prepare('SELECT archived_at FROM projects WHERE id=?').get(id).archived_at,
    null,
  );
  assert.equal((await c.get('/')).status, 200);
});

test('Projektauftrag: Markierung „empfohlen“ und Hinweise kommen aus derselben Quelle', async () => {
  const projects = require('../src/services/projects');
  const c = await createClient();
  await c.post('/projekte', { name: 'Rollout Beta' });

  const edit = await c.get('/projekt/bearbeiten');
  assert.deepEqual(
    recommendedIn(edit.text).sort(),
    Object.keys(projects.RECOMMENDED).sort(),
    'jedes empfohlene Feld ist markiert, kein anderes',
  );
  assert.match(edit.text, /placeholder="z\. B\. /);
  assert.match(edit.text, /Pflichtfeld · „empfohlen“/);
  assert.match(edit.text, /Wie mache ich es gut\?/);

  const show = await c.get('/projekt');
  assert.deepEqual(recommendedIn(show.text).sort(), ['method', 'metric', 'requirement', 'target']);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Das Hauptziel fehlt\./);
  assert.match(show.text, /Noch kein messbares Erfolgskriterium\./);

  // Lücken & Hinweise zeigen dieselben Hinweise
  const gaps = await c.get('/luecken?modul=projekt');
  assert.match(gaps.text, /Projektauftrag/);
  assert.match(gaps.text, /Das Hauptziel fehlt\./);
  assert.match(gaps.text, /Der Projektauftrag ist noch nicht freigegeben\./);

  // Kriterium ohne Zielwert und Methode: eigener Hinweis
  await c.post('/projekt/kriterien', { criterion: 'Verfügbarkeit', metric: 'Prozent' });
  assert.match(
    (await c.get('/projekt')).text,
    /Erfolgskriterium „Verfügbarkeit“: Zielwert, Messmethode fehlt\./,
  );
});

test('Projektauftrag: vollständig ausgefüllt ergibt keine Hinweise', () => {
  const projects = require('../src/services/projects');
  const full = {
    client: 'Fr. Muster',
    manager: 'Alex',
    start_date: '2026-01-01',
    end_date: '2026-12-31',
    budget_total: 100000,
    approved_on: '2026-01-05',
    background: 'Altsystem abgekündigt.',
    main_goal: 'Neues System ist im Einsatz.',
    scope_in: 'Server',
    scope_out: 'Mobile App',
    tolerance_days: 0, // 0 ist eine gültige Angabe
    tolerance_budget_pct: 10,
  };
  const criterion = {
    criterion: 'Stabil',
    metric: 'Verfügbarkeit',
    target: '99 %',
    method: 'Monitoring',
  };
  assert.deepEqual(projects.hints(full, [criterion], [{ area: 'Betrieb', requirement: 'So' }]), []);
  assert.deepEqual(projects.hints(full, [criterion], [{ area: 'Betrieb', requirement: ' ' }]), [
    'Rahmenbedingung „Betrieb“: Die Vorgabe fehlt.',
  ]);
  assert.equal(projects.hints({ ...full, scope_out: '' }, [criterion]).length, 1);
});

test('Projektwechsel trennt Daten', async () => {
  const c = await createClient();
  await c.post('/projekte', { name: 'P1' });
  await c.post('/projekte', { name: 'P2' });
  assert.match((await c.get('/')).text, /<h1>P2<\/h1>/); // das neue Projekt ist aktiv
  await c.post(`/projekte/${c.uidOf('P1')}/wechseln`);
  assert.match((await c.get('/')).text, /<h1>P1<\/h1>/);
  // Ungültige UIDs erreichen weder Manager noch Dateisystem
  assert.equal((await c.post('/projekte/..%2F..%2Fx/wechseln')).status, 404);
  assert.equal((await c.post('/projekte/ABCDEF0123456789/archivieren')).status, 404);
});

test('Fehlerseiten: 404 ohne Stacktrace', async () => {
  const c = await createClient();
  await c.post('/projekte', { name: 'P' });
  const res = await c.get('/gibt-es-nicht');
  assert.equal(res.status, 404);
  assert.match(res.text, /Seite nicht gefunden/);
  assert.doesNotMatch(res.text, /at .*\.js:\d+/);
});
