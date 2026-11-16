// M5, Etappe 3: Wochenreview, Einarbeitung/Übergabe, Heads-up
const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient, createTestDb } = require('./helpers');
const { parseForm } = require('../src/lib/validate');
const { addDays, todayIso } = require('../src/lib/format');
const projects = require('../src/services/projects');
const review = require('../src/services/review');
const handover = require('../src/services/handover');
const cockpit = require('../src/services/cockpit');
const gaps = require('../src/services/gaps');
const secrets = require('../src/lib/secrets');
const tasks = require('../src/services/tasks');
const raid = require('../src/services/raid');
const decisions = require('../src/services/decisions');
const ms = require('../src/services/milestones');
const changes = require('../src/services/changes');
const suppliers = require('../src/services/suppliers');
const deliveries = require('../src/services/deliveries');
const comm = require('../src/services/comm');

const TODAY = '2026-06-15';
const form = (schema, body) => {
  const r = parseForm(schema, body);
  assert.ok(r.data, JSON.stringify(r.errors));
  return r.data;
};
function setup() {
  const { db } = createTestDb();
  const pid = projects.createProject(db, { name: 'Test', client: 'ACME', manager: 'PL' });
  db.prepare(
    'UPDATE projects SET budget_total = 100000, effort_internal_pt = 200 WHERE id = ?',
  ).run(pid);
  return { db, pid, project: () => projects.getProject(db, pid) };
}

// ---------- Review: Service ----------
test('Review-Checkliste: zehn Punkte aus dem Handbuch, jeder mit Link', () => {
  assert.equal(review.ITEMS.length, 10);
  assert.equal(new Set(review.ITEM_KEYS).size, 10);
  for (const i of review.ITEMS) assert.match(i.url, /^\//);
});

test('Review: Zahlen je Punkt aus den Daten (festes heute)', () => {
  const s = setup();
  const t = (title, due, extra = {}) =>
    tasks.create(s.db, s.pid, form(tasks.taskSchema, { title, due_date: due, ...extra }));
  t('Überfällig', '2026-06-10');
  t('Bald', '2026-06-20');
  t('Fern', '2026-08-01');
  raid.create(
    s.db,
    s.pid,
    form(raid.raidSchema, { type: 'risk', title: 'Hoch', probability: '3', impact: '3' }),
    TODAY,
  );
  decisions.create(s.db, s.pid, form(decisions.decisionSchema, { title: 'Ohne Frist' }), TODAY);
  changes.create(
    s.db,
    s.pid,
    form(changes.changeSchema, { title: 'Neu', status: 'beantragt' }),
    TODAY,
  );
  ms.createMilestone(
    s.db,
    s.pid,
    form(ms.milestoneSchema, { title: 'Pilot', plan_date: '2026-06-01' }),
  );
  const f = review.figures(s.db, s.project(), TODAY);
  assert.deepEqual(Object.keys(f).sort(), [...review.ITEM_KEYS].sort());
  assert.match(f.tasks14.text, /1 Aufgabe in den nächsten 14 Tagen fällig, 1 Aufgabe überfällig/);
  assert.equal(f.tasks14.level, 'warn');
  assert.match(
    f.raid.text,
    /1 offenes Risiko, 0 länger als 14 Tage nicht geprüft, 1 mit Risikowert ab 9/,
  );
  assert.match(
    f.overdue.text,
    /2 überfällig: 1 Aufgabe, 1 Meilenstein, 0 Lieferungen, 0 Entscheidungen/,
  );
  assert.equal(f.overdue.level, 'danger');
  assert.match(f.decisions.text, /1 offene Entscheidung, 0 überfällig, 1 ohne Frist/);
  assert.match(f.changes.text, /1 beantragte Änderung unbewertet/);
  assert.match(f.milestones.text, /1 Meilenstein rot/);
  assert.equal(f.milestones.level, 'danger');
  assert.match(f.status.text, /Gesamtampel: Plan verfehlt/);
  assert.match(f.diary.text, /Kein Wochenrückblick offen/);
  assert.match(f.backup.text, /nicht konfiguriert/);
  // Mehrzahl und Einzahl
  t('Noch eine', '2026-06-11');
  assert.match(review.figures(s.db, s.project(), TODAY).tasks14.text, /2 Aufgaben überfällig/);
});

test('Review: Durchlauf starten, abhaken, abschließen, Entwurf und Trend-Snapshot', () => {
  const s = setup();
  tasks.create(s.db, s.pid, form(tasks.taskSchema, { title: 'Erledigt', status: 'erledigt' }));
  tasks.create(
    s.db,
    s.pid,
    form(tasks.taskSchema, { title: 'Nächste Woche', due_date: '2026-06-18' }),
  );
  tasks.create(s.db, s.pid, form(tasks.taskSchema, { title: 'Verpasst', due_date: '2026-06-12' }));
  raid.create(s.db, s.pid, form(raid.raidSchema, { type: 'risk', title: 'Neues Risiko' }), TODAY);
  ms.createMilestone(
    s.db,
    s.pid,
    form(ms.milestoneSchema, { title: 'Pilot', plan_date: '2026-06-01' }),
  );

  assert.equal(review.currentRun(s.db, s.pid), null);
  const id = review.start(s.db, s.pid, TODAY);
  assert.equal(review.start(s.db, s.pid, TODAY), id); // höchstens ein offener Durchlauf
  assert.equal(review.currentRun(s.db, s.pid).open, true);

  assert.equal(review.toggle(s.db, s.pid, id, 'raid'), true);
  assert.equal(review.toggle(s.db, s.pid, id, 'tasks14'), true);
  assert.deepEqual(review.getRun(s.db, s.pid, id).checked, ['raid', 'tasks14']);
  assert.equal(review.toggle(s.db, s.pid, id, 'raid'), true); // wieder abwählen
  assert.deepEqual(review.getRun(s.db, s.pid, id).checked, ['tasks14']);
  assert.equal(review.toggle(s.db, s.pid, id, 'gibtesnicht'), false);
  assert.equal(review.toggle(s.db, s.pid, 9999, 'raid'), false);

  const done = review.complete(s.db, s.project(), id, TODAY);
  assert.equal(done.open, false);
  assert.equal(done.completed_on, TODAY);
  assert.equal(review.lastCompletedOn(s.db, s.pid), TODAY);
  // unvollständige Checkliste ist erlaubt
  assert.equal(done.checked.length, 1);
  // Snapshot der Ampeln für den Trend
  assert.equal(done.snapshot.termine, 'rot');
  assert.equal(done.snapshot.gesamt, 'rot');
  // vorbereiteter Wochenrückblick
  assert.equal(done.draft.kind, 'woche');
  assert.equal(done.draft.entry_date, TODAY);
  assert.equal(done.draft.ampel, 'rot');
  assert.match(done.draft.achieved, /Erledigt \(Aufgabe erledigt\)/);
  assert.match(done.draft.missed, /Verpasst \(fällig seit 12\.06\.2026\)/);
  assert.match(done.draft.next_week, /Nächste Woche \(bis 18\.06\.2026\)/);
  assert.match(done.draft.new_risks, /Neues Risiko \(Risiko\)/);
  // ein abgeschlossener Durchlauf ist unveränderlich und lässt sich nicht erneut abschließen
  assert.equal(review.toggle(s.db, s.pid, id, 'raid'), false);
  assert.equal(review.complete(s.db, s.project(), id, TODAY), null);
  // danach darf ein neuer Durchlauf starten
  assert.notEqual(review.start(s.db, s.pid, '2026-06-22'), id);
  // Trend: das Dashboard vergleicht jetzt mit der Review
  const t = cockpit.ampeln(s.db, s.project(), '2026-06-22');
  assert.equal(t.baseline.label, 'Wochenreview');
  assert.equal(t.ampeln.termine.trend.key, 'gleich');
});

test('Review fällig: nach 7 Tagen ok, danach Hinweis in Lücken & Hinweise und im Dashboard', () => {
  const s = setup();
  const id = review.start(s.db, s.pid, '2026-06-01');
  review.complete(s.db, s.project(), id, '2026-06-01');
  const hintsAt = (day) =>
    (gaps.collect(s.db, s.project(), day).modules.find((m) => m.key === 'pflege')?.items || [])
      .flatMap((i) => i.hints)
      .join(' ');
  assert.doesNotMatch(hintsAt('2026-06-08'), /Wochenreview/); // genau 7 Tage
  assert.match(hintsAt('2026-06-09'), /Letzte Wochenreview am 01\.06\.2026 \(vor 8 Tagen/);
  assert.equal(cockpit.build(s.db, s.project(), '2026-06-09').review.state, 'ueberfaellig');
  assert.equal(cockpit.build(s.db, s.project(), '2026-06-08').review.state, 'ok');
});

test('Review: Projekttrennung', () => {
  const s = setup();
  const other = projects.createProject(s.db, { name: 'Zwei', client: '', manager: '' });
  const id = review.start(s.db, s.pid, TODAY);
  assert.equal(review.getRun(s.db, other, id), null);
  assert.equal(review.toggle(s.db, other, id, 'raid'), false);
  assert.equal(review.currentRun(s.db, other), null);
  // jedes Projekt darf einen eigenen offenen Durchlauf haben
  assert.ok(review.start(s.db, other, TODAY));
  assert.equal(review.lastCompletedOn(s.db, other), null);
});

// ---------- Geheimnis-Erkennung ----------
test('Passwort-Erkennung: Warnung bei Zugangsdaten, nicht bei Fundorten', () => {
  const warn = [
    'Passwort: Sommer2024!',
    'password=hunter22',
    'Kennwort ist Geheim123',
    'Der Token: abcd1234efgh',
    'API-Key: sk_live_51Hxyz',
    'https://admin:geheim@wiki.example.com/start',
    'Authorization: Bearer abcdefghijklmnop1234567890',
    '-----BEGIN RSA PRIVATE KEY-----',
    'Key AbCd1234EfGh5678IjKl9012MnOp3456QrSt',
  ];
  for (const t of warn) assert.equal(secrets.looksLikeSecret(t), true, t);
  const ok = [
    '',
    'Passwortmanager, Tresor Projekt',
    'Passwort: im Tresor "Projekt"',
    'Passwort: liegt im Passwortmanager',
    'Passwort: wird vom IT-Betrieb vergeben',
    'Zugang über Herrn Müller (IT-Betrieb)',
    'https://wiki.example.com/projekte/mein-projekt-handbuch-2024-final-version',
    'Ticket-System JIRA, Zugang beim Teamlead beantragen',
    'Token siehe Vault',
  ];
  for (const t of ok) assert.equal(secrets.looksLikeSecret(t), false, t);
  assert.deepEqual(
    secrets.findSecrets([
      { label: 'Fundort', value: 'Passwort: abc12345' },
      { label: 'Notiz', value: 'Tresor' },
    ]),
    ['Fundort'],
  );
  const text = secrets.warningText(['Fundort', 'Notiz']);
  assert.match(text, /Die Felder „Fundort“, „Notiz“ enthalten/);
  assert.doesNotMatch(text, /abc12345/);
  assert.equal(secrets.warningText([]), '');
});

// ---------- Einarbeitung: Service ----------
test('Einarbeitung: Übersicht aus den Daten (Termine, Fälligkeiten, Eskalation, Zusagen)', () => {
  const s = setup();
  comm.events.create(
    s.db,
    s.pid,
    form(comm.eventSchema, {
      title: 'Teambesprechung',
      rhythm: 'wöchentlich',
      participants: 'Kernteam',
    }),
  );
  tasks.create(s.db, s.pid, form(tasks.taskSchema, { title: 'Bald', due_date: '2026-06-20' }));
  tasks.create(
    s.db,
    s.pid,
    form(tasks.taskSchema, { title: 'Überfällig', due_date: '2026-06-10' }),
  );
  tasks.create(s.db, s.pid, form(tasks.taskSchema, { title: 'Zu fern', due_date: '2026-09-30' }));
  ms.createMilestone(
    s.db,
    s.pid,
    form(ms.milestoneSchema, { title: 'Go-Live', plan_date: '2026-07-01' }),
  );
  raid.create(
    s.db,
    s.pid,
    form(raid.raidSchema, { type: 'risk', title: 'Größtes', probability: '4', impact: '4' }),
    TODAY,
  );
  raid.create(
    s.db,
    s.pid,
    form(raid.raidSchema, {
      type: 'dependency',
      title: 'Zugang Testsystem',
      status: 'zugesagt',
      promised_date: '2026-06-30',
      due_date: '2026-06-25',
    }),
    TODAY,
  );
  const sid = suppliers.create(
    s.db,
    s.pid,
    form(suppliers.supplierSchema, {
      name: 'Firma X',
      contact_name: 'Frau Meier',
      escalation_contact: 'Herr Boss',
    }),
  );
  deliveries.createDelivery(
    s.db,
    s.pid,
    form(deliveries.deliverySchema, {
      supplier_id: String(sid),
      title: 'Server',
      due_date: '2026-07-05',
      promised_date: '2026-07-10',
    }),
  );
  handover.createHandover(
    s.db,
    s.pid,
    form(handover.handoverSchema, {
      deputy: 'Vertretung',
      commitments: '- Herr X bekommt Testzugang bis Monatsende\n- Lieferant Y ist empfindlich',
    }),
  );
  const o = handover.overview(s.db, s.project(), TODAY);
  assert.equal(o.reading.length, 8);
  assert.equal(o.totalMinutes, 80);
  assert.equal(o.facts.goal, '');
  assert.equal(o.facts.risk.title, 'Größtes');
  assert.equal(o.facts.milestone.title, 'Go-Live');
  assert.equal(o.events[0].title, 'Teambesprechung');
  // Fälligkeiten: Überfälliges zuerst, 4-Wochen-Fenster (bis 13.07.), nichts darüber
  const titles = o.upcoming.map((u) => u.title);
  assert.deepEqual(titles.slice(0, 2), ['Überfällig', 'Bald']);
  assert.ok(
    titles.includes('Go-Live') && titles.includes('Zugang Testsystem') && titles.includes('Server'),
  );
  assert.ok(!titles.includes('Zu fern'));
  assert.equal(o.upcoming[0].overdue, true);
  assert.deepEqual(
    o.upcoming.map((u) => u.date),
    [...o.upcoming.map((u) => u.date)].sort(),
  );
  // Eskalation: Lieferant aus den Stammdaten, Auftraggeber aus dem Projekt
  assert.equal(o.escalation.suppliers[0].second, 'Herr Boss');
  assert.equal(o.escalation.rows[0].second, 'ACME');
  // Zusagen: aus Protokoll (ohne Aufzählungszeichen) und aus den Daten
  assert.deepEqual(o.commitments.manual, [
    'Herr X bekommt Testzugang bis Monatsende',
    'Lieferant Y ist empfindlich',
  ]);
  assert.ok(o.commitments.derived.some((c) => c.title === 'Zugang Testsystem'));
  assert.ok(o.commitments.derived.some((c) => c.kind === 'Lieferung'));
});

test('Einarbeitung: Fundorte und Protokoll mit Verlauf, Passwort-Verdacht, Archiv, Trennung', () => {
  const s = setup();
  const a = handover.createAccess(
    s.db,
    s.pid,
    form(handover.accessSchema, {
      system: 'Ticket-System',
      location: 'Passwortmanager, Tresor Projekt',
    }),
  );
  const b = handover.createAccess(
    s.db,
    s.pid,
    form(handover.accessSchema, { system: 'Repo', location: 'Passwort: Hunter2xyz' }),
  );
  const list = handover.listAccess(s.db, s.pid);
  assert.deepEqual(
    list.map((x) => x.system),
    ['Repo', 'Ticket-System'],
  );
  assert.deepEqual(list[0].secrets, ['Fundort']);
  assert.deepEqual(list[1].secrets, []);
  assert.equal(
    handover.updateAccess(s.db, s.pid, b, {
      system: 'Repo',
      location: 'Tresor',
      contact: '',
      notes: '',
    }),
    true,
  );
  assert.deepEqual(handover.getAccess(s.db, s.pid, b).location, 'Tresor');
  const log = s.db
    .prepare("SELECT * FROM change_log WHERE entity_type = 'access_note' AND entity_id = ?")
    .all(b);
  assert.ok(log.some((l) => l.field === 'Fundort' && l.new_value === 'Tresor'));

  handover.setAccessArchived(s.db, s.pid, a, true);
  assert.equal(handover.listAccess(s.db, s.pid).length, 1);
  assert.equal(handover.listAccess(s.db, s.pid, { archived: true }).length, 1);

  const other = projects.createProject(s.db, { name: 'Zwei', client: '', manager: '' });
  assert.equal(handover.getAccess(s.db, other, b), undefined);
  assert.equal(handover.listAccess(s.db, other).length, 0);
  assert.equal(
    handover.updateAccess(s.db, other, b, { system: 'x', location: '', contact: '', notes: '' }),
    false,
  );
  assert.equal(handover.setAccessArchived(s.db, other, b, true), false);

  // Schema: System ist Pflicht, Zeitraum muss stimmen
  assert.ok(parseForm(handover.accessSchema, { system: ' ' }).errors.system);
  assert.ok(
    parseForm(handover.handoverSchema, { period_from: '2026-07-10', period_to: '2026-07-01' })
      .errors.period_to,
  );
  assert.equal(parseForm(handover.handoverSchema, {}).errors, undefined);
});

// ---------- Routen ----------
const REAL_TODAY = todayIso();
const day = (n) => addDays(REAL_TODAY, n);
async function web() {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  return c;
}
const one = (c, sql, ...a) => c.db.prepare(sql).get(...a);
const htmx = (c, url, body = {}) =>
  c.agent
    .post(url)
    .set('HX-Request', 'true')
    .set('HX-Target', 'review-list')
    .type('form')
    .send({ _csrf: c.token, ...body });
const flashOf = (res) => {
  const raw = (res.headers['set-cookie'] || []).find((x) => /^flash=[^;]/.test(x));
  return raw ? JSON.parse(decodeURIComponent(raw.split(';')[0].slice(6))) : null;
};

test('Routen Review: Checkliste, Abhaken per htmx, Abschluss bereitet den Tagebucheintrag vor', async () => {
  const c = await web();
  await c.post('/aufgaben/neu', { title: 'Server bestellen', status: 'erledigt' });
  await c.post('/aufgaben/neu', { title: 'Konzept schreiben', due_date: day(3) });
  await c.post('/raid/neu', { type: 'risk', title: 'Neues Risiko' });

  let res = await c.get('/review');
  assert.equal(res.status, 200);
  assert.match(res.text, /Noch keine Wochenreview abgeschlossen/);
  assert.match(res.text, /Review starten/);
  assert.match(res.text, /Aufgaben der nächsten 14 Tage/);

  // ohne CSRF-Token
  assert.equal((await c.agent.post('/review/start').type('form').send({})).status, 403);

  assert.equal((await c.post('/review/start')).status, 302);
  res = await c.get('/review');
  assert.match(res.text, /0 von 10 Punkten abgehakt/);
  assert.match(res.text, /type="checkbox"/);
  assert.match(res.text, /href="\/aufgaben\?sicht=14tage"/);

  const run = one(c, 'SELECT id FROM review_runs');
  res = await htmx(c, `/review/${run.id}/punkt`, { key: 'raid' });
  assert.equal(res.status, 200);
  assert.match(res.text, /1 von 10 Punkten abgehakt/);
  assert.match(res.text, /id="rv-raid" checked/);
  assert.doesNotMatch(res.text, /<html/); // nur das Teilstück
  res = await htmx(c, `/review/${run.id}/punkt`, { key: 'raid' });
  assert.match(res.text, /0 von 10 Punkten abgehakt/);
  assert.equal((await htmx(c, `/review/${run.id}/punkt`, { key: 'unbekannt' })).status, 404);
  assert.equal((await htmx(c, '/review/9999/punkt', { key: 'raid' })).status, 404);
  await htmx(c, `/review/${run.id}/punkt`, { key: 'tasks14' });

  // Abschluss: Weiterleitung auf das vorbelegte Formular
  const done = await c.post(`/review/${run.id}/abschliessen`);
  assert.equal(done.status, 302);
  assert.equal(done.headers.location, `/tagebuch/neu?art=woche&review=${run.id}`);
  assert.equal(one(c, 'SELECT completed_on FROM review_runs').completed_on, REAL_TODAY);
  const formPage = await c.get(done.headers.location);
  assert.equal(formPage.status, 200);
  assert.match(formPage.text, /Vorbereitet aus der Wochenreview/);
  assert.match(formPage.text, /Server bestellen \(Aufgabe erledigt\)/);
  assert.match(formPage.text, /Konzept schreiben \(bis /);
  assert.match(
    formPage.text,
    /value="woche" selected|selected>Wochenrückblick|<option value="woche" selected/,
  );
  // der Entwurf ist editierbar und lässt sich speichern
  const save = await c.post('/tagebuch/neu', {
    kind: 'woche',
    entry_date: REAL_TODAY,
    ampel: 'gelb',
    achieved: '- Server bestellen (Aufgabe erledigt)\n- Ergänzung von mir',
  });
  assert.equal(save.status, 302);
  assert.match(
    one(c, "SELECT achieved FROM diary_entries WHERE kind = 'woche'").achieved,
    /Ergänzung von mir/,
  );

  // zweiter Abschluss und fremde/ungültige Durchläufe: 404
  assert.equal((await c.post(`/review/${run.id}/abschliessen`)).status, 404);
  res = await c.get(`/review/${run.id}`);
  assert.equal(res.status, 200);
  assert.match(res.text, /Abgeschlossen am/);
  assert.equal((await c.get('/review/9999')).status, 404);

  // Dashboard und Review-Seite kennen jetzt die Review; Trend-Vergleich ist da
  const home = await c.get('/');
  assert.match(home.text, /zuletzt aktualisiert \(Wochenreview\)/);
  assert.match(home.text, /Trend gegenüber Wochenreview/);
  res = await c.get('/review');
  assert.match(res.text, /Frühere Reviews/);
  assert.match(res.text, new RegExp(`href="/review/${run.id}"`));
});

test('Routen Review: Durchlauf eines anderen Projekts ist nicht erreichbar', async () => {
  const c = await web();
  await c.post('/review/start');
  const run = one(c, 'SELECT id FROM review_runs');
  await c.post('/projekte', { name: 'Zweit' });
  const second = one(c, "SELECT id FROM projects WHERE name = 'Zweit'").id;
  await c.post(`/projekte/${second}/wechseln`);
  assert.equal((await c.get(`/review/${run.id}`)).status, 404);
  assert.equal((await c.post(`/review/${run.id}/abschliessen`)).status, 404);
  assert.equal((await htmx(c, `/review/${run.id}/punkt`, { key: 'raid' })).status, 404);
  assert.match((await c.get('/review')).text, /Review starten/);
});

test('Routen Einarbeitung: Seite ohne Passwortfelder, Warnung bei Passwort-Verdacht', async () => {
  const c = await web();
  for (const url of [
    '/einarbeitung',
    '/einarbeitung?archiv=1',
    '/einarbeitung/uebergabe/neu',
    '/einarbeitung/zugaenge/neu',
  ]) {
    const res = await c.get(url);
    assert.equal(res.status, 200, url);
    assert.doesNotMatch(res.text, /type="password"/i, url);
    assert.doesNotMatch(res.text, /name="(password|passwort|kennwort|token|secret)/i, url);
  }
  assert.match(
    (await c.get('/einarbeitung')).text,
    /Keine Passwörter, Zugangsdaten oder Tokens speichern/,
  );
  assert.match((await c.get('/einarbeitung/zugaenge/neu')).text, /kein Passwort, nur der Fundort/);

  // Validierung und CSRF
  assert.equal(
    (await c.agent.post('/einarbeitung/zugaenge/neu').type('form').send({ system: 'x' })).status,
    403,
  );
  const bad = await c.post('/einarbeitung/zugaenge/neu', { system: '', location: 'bleibt' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Das System ist ein Pflichtfeld/);
  assert.match(bad.text, /value="bleibt"/);

  // normaler Fundort: keine Warnung
  const ok = await c.post('/einarbeitung/zugaenge/neu', {
    system: 'Ticket-System',
    location: 'Passwortmanager, Tresor Projekt',
    contact: 'IT-Betrieb',
  });
  assert.equal(ok.status, 302);
  assert.equal(flashOf(ok).type, 'ok');

  // Passwort-Verdacht: gespeichert, aber mit Warnung (keine Sperre), ohne den Wert zu wiederholen
  const warn = await c.post('/einarbeitung/zugaenge/neu', {
    system: 'Repository',
    location: 'Passwort: Sommer2024!',
  });
  assert.equal(warn.status, 302);
  const f = flashOf(warn);
  assert.equal(f.type, 'warn');
  assert.match(f.message, /Achtung/);
  assert.doesNotMatch(f.message, /Sommer2024/);
  assert.equal(one(c, "SELECT COUNT(*) AS n FROM access_notes WHERE system = 'Repository'").n, 1);
  const page = await c.get('/einarbeitung');
  assert.match(page.text, /sieht nach Passwort aus/);

  // Bearbeiten, Archivieren, Wiederherstellen
  const id = one(c, "SELECT id FROM access_notes WHERE system = 'Repository'").id;
  assert.equal((await c.get(`/einarbeitung/zugaenge/${id}/bearbeiten`)).status, 200);
  assert.equal(
    (
      await c.post(`/einarbeitung/zugaenge/${id}/bearbeiten`, {
        system: 'Repository',
        location: 'Tresor',
      })
    ).status,
    302,
  );
  assert.doesNotMatch((await c.get('/einarbeitung')).text, /sieht nach Passwort aus/);
  await c.post(`/einarbeitung/zugaenge/${id}/archivieren`);
  assert.doesNotMatch((await c.get('/einarbeitung')).text, /Repository/);
  assert.match((await c.get('/einarbeitung?archiv=1')).text, /Repository/);
  await c.post(`/einarbeitung/zugaenge/${id}/wiederherstellen`);
  assert.match((await c.get('/einarbeitung')).text, /Repository/);
  assert.equal((await c.get('/einarbeitung/zugaenge/9999/bearbeiten')).status, 404);
  assert.equal((await c.post('/einarbeitung/zugaenge/9999/archivieren')).status, 404);
});

test('Routen Übergabeprotokoll: anlegen, Validierung, bearbeiten, Warnung, Archiv', async () => {
  const c = await web();
  const bad = await c.post('/einarbeitung/uebergabe/neu', {
    period_from: '2026-07-10',
    period_to: '2026-07-01',
    deputy: 'Vertretung',
  });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Das Ende der Vertretung liegt vor dem Beginn/);
  assert.match(bad.text, /value="Vertretung"/);

  const ok = await c.post('/einarbeitung/uebergabe/neu', {
    period_from: day(1),
    period_to: day(14),
    deputy: 'Frau Vertretung',
    emergency_contact: 'Telefon 0171 123',
    special_notes: 'Lieferant telefonisch führen',
    commitments: '- Herr X: Testzugang bis Monatsende',
  });
  assert.equal(ok.status, 302);
  assert.equal(flashOf(ok).type, 'ok');
  let page = await c.get('/einarbeitung');
  assert.match(page.text, /Frau Vertretung/);
  assert.match(page.text, /Lieferant telefonisch führen/);
  assert.match(page.text, /Herr X: Testzugang bis Monatsende/);

  const id = one(c, 'SELECT id FROM handover').id;
  const warn = await c.post(`/einarbeitung/uebergabe/${id}/bearbeiten`, {
    deputy: 'Frau Vertretung',
    special_notes: 'Zugangsdaten: Admin/Geheim1234',
  });
  assert.equal(flashOf(warn).type, 'warn');
  page = await c.get('/einarbeitung');
  assert.match(page.text, /vermutlich ein Passwort oder Token/);

  await c.post(`/einarbeitung/uebergabe/${id}/archivieren`);
  assert.match((await c.get('/einarbeitung')).text, /Noch kein Übergabeprotokoll/);
  assert.match((await c.get('/einarbeitung?archiv=1')).text, /Übergabeprotokolle/);
  await c.post(`/einarbeitung/uebergabe/${id}/wiederherstellen`);
  assert.match((await c.get('/einarbeitung')).text, /Frau Vertretung/);
  assert.equal((await c.get('/einarbeitung/uebergabe/9999/bearbeiten')).status, 404);

  // anderes Projekt sieht das Protokoll nicht
  await c.post('/projekte', { name: 'Zweit' });
  const second = one(c, "SELECT id FROM projects WHERE name = 'Zweit'").id;
  await c.post(`/projekte/${second}/wechseln`);
  assert.equal((await c.get(`/einarbeitung/uebergabe/${id}/bearbeiten`)).status, 404);
  assert.match((await c.get('/einarbeitung')).text, /Noch kein Übergabeprotokoll/);
});

test('Routen Heads-up: anlegen, validieren, erledigen, Dashboard, Archiv, Trennung', async () => {
  const c = await web();
  let res = await c.get('/heads-up');
  assert.equal(res.status, 200);
  assert.match(res.text, /Noch keine Heads-up-Notizen/);
  assert.match((await c.get('/')).text, /Keine Notizen/);

  assert.equal((await c.agent.post('/heads-up').type('form').send({ text: 'x' })).status, 403);
  const bad = await c.post('/heads-up', { text: ' ', valid_until: 'morgen' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Die Notiz ist ein Pflichtfeld/);
  assert.match(bad.text, /Bitte ein gültiges Datum eingeben/);

  await c.post('/heads-up', { text: 'Urlaub im Kernteam', valid_until: day(10) });
  await c.post('/heads-up', { text: 'Längst vorbei', valid_until: day(-3) });
  await c.post('/heads-up', { text: 'Ohne Ablauf' });
  const home = await c.get('/');
  assert.match(home.text, /Urlaub im Kernteam/);
  assert.match(home.text, /Ohne Ablauf/);
  assert.doesNotMatch(home.text, /Längst vorbei/); // abgelaufen
  assert.match((await c.get('/heads-up?ansicht=abgelaufen')).text, /Längst vorbei/);
  assert.match((await c.get('/heads-up?ansicht=alle')).text, /Längst vorbei/);
  assert.match((await c.get('/heads-up?q=urlaub')).text, /Urlaub im Kernteam/);

  const id = one(c, "SELECT id FROM heads_up WHERE text = 'Urlaub im Kernteam'").id;
  // erledigen per htmx: Seite lädt neu
  res = await c.agent
    .post(`/heads-up/${id}/erledigt`)
    .set('HX-Request', 'true')
    .type('form')
    .send({ _csrf: c.token });
  assert.equal(res.status, 204);
  assert.equal(res.headers['hx-refresh'], 'true');
  assert.doesNotMatch((await c.get('/')).text, /Urlaub im Kernteam/);
  assert.match((await c.get('/heads-up?ansicht=erledigt')).text, /Urlaub im Kernteam/);
  await c.post(`/heads-up/${id}/erledigt`, { done: '0' }); // wieder öffnen
  assert.match((await c.get('/')).text, /Urlaub im Kernteam/);

  // bearbeiten
  assert.equal((await c.get(`/heads-up/${id}/bearbeiten`)).status, 200);
  assert.equal((await c.post(`/heads-up/${id}/bearbeiten`, { text: '' })).status, 422);
  await c.post(`/heads-up/${id}/bearbeiten`, { text: 'Urlaub verschoben', valid_until: day(20) });
  assert.match((await c.get('/')).text, /Urlaub verschoben/);

  // archivieren und wiederherstellen
  await c.post(`/heads-up/${id}/archivieren`);
  assert.doesNotMatch((await c.get('/')).text, /Urlaub verschoben/);
  assert.match((await c.get('/heads-up?archiv=1')).text, /Urlaub verschoben/);
  await c.post(`/heads-up/${id}/wiederherstellen`);
  assert.match((await c.get('/')).text, /Urlaub verschoben/);

  assert.equal((await c.get('/heads-up/9999/bearbeiten')).status, 404);
  assert.equal((await c.post('/heads-up/9999/erledigt')).status, 404);

  await c.post('/projekte', { name: 'Zweit' });
  const second = one(c, "SELECT id FROM projects WHERE name = 'Zweit'").id;
  await c.post(`/projekte/${second}/wechseln`);
  assert.doesNotMatch((await c.get('/')).text, /Urlaub verschoben/);
  assert.equal((await c.get(`/heads-up/${id}/bearbeiten`)).status, 404);
});

test('Navigation und Neu-Menü kennen die M5-Seiten', async () => {
  const c = await web();
  const res = await c.get('/');
  for (const href of ['/luecken', '/review', '/einarbeitung', '/heads-up', '/statusberichte']) {
    assert.match(res.text, new RegExp(`href="${href}"`), href);
  }
  assert.match(res.text, /href="\/statusberichte\/neu"/);
});
