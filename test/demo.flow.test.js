// Gesamtdurchlauf mit Demo-Daten: typische Aktionen je Modul über die echten Routen (inkl. CSRF).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient } = require('./helpers');
const { seedDemo } = require('../scripts/seed-demo');
const { todayIso, addDays } = require('../src/lib/format');

async function demoClient() {
  const c = await createClient();
  const { uid, db } = c.manager.provision();
  seedDemo(db);
  c.manager.register(uid);
  return c;
}

const one = (db, sql, ...args) => db.prepare(sql).get(...args);
const count = (db, table) => one(db, `SELECT COUNT(*) AS n FROM ${table}`).n;
const ok = (res, what) =>
  assert.ok([200, 302].includes(res.status), `${what}: Status ${res.status}`);

test('Demo: Aufgabe anlegen, bearbeiten, Status ändern, verknüpfen, archivieren, wiederherstellen', async () => {
  const c = await demoClient();
  const before = count(c.db, 'tasks');
  ok(
    await c.post('/aufgaben/neu', { title: 'Durchlauf-Aufgabe', due_date: addDays(todayIso(), 3) }),
    'anlegen',
  );
  assert.equal(count(c.db, 'tasks'), before + 1);
  const t = one(c.db, "SELECT * FROM tasks WHERE title = 'Durchlauf-Aufgabe'");
  assert.match(t.code, /^T-\d+$/);

  ok(
    await c.post(`/aufgaben/${t.id}/bearbeiten`, {
      title: 'Durchlauf-Aufgabe (geändert)',
      status: 'offen',
    }),
    'bearbeiten',
  );
  assert.equal(
    one(c.db, 'SELECT title FROM tasks WHERE id = ?', t.id).title,
    'Durchlauf-Aufgabe (geändert)',
  );

  ok(await c.post(`/aufgaben/${t.id}/status`, { status: 'in Arbeit' }), 'Status');
  assert.equal(one(c.db, 'SELECT status FROM tasks WHERE id = ?', t.id).status, 'in Arbeit');

  ok(
    await c.post('/verknuepfungen', {
      from_type: 'task',
      from_id: t.id,
      code: 'r-002',
      back: `/aufgaben/${t.id}`,
    }),
    'verknüpfen',
  );
  const detail = await c.get(`/aufgaben/${t.id}`);
  assert.match(detail.text, /href="\/raid\/\d+"/);
  assert.match(detail.text, /Änderungsverlauf|Verlauf/);

  ok(await c.post(`/aufgaben/${t.id}/archivieren`), 'archivieren');
  assert.ok(one(c.db, 'SELECT archived_at FROM tasks WHERE id = ?', t.id).archived_at);
  assert.ok(!(await c.get('/aufgaben')).text.includes(`href="/aufgaben/${t.id}"`));
  ok(await c.post(`/aufgaben/${t.id}/wiederherstellen`), 'wiederherstellen');
  assert.equal(one(c.db, 'SELECT archived_at FROM tasks WHERE id = ?', t.id).archived_at, null);
});

test('Demo: Protokoll → Aufgaben, Entscheidung, Risiko in einem Schritt; ein Fehler legt nichts an', async () => {
  const c = await demoClient();
  const bp = one(c.db, "SELECT id FROM meetings WHERE code = 'BP-001'");
  const before = {
    t: count(c.db, 'tasks'),
    d: count(c.db, 'decisions'),
    r: count(c.db, 'raid_items'),
  };

  // ungültige Person in einer Zeile → nichts wird angelegt
  await c.post(`/besprechungen/${bp.id}/uebernehmen`, {
    t_title: ['Gültige Aufgabe', 'Aufgabe mit unbekannter Person'],
    t_resp: ['', '999999'],
    t_due: ['', ''],
  });
  assert.equal(count(c.db, 'tasks'), before.t, 'alles oder nichts');

  const res = await c.post(`/besprechungen/${bp.id}/uebernehmen`, {
    t_title: ['Aufgabe aus Protokoll A', 'Aufgabe aus Protokoll B'],
    t_resp: ['', ''],
    t_due: ['', ''],
    d_title: ['Entscheidung aus Protokoll'],
    d_decider: [''],
    d_text: ['Beschlossen'],
    r_type: ['risk'],
    r_title: ['Risiko aus Protokoll'],
    r_resp: [''],
    r_due: [''],
  });
  ok(res, 'übernehmen');
  assert.equal(count(c.db, 'tasks'), before.t + 2);
  assert.equal(count(c.db, 'decisions'), before.d + 1);
  assert.equal(count(c.db, 'raid_items'), before.r + 1);
  const page = await c.get(`/besprechungen/${bp.id}`);
  assert.match(page.text, /Aufgabe aus Protokoll A/);
});

test('Demo: Abnahme setzt den Meilensteinstatus', async () => {
  const c = await demoClient();
  const m = one(c.db, "SELECT id, status FROM milestones WHERE code = 'M-05'");
  assert.equal(m.status, 'offen');
  ok(
    await c.post('/abnahmen/neu', {
      milestone_id: m.id,
      acceptance_date: todayIso(),
      result: 'offen',
    }),
    'offene Abnahme',
  );
  assert.equal(one(c.db, 'SELECT status FROM milestones WHERE id = ?', m.id).status, 'in Abnahme');
  const a = one(c.db, 'SELECT id FROM acceptances WHERE milestone_id = ?', m.id);
  ok(
    await c.post(`/abnahmen/${a.id}/bearbeiten`, {
      acceptance_date: todayIso(),
      result: 'abgenommen',
    }),
    'Ergebnis',
  );
  assert.equal(one(c.db, 'SELECT status FROM milestones WHERE id = ?', m.id).status, 'abgenommen');
  // zeigt sich in der Zeitleiste als Ist
  const tl = await c.get('/zeitleiste');
  assert.match(tl.text, /Abnahme M-05/);
});

test('Demo: Statusbericht erzeugen, Druckansicht, Korrektur als neue Version, kein Bearbeiten', async () => {
  const c = await demoClient();
  const before = count(c.db, 'status_reports');
  const res = await c.post('/statusberichte/neu', {
    title: 'Durchlauf-Bericht',
    report_date: todayIso(),
    summary: 'Alles im Griff',
    achieved: 'Dies\nund das',
    planned: 'Weiter',
  });
  assert.equal(res.status, 302, res.text.slice(0, 300));
  assert.equal(count(c.db, 'status_reports'), before + 1);
  const r = one(c.db, "SELECT * FROM status_reports WHERE title = 'Durchlauf-Bericht'");
  assert.equal((await c.get(`/statusberichte/${r.id}`)).status, 200);
  const print = await c.get(`/statusberichte/${r.id}/druck`);
  assert.equal(print.status, 200);
  assert.match(print.text, /Durchlauf-Bericht/);
  const fix = await c.post('/statusberichte/neu', {
    title: 'Durchlauf-Bericht (korrigiert)',
    report_date: todayIso(),
    summary: 'Korrigiert',
    previous_id: String(r.id),
  });
  assert.equal(fix.status, 302);
  assert.equal(
    one(c.db, "SELECT version FROM status_reports WHERE title LIKE '%korrigiert%'").version,
    2,
  );
  assert.equal((await c.post(`/statusberichte/${r.id}/bearbeiten`, { title: 'x' })).status, 404);
  assert.equal(
    one(c.db, 'SELECT title FROM status_reports WHERE id = ?', r.id).title,
    'Durchlauf-Bericht',
  );
});

test('Demo: Wochenreview starten, abhaken, abschließen', async () => {
  const c = await demoClient();
  ok(await c.post('/review/start'), 'start');
  const run = one(c.db, 'SELECT * FROM review_runs WHERE completed_on IS NULL');
  assert.ok(run);
  ok(await c.post(`/review/${run.id}/punkt`, { key: 'tasks14' }), 'abhaken');
  assert.ok(
    one(c.db, 'SELECT checked FROM review_runs WHERE id = ?', run.id).checked.includes('tasks14'),
  );
  const done = await c.post(`/review/${run.id}/abschliessen`);
  assert.equal(done.status, 302);
  assert.match(done.headers.location, /\/tagebuch\/neu\?art=woche/);
  assert.ok(one(c.db, 'SELECT completed_on FROM review_runs WHERE id = ?', run.id).completed_on);
});

test('Demo: Ampel überschreiben und aufheben', async () => {
  const c = await demoClient();
  const res = await c.post('/ampel/budget/ueberschreiben', {
    ampel: 'gruen',
    reason: 'Controlling bestätigt das Budget',
  });
  assert.equal(res.status, 302);
  assert.equal(
    one(
      c.db,
      "SELECT COUNT(*) AS n FROM status_overrides WHERE dimension = 'budget' AND ended_at IS NULL",
    ).n,
    1,
  );
  assert.match((await c.get('/ampel/budget')).text, /Controlling bestätigt das Budget/);
  // ohne Begründung: abgewiesen
  const bad = await c.post('/ampel/termine/ueberschreiben', { ampel: 'gruen', reason: '' });
  assert.equal(bad.status, 422);
  ok(await c.post('/ampel/budget/aufheben', { note: 'erledigt' }), 'aufheben');
  assert.equal(
    one(
      c.db,
      "SELECT COUNT(*) AS n FROM status_overrides WHERE dimension = 'budget' AND ended_at IS NULL",
    ).n,
    0,
  );
});

test('Demo: Suche nach ID, Text, Umlaut und Sonderzeichen', async () => {
  const c = await demoClient();
  const byId = await c.get('/suche?q=R-002');
  assert.match(byId.text, /Genau diese ID/);
  assert.match((await c.get('/suche?q=Firewall')).text, /<mark>Firewall<\/mark>/i);
  // Umlaut: Index kennt „Verarbeitungstätigkeiten“, gesucht wird mit ae
  assert.match((await c.get('/suche?q=verarbeitungstaetigkeiten')).text, /Verarbeitungst/);
  assert.match((await c.get('/suche?q=Verarbeitungstätigkeiten')).text, /Verarbeitungst/);
  for (const q of [
    '"R-001" AND (',
    '*',
    'NEAR/2',
    "'; DROP TABLE tasks; --",
    '<script>alert(1)</script>',
  ]) {
    const r = await c.get(`/suche?q=${encodeURIComponent(q)}`);
    assert.equal(r.status, 200, q);
    assert.ok(!r.text.includes('<script>alert(1)</script>'));
  }
  assert.equal(count(c.db, 'tasks') > 0, true);
});

test('Demo: Zeitleiste filtern', async () => {
  const c = await demoClient();
  const all = await c.get('/zeitleiste');
  assert.match(all.text, /Client-Beta verfügbar/);
  assert.match(all.text, /tl-today/);
  const only = await c.get('/zeitleiste?typ=verschiebung');
  const list = only.text.split('id="tl-list-h"')[1];
  assert.match(list, /Terminverschiebungen|Plantermin|Prognose/);
  assert.ok(!list.includes('Windows-Client statt Web-Oberfläche'));
  const future = await c.get(`/zeitleiste?von=${addDays(todayIso(), 100)}&typ=meilenstein`);
  const flist = future.text.split('id="tl-list-h"')[1];
  assert.match(flist, /Go-live/);
  assert.ok(!flist.includes('Anforderungen freigegeben'));
});

test('Demo: Fehlerseiten lassen sich provozieren (404, 403, kein Stacktrace)', async () => {
  const c = await demoClient();
  const nf = await c.get('/aufgaben/987654');
  assert.equal(nf.status, 404);
  assert.match(nf.text, /Zur Startseite/);
  const bad = await c.agent.post('/aufgaben/neu').type('form').send({ title: 'ohne Token' });
  assert.equal(bad.status, 403);
  assert.match(bad.text, /Seite neu laden/);
  assert.ok(!/at\s+\S+\s+\(.*\.js:\d+/.test(nf.text + bad.text));
});

test('Demo: Alle Seiten der Navigation zeigen Inhalte statt leerer Zustände', async () => {
  const c = await demoClient();
  for (const url of [
    '/aufgaben',
    '/raid',
    '/entscheidungen',
    '/aenderungen',
    '/lieferanten',
    '/schnittstellen',
    '/besprechungen',
    '/tagebuch',
    '/abnahmen',
    '/lessons',
    '/glossar',
    '/stakeholder',
    '/meilensteine',
    '/arbeitspakete',
    '/statusberichte',
    '/heads-up',
    '/kommunikation/termine',
  ]) {
    const r = await c.get(url);
    assert.equal(r.status, 200, url);
    assert.ok(
      !/class="empty"/.test(r.text.split('<main')[1] || ''),
      `${url} zeigt den leeren Zustand`,
    );
  }
});
