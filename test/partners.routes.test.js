const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient } = require('./helpers');
const { addDays, todayIso } = require('../src/lib/format');

const TODAY = todayIso();
const day = (n) => addDays(TODAY, n);

async function setup(project = {}) {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  for (const [k, v] of Object.entries(project))
    c.db.prepare(`UPDATE projects SET ${k} = ? WHERE id = 1`).run(v);
  return c;
}
const one = (c, sql, ...a) => c.db.prepare(sql).get(...a);
const all = (c, sql, ...a) => c.db.prepare(sql).all(...a);

const htmx = (c, url, target, currentUrl, body = {}) =>
  c.agent
    .post(url)
    .set('HX-Request', 'true')
    .set('HX-Target', target)
    .set('HX-Current-URL', `http://localhost:3000${currentUrl}`)
    .type('form')
    .send({ _csrf: c.token, ...body });

test('Etappe-2-Seiten rendern leer, Navigation zeigt die Module, unbekannte IDs sind 404', async () => {
  const c = await setup();
  for (const url of [
    '/aenderungen',
    '/aenderungen?status=genehmigt&prio=hoch&offen=1&sort=cost&dir=desc',
    '/aenderungen/neu',
    '/lieferanten',
    '/lieferanten/neu',
    '/lieferungen',
    '/lieferungen?nachfragen=1',
    '/lieferungen/neu',
    '/maengel',
    '/maengel/neu',
    '/schnittstellen',
    '/schnittstellen?spec=Entwurf&impl=offen&ampel=rot',
    '/schnittstellen/neu',
    '/fragen',
    '/fragen/neu',
  ]) {
    assert.equal((await c.get(url)).status, 200, url);
  }
  for (const url of [
    '/aenderungen/9',
    '/lieferanten/9',
    '/lieferungen/9',
    '/maengel/9',
    '/schnittstellen/9',
    '/fragen/9',
  ])
    assert.equal((await c.get(url)).status, 404, url);
  const home = (await c.get('/')).text;
  for (const href of ['/aenderungen', '/lieferanten', '/schnittstellen'])
    assert.match(home, new RegExp(`href="${href}"`));
  // Unterseiten markieren den passenden Navigationspunkt
  const maengel = (await c.get('/maengel')).text;
  assert.match(maengel, /href="\/lieferanten" aria-current="page"/);
  assert.match((await c.get('/fragen')).text, /href="\/schnittstellen" aria-current="page"/);
});

test('Änderungsliste: erfassen, bewerten, entscheiden, Summen, Toleranz, Verknüpfung', async () => {
  const c = await setup({
    budget_total: 100000,
    effort_internal_pt: 200,
    end_date: '2026-12-31',
    tolerance_days: 5,
    tolerance_budget_pct: 10,
  });
  const bad = await c.post('/aenderungen/neu', { title: '', cost_eur: 'abc' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Der Titel ist ein Pflichtfeld/);
  assert.match(bad.text, /gültige Zahl/);
  assert.equal(
    (await c.post('/aenderungen/neu', { title: 'x', effort_pt: '2', effort_external_pt: '5' }))
      .status,
    422,
  );

  const res = await c.post('/aenderungen/neu', {
    title: 'Mandantenfähigkeit',
    requester: 'Fachbereich',
    request_date: day(-10),
    cost_eur: '12.500,00',
    effort_pt: '20',
    effort_external_pt: '5',
    shift_days: '9',
  });
  assert.equal(res.status, 302);
  const cr = one(c, 'SELECT * FROM change_requests');
  assert.equal(cr.code, 'CR-001');
  assert.equal(cr.cost_eur, 12500);

  const detail = (await c.get(`/aenderungen/${cr.id}`)).text;
  assert.match(detail, /unbewertet/);
  assert.match(detail, /Auftraggeber oder Lenkungskreis entscheidet/);
  assert.match((await c.get('/aenderungen')).text, /über Toleranz/);

  // Inline-Entscheidung: Liste rendert neu, Summen stehen auf der Listenseite
  const inline = await htmx(c, `/aenderungen/${cr.id}/status`, 'cr-table', '/aenderungen', {
    status: 'genehmigt',
  });
  assert.equal(inline.status, 200);
  assert.ok(one(c, 'SELECT decided_on FROM change_requests').decided_on);
  const list = (await c.get('/aenderungen')).text;
  assert.match(list, /112\.500 €/); // Plan aktuell: 100.000 + 12.500
  assert.match(list, /\+12\.500 €/);
  assert.match(list, /215 PT/); // 200 + (20 - 5)
  assert.match(list, /\+15 PT/);
  assert.match(list, /09\.01\.2027/); // 31.12.2026 + 9 Tage
  assert.match(list, /Davon extern: 5 PT/);

  // Verknüpfung mit Arbeitspaket und Auswertung in der Liste
  await c.post('/arbeitspakete/neu', { title: 'Server', status: 'offen', progress: '0' });
  await c.post('/verknuepfungen', {
    from_type: 'change_request',
    from_id: String(cr.id),
    code: 'AP-1',
    back: `/aenderungen/${cr.id}`,
  });
  assert.match((await c.get('/aenderungen')).text, /AP-1/);
  // "Entscheidung im Log anlegen" verknüpft den Antrag mit der neuen Entscheidung
  const form = await c.get(`/entscheidungen/neu?von=change_request:${cr.id}`);
  assert.match(form.text, /wird mit[\s\S]*CR-001/);
  await c.post('/entscheidungen/neu', {
    title: 'CR-001 genehmigt',
    von: `change_request:${cr.id}`,
  });
  assert.equal(one(c, 'SELECT COUNT(*) AS n FROM links WHERE from_type = ?', 'decision').n, 1);
  assert.doesNotMatch(
    (await c.get(`/aenderungen/${cr.id}`)).text,
    /Noch nicht im Entscheidungslog/,
  );

  // Bearbeiten, Verlauf, Archiv und Filter
  await c.post(`/aenderungen/${cr.id}/bearbeiten`, {
    title: 'Mandantenfähigkeit v2',
    status: 'genehmigt',
    cost_eur: '1.000,00',
  });
  assert.equal(one(c, 'SELECT cost_eur FROM change_requests').cost_eur, 1000);
  assert.match((await c.get(`/verlauf/change_request/${cr.id}`)).text, /Zusatzkosten \(€\)/);
  assert.match((await c.get('/aenderungen?status=genehmigt')).text, /v2/);
  assert.doesNotMatch((await c.get('/aenderungen?status=abgelehnt')).text, /v2/);
  await c.post(`/aenderungen/${cr.id}/archivieren`);
  assert.match((await c.get('/aenderungen?archiv=1')).text, /v2/);
  assert.match((await c.get('/aenderungen')).text, /0,00 €|Plan aktuell/);
});

test('Lieferanten und Lieferungen: anlegen, Checkliste, Nummern, Nachfragen, Status, Ampel', async () => {
  const c = await setup();
  assert.equal((await c.post('/lieferanten/neu', { name: '' })).status, 422);
  assert.equal(
    (
      await c.post('/lieferanten/neu', {
        name: 'X',
        contract_start: '2026-05-01',
        contract_end: '2026-01-01',
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await c.post('/lieferanten/neu', {
        name: 'Alpha GmbH',
        service: 'Schnittstelle',
        contract_value: '50.000',
      })
    ).status,
    302,
  );
  const sup = one(c, 'SELECT * FROM suppliers');
  assert.equal(sup.code, 'L-01');
  assert.equal(sup.contract_value, 50000);
  assert.equal(one(c, 'SELECT COUNT(*) AS n FROM supplier_checklist').n, 8);

  const page = (await c.get(`/lieferanten/${sup.id}`)).text;
  assert.match(page, /Checkliste neuer Lieferant[\s\S]*0 von 8/);
  const item = one(c, 'SELECT id FROM supplier_checklist ORDER BY id');
  await c.post(`/lieferanten/checkliste/${item.id}/umschalten`);
  assert.match((await c.get(`/lieferanten/${sup.id}`)).text, /1 von 8 erledigt/);
  assert.equal((await c.post('/lieferanten/checkliste/9999/umschalten')).status, 404);

  // Lieferung braucht einen gültigen Lieferanten
  assert.equal((await c.post('/lieferungen/neu', { title: 'Spezifikation' })).status, 422);
  assert.equal((await c.post('/lieferungen/neu', { title: 'x', supplier_id: '999' })).status, 422);
  assert.match((await c.get(`/lieferungen/neu?lieferant=${sup.id}`)).text, /value="1" selected/);
  const del = await c.post('/lieferungen/neu', {
    supplier_id: String(sup.id),
    title: 'Schnittstellenspezifikation v1.0',
    due_date: day(18),
  });
  assert.equal(del.status, 302);
  await c.post('/lieferungen/neu', {
    supplier_id: String(sup.id),
    title: 'Zweite',
    due_date: day(-3),
  });
  const codes = all(c, 'SELECT code FROM deliveries ORDER BY id').map((r) => r.code);
  assert.deepEqual(codes, ['L-01.1', 'L-01.2']);
  const d1 = one(c, "SELECT * FROM deliveries WHERE code = 'L-01.1'");

  // Liste: Nachfrage-Hinweis, überfällige Lieferung rot, Hinweis ohne Abnahmekriterium
  const list = (await c.get('/lieferungen')).text;
  assert.match(list, /Jetzt nachfragen/);
  assert.match(list, /Plan verfehlt/);
  assert.match(list, /1 Lieferung<\/strong> liegt im Nachfragefenster/);
  assert.match((await c.get('/lieferungen?nachfragen=1')).text, /Schnittstellenspezifikation/);
  assert.doesNotMatch((await c.get('/lieferungen?nachfragen=1')).text, /Zweite/);
  assert.match((await c.get(`/lieferanten/${sup.id}`)).text, /Jetzt nachfragen/);
  assert.match((await c.get('/lieferanten')).text, /1 jetzt nachfragen/);

  // "Nachgefragt" per htmx: Hinweis ruht, Datum steht in der Liste
  const asked = await htmx(
    c,
    `/lieferungen/${d1.id}/nachgefragt`,
    'delivery-table',
    '/lieferungen',
  );
  assert.equal(asked.status, 200);
  assert.doesNotMatch(asked.text, /Jetzt nachfragen/);
  assert.equal(one(c, 'SELECT last_asked FROM deliveries WHERE id = ?', d1.id).last_asked, TODAY);

  // Inline-Status
  const inline = await htmx(c, `/lieferungen/${d1.id}/status`, 'delivery-table', '/lieferungen', {
    status: 'geliefert',
  });
  assert.equal(inline.status, 200);
  assert.equal(one(c, 'SELECT status FROM deliveries WHERE id = ?', d1.id).status, 'geliefert');
  assert.equal((await c.post(`/lieferungen/${d1.id}/status`, { status: 'kaputt' })).status, 404);

  // Bearbeiten: Lieferant bleibt fest, manuelle Ampel braucht Begründung
  const noReason = await c.post(`/lieferungen/${d1.id}/bearbeiten`, {
    supplier_id: '999',
    title: 'Spezifikation v1.1',
    ampel_override: 'gelb',
  });
  assert.equal(noReason.status, 422);
  assert.match(noReason.text, /manuelle Ampel begründen/);
  await c.post(`/lieferungen/${d1.id}/bearbeiten`, {
    supplier_id: '999',
    title: 'Spezifikation v1.1',
    status: 'in Prüfung',
    ampel_override: 'gelb',
    override_reason: 'Review läuft',
  });
  const edited = one(c, 'SELECT * FROM deliveries WHERE id = ?', d1.id);
  assert.deepEqual(
    [edited.supplier_id, edited.code, edited.title, edited.ampel_override],
    [sup.id, 'L-01.1', 'Spezifikation v1.1', 'gelb'],
  );
  assert.match((await c.get(`/lieferungen/${d1.id}`)).text, /Review läuft/);

  // Archivieren der Lieferung und des Lieferanten
  await c.post(`/lieferungen/${d1.id}/archivieren`);
  assert.match((await c.get('/lieferungen?archiv=1')).text, /Spezifikation v1\.1/);
  await c.post(`/lieferanten/${sup.id}/archivieren`);
  assert.doesNotMatch((await c.get('/lieferanten')).text, /Alpha GmbH/);
  assert.match((await c.get('/lieferanten?archiv=1')).text, /Alpha GmbH/);
  await c.post(`/lieferanten/${sup.id}/wiederherstellen`);
  assert.match((await c.get('/lieferanten')).text, /Alpha GmbH/);
  assert.equal((await c.post(`/lieferanten/${sup.id}/status`, { status: 'x' })).status, 404);
});

test('Mängel: erfassen setzt Lieferung auf Mangel, Frist wirkt auf Ampel, Status inline', async () => {
  const c = await setup();
  await c.post('/lieferanten/neu', { name: 'Alpha' });
  await c.post('/lieferungen/neu', {
    supplier_id: '1',
    title: 'Paket',
    status: 'geliefert',
    due_date: day(-10),
  });
  assert.equal((await c.post('/maengel/neu', { title: 'Fehler' })).status, 422);
  assert.equal((await c.post('/maengel/neu', { title: 'x', delivery_id: '999' })).status, 422);
  assert.match((await c.get('/maengel/neu?lieferung=1')).text, /value="1" selected/);
  const res = await c.post('/maengel/neu', {
    delivery_id: '1',
    title: 'Login schlägt fehl',
    fix_due: day(-1),
  });
  assert.equal(res.status, 302);
  assert.equal(one(c, 'SELECT code, reported_on FROM defects').code, 'MG-001');
  assert.equal(one(c, 'SELECT reported_on FROM defects').reported_on, TODAY);
  assert.equal(one(c, 'SELECT status FROM deliveries').status, 'Mangel');

  const delivery = (await c.get('/lieferungen/1')).text;
  assert.match(delivery, /Plan verfehlt/);
  assert.match(delivery, /Login schlägt fehl/);
  assert.match((await c.get('/maengel')).text, /überfällig/);

  const inline = await htmx(c, '/maengel/1/status', 'defect-table', '/maengel', {
    status: 'behoben',
  });
  assert.equal(inline.status, 200);
  assert.doesNotMatch(inline.text, /überfällig/);
  // Aus der Lieferungsseite heraus lädt die Seite neu
  const refresh = await htmx(c, '/maengel/1/status', 'm-slot-1', '/lieferungen/1', {
    status: 'offen',
  });
  assert.equal(refresh.status, 204);
  assert.equal(refresh.headers['hx-refresh'], 'true');

  // Lieferung lässt sich nachträglich nicht umhängen
  await c.post('/lieferungen/neu', { supplier_id: '1', title: 'Zweites Paket' });
  await c.post('/maengel/1/bearbeiten', {
    delivery_id: '2',
    title: 'Login-Fehler',
    status: 'in Nachbesserung',
  });
  const m = one(c, 'SELECT * FROM defects');
  assert.deepEqual([m.delivery_id, m.title, m.status], [1, 'Login-Fehler', 'in Nachbesserung']);
  await c.post('/maengel/1/archivieren');
  assert.match((await c.get('/maengel?archiv=1')).text, /Login-Fehler/);
  await c.post('/maengel/1/wiederherstellen');
  assert.match((await c.get('/maengel')).text, /Login-Fehler/);
});

test('Schnittstellen: anlegen, Inline-Status, eingefrorene Spezifikation, Fragen', async () => {
  const c = await setup();
  assert.equal((await c.post('/schnittstellen/neu', { name: '' })).status, 422);
  assert.equal(
    (await c.post('/schnittstellen/neu', { name: 'x', spec_status: 'fertig' })).status,
    422,
  );
  assert.equal(
    (await c.post('/schnittstellen/neu', { name: 'x', ampel_override: 'rot' })).status,
    422,
    'manuelle Ampel braucht Begründung',
  );
  const res = await c.post('/schnittstellen/neu', {
    name: 'Client ↔ Server API',
    kind: 'REST',
    provider: 'Entwicklung Server',
    consumer: 'Entwicklung Client',
    testable_from: day(-2),
    impl_status: 'in Arbeit',
  });
  assert.equal(res.status, 302);
  const itf = one(c, 'SELECT * FROM interfaces');
  assert.equal(itf.code, 'IF-01');
  const list = (await c.get('/schnittstellen')).text;
  assert.match(list, /Entwicklung Server → Entwicklung Client/);
  assert.match(list, /Plan verfehlt/);
  assert.match((await c.get('/schnittstellen?ampel=rot')).text, /IF-01/);
  assert.match(
    (await c.get('/schnittstellen?ampel=gruen')).text,
    /Keine Schnittstellen für diese Auswahl/,
  );

  // Inline: Umsetzung und Spezifikation (nur bis einfrieren)
  const impl = await htmx(c, `/schnittstellen/${itf.id}/status`, 'if-table', '/schnittstellen', {
    status: 'getestet',
  });
  assert.equal(impl.status, 200);
  assert.equal(one(c, 'SELECT impl_status FROM interfaces').impl_status, 'getestet');
  await htmx(c, `/schnittstellen/${itf.id}/spezifikation`, 'if-table', '/schnittstellen', {
    status: 'eingefroren',
  });
  assert.equal(one(c, 'SELECT spec_status FROM interfaces').spec_status, 'eingefroren');
  const thaw = await htmx(
    c,
    `/schnittstellen/${itf.id}/spezifikation`,
    'if-table',
    '/schnittstellen',
    {
      status: 'Entwurf',
    },
  );
  assert.equal(thaw.status, 204);
  assert.equal(one(c, 'SELECT spec_status FROM interfaces').spec_status, 'eingefroren');
  assert.match((await c.get(`/schnittstellen/${itf.id}`)).text, /eingefroren/);
  assert.equal(
    (await c.post(`/schnittstellen/${itf.id}/spezifikation`, { status: 'x' })).status,
    404,
  );

  // Eingefroren: Versionsänderung ohne CR wird abgelehnt, mit genehmigtem CR akzeptiert
  const edit = (over = {}) =>
    c.post(`/schnittstellen/${itf.id}/bearbeiten`, {
      name: 'Client ↔ Server API',
      spec_status: 'eingefroren',
      impl_status: 'getestet',
      spec_version: '2.0',
      ...over,
    });
  const denied = await edit();
  assert.equal(denied.status, 422);
  assert.match(denied.text, /nur per genehmigtem Änderungsantrag/);
  assert.equal(one(c, 'SELECT spec_version FROM interfaces').spec_version, '');
  await c.post('/aenderungen/neu', { title: 'API erweitern' });
  const pending = await edit({ change_ref: 'CR-001' });
  assert.equal(pending.status, 422);
  assert.match(pending.text, /noch nicht genehmigt/);
  await c.post('/aenderungen/1/status', { status: 'genehmigt' });
  const accepted = await edit({ change_ref: 'cr-001' });
  assert.equal(accepted.status, 302);
  assert.equal(one(c, 'SELECT spec_version FROM interfaces').spec_version, '2.0');
  assert.match((await c.get(`/schnittstellen/${itf.id}`)).text, /Verknüpft mit[\s\S]*CR-001/);

  // Fragen
  assert.equal((await c.post('/fragen/neu', { question: '' })).status, 422);
  assert.equal((await c.post('/fragen/neu', { question: 'x', interface_id: '99' })).status, 422);
  assert.match((await c.get(`/fragen/neu?schnittstelle=${itf.id}`)).text, /value="1" selected/);
  await c.post('/fragen/neu', {
    question: 'Welcher Timeout gilt?',
    interface_id: String(itf.id),
    addressee: 'Architekt',
    due_date: day(-1),
  });
  assert.equal(one(c, 'SELECT code FROM interface_questions').code, 'Q-001');
  assert.match((await c.get('/fragen')).text, /überfällig/);
  assert.match((await c.get(`/schnittstellen/${itf.id}`)).text, /Welcher Timeout gilt/);
  assert.match((await c.get('/schnittstellen')).text, /1 offene Frage/);
  const answered = await htmx(c, '/fragen/1/status', 'question-table', '/fragen', {
    status: 'beantwortet',
  });
  assert.equal(answered.status, 200);
  assert.doesNotMatch(answered.text, /Welcher Timeout gilt/); // Standardliste zeigt nur offene
  assert.match((await c.get('/fragen?status=alle')).text, /Welcher Timeout gilt/);
  await c.post('/fragen/1/archivieren');
  assert.match((await c.get('/fragen?archiv=1')).text, /Welcher Timeout gilt/);
  await c.post(`/schnittstellen/${itf.id}/archivieren`);
  assert.match((await c.get('/schnittstellen?archiv=1')).text, /Client/);
});

test('Aufgabe aus Lieferung/Mangel/Frage anlegen verknüpft beide Seiten', async () => {
  const c = await setup();
  await c.post('/lieferanten/neu', { name: 'Alpha' });
  await c.post('/lieferungen/neu', { supplier_id: '1', title: 'Paket' });
  const form = await c.get('/aufgaben/neu?von=delivery:1');
  assert.match(form.text, /wird mit[\s\S]*L-01\.1/);
  const created = await c.post('/aufgaben/neu', { title: 'Nachfragen', von: 'delivery:1' });
  assert.equal(created.status, 302);
  assert.match((await c.get('/lieferungen/1')).text, /Erwähnt in[\s\S]*T-001/);
  assert.match((await c.get(created.headers.location)).text, /Verknüpft mit[\s\S]*L-01\.1/);
});
