// M5, Etappe 1: Dashboard, Ampel-Überschreibung, Lücken & Hinweise (Routen)
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createClient } = require('./helpers');
const { addDays, todayIso } = require('../src/lib/format');

const TODAY = todayIso();
const day = (n) => addDays(TODAY, n);

async function setup() {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  return c;
}
const one = (c, sql, ...a) => c.db.prepare(sql).get(...a);

test('Dashboard rendert leer und mit Daten, Navigation kennt Lücken & Hinweise', async () => {
  const c = await setup();
  let res = await c.get('/');
  assert.equal(res.status, 200);
  assert.match(res.text, /Projektampel/);
  assert.match(res.text, /href="\/luecken"/);
  assert.match(res.text, /Noch kein Vergleichsstand/);
  assert.match(res.text, /Noch keine offenen Meilensteine/);

  await c.post('/meilensteine/neu', { title: 'Pilot', plan_date: day(-3) });
  await c.post('/raid/neu', { type: 'risk', title: 'Ausfall', probability: '4', impact: '4' });
  await c.post('/entscheidungen/neu', { title: 'Cloud oder Hausrechner', due_date: day(2) });
  await c.post('/aufgaben/neu', { title: 'Server bestellen', due_date: day(-1) });
  await c.post('/aenderungen/neu', { title: 'Zusatzmodul', status: 'beantragt' });
  res = await c.get('/');
  assert.equal(res.status, 200);
  assert.match(res.text, /Pilot/);
  assert.match(res.text, /Eskalation an Auftraggeber prüfen/);
  assert.match(res.text, /href="\/raid\/\d+"/);
  assert.match(res.text, /Cloud oder Hausrechner/);
  assert.match(res.text, /in 2 Tagen/);
  assert.match(res.text, /Server bestellen/);
  assert.match(res.text, /Zusatzmodul/);
  assert.match(res.text, /Plan verfehlt/); // Termine rot (Symbol und Text)
});

test('Ampel überschreiben: CSRF, Validierung, Begründung im Dashboard, aufheben', async () => {
  const c = await setup();
  await c.post('/meilensteine/neu', { title: 'Pilot', plan_date: day(-3) });

  // ohne CSRF-Token: 403
  const noCsrf = await c.agent.post('/ampel/termine/ueberschreiben').type('form').send({
    ampel: 'gelb',
    reason: 'x',
  });
  assert.equal(noCsrf.status, 403);

  // Begründung fehlt: 422, nichts gespeichert, Eingabe bleibt erhalten
  const bad = await c.post('/ampel/termine/ueberschreiben', { ampel: 'gelb', reason: '  ' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Die Begründung ist ein Pflichtfeld/);
  assert.equal(one(c, 'SELECT COUNT(*) AS n FROM status_overrides').n, 0);
  const badAmpel = await c.post('/ampel/termine/ueberschreiben', { ampel: 'lila', reason: 'x' });
  assert.equal(badAmpel.status, 422);

  // unbekannte Dimension: 404
  assert.equal((await c.get('/ampel/xyz')).status, 404);
  assert.equal(
    (await c.post('/ampel/xyz/ueberschreiben', { ampel: 'gelb', reason: 'x' })).status,
    404,
  );

  const ok = await c.post('/ampel/termine/ueberschreiben', {
    ampel: 'gelb',
    reason: 'Aufholplan mit Lieferant vereinbart',
  });
  assert.equal(ok.status, 302);
  const home = await c.get('/');
  assert.match(home.text, /Aufholplan mit Lieferant vereinbart/);
  assert.match(home.text, /manuell/);
  const page = await c.get('/ampel/termine');
  assert.equal(page.status, 200);
  assert.match(page.text, /Überschreibung ändern oder aufheben/);
  assert.match(page.text, /Aufholplan mit Lieferant vereinbart/);

  // aufheben
  const lift = await c.post('/ampel/termine/aufheben', { note: 'Pilot ist durch' });
  assert.equal(lift.status, 302);
  const after = await c.get('/');
  assert.doesNotMatch(after.text, /Aufholplan mit Lieferant vereinbart/);
  const hist = await c.get('/ampel/termine');
  assert.match(hist.text, /Pilot ist durch/);
  assert.match(hist.text, /Verlauf der Überschreibungen/);
});

test('Überschreibungen gelten nur im eigenen Projekt', async () => {
  const c = await setup();
  await c.post('/ampel/budget/ueberschreiben', { ampel: 'rot', reason: 'Nur Projekt Demo' });
  await c.post('/projekte', { name: 'Zweitprojekt' });
  const second = one(c, "SELECT id FROM projects WHERE name = 'Zweitprojekt'").id;
  await c.post(`/projekte/${second}/wechseln`);
  const home = await c.get('/');
  assert.match(home.text, /Zweitprojekt/);
  assert.doesNotMatch(home.text, /Nur Projekt Demo/);
  const page = await c.get('/ampel/budget');
  assert.doesNotMatch(page.text, /Nur Projekt Demo/);
  // Aufheben im anderen Projekt ändert nichts am ersten
  await c.post('/ampel/budget/aufheben');
  assert.equal(one(c, 'SELECT COUNT(*) AS n FROM status_overrides WHERE ended_at IS NULL').n, 1);
});

test('Lücken & Hinweise: Seite, Gruppen, Filter, Verlinkung, leerer Zustand', async () => {
  const c = await setup();
  let res = await c.get('/luecken');
  assert.equal(res.status, 200);
  assert.match(res.text, /Wochenreview/);

  await c.post('/aufgaben/neu', { title: 'Ohne Verantwortlichen' });
  await c.post('/raid/neu', { type: 'risk', title: 'Ohne Maßnahme' });
  res = await c.get('/luecken');
  assert.match(res.text, /Aufgaben/);
  assert.match(res.text, /RAID-Log/);
  assert.match(res.text, /Risiko ohne Maßnahme/);
  const task = one(c, 'SELECT id FROM tasks');
  assert.match(res.text, new RegExp(`href="/aufgaben/${task.id}"`));

  const raidOnly = await c.get('/luecken?modul=raid');
  assert.match(raidOnly.text, /Risiko ohne Maßnahme/);
  assert.doesNotMatch(raidOnly.text, new RegExp(`href="/aufgaben/${task.id}"`));

  const q = await c.get('/luecken?q=maßnahme');
  assert.match(q.text, /Risiko ohne Maßnahme/);
  assert.doesNotMatch(q.text, new RegExp(`href="/aufgaben/${task.id}"`));

  const none = await c.get('/luecken?q=zzzzzz');
  assert.match(none.text, /Keine Hinweise für diese Auswahl/);

  // ungültiger Modulfilter wird ignoriert
  assert.equal((await c.get('/luecken?modul=gibtesnicht')).status, 200);
  // Kurzzahl im Dashboard
  const home = await c.get('/');
  assert.match(home.text, /Lücken &amp; Hinweise/);
});

test('Dashboard: Sicherungshinweis nutzt BACKUP_DIR (ohne Sicherung: Hinweis)', async () => {
  const c = await setup();
  const res = await c.get('/');
  assert.match(res.text, /Datensicherung/);
  assert.equal(res.status, 200);
  // Direktaufruf einer Seite mit Spoof-Host wird weiter abgewiesen
  const bad = await request(c.app).get('/').set('Host', 'evil.example');
  assert.equal(bad.status, 400);
});
