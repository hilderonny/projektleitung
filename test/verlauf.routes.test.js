const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createClient, recommendedIn } = require('./helpers');
const { addDays, todayIso } = require('../src/lib/format');
const meetingsSvc = require('../src/services/meetings');
const acceptancesSvc = require('../src/services/acceptances');
const lessonsSvc = require('../src/services/lessons');

const TODAY = todayIso();
const day = (n) => addDays(TODAY, n);

async function setup() {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  return c;
}
const one = (c, sql, ...a) => c.db.prepare(sql).get(...a);
const all = (c, sql, ...a) => c.db.prepare(sql).all(...a);

test('Besprechungen: Markierung „empfohlen“ und Hinweise kommen aus derselben Quelle', async () => {
  const c = await setup();
  const form = await c.get('/besprechungen/neu');
  assert.deepEqual(recommendedIn(form.text).sort(), Object.keys(meetingsSvc.RECOMMENDED).sort());
  assert.match(form.text, /placeholder="z\. B\. /);
  assert.match(form.text, /Wie mache ich es gut\?/);
  await c.post('/besprechungen/neu', { title: 'Jour fixe', meeting_date: TODAY });
  const m = one(c, 'SELECT * FROM meetings');
  const show = await c.get(`/besprechungen/${m.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Kein Verteiler: Wer bekommt das Protokoll\?/);
  assert.match(show.text, /Keine Teilnehmer erfasst\./);
  assert.match(show.text, /Noch keine Ergebnisse festgehalten\./);

  // Entwurf vorab mit Agenda: vor dem Besprechungstag noch kein Hinweis auf fehlende Ergebnisse
  await c.post('/besprechungen/neu', {
    title: 'Lenkungskreis',
    meeting_date: day(7),
    agenda: 'Budget',
  });
  const next = one(c, "SELECT * FROM meetings WHERE title = 'Lenkungskreis'");
  const draft = await c.get(`/besprechungen/${next.id}`);
  assert.doesNotMatch(draft.text, /Noch keine Ergebnisse festgehalten\./);
});

test('Tagebuch: Hilfetext und Beispiele, aber keine Markierung „empfohlen“ (Einträge sind unveränderlich)', async () => {
  const c = await setup();
  const form = await c.get('/tagebuch/neu');
  assert.match(form.text, /Wie mache ich es gut\?/);
  assert.match(form.text, /placeholder="z\. B\. /);
  assert.deepEqual(recommendedIn(form.text), []);
  // Wochenrückblick-Abschnitt hängt an der Art (Ein-/Ausblenden per public/js/app.js)
  assert.match(form.text, /data-show-if-field="kind" data-show-if-value="woche"/);
  assert.match(form.text, /<select id="f-kind" name="kind">/);
});

test('Abnahmen: Markierung „empfohlen“ folgt dem Ergebnis', async () => {
  const c = await setup();
  const keys = async (url) => recommendedIn((await c.get(url)).text).sort();
  const form = await c.get('/abnahmen/neu');
  assert.match(form.text, /Wie mache ich es gut\?/);
  // Felder je Ergebnis (Ein-/Ausblenden per public/js/app.js)
  assert.match(
    form.text,
    /data-show-if-field="result" data-show-if-value="mit Mängeln">\s*<label for="f-reservation_until"/,
  );
  for (const f of ['new_date', 'reject_reason'])
    assert.match(
      form.text,
      new RegExp(
        `data-show-if-field="result" data-show-if-value="nicht abgenommen">\\s*<label for="f-${f}"`,
      ),
    );
  assert.deepEqual(
    recommendedIn(form.text).sort(),
    Object.keys(acceptancesSvc.recommendedFor('offen')).sort(),
  );
  await c.post('/meilensteine/neu', { title: 'Infrastruktur bereit' });
  const m = one(c, 'SELECT * FROM milestones');
  await c.post('/abnahmen/neu', { milestone_id: m.id, result: 'nicht abgenommen' });
  const a = one(c, 'SELECT * FROM acceptances');
  assert.deepEqual(
    await keys(`/abnahmen/${a.id}/bearbeiten`),
    Object.keys(acceptancesSvc.recommendedFor('nicht abgenommen')).sort(),
  );
  const show = await c.get(`/abnahmen/${a.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Kein Neutermin genannt\./);
});

test('Lessons Learned: Markierung „empfohlen“ folgt der Art', async () => {
  const c = await setup();
  for (const kind of lessonsSvc.KINDS) {
    const form = await c.get(`/lessons/neu?art=${kind}`);
    assert.deepEqual(
      recommendedIn(form.text).sort(),
      Object.keys(lessonsSvc.RECOMMENDED[kind]).sort(),
      kind,
    );
    assert.match(form.text, /Wie mache ich es gut\?/);
    assert.match(form.text, /placeholder="z\. B\. /);
  }
  // Felder je Art: nur Erkenntnis bzw. nur Retro (Ein-/Ausblenden per public/js/app.js)
  const form = (await c.get('/lessons/neu')).text;
  const shownFor = (value) =>
    [
      ...form.matchAll(
        new RegExp(
          `data-show-if-field="kind" data-show-if-value="${value}">\\s*<label for="f-(\\w+)"`,
          'g',
        ),
      ),
    ].map((m) => m[1]);
  assert.deepEqual(shownFor('lesson').sort(), [
    'areas',
    'cause',
    'recommendation',
    'what_happened',
  ]);
  assert.deepEqual(shownFor('retro'), ['next_steps']);
  assert.doesNotMatch(
    form,
    /<div class="field[^"]*"[^>]*data-show-if-field="kind"[^>]*>\s*<label for="f-went_well"/,
  );

  await c.post('/lessons/neu', { kind: 'lesson', title: 'Zusagen festhalten', lesson_date: TODAY });
  const l = one(c, 'SELECT * FROM lessons');
  const show = await c.get(`/lessons/${l.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Nicht beschrieben, was passiert ist\./);
});

test('Statusberichte: Hilfetext und Beispiele, aber keine Markierung „empfohlen“ (unveränderlich)', async () => {
  const c = await setup();
  const form = await c.get('/statusberichte/neu');
  assert.equal(form.status, 200);
  assert.match(form.text, /Wie mache ich es gut\?/);
  assert.match(form.text, /placeholder="z\. B\. /);
  assert.deepEqual(recommendedIn(form.text), []);
});

test('Besprechungen: Druckansicht als Einladung (vorab) und als Protokoll (danach)', async () => {
  const c = await setup();
  await c.post('/stakeholder/neu', { name: 'Mira Sommer' });
  // Vorab: Entwurf mit künftigem Datum und Agenda → Einladung
  await c.post('/besprechungen/neu', {
    title: 'Lenkungskreis',
    meeting_date: day(7),
    agenda: 'Budget\nRisiken',
    distribution: 'Lenkungskreis',
    attendee: ['1'],
  });
  const m = one(c, 'SELECT * FROM meetings');
  assert.match((await c.get(`/besprechungen/${m.id}`)).text, /href="\/besprechungen\/\d+\/druck"/);
  const inv = await c.get(`/besprechungen/${m.id}/druck`);
  assert.equal(inv.status, 200);
  assert.match(inv.text, /class="print-view"/);
  assert.match(inv.text, /Einladung: Lenkungskreis/);
  assert.match(inv.text, /<li>Budget<\/li><li>Risiken<\/li>/);
  assert.match(inv.text, /Eingeladen<\/th><td class="prewrap">Mira Sommer/);
  assert.doesNotMatch(inv.text, /Ergebnisse und Diskussion/);

  // Danach: Ergebnisse und übernommene Aufgabe → Protokoll mit Aufgabentabelle und Einwandfrist
  await c.post(`/besprechungen/${m.id}/bearbeiten`, {
    title: 'Lenkungskreis',
    meeting_date: day(7),
    agenda: 'Budget\nRisiken',
    results: 'Budget freigegeben.',
    attendee: ['1'],
  });
  await c.post(`/besprechungen/${m.id}/uebernehmen`, {
    t_title: ['Budgetplan aktualisieren'],
    t_outcome: ['Plan liegt dem Controlling vor'],
    t_resp: ['1'],
    t_due: [day(10)],
  });
  const prot = await c.get(`/besprechungen/${m.id}/druck`);
  assert.match(prot.text, /Protokoll: Lenkungskreis/);
  assert.match(prot.text, /Budget freigegeben\./);
  assert.match(
    prot.text,
    /Budgetplan aktualisieren<div class="small">Plan liegt dem Controlling vor<\/div><\/td><td>Mira Sommer<\/td>/,
  );
  assert.match(prot.text, /innerhalb von 3 Arbeitstagen/);
});

test('Besprechungen: Agenda aus dem Regeltermin, Ergebnis-Spalte in der Übernahme', async () => {
  const c = await setup();
  await c.post('/kommunikation/termine/neu', {
    title: 'Jour fixe',
    purpose: 'Stand\nBlocker\nNächste Schritte',
  });
  const ev = one(c, 'SELECT * FROM comm_events');
  const form = await c.get(`/besprechungen/neu?termin=${ev.id}`);
  assert.match(
    form.text,
    /<textarea id="f-agenda"[^>]*>Stand\nBlocker\nNächste Schritte<\/textarea>/,
  );

  await c.post('/besprechungen/neu', { title: 'Jour fixe', meeting_date: TODAY });
  const m = one(c, 'SELECT * FROM meetings');
  assert.match((await c.get(`/besprechungen/${m.id}/uebernehmen`)).text, /name="t_outcome"/);
  const res = await c.post(`/besprechungen/${m.id}/uebernehmen`, {
    t_title: ['Mock-Server aufsetzen'],
    t_outcome: ['Tests laufen gegen den Mock'],
    t_resp: [''],
    t_due: [day(3)],
  });
  assert.equal(res.status, 302);
  assert.equal(one(c, 'SELECT outcome FROM tasks').outcome, 'Tests laufen gegen den Mock');
});

const htmx = (c, url, target, currentUrl, body = {}) =>
  c.agent
    .post(url)
    .set('HX-Request', 'true')
    .set('HX-Target', target)
    .set('HX-Current-URL', `http://localhost:3000${currentUrl}`)
    .type('form')
    .send({ _csrf: c.token, ...body });

test('M4-Seiten rendern leer, Navigation zeigt die Module, unbekannte IDs sind 404', async () => {
  const c = await setup();
  for (const url of [
    '/besprechungen',
    '/besprechungen?sicht=zu-versenden&status=Entwurf&sort=title&dir=asc',
    '/besprechungen/neu',
    '/tagebuch',
    '/tagebuch?art=woche&q=x',
    '/tagebuch/neu?art=woche',
    '/abnahmen',
    '/abnahmen?gruppe=meilenstein&ergebnis=offen&sort=milestone',
    '/abnahmen/neu',
  ]) {
    assert.equal((await c.get(url)).status, 200, url);
  }
  for (const url of [
    '/besprechungen/9',
    '/besprechungen/9/uebernehmen',
    '/tagebuch/9',
    '/abnahmen/9',
    '/abnahmen/9/bearbeiten',
  ])
    assert.equal((await c.get(url)).status, 404, url);
  const home = (await c.get('/')).text;
  for (const href of ['/besprechungen', '/tagebuch', '/abnahmen'])
    assert.match(home, new RegExp(`href="${href}"`));
  assert.match(home, /Besprechungsprotokoll/); // „+ Neu“-Menü
  assert.match((await c.get('/besprechungen')).text, /Noch keine Protokolle/);
});

test('Schreibende M4-Anfragen ohne CSRF-Token werden abgelehnt', async () => {
  const c = await setup();
  const agent = request.agent(c.app).set('Host', 'localhost:3000');
  for (const url of ['/besprechungen/neu', '/tagebuch/neu', '/abnahmen/neu'])
    assert.equal((await agent.post(url).type('form').send({ title: 'x' })).status, 403, url);
  assert.equal(all(c, 'SELECT * FROM meetings').length, 0);
});

test('Protokoll: Validierung, Teilnehmer, Status inline per htmx', async () => {
  const c = await setup();
  await c.post('/stakeholder/neu', { name: 'Anna', influence: 'H', interest: 'H' });
  const bad = await c.post('/besprechungen/neu', {
    title: '',
    meeting_date: '',
    start_time: '25:00',
  });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Der Titel ist ein Pflichtfeld/);
  assert.match(bad.text, /Das Datum ist ein Pflichtfeld/);
  assert.match(bad.text, /hh:mm/);
  assert.equal(
    (await c.post('/besprechungen/neu', { title: 'x', meeting_date: day(-1), event_id: '77' }))
      .status,
    422,
  );

  const res = await c.post('/besprechungen/neu', {
    title: 'Lenkungskreis',
    meeting_date: day(-3),
    attendee: ['1'],
    results: 'Beschluss E-001 kommt.',
    leader: 'PL',
  });
  assert.equal(res.status, 302);
  assert.equal(res.headers.location, '/besprechungen/1');
  const show = await c.get('/besprechungen/1');
  assert.equal(show.status, 200);
  assert.match(show.text, /BP-001/);
  assert.match(show.text, /Protokoll seit 3 Tagen nicht versendet/);
  assert.match(show.text, /S-01 Anna/);

  // Inline-Statuswechsel rendert die Liste neu und setzt das Versanddatum
  const st = await htmx(
    c,
    '/besprechungen/1/status',
    'meeting-table',
    '/besprechungen?status=Entwurf',
    {
      status: 'versendet',
    },
  );
  assert.equal(st.status, 200);
  assert.doesNotMatch(st.text, /<html/);
  assert.equal(one(c, 'SELECT sent_on FROM meetings').sent_on, TODAY);
  assert.equal((await c.post('/besprechungen/1/status', { status: 'quatsch' })).status, 404);

  // Bearbeiten zeigt die Teilnehmer vorausgewählt
  const edit = await c.get('/besprechungen/1/bearbeiten');
  assert.match(edit.text, /name="attendee" value="1" checked/);

  // Archivieren und Wiederherstellen
  assert.equal((await c.post('/besprechungen/1/archivieren')).status, 302);
  assert.doesNotMatch((await c.get('/besprechungen')).text, /href="\/besprechungen\/1"/);
  assert.match((await c.get('/besprechungen?archiv=1')).text, /Lenkungskreis/);
  await c.post('/besprechungen/1/wiederherstellen');
  assert.ok(!one(c, 'SELECT archived_at FROM meetings').archived_at);
});

test('Protokoll → Aufgaben, Entscheidungen, RAID in einem Schritt (Route, Verknüpfung, Anzeige)', async () => {
  const c = await setup();
  await c.post('/stakeholder/neu', { name: 'Anna', influence: 'H', interest: 'H' });
  await c.post('/besprechungen/neu', { title: 'Jour fixe', meeting_date: day(-1) });
  const form = await c.get('/besprechungen/1/uebernehmen');
  assert.equal(form.status, 200);
  assert.match(form.text, /name="t_title"/);
  assert.match(form.text, /data-action="add-row"/);
  assert.doesNotMatch(form.text, /onclick=|style="/);

  const res = await c.post('/besprechungen/1/uebernehmen', {
    t_title: ['Freigabe einholen', 'Schulung planen', ''],
    t_resp: ['1', '', ''],
    t_due: [day(7), '', ''],
    d_title: ['Hosting', ''],
    d_decider: ['1', ''],
    d_text: ['Wir nehmen Variante B.', ''],
    r_type: ['risk', 'dependency'],
    r_title: ['Lieferant liefert spät', 'Firewall-Freigabe'],
    r_resp: ['', '1'],
    r_due: ['', day(14)],
  });
  assert.equal(res.status, 302);
  assert.equal(res.headers.location, '/besprechungen/1#entstanden');
  assert.equal(all(c, 'SELECT * FROM tasks').length, 2);
  assert.equal(one(c, 'SELECT * FROM decisions').status, 'beschlossen');
  assert.deepEqual(
    all(c, 'SELECT code, type FROM raid_items ORDER BY id').map((r) => `${r.code}/${r.type}`),
    ['R-001/risk', 'D-001/dependency'],
  );
  // Flash-Meldung und Anzeige am Protokoll
  const page = await c.get('/besprechungen/1');
  assert.match(page.text, /2 Aufgaben, 1 Entscheidung, 2 RAID-Einträge angelegt/);
  assert.match(page.text, /Freigabe einholen/);
  assert.match(page.text, /Aus diesem Protokoll entstanden/);
  assert.match(page.text, /Variante B|Hosting/);
  // Rückverweis an der Aufgabe
  const task = await c.get('/aufgaben/1');
  assert.match(task.text, /BP-001/);
  // Protokoll in der Liste: Anzahl der entstandenen Objekte
  assert.match((await c.get('/besprechungen')).text, /<td>5<\/td>/);
});

test('Protokoll-Übernahme: bei Fehlern wird nichts angelegt, Eingaben bleiben erhalten', async () => {
  const c = await setup();
  await c.post('/besprechungen/neu', { title: 'Jour fixe', meeting_date: day(-1) });
  const res = await c.post('/besprechungen/1/uebernehmen', {
    t_title: ['Gut', 'Schlecht'],
    t_resp: ['', ''],
    t_due: ['', 'kein-datum'],
    d_title: ['Frage'],
    d_decider: ['999'],
    d_text: [''],
    r_type: ['risk'],
    r_title: ['Risiko'],
    r_resp: [''],
    r_due: [''],
  });
  assert.equal(res.status, 422);
  assert.match(res.text, /Es wurde <strong>nichts<\/strong> angelegt/);
  assert.match(res.text, /Aufgabe, Zeile 2/);
  assert.match(res.text, /Entscheidung, Zeile 1: Diese Person gibt es nicht/);
  assert.match(res.text, /value="Schlecht"/); // Eingaben bleiben
  assert.equal(all(c, 'SELECT * FROM tasks').length, 0);
  assert.equal(all(c, 'SELECT * FROM decisions').length, 0);
  assert.equal(all(c, 'SELECT * FROM raid_items').length, 0);
  assert.equal(all(c, 'SELECT * FROM links').length, 0);
  // komplett leer: Hinweis statt Anlage
  const empty = await c.post('/besprechungen/1/uebernehmen', {
    t_title: ['', ''],
    r_title: [''],
    r_type: ['risk'],
  });
  assert.equal(empty.status, 302);
  assert.match(empty.headers.location, /uebernehmen$/);
  // archiviertes Protokoll nimmt nichts mehr auf
  await c.post('/besprechungen/1/archivieren');
  const arch = await c.post('/besprechungen/1/uebernehmen', { t_title: ['Neu'] });
  assert.equal(arch.status, 302);
  assert.equal(all(c, 'SELECT * FROM tasks').length, 0);
});

test('Projekttrennung: fremde Protokolle, Einträge und Abnahmen sind 404', async () => {
  const c = await setup();
  await c.post('/besprechungen/neu', { title: 'Intern', meeting_date: day(-1) });
  await c.post('/tagebuch/neu', { kind: 'tag', entry_date: TODAY, body: 'geheim' });
  await c.post('/meilensteine/neu', { title: 'M' });
  await c.post('/abnahmen/neu', { milestone_id: '1' });
  await c.post('/projekte', { name: 'Zweites' });
  const p2 = one(c, "SELECT id FROM projects WHERE name = 'Zweites'").id;
  await c.post(`/projekte/${p2}/wechseln`);
  for (const url of [
    '/besprechungen/1',
    '/tagebuch/1',
    '/abnahmen/1',
    '/besprechungen/1/uebernehmen',
  ])
    assert.equal((await c.get(url)).status, 404, url);
  assert.equal((await c.post('/besprechungen/1/uebernehmen', { t_title: ['x'] })).status, 404);
  assert.equal((await c.post('/tagebuch/1/ergaenzen', { body: 'x' })).status, 404);
  // Abnahme für Meilenstein eines anderen Projekts
  const res = await c.post('/abnahmen/neu', { milestone_id: '1' });
  assert.equal(res.status, 422);
  assert.match(res.text, /Diesen Meilenstein gibt es nicht/);
  assert.doesNotMatch((await c.get('/tagebuch')).text, /geheim/);
});

test('Tagebuch: Pflicht, nur ergänzbar (keine Bearbeiten-Route), Archiv mit Begründung', async () => {
  const c = await setup();
  const bad = await c.post('/tagebuch/neu', { kind: 'tag', entry_date: TODAY, body: '' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /mindestens einen Stichpunkt/);
  const res = await c.post('/tagebuch/neu', {
    kind: 'tag',
    entry_date: TODAY,
    body: 'Anruf\nSiehe R-001',
  });
  assert.equal(res.headers.location, '/tagebuch/1');
  // Es gibt keine Bearbeiten- oder Lösch-Route
  assert.equal((await c.get('/tagebuch/1/bearbeiten')).status, 404);
  assert.equal((await c.post('/tagebuch/1/bearbeiten', { body: 'neu' })).status, 404);
  assert.equal((await c.post('/tagebuch/1/loeschen')).status, 404);
  assert.equal(one(c, 'SELECT body FROM diary_entries').body, 'Anruf\nSiehe R-001');
  // Ergänzen
  assert.equal(
    (await c.post('/tagebuch/1/ergaenzen', { kind: 'Korrektur', body: '' })).status,
    422,
  );
  assert.equal(
    (await c.post('/tagebuch/1/ergaenzen', { kind: 'Korrektur', body: 'Es war R-002' })).status,
    302,
  );
  const show = await c.get('/tagebuch/1');
  assert.match(show.text, /Korrektur/);
  assert.match(show.text, /Es war R-002/);
  assert.match(show.text, /Anruf/); // Original bleibt sichtbar
  assert.equal(one(c, 'SELECT body FROM diary_entries').body, 'Anruf\nSiehe R-001');
  // Archivieren nur mit Begründung
  const noReason = await c.post('/tagebuch/1/archivieren', { reason: '' });
  assert.equal(noReason.status, 422);
  assert.match(noReason.text, /Begründung ist ein Pflichtfeld/);
  assert.ok(!one(c, 'SELECT archived_at FROM diary_entries').archived_at);
  assert.equal((await c.post('/tagebuch/1/archivieren', { reason: 'Doppelt' })).status, 302);
  const row = one(c, 'SELECT archived_at, archive_reason FROM diary_entries');
  assert.ok(row.archived_at);
  assert.equal(row.archive_reason, 'Doppelt');
  assert.match((await c.get('/tagebuch?archiv=1')).text, /Anruf/);
  assert.match((await c.get('/tagebuch/1')).text, /Begründung: Doppelt/);
});

test('Tagebuch-Liste: neueste oben, KW-Gruppen, Hinweis auf fehlenden Wochenrückblick', async (t) => {
  // Fester Mittwoch: Der Rückblick der laufenden Woche ist erst ab Freitag fällig,
  // sonst hinge das Ergebnis vom Wochentag des Testlaufs ab.
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 10, 25, 12, 0, 0) });
  const today = todayIso();
  const c = await setup();
  // ein Eintrag in der Vorwoche ohne Rückblick
  const lastWeek = addDays(today, -8);
  await c.post('/tagebuch/neu', { kind: 'tag', entry_date: lastWeek, body: 'Altes' });
  await c.post('/tagebuch/neu', { kind: 'tag', entry_date: today, body: 'Neues' });
  const list = await c.get('/tagebuch');
  assert.ok(list.text.indexOf('Neues') < list.text.indexOf('Altes'));
  assert.match(list.text, /Wochenrückblick fehlt für/);
  assert.match(list.text, /KW \d+ \/ \d{4}/);
  // Rückblick anlegen: ohne Inhalt ist es ein Fehler
  assert.equal(
    (await c.post('/tagebuch/neu', { kind: 'woche', entry_date: lastWeek })).status,
    422,
  );
  const ok = await c.post('/tagebuch/neu', {
    kind: 'woche',
    entry_date: lastWeek,
    ampel: 'gelb',
    achieved: 'Einiges',
  });
  assert.equal(ok.status, 302);
  assert.doesNotMatch((await c.get('/tagebuch')).text, /Wochenrückblick fehlt für/);
  assert.match((await c.get('/tagebuch?art=woche')).text, /Gefahr/); // Ampel mit Text
});

test('Abnahme: Kriterien übernehmen, Ergebnis setzt Meilensteinstatus, Prüfung und Mängel per Route', async () => {
  const c = await setup();
  await c.post('/stakeholder/neu', { name: 'Anna', influence: 'H', interest: 'H' });
  await c.post('/meilensteine/neu', {
    title: 'Pilot',
    status: 'in Arbeit',
    plan_date: day(10),
    acceptance_criteria: 'Login geht\nDaten migriert',
  });
  const form = await c.get('/abnahmen/neu?meilenstein=1');
  assert.match(form.text, /<option value="1" selected>M-01 Pilot/);
  const bad = await c.post('/abnahmen/neu', { acceptance_date: TODAY });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Bitte einen Meilenstein wählen/);

  const res = await c.post('/abnahmen/neu', {
    milestone_id: '1',
    acceptance_date: TODAY,
    acceptor: 'AG',
  });
  assert.equal(res.headers.location, '/abnahmen/1');
  assert.equal(one(c, 'SELECT status FROM milestones').status, 'in Abnahme');
  assert.equal(all(c, "SELECT * FROM acceptance_items WHERE kind = 'criterion'").length, 2);
  const show = await c.get('/abnahmen/1');
  assert.match(show.text, /Login geht/);
  assert.match(show.text, /in Abnahme/);

  // Prüfung speichern
  const items = all(c, 'SELECT id FROM acceptance_items ORDER BY id');
  const check = await c.post('/abnahmen/1/pruefung', {
    i_id: items.map((i) => String(i.id)),
    i_result: ['erfüllt', 'teilweise'],
    i_evidence: ['Testlauf 4', ''],
    i_remark: ['', 'fehlt Teil B'],
  });
  assert.equal(check.status, 302);
  assert.deepEqual(
    all(c, 'SELECT result FROM acceptance_items ORDER BY id').map((r) => r.result),
    ['erfüllt', 'teilweise'],
  );
  // Mangel erfassen, abhaken, validieren
  await c.post('/abnahmen/1/maengel', {
    text: 'Druck fehlt',
    severity: 'wesentlich',
    due_date: day(5),
    responsible_id: '1',
  });
  assert.equal(all(c, "SELECT * FROM acceptance_items WHERE kind = 'defect'").length, 1);
  await c.post('/abnahmen/1/maengel', { text: '' });
  await c.post('/abnahmen/1/maengel', { text: 'Fremd', responsible_id: '99' });
  assert.equal(all(c, "SELECT * FROM acceptance_items WHERE kind = 'defect'").length, 1);
  const defectId = one(c, "SELECT id FROM acceptance_items WHERE kind = 'defect'").id;
  await c.post(`/abnahmen/1/maengel/${defectId}/behoben`);
  assert.equal(one(c, 'SELECT done FROM acceptance_items WHERE id = ?', defectId).done, 1);
  assert.equal((await c.post('/abnahmen/1/maengel/9999/behoben')).status, 404);
  assert.equal((await c.post('/abnahmen/1/positionen/abc/entfernen')).status, 404);

  // Ergebnis per Inline-Select: abgenommen mit Mängeln -> Meilenstein abgenommen, Retro-Hinweis
  const st = await htmx(c, '/abnahmen/1/status', 'acceptance-table', '/abnahmen', {
    status: 'mit Mängeln',
  });
  assert.equal(st.status, 200);
  assert.equal(one(c, 'SELECT status FROM milestones').status, 'abgenommen');
  const after = await c.get('/abnahmen/1');
  assert.match(after.text, /Retro zu M-01 anlegen/);
  assert.match((await c.get('/meilensteine/1')).text, /Abnahme durchführen/);
  assert.match((await c.get('/meilensteine/1')).text, /AB-001/);

  // Bearbeiten: Ergebnis ändern -> Flash nennt den Meilenstein
  const form2 = await c.get('/abnahmen/1/bearbeiten');
  assert.match(form2.text, /Der Meilenstein steht nach dem Anlegen fest/);
  const upd = await c.post('/abnahmen/1/bearbeiten', {
    milestone_id: '77',
    result: 'nicht abgenommen',
    reject_reason: 'Zu viele Fehler',
    new_date: day(20),
  });
  assert.equal(upd.status, 302);
  assert.equal(one(c, 'SELECT status FROM milestones').status, 'in Arbeit');
  assert.equal(one(c, 'SELECT milestone_id FROM acceptances').milestone_id, 1);
  // Der Meilensteinstatus ändert sich mit, der Verlauf der Abnahme nennt das
  const hist = await c.get('/verlauf/acceptance/1');
  assert.match(hist.text, /Meilenstein M-01 [^<]*geändert/);
  assert.match(hist.text, /<dt>Status<\/dt>/);

  // Archivierte Abnahme: Positionen sind gesperrt
  await c.post('/abnahmen/1/archivieren');
  const before = all(c, 'SELECT * FROM acceptance_items').length;
  await c.post('/abnahmen/1/kriterien', { text: 'Neu' });
  assert.equal(all(c, 'SELECT * FROM acceptance_items').length, before);
});

test('Meilensteinseite zeigt Abnahme und Retro, Aufgabe lässt sich aus der Abnahme anlegen', async () => {
  const c = await setup();
  await c.post('/meilensteine/neu', { title: 'Pilot' });
  await c.post('/abnahmen/neu', { milestone_id: '1', result: 'abgenommen' });
  const ms = await c.get('/meilensteine/1');
  assert.match(ms.text, /Abnahme und Retro/);
  assert.match(ms.text, /Retro anlegen/);
  assert.match(ms.text, /Nach einer Abnahme gehören 30 Minuten Retro/);
  const form = await c.get('/aufgaben/neu?von=acceptance:1');
  assert.match(form.text, /AB-001/);
  const res = await c.post('/aufgaben/neu', { title: 'Mangel beheben', von: 'acceptance:1' });
  assert.equal(res.status, 302);
  assert.match((await c.get('/abnahmen/1')).text, /Mangel beheben/);
});
