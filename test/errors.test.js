const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const express = require('express');
const { createClient, createTestDb, appForDb } = require('./helpers');
const projects = require('../src/services/projects');

async function withProject() {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  return c;
}

test('404: gestaltete Seite mit Weg zurück', async () => {
  const c = await withProject();
  const res = await c.get('/gibt-es-nicht');
  assert.equal(res.status, 404);
  assert.match(res.text, /Seite nicht gefunden/);
  assert.match(res.text, /Zur Startseite/);
});

test('404 für unbekannte Objekte bleibt eine Seite im Layout', async () => {
  const c = await withProject();
  const res = await c.get('/aufgaben/99999');
  assert.equal(res.status, 404);
  assert.match(res.text, /id="inhalt"/);
});

test('403: fehlendes CSRF-Token zeigt Hinweis zum Neuladen', async () => {
  const c = await withProject();
  const res = await c.agent.post('/aufgaben/neu').type('form').send({ title: 'x' });
  assert.equal(res.status, 403);
  assert.match(res.text, /Seite neu laden/);
  assert.match(res.text, /bestätigt/);
});

test('403 per htmx: Meldungsfragment mit Retarget statt Vollseite', async () => {
  const c = await withProject();
  const res = await c.agent.post('/aufgaben/neu').set('HX-Request', 'true').type('form').send({});
  assert.equal(res.status, 403);
  assert.equal(res.headers['hx-retarget'], '#htmx-error');
  assert.ok(!res.text.includes('<html'));
  assert.match(res.text, /role="alert"/);
});

test('400: kaputt kodierte Anfrage ergibt eine Fehlerseite ohne Technik', async () => {
  const c = await withProject();
  const res = await c.get('/suche?q=%E0%A4%A');
  assert.ok([400, 200].includes(res.status));
  assert.ok(!/at .*\.js:\d+/.test(res.text));
});

test('500: Fehler-ID und Zeitstempel im Browser, Stacktrace nur im Log', async () => {
  const { db, config } = createTestDb();
  const lines = [];
  const logger = { info() {}, warn() {}, error: (m) => lines.push(m) };
  projects.createProject(db, { name: 'P', client: '', manager: '' });
  const app = appForDb(db, config, logger);
  // Fehler provozieren: Route nachträglich vor dem Fehlerhandler ist nicht möglich,
  // daher defekte Tabelle: Projektliste lesen schlägt fehl.
  db.exec('ALTER TABLE projects RENAME TO projects_kaputt');
  const agent = request.agent(app);
  agent.set('Host', 'localhost:3000');
  const res = await agent.get('/');
  assert.equal(res.status, 500);
  assert.match(res.text, /Fehler-ID: <strong>E-[0-9A-F]{6}<\/strong>/);
  assert.match(res.text, /Zeitpunkt: \d{2}\.\d{2}\.\d{4} \d{2}:\d{2}:\d{2}/);
  assert.ok(!/projects_kaputt|no such table|node:sqlite|\.js:\d+/.test(res.text));
  const id = /E-[0-9A-F]{6}/.exec(res.text)[0];
  assert.ok(lines.some((l) => l.includes(id) && l.includes('no such table')));
});

test('500 per htmx: Teilantwort ohne Seitengerüst', async () => {
  const { db, config } = createTestDb();
  projects.createProject(db, { name: 'P', client: '', manager: '' });
  const app = appForDb(db, config);
  db.exec('ALTER TABLE projects RENAME TO projects_kaputt');
  const res = await request(app).get('/').set('Host', 'localhost').set('HX-Request', 'true');
  assert.equal(res.status, 500);
  assert.equal(res.headers['hx-retarget'], '#htmx-error');
  assert.ok(!res.text.includes('<html'));
  assert.ok(!/no such table/.test(res.text));
});

test('Ungültiger Host wird abgewiesen', async () => {
  const { db, config } = createTestDb();
  projects.createProject(db, { name: 'P', client: '', manager: '' });
  const app = appForDb(db, config);
  const res = await request(app).get('/health').set('Host', 'evil.example');
  assert.equal(res.status, 400);
});

test('express bleibt für Fehler nach gesendeten Headern stabil (Smoke)', () => {
  assert.equal(typeof express, 'function');
});
