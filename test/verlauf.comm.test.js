// Lessons Learned, Kommunikationsplan, Glossar (M4, Etappe 3)
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createClient, recommendedIn } = require('./helpers');
const { addDays, todayIso } = require('../src/lib/format');
const comm = require('../src/services/comm');
const lessons = require('../src/services/lessons');
const glossary = require('../src/services/glossary');
const references = require('../src/services/references');
const { getHistory } = require('../src/services/history');
const { parseForm } = require('../src/lib/validate');

const TODAY = todayIso();
const day = (n) => addDays(TODAY, n);

async function setup() {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  return c;
}
const one = (c, sql, ...a) => c.db.prepare(sql).get(...a);
const all = (c, sql, ...a) => c.db.prepare(sql).all(...a);

test('Glossar: Markierung „empfohlen“ und Hinweise aus derselben Quelle', async () => {
  const c = await setup();
  const form = await c.get('/glossar/neu');
  assert.deepEqual(recommendedIn(form.text), Object.keys(glossary.RECOMMENDED));
  assert.match(form.text, /Wie mache ich es gut\?/);
  assert.match(form.text, /placeholder="z\. B\. /);
  await c.post('/glossar/neu', { term: 'SSO' });
  const g = one(c, 'SELECT * FROM glossary');
  const show = await c.get(`/glossar/${g.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Noch keine Bedeutung eingetragen\./);
});

test('Kommunikationsplan: Markierung „empfohlen“ und Hinweise aus derselben Quelle', async () => {
  const c = await setup();
  await c.post('/stakeholder/neu', { name: 'Dr. Marlene Vogt' });
  const s = one(c, 'SELECT * FROM stakeholders');
  for (const [url, keys] of [
    ['/kommunikation/termine/neu', comm.RECOMMENDED.event],
    ['/kommunikation/berichte/neu', comm.RECOMMENDED.report],
    [`/kommunikation/stakeholder/${s.id}`, comm.RECOMMENDED.stakeholder],
  ]) {
    const page = await c.get(url);
    assert.equal(page.status, 200, url);
    assert.deepEqual(recommendedIn(page.text).sort(), Object.keys(keys).sort(), url);
    assert.match(page.text, /Wie mache ich es gut\?/, url);
    assert.match(page.text, /placeholder="z\. B\. /, url);
  }
  await c.post('/kommunikation/termine/neu', { title: 'Teambesprechung' });
  const e = one(c, 'SELECT * FROM comm_events');
  const show = await c.get(`/kommunikation/termine/${e.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Kein Ziel \/ keine Agenda beschrieben\./);
});

const htmx = (c, url, target, currentUrl, body = {}) =>
  c.agent
    .post(url)
    .set('HX-Request', 'true')
    .set('HX-Target', target)
    .set('HX-Current-URL', `http://localhost:3000${currentUrl}`)
    .type('form')
    .send({ _csrf: c.token, ...body });

test('Etappe-3-Seiten rendern leer, Navigation zeigt die Module, unbekannte IDs sind 404', async () => {
  const c = await setup();
  for (const url of [
    '/lessons',
    '/lessons?art=retro&kategorie=Technik&gruppe=meilenstein&sort=title',
    '/lessons/neu',
    '/lessons/neu?art=retro',
    '/kommunikation',
    '/kommunikation/termine',
    '/kommunikation/termine/neu',
    '/kommunikation/berichte',
    '/kommunikation/berichte?sicht=faellig&sort=last',
    '/kommunikation/berichte/neu',
    '/kommunikation/stakeholder',
    '/kommunikation/stakeholder?luecken=1',
    '/glossar',
    '/glossar?q=api&buchstabe=A',
    '/glossar/neu',
  ]) {
    const res = await c.get(url);
    assert.ok([200, 302].includes(res.status), `${url} ${res.status}`);
  }
  for (const url of [
    '/lessons/9',
    '/kommunikation/termine/9',
    '/kommunikation/berichte/9',
    '/kommunikation/stakeholder/9',
    '/glossar/9',
  ])
    assert.equal((await c.get(url)).status, 404, url);
  const home = (await c.get('/')).text;
  for (const href of ['/lessons', '/kommunikation/termine', '/glossar'])
    assert.match(home, new RegExp(`href="${href}"`));
  assert.match((await c.get('/lessons')).text, /Noch keine Lessons Learned/);
  assert.match((await c.get('/glossar')).text, /Noch keine Begriffe/);
  assert.match((await c.get('/kommunikation/termine')).text, /Noch keine Regeltermine/);
});

test('Schreibende Anfragen ohne CSRF-Token werden abgelehnt', async () => {
  const c = await setup();
  const agent = request.agent(c.app).set('Host', 'localhost:3000');
  for (const url of [
    '/lessons/neu',
    '/glossar/neu',
    '/kommunikation/termine/neu',
    '/kommunikation/berichte/neu',
    '/kommunikation/stakeholder/1',
  ])
    assert.equal(
      (await agent.post(url).type('form').send({ title: 'x', term: 'x' })).status,
      403,
      url,
    );
  assert.equal(all(c, 'SELECT * FROM glossary').length, 0);
});

// --- Lessons Learned ---
test('Lessons Learned: Erkenntnis und Retro anlegen, Validierung, Hinweise, Meilensteinbezug', async () => {
  const c = await setup();
  await c.post('/meilensteine/neu', { title: 'Pilot' });
  const bad = await c.post('/lessons/neu', { title: '', lesson_date: '' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Der Titel ist ein Pflichtfeld/);
  assert.match(bad.text, /Das Datum ist ein Pflichtfeld/);
  assert.equal(
    (await c.post('/lessons/neu', { title: 'x', lesson_date: TODAY, milestone_id: '99' })).status,
    422,
  );

  const res = await c.post('/lessons/neu', {
    title: 'Spezifikation kam zu spät',
    lesson_date: TODAY,
    kind: 'lesson',
    category: 'Zusammenarbeit mit Zulieferern',
    went_bad: 'Lieferant verspätet',
    milestone_id: '1',
  });
  assert.equal(res.headers.location, '/lessons/1');
  const show = await c.get('/lessons/1');
  assert.match(show.text, /LL-001/);
  assert.match(show.text, /Zu „Was lief schlecht\?“ fehlt die Ursache/);
  assert.match(show.text, /Keine Empfehlung für künftige Projekte/);
  assert.match(show.text, /M-01 Pilot/);

  // Retro aus dem Meilenstein: Titel und Meilenstein sind vorbelegt
  const form = await c.get('/lessons/neu?art=retro&meilenstein=1');
  assert.match(form.text, /value="Retro M-01 Pilot"/);
  assert.match(form.text, /<option value="1" selected>M-01 Pilot/);
  const retro = await c.post('/lessons/neu', {
    title: 'Retro M-01',
    lesson_date: TODAY,
    kind: 'retro',
    milestone_id: '1',
    went_well: 'Team',
  });
  assert.equal(retro.status, 302);
  assert.match((await c.get('/lessons/2')).text, /Keine Maßnahmen vereinbart/);
  assert.equal(one(c, "SELECT COUNT(*) AS n FROM lessons WHERE kind = 'retro'").n, 1);

  // Maßnahme als Aufgabe: Verknüpfung zeigt sich an Erkenntnis und Liste
  const task = await c.post('/aufgaben/neu', { title: 'Termine im Vertrag', von: 'lesson:2' });
  assert.equal(task.status, 302);
  assert.match((await c.get('/lessons/2')).text, /Termine im Vertrag/);
  assert.match((await c.get('/lessons')).text, /<td>1<\/td>\s*<\/tr>/);

  // Filter in der URL
  const retros = await c.get('/lessons?art=retro');
  assert.match(retros.text, /Retro M-01/);
  assert.doesNotMatch(retros.text, /href="\/lessons\/1"/);
  assert.match(
    (await c.get('/lessons?gruppe=meilenstein')).text,
    /M-01 Pilot <span class="small muted">\(2\)/,
  );
  assert.doesNotMatch((await c.get('/lessons?q=nichtda')).text, /Retro M-01/);

  // Bearbeiten, Verlauf, Archiv
  const upd = await c.post('/lessons/1/bearbeiten', {
    title: 'Spezifikation kam zu spät',
    lesson_date: TODAY,
    kind: 'lesson',
    recommendation: 'Termine mit Konventionalstrafe',
  });
  assert.equal(upd.status, 302);
  assert.ok(
    getHistory(c.db, 'lesson', 1).some((h) => h.field === 'Empfehlung für künftige Projekte'),
  );
  assert.equal((await c.post('/lessons/1/archivieren')).status, 302);
  assert.match((await c.get('/lessons?archiv=1')).text, /Spezifikation kam zu spät/);
});

test('Lessons Learned: Hinweis auf abgenommene Meilensteine ohne Retro', async () => {
  const c = await setup();
  await c.post('/meilensteine/neu', { title: 'Pilot', status: 'abgenommen' });
  assert.match((await c.get('/lessons')).text, /noch keine Retro/);
  assert.deepEqual(
    lessons.milestonesWithoutRetro(c.db, 1).map((m) => m.code),
    ['M-01'],
  );
  await c.post('/lessons/neu', {
    title: 'Retro',
    lesson_date: TODAY,
    kind: 'retro',
    milestone_id: '1',
  });
  assert.deepEqual(lessons.milestonesWithoutRetro(c.db, 1), []);
  assert.doesNotMatch((await c.get('/lessons')).text, /noch keine Retro/);
});

// --- Glossar ---
test('Glossar: anlegen, durchsuchen (Begriff und Definition), Buchstaben, Duplikate, Archiv', async () => {
  const c = await setup();
  assert.equal((await c.post('/glossar/neu', { term: '' })).status, 422);
  for (const [term, definition] of [
    ['API', 'Application Programming Interface'],
    ['Staging', 'Testumgebung, die der Produktion ähnlich ist'],
    ['Äther', 'Ein Sonderfall für die Sortierung'],
    ['2FA', ''],
    ['api', 'zweiter Eintrag'],
  ])
    assert.equal((await c.post('/glossar/neu', { term, definition })).status, 302);
  assert.equal(one(c, 'SELECT code FROM glossary WHERE term = ?', 'API').code, 'G-001');

  const list = await c.get('/glossar');
  assert.match(list.text, /API/);
  // Suche über Begriff und Definition
  assert.match((await c.get('/glossar?q=testumgebung')).text, /Staging/);
  assert.doesNotMatch((await c.get('/glossar?q=testumgebung')).text, /Application Programming/);
  assert.match((await c.get('/glossar?q=staging')).text, /Staging/);
  // Buchstabenfilter inkl. Umlaut und "#"
  const a = (await c.get('/glossar?buchstabe=A')).text;
  assert.match(a, /Äther/);
  assert.doesNotMatch(a, /href="\/glossar\/2"/); // Staging steht unter S
  assert.match((await c.get('/glossar?buchstabe=%23')).text, /2FA/);
  // Hinweise: Duplikat und fehlende Bedeutung
  assert.match(list.text, /Dieser Begriff steht mehrfach im Glossar/);
  assert.match((await c.get('/glossar/4')).text, /Noch keine Bedeutung eingetragen/);
  // Archiv
  await c.post('/glossar/5/archivieren');
  assert.doesNotMatch((await c.get('/glossar')).text, /zweiter Eintrag/);
  assert.match((await c.get('/glossar?archiv=1')).text, /zweiter Eintrag/);
  assert.ok(getHistory(c.db, 'glossary_term', 5).some((h) => h.field === 'Archiv'));
});

test('Glossar: Sortierung nach Begriff (deutsch, ohne Groß-/Kleinschreibung), Buchstaben, Verweise', async () => {
  const c = await setup();
  for (const term of ['zebra', 'Ähre', 'Apfel', '1A'])
    glossary.create(c.db, 1, parseForm(glossary.glossarySchema, { term }).data);
  assert.deepEqual(
    glossary.listItems(c.db, 1).map((g) => g.term),
    ['1A', 'Ähre', 'Apfel', 'zebra'].sort((x, y) => new Intl.Collator('de').compare(x, y)),
  );
  assert.deepEqual(glossary.letters(c.db, 1), ['A', 'Z', '#']);
  assert.equal(glossary.letterOf('äpfel'), 'A'); // Umlaut zählt zum Grundbuchstaben
  assert.equal(glossary.letterOf('  über'), 'U');
  assert.equal(glossary.letterOf('2FA'), '#');
  // Textverweis auf G-001 in einem Tagebucheintrag
  await c.post('/tagebuch/neu', { kind: 'tag', entry_date: TODAY, body: 'Begriff G-001 geklärt' });
  assert.deepEqual(
    references.forEntity(c.db, 1, 'glossary_term', 1).mentioned.map((r) => r.type),
    ['diary_entry'],
  );
});

// --- Kommunikationsplan: Regeltermine ---
test('Regeltermine: anlegen, Protokoll daraus anlegen, zuletzt abgehalten', async () => {
  const c = await setup();
  const bad = await c.post('/kommunikation/termine/neu', { title: '', duration_min: 'abc' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Der Termin ist ein Pflichtfeld/);
  const res = await c.post('/kommunikation/termine/neu', {
    title: 'Teambesprechung',
    rhythm: 'wöchentlich',
    duration_min: '30',
    participants: 'Kernteam',
    leader: 'PL',
    recorder: 'rotierend',
  });
  assert.equal(res.headers.location, '/kommunikation/termine/1');
  assert.equal(one(c, 'SELECT code FROM comm_events').code, 'RT-01');
  assert.equal(
    (await c.post('/kommunikation/termine/neu', { title: 'x', rhythm: 'täglich' })).status,
    422,
  );

  // Protokoll aus Regeltermin: vorbelegt
  const form = await c.get('/besprechungen/neu?termin=1');
  assert.match(form.text, /value="Teambesprechung"/);
  assert.match(form.text, /<option value="1" selected>RT-01 Teambesprechung/);
  const m = await c.post('/besprechungen/neu', {
    title: 'Teambesprechung KW 1',
    meeting_date: day(-2),
    event_id: '1',
  });
  assert.equal(m.status, 302);
  const show = await c.get('/kommunikation/termine/1');
  assert.match(show.text, new RegExp(`${day(-2).slice(8, 10)}\\.${day(-2).slice(5, 7)}\\.`));
  assert.match(show.text, /1 Protokoll/);
  assert.match((await c.get('/besprechungen?termin=1')).text, /Teambesprechung KW 1/);
  // Hinweise für fehlende Angaben
  await c.post('/kommunikation/termine/neu', { title: 'Lenkungskreis' });
  assert.match((await c.get('/kommunikation/termine/2')).text, /Kein Rhythmus festgelegt/);
  // Archiv
  await c.post('/kommunikation/termine/2/archivieren');
  assert.doesNotMatch(
    (await c.get('/kommunikation/termine')).text,
    /href="\/kommunikation\/termine\/2"/,
  );
});

// --- Kommunikationsplan: Berichtswesen ---
test('Berichtswesen: fälliger Bericht wird angezeigt, "Versendet" setzt das Datum und beruhigt den Hinweis', async () => {
  const c = await setup();
  await c.post('/stakeholder/neu', { name: 'Anna', influence: 'H', interest: 'H' });
  const bad = await c.post('/kommunikation/berichte/neu', { title: '', interval_days: '0' });
  assert.equal(bad.status, 422);
  assert.equal(
    (await c.post('/kommunikation/berichte/neu', { title: 'x', sender_id: '99' })).status,
    422,
  );
  await c.post('/kommunikation/berichte/neu', {
    title: 'Statusbericht',
    recipients: 'Auftraggeber',
    rhythm: 'alle 2 Wochen',
    sender_id: '1',
    last_sent: day(-20),
  });
  await c.post('/kommunikation/berichte/neu', { title: 'Kurzinfo', rhythm: 'bei Bedarf' });
  await c.post('/kommunikation/berichte/neu', {
    title: 'Technischer Bericht',
    rhythm: 'monatlich',
    interval_days: '7',
    last_sent: day(-3),
  });
  assert.deepEqual(
    all(c, 'SELECT code FROM comm_reports ORDER BY id').map((r) => r.code),
    ['BR-01', 'BR-02', 'BR-03'],
  );
  const list = await c.get('/kommunikation/berichte');
  assert.match(list.text, /Seit 6 Tagen fällig/);
  // Reihenfolge: überfällig zuerst, "kein Rhythmus" zuletzt (nur in der Tabelle, nicht im Hilfetext)
  const table = list.text.slice(list.text.indexOf('<table'));
  assert.ok(table.indexOf('Statusbericht') < table.indexOf('Technischer Bericht'));
  assert.ok(table.indexOf('Technischer Bericht') < table.indexOf('Kurzinfo'));
  // Hinweis auf allen Tabs
  for (const url of ['/kommunikation/termine', '/kommunikation/stakeholder']) {
    const page = (await c.get(url)).text;
    assert.match(page, /Ein Bericht ist fällig/, url);
    assert.match(page, /Berichtswesen \(1 fällig\)/, url);
  }
  const due = (await c.get('/kommunikation/berichte?sicht=faellig')).text;
  assert.doesNotMatch(due.slice(due.indexOf('<table')), /Kurzinfo/);
  // Kurzinfo ohne Rhythmus nie fällig; Hinweis erklärt das
  assert.match(
    (await c.get('/kommunikation/berichte/2')).text,
    /Der Bericht wird nie als fällig gemeldet/,
  );

  // Inline "Versendet" per htmx: Liste rendert neu, Datum heute, Hinweis weg
  const st = await htmx(
    c,
    '/kommunikation/berichte/1/versendet',
    'report-table',
    '/kommunikation/berichte',
  );
  assert.equal(st.status, 200);
  assert.doesNotMatch(st.text, /<html/);
  assert.equal(one(c, 'SELECT last_sent FROM comm_reports WHERE id = 1').last_sent, TODAY);
  assert.ok(getHistory(c.db, 'comm_report', 1).some((h) => h.field === 'Zuletzt versendet'));
  assert.doesNotMatch((await c.get('/kommunikation/termine')).text, /Ein Bericht ist fällig/);
  // ohne htmx: zurück zur Seite
  const plain = await c.post('/kommunikation/berichte/1/versendet');
  assert.equal(plain.status, 302);
  assert.equal((await c.post('/kommunikation/berichte/99/versendet')).status, 404);
});

test('Berichte: Fälligkeit im Service (Rhythmus, Überschreibung, nie versendet)', async () => {
  const c = await setup();
  const mk = (over) =>
    comm.reports.create(c.db, 1, parseForm(comm.reportSchema, { title: 'B', ...over }).data);
  const a = mk({ rhythm: 'wöchentlich', last_sent: day(-7) });
  const b = mk({ rhythm: 'wöchentlich', interval_days: '30', last_sent: day(-7) });
  const n = mk({ rhythm: 'alle 2 Wochen' });
  const get = (id) => comm.getReport(c.db, 1, id, TODAY);
  assert.equal(get(a).due.state, 'bald'); // heute fällig
  assert.equal(get(b).due.state, 'ok'); // 30 Tage überschrieben
  assert.equal(get(b).intervalDays, 30);
  assert.equal(get(n).due.state, 'ok'); // neu angelegt: Anlage + 14 Tage
  assert.match(get(n).due.text, /Nächster Versand bis/);
  // Anlagedatum liegt in der Vergangenheit -> nie versendet und überfällig
  c.db
    .prepare('UPDATE comm_reports SET created_at = ? WHERE id = ?')
    .run(`${day(-20)} 08:00:00`, n);
  assert.equal(get(n).due.state, 'ueberfaellig');
  assert.match(get(n).due.text, /noch nie versendet/);
  assert.deepEqual(
    comm.dueReports(c.db, 1, TODAY).map((r) => r.id),
    [n, a],
  );
  // Projekttrennung
  assert.equal(comm.getReport(c.db, 2, a, TODAY), null);
  assert.deepEqual(comm.dueReports(c.db, 2, TODAY), []);
});

// --- Kommunikationsplan: je Stakeholder ---
test('Kommunikation je Stakeholder: Lücken sichtbar, speichern, Verlauf am Stakeholder, Projekttrennung', async () => {
  const c = await setup();
  await c.post('/stakeholder/neu', { name: 'Anna', influence: 'H', interest: 'H' });
  await c.post('/stakeholder/neu', { name: 'Bernd', influence: 'M', interest: 'M' });
  const list = await c.get('/kommunikation/stakeholder');
  assert.match(list.text, /Noch keine Kommunikation festgelegt/);
  assert.match(list.text, /Je Stakeholder \(2 mit Lücken\)/);
  assert.equal((await c.get('/kommunikation/stakeholder/1')).status, 200);

  const bad = await c.post('/kommunikation/stakeholder/1', { responsible_id: '99' });
  assert.equal(bad.status, 422);
  assert.equal(all(c, 'SELECT * FROM comm_stakeholder').length, 0);
  const res = await c.post('/kommunikation/stakeholder/1', {
    info_need: 'Status, Risiken',
    channel: 'persönlich + Bericht',
    rhythm: 'alle 2 Wochen',
    responsible_id: '2',
  });
  assert.equal(res.status, 302);
  assert.equal(all(c, 'SELECT * FROM comm_stakeholder').length, 1);
  const after = (await c.get('/kommunikation/stakeholder')).text;
  assert.match(after, /persönlich \+ Bericht/);
  assert.match(after, /Je Stakeholder \(1 mit Lücken\)/);
  // erneutes Speichern ändert dieselbe Zeile
  await c.post('/kommunikation/stakeholder/1', {
    info_need: 'Status, Risiken',
    channel: 'Mail',
    rhythm: 'monatlich',
    responsible_id: '2',
  });
  assert.equal(all(c, 'SELECT * FROM comm_stakeholder').length, 1);
  const hist = getHistory(c.db, 'stakeholder', 1).filter((h) =>
    h.field.startsWith('Kommunikation'),
  );
  assert.ok(
    hist.some(
      (h) =>
        h.field === 'Kommunikation: Kanal' &&
        h.old_value === 'persönlich + Bericht' &&
        h.new_value === 'Mail',
    ),
  );
  assert.ok(
    hist.some((h) => h.field === 'Kommunikation: Verantwortlich' && /S-02 Bernd/.test(h.new_value)),
  );
  // nur Lücken: Anna ist vollständig, Bernd nicht
  const gaps = (await c.get('/kommunikation/stakeholder?luecken=1')).text;
  assert.match(gaps, /Bernd/);
  assert.doesNotMatch(gaps, /monatlich/);
  // fremdes Projekt
  await c.post('/projekte', { name: 'Zweites' });
  await c.post('/projekte/2/wechseln');
  assert.equal((await c.get('/kommunikation/stakeholder/1')).status, 404);
  assert.equal((await c.post('/kommunikation/stakeholder/1', { channel: 'x' })).status, 404);
  assert.equal(
    comm.saveStakeholderComm(c.db, 2, 1, {
      info_need: '',
      channel: '',
      rhythm: '',
      responsible_id: null,
    }),
    false,
  );
});

test('Neue Objekttypen sind in der REGISTRY: Verknüpfen per ID und "Erwähnt in"', async () => {
  const c = await setup();
  await c.post('/glossar/neu', { term: 'RACI', definition: 'Matrix' });
  await c.post('/kommunikation/termine/neu', { title: 'Lenkungskreis' });
  await c.post('/kommunikation/berichte/neu', { title: 'Statusbericht' });
  await c.post('/lessons/neu', { title: 'Erkenntnis', lesson_date: TODAY });
  await c.post('/besprechungen/neu', {
    title: 'Jour fixe',
    meeting_date: TODAY,
    results: 'Siehe LL-001 und RT-01',
  });
  for (const code of ['G-001', 'RT-01', 'BR-01', 'LL-001', 'BP-001']) {
    const ref = references.resolveCode(c.db, 1, code);
    assert.ok(ref, code);
    assert.ok(ref.url.startsWith('/'));
  }
  const link = await c.post('/verknuepfungen', {
    from_type: 'comm_report',
    from_id: '1',
    code: 'RT-01',
    back: '/kommunikation/berichte/1',
  });
  assert.equal(link.status, 302);
  assert.deepEqual(
    references.forEntity(c.db, 1, 'comm_event', 1).mentioned.map((r) => r.code),
    ['BP-001', 'BR-01'],
  );
  assert.deepEqual(
    references.forEntity(c.db, 1, 'lesson', 1).mentioned.map((r) => r.code),
    ['BP-001'],
  );
});
