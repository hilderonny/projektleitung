const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient, recommendedIn } = require('./helpers');
const tasks = require('../src/services/tasks');
const raid = require('../src/services/raid');
const decisions = require('../src/services/decisions');
const changes = require('../src/services/changes');
const suppliersSvc = require('../src/services/suppliers');
const deliveriesSvc = require('../src/services/deliveries');
const interfacesSvc = require('../src/services/interfaces');

async function setup() {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  return c;
}
const one = (c, sql, ...a) => c.db.prepare(sql).get(...a);
const all = (c, sql, ...a) => c.db.prepare(sql).all(...a);

test('Entscheidungen: Markierung „empfohlen“ folgt dem Status, Hinweise aus derselben Quelle', async () => {
  const c = await setup();
  const form = await c.get('/entscheidungen/neu');
  assert.deepEqual(
    recommendedIn(form.text).sort(),
    Object.keys(decisions.RECOMMENDED.vorgeschlagen).sort(),
  );
  // Abschnitt „Überholt“ nur beim Status „überholt“
  assert.match(
    form.text,
    /data-show-if-field="status" data-show-if-value="überholt">\s*<h2>Überholt<\/h2>/,
  );
  assert.match(form.text, /placeholder="z\. B\. /);
  assert.match(form.text, /Wie mache ich es gut\?/);

  await c.post('/entscheidungen/neu', {
    title: 'SSO oder eigene Benutzerverwaltung?',
    status: 'beschlossen',
  });
  const d = one(c, 'SELECT * FROM decisions');
  const edit = await c.get(`/entscheidungen/${d.id}/bearbeiten`);
  assert.deepEqual(
    recommendedIn(edit.text).sort(),
    Object.keys(decisions.RECOMMENDED.beschlossen).sort(),
  );
  const show = await c.get(`/entscheidungen/${d.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Der Beschluss selbst ist nicht festgehalten\./);
  assert.deepEqual(decisions.hintsFor({ status: 'verworfen' }), []);
});

test('Änderungen: Markierung „empfohlen“ folgt dem Status, Hinweise aus derselben Quelle', async () => {
  const c = await setup();
  const form = await c.get('/aenderungen/neu');
  assert.deepEqual(
    recommendedIn(form.text).sort(),
    Object.keys(changes.recommendedFor('beantragt')).sort(),
  );
  assert.match(
    form.text,
    /data-show-if-field="status" data-show-if-value="umgesetzt">\s*<label for="f-implemented_on"/,
  );
  assert.match(form.text, /placeholder="z\. B\. /);
  assert.match(form.text, /Wie mache ich es gut\?/);

  await c.post('/aenderungen/neu', { title: 'Excel-Export', status: 'bewertet' });
  const cr = one(c, 'SELECT * FROM change_requests');
  const edit = await c.get(`/aenderungen/${cr.id}/bearbeiten`);
  assert.deepEqual(
    recommendedIn(edit.text).sort(),
    Object.keys(changes.recommendedFor('bewertet')).sort(),
  );
  const show = await c.get(`/aenderungen/${cr.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Keine Optionen beschrieben\./);
  assert.match(show.text, /Kein Antragsteller eingetragen\./);
});

test('Lieferanten, Lieferungen, Mängel: Markierung „empfohlen“ und Hinweise aus derselben Quelle', async () => {
  const c = await setup();
  const check = async (url, keys) => {
    const page = await c.get(url);
    assert.deepEqual(recommendedIn(page.text).sort(), Object.keys(keys).sort(), url);
    assert.match(page.text, /placeholder="z\. B\. /, url);
    assert.match(page.text, /Wie mache ich es gut\?/, url);
  };
  await check('/lieferanten/neu', suppliersSvc.RECOMMENDED);
  await c.post('/lieferanten/neu', { name: 'Nordlicht Software GmbH' });
  const s = one(c, 'SELECT * FROM suppliers');
  await check('/lieferungen/neu', deliveriesSvc.DELIVERY_RECOMMENDED);
  await c.post('/lieferungen/neu', {
    supplier_id: s.id,
    title: 'Spezifikation',
    status: 'geliefert',
  });
  await check('/maengel/neu', deliveriesSvc.DEFECT_RECOMMENDED);

  const show = await c.get(`/lieferanten/${s.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Nicht beschrieben, was der Lieferant liefert\./);
  // Gelieferte Lieferung: kein Hinweis auf fehlenden Fälligkeitstermin mehr
  const d = one(c, 'SELECT * FROM deliveries');
  const ds = await c.get(`/lieferungen/${d.id}`);
  assert.match(ds.text, /Lieferung ohne Abnahmekriterium\./);
  assert.doesNotMatch(ds.text, /Kein Fälligkeitstermin\./);
});

test('Schnittstellen und Fragen: Markierung „empfohlen“ folgt dem Status', async () => {
  const c = await setup();
  const keys = async (url) => recommendedIn((await c.get(url)).text).sort();
  assert.deepEqual(
    await keys('/schnittstellen/neu'),
    Object.keys(interfacesSvc.recommendedFor('Entwurf')).sort(),
  );
  await c.post('/schnittstellen/neu', { name: 'Server ↔ ERP', spec_status: 'abgestimmt' });
  const i = one(c, 'SELECT * FROM interfaces');
  assert.deepEqual(
    await keys(`/schnittstellen/${i.id}/bearbeiten`),
    Object.keys(interfacesSvc.recommendedFor('abgestimmt')).sort(),
  );
  const show = await c.get(`/schnittstellen/${i.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Kein Zweck beschrieben\./);
  assert.match(show.text, /Abstimmungsdatum fehlt\./);

  const qForm = await c.get('/fragen/neu');
  assert.deepEqual(
    recommendedIn(qForm.text).sort(),
    Object.keys(interfacesSvc.Q_RECOMMENDED.offen).sort(),
  );
  assert.match(qForm.text, /Wie mache ich es gut\?/);
});

test('RAID: Markierung „empfohlen“ und Hinweise je Typ aus derselben Quelle', async () => {
  const c = await setup();
  for (const type of raid.TYPE_KEYS) {
    const form = await c.get(`/raid/neu?typ=${type}`);
    assert.deepEqual(
      recommendedIn(form.text).sort(),
      Object.keys(raid.RECOMMENDED[type]).sort(),
      `Typ ${type}`,
    );
    assert.match(form.text, /placeholder="z\. B\. /);
    assert.match(form.text, /Wie mache ich es gut\?/);
  }
  await c.post('/raid/neu', { type: 'assumption', title: 'Testumgebung steht ab 01.12.' });
  const a = one(c, "SELECT * FROM raid_items WHERE type = 'assumption'");
  const show = await c.get(`/raid/${a.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Nicht beschrieben, was passiert, wenn die Annahme falsch ist\./);
  // W und A fehlen: ein gemeinsamer Hinweis
  const risk = raid.hintsFor({ type: 'risk', status: 'offen' }, { converted: null, closed: false });
  assert.equal(risk.filter((h) => /Noch nicht bewertet/.test(h)).length, 1);
  assert.deepEqual(raid.hintsFor({ type: 'risk' }, { closed: true }), []);
});

test('Aufgaben: Markierung „empfohlen“ und Hinweise kommen aus derselben Quelle', async () => {
  const c = await setup();
  const form = await c.get('/aufgaben/neu');
  assert.deepEqual(recommendedIn(form.text).sort(), Object.keys(tasks.RECOMMENDED).sort());
  assert.match(form.text, /placeholder="z\. B\. /);
  assert.match(form.text, /Wie mache ich es gut\?/);

  await c.post('/aufgaben/neu', { title: 'Firewall klären', status: 'blockiert' });
  const t = one(c, 'SELECT * FROM tasks');
  const show = await c.get(`/aufgaben/${t.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Blockiert, aber nicht notiert, woran es hängt\./);
  assert.match((await c.get('/luecken?modul=aufgaben')).text, /Kein Fälligkeitsdatum\./);

  const full = { responsible_id: 1, due_date: '2026-12-01', outcome: 'Antrag liegt vor' };
  assert.deepEqual(tasks.hintsFor(full), []);
  assert.deepEqual(tasks.hintsFor({ ...full, status: 'blockiert', notes: 'Wartet auf D-002' }), []);
});

// htmx-Anfrage aus einer Liste heraus (Ziel und aktuelle URL wie im Browser)
const htmx = (c, url, target, currentUrl, body = {}) =>
  c.agent
    .post(url)
    .set('HX-Request', 'true')
    .set('HX-Target', target)
    .set('HX-Current-URL', `http://localhost:3000${currentUrl}`)
    .type('form')
    .send({ _csrf: c.token, ...body });

test('alle Steuerungsseiten rendern (leer) und unbekannte IDs sind 404', async () => {
  const c = await setup();
  for (const url of [
    '/aufgaben',
    '/aufgaben?sicht=heute',
    '/aufgaben?sicht=14tage',
    '/aufgaben?sicht=blockiert',
    '/aufgaben?sicht=verantwortlich',
    '/aufgaben/neu',
    '/raid',
    '/raid?typ=assumption',
    '/raid?typ=issue',
    '/raid?typ=dependency',
    '/raid/neu?typ=risk',
    '/raid/neu?typ=assumption',
    '/raid/neu?typ=issue',
    '/raid/neu?typ=dependency',
    '/entscheidungen',
    '/entscheidungen?ansicht=getroffen',
    '/entscheidungen?ansicht=alle',
    '/entscheidungen/neu',
  ]) {
    const res = await c.get(url);
    assert.equal(res.status, 200, url);
  }
  for (const url of ['/aufgaben/999', '/raid/999', '/entscheidungen/999'])
    assert.equal((await c.get(url)).status, 404, url);
  // Navigation zeigt die neuen Module
  const home = await c.get('/');
  assert.match(home.text, /href="\/aufgaben"/);
  assert.match(home.text, /href="\/raid"/);
  assert.match(home.text, /href="\/entscheidungen"/);
});

test('Schreibende Anfragen ohne CSRF-Token werden abgelehnt', async () => {
  const c = await setup();
  const res = await c.agent.post('/aufgaben/neu').type('form').send({ title: 'x' });
  assert.equal(res.status, 403);
  assert.equal(one(c, 'SELECT COUNT(*) AS n FROM tasks').n, 0);
});

test('Aufgaben: anlegen, validieren, bearbeiten, Status inline, archivieren', async () => {
  const c = await setup();
  const bad = await c.post('/aufgaben/neu', { title: '' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Die Aufgabe ist ein Pflichtfeld/);
  assert.equal((await c.post('/aufgaben/neu', { title: 'x', due_date: '31.12.2026' })).status, 422);
  assert.equal((await c.post('/aufgaben/neu', { title: 'x', status: 'quatsch' })).status, 422);

  const ok = await c.post('/aufgaben/neu', {
    title: 'Freigabe beantragen',
    outcome: 'Antrag liegt vor',
    due_date: '2020-01-01',
  });
  assert.equal(ok.status, 302);
  const t = one(c, 'SELECT * FROM tasks');
  assert.equal(t.code, 'T-001');
  const detail = await c.get(`/aufgaben/${t.id}`);
  assert.match(detail.text, /Freigabe beantragen/);
  assert.match(detail.text, /überfällig/);
  assert.match(detail.text, /Kein Verantwortlicher/);

  // Fehler beim Bearbeiten erhalten die Eingabe
  const badEdit = await c.post(`/aufgaben/${t.id}/bearbeiten`, {
    title: 'Neu',
    due_date: 'kaputt',
  });
  assert.equal(badEdit.status, 422);
  assert.match(badEdit.text, /value="Neu"/);
  assert.equal(
    (
      await c.post(`/aufgaben/${t.id}/bearbeiten`, {
        title: 'Freigabe v2',
        status: 'in Arbeit',
        due_date: '2020-01-01',
      })
    ).status,
    302,
  );
  assert.equal(one(c, 'SELECT title, status FROM tasks').status, 'in Arbeit');
  assert.ok(
    all(c, "SELECT * FROM change_log WHERE entity_type = 'task'").some(
      (h) => h.field === 'Aufgabe' && h.new_value === 'Freigabe v2',
    ),
  );

  // Inline-Statuswechsel rendert die Liste neu und behält den Filter aus der URL
  const inline = await htmx(c, `/aufgaben/${t.id}/status`, 'task-table', '/aufgaben?sicht=heute', {
    status: 'blockiert',
  });
  assert.equal(inline.status, 200);
  assert.match(inline.text, /Freigabe v2/);
  assert.doesNotMatch(inline.text, /<html/);
  assert.equal(one(c, 'SELECT status FROM tasks').status, 'blockiert');
  const detailSwap = await htmx(
    c,
    `/aufgaben/${t.id}/status`,
    'task-status-slot',
    `/aufgaben/${t.id}`,
    {
      status: 'erledigt',
    },
  );
  assert.equal(detailSwap.status, 204);
  assert.equal(detailSwap.headers['hx-refresh'], 'true');
  assert.equal((await c.post(`/aufgaben/${t.id}/status`, { status: 'x' })).status, 404);

  // Archiv: aus der Liste verschwunden, im Archiv sichtbar, wiederherstellbar
  await c.post(`/aufgaben/${t.id}/archivieren`);
  assert.doesNotMatch((await c.get('/aufgaben')).text, /Freigabe v2/);
  assert.match((await c.get('/aufgaben?archiv=1')).text, /Freigabe v2/);
  await c.post(`/aufgaben/${t.id}/wiederherstellen`);
  assert.equal(one(c, 'SELECT archived_at FROM tasks').archived_at, null);
});

test('Aufgaben: Sichten filtern, Sortierung und Gruppierung in der URL', async () => {
  const c = await setup();
  await c.post('/stakeholder/neu', { name: 'Anna' });
  const mk = (title, due, extra = {}) =>
    c.post('/aufgaben/neu', { title, due_date: due, ...extra });
  await mk('Alt', '2020-01-01', { responsible_id: '1' });
  await mk('Ferne Zukunft', '2099-01-01');
  await mk('Blockiert', '2099-02-01', { status: 'blockiert' });
  const heute = (await c.get('/aufgaben?sicht=heute')).text;
  assert.match(heute, /Alt/);
  assert.doesNotMatch(heute, /Ferne Zukunft/);
  assert.match((await c.get('/aufgaben?sicht=blockiert')).text, /Blockiert/);
  const grouped = (await c.get('/aufgaben?sicht=verantwortlich')).text;
  assert.match(grouped, /Ohne Verantwortlichen/);
  assert.match(grouped, /Anna/);
  const sorted = (await c.get('/aufgaben?sort=title&dir=desc')).text;
  const pos = (id) => sorted.indexOf(`href="/aufgaben/${id}"`);
  assert.ok(pos(2) < pos(3) && pos(3) < pos(1), 'Titel absteigend: Ferne, Blockiert, Alt');
  assert.match((await c.get('/aufgaben?verantwortlich=1')).text, /Alt/);
  assert.doesNotMatch((await c.get('/aufgaben?verantwortlich=1')).text, /Ferne Zukunft/);
  // Sortier- und Filterwerte außerhalb der Whitelist werden ignoriert
  assert.equal((await c.get('/aufgaben?sort=;drop&dir=x&status=y&sicht=z')).status, 200);
});

test('RAID: Risiko anlegen, Risikowert, Klasse, Eskalation, geprüft, Umwandlung', async () => {
  const c = await setup();
  const bad = await c.post('/raid/neu', { type: 'risk', title: 'x', probability: '7' });
  assert.equal(bad.status, 422);
  assert.equal((await c.post('/raid/neu', { type: 'risk', title: '' })).status, 422);
  assert.equal((await c.post('/raid/neu', { type: 'fehler', title: 'x' })).status, 422);
  assert.equal(one(c, 'SELECT COUNT(*) AS n FROM raid_items').n, 0);

  const res = await c.post('/raid/neu', {
    type: 'risk',
    title: 'Zulieferer liefert verspätet → Client verzögert sich → M-05 gefährdet',
    category: 'Zulieferer',
    probability: '3',
    impact: '3',
  });
  assert.equal(res.status, 302);
  const r = one(c, 'SELECT * FROM raid_items');
  assert.equal(r.code, 'R-001');
  assert.equal(res.headers.location, `/raid/${r.id}`);

  const list = (await c.get('/raid?typ=risk')).text;
  assert.match(list, /hoch \(9\)/);
  assert.match(list, /Eskalation an Auftraggeber prüfen/);
  assert.match(list, /Risiko ohne Maßnahme|1 Hinweis|Hinweise/);
  assert.match(
    (await c.get('/raid?typ=risk&klasse=niedrig')).text,
    /Keine Einträge für diese Auswahl/,
  );
  assert.match((await c.get('/raid?typ=risk&klasse=hoch')).text, /R-001/);
  const detail = (await c.get(`/raid/${r.id}`)).text;
  assert.match(detail, /W 3 × A 3/);
  assert.match(detail, /Aufgabe dazu anlegen/);

  // Veraltet: Anlagedatum vor 20 Tagen
  c.db.prepare("UPDATE raid_items SET created_at = datetime('now', '-20 days')").run();
  const stale = (await c.get('/raid?typ=risk&stale=1')).text;
  assert.match(stale, /ungeprüft/);
  const reviewed = await htmx(c, `/raid/${r.id}/geprueft`, 'raid-table', '/raid?typ=risk&stale=1');
  assert.equal(reviewed.status, 200);
  assert.doesNotMatch(reviewed.text, /ungeprüft/);
  assert.ok(one(c, 'SELECT last_reviewed FROM raid_items').last_reviewed);

  // Inline-Status "eingetreten" zeigt den Umwandeln-Knopf, Umwandlung ist idempotent
  const inline = await htmx(c, `/raid/${r.id}/status`, 'raid-table', '/raid?typ=risk', {
    status: 'eingetreten',
  });
  assert.match(inline.text, /In Issue umwandeln/);
  const conv = await c.post(`/raid/${r.id}/umwandeln`);
  assert.equal(conv.status, 302);
  const issue = one(c, "SELECT * FROM raid_items WHERE type = 'issue'");
  assert.equal(issue.code, 'I-001');
  assert.equal(conv.headers.location, `/raid/${issue.id}`);
  assert.match((await c.get(conv.headers.location)).text, /Entstanden aus[\s\S]*R-001/);
  assert.match((await c.get(`/raid/${r.id}`)).text, /Umgewandelt in Issue[\s\S]*I-001/);
  await c.post(`/raid/${r.id}/umwandeln`);
  assert.equal(one(c, "SELECT COUNT(*) AS n FROM raid_items WHERE type = 'issue'").n, 1);
  // Issues lassen sich nicht umwandeln
  assert.equal((await c.post(`/raid/${issue.id}/umwandeln`)).status, 404);
});

test('RAID: Annahme, Issue und Abhängigkeit mit typspezifischen Feldern', async () => {
  const c = await setup();
  assert.equal(
    (
      await c.post('/raid/neu', {
        type: 'assumption',
        title: 'Testumgebung steht bereit',
        basis: 'Aussage IT-Betrieb',
        status: 'offen',
      })
    ).status,
    422,
    'Status passt nicht zum Typ',
  );
  assert.equal(
    (await c.post('/raid/neu', { type: 'assumption', title: 'Testumgebung', basis: 'IT' })).status,
    302,
  );
  const dep = await c.post('/raid/neu', {
    type: 'dependency',
    title: 'Netzwerkfreischaltung',
    direction: 'Netzwerkteam → Projekt',
    due_date: '2020-01-01',
  });
  assert.equal(dep.status, 302);
  assert.equal(
    (await c.post('/raid/neu', { type: 'dependency', title: 'x', ampel_override: 'gelb' })).status,
    422,
  );
  assert.equal(
    (
      await c.post('/raid/neu', {
        type: 'issue',
        title: 'Server down',
        priority: 'hoch',
        escalate: '1',
      })
    ).status,
    302,
  );
  const codes = all(c, 'SELECT code FROM raid_items ORDER BY id').map((r) => r.code);
  assert.deepEqual(codes, ['A-001', 'D-001', 'I-001']);

  const deps = (await c.get('/raid?typ=dependency')).text;
  assert.match(deps, /Netzwerkteam → Projekt/);
  assert.match(deps, /Plan verfehlt/); // Bedarfstermin überschritten -> rot
  assert.match(deps, /überfällig/);
  assert.match((await c.get('/raid?typ=issue')).text, /Eskalation nötig/);
  assert.match((await c.get('/raid?typ=assumption')).text, /Testumgebung/);

  // Schließen setzt closed_on, geschlossene verschwinden aus der Standardliste
  const issue = one(c, "SELECT id FROM raid_items WHERE type = 'issue'");
  await c.post(`/raid/${issue.id}/status`, { status: 'geschlossen' });
  assert.ok(one(c, 'SELECT closed_on FROM raid_items WHERE id = ?', issue.id).closed_on);
  assert.doesNotMatch((await c.get('/raid?typ=issue')).text, /Server down/);
  assert.match((await c.get('/raid?typ=issue&status=alle')).text, /Server down/);
  // Typ lässt sich beim Bearbeiten nicht ändern
  await c.post(`/raid/${issue.id}/bearbeiten`, { type: 'risk', title: 'Server down 2' });
  assert.equal(one(c, 'SELECT type, title FROM raid_items WHERE id = ?', issue.id).type, 'issue');
  // Archivieren
  await c.post(`/raid/${issue.id}/archivieren`);
  assert.match((await c.get('/raid?typ=issue&archiv=1')).text, /Server down 2/);
});

test('Entscheidungen: Frist-Hinweis, Beschluss, überholt durch, Verknüpfung zur Aufgabe', async () => {
  const c = await setup();
  assert.equal((await c.post('/entscheidungen/neu', { title: '' })).status, 422);
  await c.post('/entscheidungen/neu', {
    title: 'SSO oder eigene Benutzerverwaltung?',
    due_date: '2020-01-01',
  });
  await c.post('/entscheidungen/neu', { title: 'Datenbank wählen' });
  const e1 = one(c, "SELECT * FROM decisions WHERE code = 'E-001'");
  const e2 = one(c, "SELECT * FROM decisions WHERE code = 'E-002'");
  const open = (await c.get('/entscheidungen')).text;
  assert.match(open, /Tage überfällig/);
  assert.match(open, /Entscheidung ohne Frist/);
  assert.match((await c.get('/entscheidungen?faellig=1')).text, /SSO oder eigene/);
  assert.doesNotMatch((await c.get('/entscheidungen?faellig=1')).text, /Datenbank wählen/);

  // Inline "beschlossen" setzt das Datum
  await htmx(c, `/entscheidungen/${e1.id}/status`, 'decision-table', '/entscheidungen', {
    status: 'beschlossen',
  });
  assert.ok(one(c, 'SELECT decided_on FROM decisions WHERE id = ?', e1.id).decided_on);
  assert.doesNotMatch((await c.get('/entscheidungen')).text, /SSO oder eigene/);
  assert.match((await c.get('/entscheidungen?ansicht=getroffen')).text, /SSO oder eigene/);

  // überholt durch: ungültige und gültige Auswahl
  const selfRef = await c.post(`/entscheidungen/${e1.id}/bearbeiten`, {
    title: 'SSO',
    status: 'überholt',
    superseded_by_id: String(e1.id),
  });
  assert.equal(selfRef.status, 422);
  assert.match(selfRef.text, /nicht selbst ersetzen/);
  const ok = await c.post(`/entscheidungen/${e1.id}/bearbeiten`, {
    title: 'SSO',
    status: 'überholt',
    superseded_by_id: String(e2.id),
    supersede_reason: 'Neue Sicherheitsvorgabe',
  });
  assert.equal(ok.status, 302);
  const detail = (await c.get(`/entscheidungen/${e1.id}`)).text;
  assert.match(detail, /Überholt durch[\s\S]*E-002/);
  assert.match((await c.get(`/entscheidungen/${e2.id}`)).text, /Ersetzt[\s\S]*E-001/);

  // Aufgabe aus Entscheidung: Verknüpfung entsteht, beide Seiten zeigen sie
  const form = await c.get(`/aufgaben/neu?von=decision:${e2.id}`);
  assert.match(form.text, /wird mit[\s\S]*E-002/);
  const created = await c.post('/aufgaben/neu', {
    title: 'Datenbank vergleichen',
    von: `decision:${e2.id}`,
  });
  assert.equal(created.status, 302);
  assert.match((await c.get(created.headers.location)).text, /Verknüpft mit[\s\S]*E-002/);
  assert.match((await c.get(`/entscheidungen/${e2.id}`)).text, /Erwähnt in[\s\S]*T-001/);
  // Unbekannte Quelle wird ignoriert, nichts bricht
  assert.equal((await c.get('/aufgaben/neu?von=raid_item:999')).status, 200);
  assert.equal((await c.get('/aufgaben/neu?von=quatsch')).status, 200);
});

test('Verknüpfungen: setzen, Fehler, entfernen, sichere Rücksprungziele', async () => {
  const c = await setup();
  await c.post('/aufgaben/neu', { title: 'Aufgabe A' });
  await c.post('/raid/neu', { type: 'risk', title: 'Siehe AP-9 und T-001' });
  const t = one(c, 'SELECT id FROM tasks');
  const r = one(c, 'SELECT id FROM raid_items');

  const back = `/aufgaben/${t.id}`;
  const link = await c.post('/verknuepfungen', {
    from_type: 'task',
    from_id: String(t.id),
    code: 'r-001',
    back,
  });
  assert.equal(link.status, 302);
  assert.equal(link.headers.location, `${back}#verknuepfungen`);
  assert.match((await c.get(back)).text, /R-001/);
  assert.equal(one(c, 'SELECT COUNT(*) AS n FROM links').n, 1);
  // "Erwähnt in" auf der Risikoseite: Gegenrichtung und Text "T-001"
  const risk = (await c.get(`/raid/${r.id}`)).text;
  assert.match(risk, /Erwähnt in[\s\S]*T-001/);

  // Fehler: doppelt, unbekannt, Selbstverweis, unbekannter Typ
  await c.post('/verknuepfungen', {
    from_type: 'task',
    from_id: String(t.id),
    code: 'R-001',
    back,
  });
  await c.post('/verknuepfungen', { from_type: 'task', from_id: String(t.id), code: 'Q-77', back });
  await c.post('/verknuepfungen', {
    from_type: 'task',
    from_id: String(t.id),
    code: 'T-001',
    back,
  });
  assert.equal(one(c, 'SELECT COUNT(*) AS n FROM links').n, 1);
  assert.equal(
    (await c.post('/verknuepfungen', { from_type: 'users', from_id: '1', code: 'R-001' })).status,
    404,
  );

  // Kein Open Redirect
  const evil = await c.post('/verknuepfungen', {
    from_type: 'task',
    from_id: String(t.id),
    code: 'R-001',
    back: '//evil.example/x',
  });
  assert.equal(evil.headers.location, '/#verknuepfungen');
  const evil2 = await c.post('/verknuepfungen', {
    from_type: 'task',
    from_id: String(t.id),
    code: 'R-001',
    back: 'https://evil.example',
  });
  assert.equal(evil2.headers.location, '/#verknuepfungen');

  // Entfernen
  const l = one(c, 'SELECT id FROM links');
  assert.equal((await c.post(`/verknuepfungen/${l.id}/entfernen`, { back })).status, 302);
  assert.equal(one(c, 'SELECT COUNT(*) AS n FROM links').n, 0);
  assert.equal((await c.post(`/verknuepfungen/${l.id}/entfernen`, { back })).status, 404);

  // Auch die M2-Seiten zeigen die Verknüpfungen (Arbeitspaket "Erwähnt in")
  await c.post('/arbeitspakete/neu', { title: 'Server', status: 'offen', progress: '0' });
  await c.post('/raid/neu', { type: 'risk', title: 'Betrifft AP-1' });
  const wp = one(c, 'SELECT id FROM work_packages');
  assert.match((await c.get(`/arbeitspakete/${wp.id}`)).text, /Erwähnt in[\s\S]*R-002/);
});

test('Mehrere Projekte: Daten und Zähler sind getrennt', async () => {
  const c = await setup();
  await c.post('/aufgaben/neu', { title: 'Nur in Demo' });
  await c.post('/projekte', { name: 'Zweites' });
  await c.post(`/projekte/${c.uidOf('Zweites')}/wechseln`);
  assert.doesNotMatch((await c.get('/aufgaben')).text, /Nur in Demo/);
  await c.post('/aufgaben/neu', { title: 'Nur im Zweiten' });
  assert.equal(c.dbOf('Zweites').prepare('SELECT code FROM tasks').get().code, 'T-001');
  // Die ID 1 gibt es in jedem Projekt, zeigt aber nur dessen eigene Aufgabe
  const page = (await c.get('/aufgaben/1')).text;
  assert.match(page, /Nur im Zweiten/);
  assert.doesNotMatch(page, /Nur in Demo/);
});
