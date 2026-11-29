// Ausdrucke: Kopfzeile mit Druckendem, Verfasser aus dem Prüfprotokoll, Vorbelegung mit dem Bearbeiter
const test = require('node:test');
const assert = require('node:assert/strict');
const { todayIso } = require('../src/lib/format');
const { createClient } = require('./helpers');

const STAMP = /Gedruckt am \d{2}\.\d{2}\.\d{4} \d{2}:\d{2} von Erika Muster/;
const SAVED = /Gespeichert von Erika Muster am \d{2}\.\d{2}\.\d{4} \d{2}:\d{2}:\d{2}/;

async function setup(name = 'Erika Muster') {
  const c = await createClient();
  if (name) await c.post('/einstellungen', { user_name: name });
  await c.post('/projekte', { name: 'Portal', manager: 'Alex Brandt' });
  return c;
}

test('Statusbericht: Verfasser vorbelegt, Ausdruck mit Kopfzeile und „Gespeichert von“', async () => {
  const c = await setup();
  const form = await c.get('/statusberichte/neu');
  assert.match(form.text, /name="author" value="Erika Muster"/);

  const res = await c.post('/statusberichte/neu', {
    title: 'Statusbericht KW 48',
    report_date: todayIso(),
    author: 'Erika Muster',
  });
  assert.equal(res.status, 302);
  const id = c.db.prepare('SELECT id FROM status_reports').get().id;

  const print = await c.get(`/statusberichte/${id}/druck`);
  assert.equal(print.status, 200);
  assert.match(print.text, /<table class="print-frame">\s*<thead>/);
  assert.match(print.text, STAMP);
  assert.match(print.text, /Portal · SB-001 Statusbericht KW 48/);
  assert.match(print.text, SAVED);
  // Auch auf der Detailseite steht, wer gespeichert hat
  assert.match((await c.get(`/statusberichte/${id}`)).text, SAVED);
});

test('Ohne Bearbeiter: Projektleitung als Verfasser, Kopfzeile nennt „Unbekannt“', async () => {
  const c = await setup(null);
  const form = await c.get('/statusberichte/neu');
  assert.match(form.text, /name="author" value="Alex Brandt"/);
  await c.post('/statusberichte/neu', { title: 'SB', report_date: todayIso() });
  const id = c.db.prepare('SELECT id FROM status_reports').get().id;
  const print = await c.get(`/statusberichte/${id}/druck`);
  assert.match(print.text, /von Unbekannt \(kein Bearbeitername festgelegt\)/);
  assert.match(print.text, /Gespeichert von Unbekannt/);
});

test('Protokoll: Protokollführung vorbelegt, Ausdruck nennt Druckenden und wer angelegt hat', async () => {
  const c = await setup();
  const form = await c.get('/besprechungen/neu');
  assert.match(form.text, /name="recorder" value="Erika Muster"/);
  await c.post('/besprechungen/neu', { title: 'Jour fixe', meeting_date: todayIso() });
  const id = c.db.prepare('SELECT id FROM meetings').get().id;
  // Ein anderer Bearbeiter druckt später
  await c.post('/einstellungen', { user_name: 'Bernd Neu' });
  const print = await c.get(`/besprechungen/${id}/druck`);
  assert.match(print.text, /Gedruckt am [\d.: ]+ von Bernd Neu/);
  assert.match(print.text, /Angelegt von Erika Muster am/);
});
