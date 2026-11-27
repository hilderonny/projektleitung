const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient, recommendedIn } = require('./helpers');
const sh = require('../src/services/stakeholders');
const ms = require('../src/services/milestones');
const wps = require('../src/services/workpackages');

async function setup() {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  return c;
}
const one = (c, sql, ...a) => c.db.prepare(sql).get(...a);

test('Stakeholder: Markierung „empfohlen“ und Hinweise kommen aus derselben Quelle', async () => {
  const c = await setup();
  const form = await c.get('/stakeholder/neu');
  assert.deepEqual(recommendedIn(form.text).sort(), Object.keys(sh.RECOMMENDED).sort());
  assert.match(form.text, /placeholder="z\. B\. /);
  assert.match(form.text, /Wie mache ich es gut\?/);

  // Nur eine Rolle, skeptisch: Hinweise auf Detailseite und unter Lücken & Hinweise
  await c.post('/stakeholder/neu', {
    role: 'Betriebsrat',
    influence: 'H',
    interest: 'M',
    attitude: '-',
  });
  const s = one(c, 'SELECT * FROM stakeholders');
  const show = await c.get(`/stakeholder/${s.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Kein Name eingetragen/);
  assert.match(show.text, /Skeptische Haltung, aber keine Befürchtung erfasst\./);
  const gaps = await c.get('/luecken?modul=stakeholder');
  assert.match(gaps.text, /Niemand ist für den Kontakt verantwortlich\./);

  // Vollständig: keine Hinweise mehr
  const full = {
    name: 'Jens Hartmann',
    role: 'Mitbestimmung',
    expectation: 'Keine Leistungskontrolle',
    strategy: 'Vorab abstimmen',
    contact_owner: 'PL',
    fear: 'Protokollierung',
    attitude: '-',
  };
  assert.deepEqual(sh.hints(full), []);
  assert.deepEqual(sh.hints({ ...full, attitude: '0', fear: '' }), []);
});

test('Meilensteine: Markierung „empfohlen“ und Hinweise kommen aus derselben Quelle', async () => {
  const c = await setup();
  const form = await c.get('/meilensteine/neu');
  assert.deepEqual(recommendedIn(form.text).sort(), Object.keys(ms.RECOMMENDED).sort());
  assert.match(form.text, /placeholder="z\. B\. /);
  assert.match(form.text, /Wie mache ich es gut\?/);

  await c.post('/meilensteine/neu', { title: 'Infrastruktur bereit' });
  const m = one(c, 'SELECT * FROM milestones');
  const show = await c.get(`/meilensteine/${m.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Nicht festgelegt, wer abnimmt\./);
  const gaps = await c.get('/luecken?modul=meilensteine');
  assert.match(gaps.text, /Kein Plantermin\./);

  // Abgenommene Meilensteine brauchen keine Hinweise mehr
  assert.deepEqual(ms.hints({ status: 'abgenommen' }), []);
  assert.equal(ms.hints({ status: 'offen' }).length, Object.keys(ms.RECOMMENDED).length);
});

test('Arbeitspakete: Markierung „empfohlen“ und Hinweise kommen aus derselben Quelle', async () => {
  const c = await setup();
  const form = await c.get('/arbeitspakete/neu');
  assert.deepEqual(recommendedIn(form.text).sort(), Object.keys(wps.RECOMMENDED).sort());
  assert.match(form.text, /placeholder="z\. B\. /);
  assert.match(form.text, /Wie mache ich es gut\?/);

  await c.post('/arbeitspakete/neu', { title: 'Infrastruktur' });
  const parent = one(c, 'SELECT * FROM work_packages');
  await c.post('/arbeitspakete/neu', { title: 'Serverbereitstellung', parent_id: parent.id });
  const child = one(c, 'SELECT * FROM work_packages WHERE parent_id = ?', parent.id);
  const show = await c.get(`/arbeitspakete/${child.id}`);
  assert.match(show.text, /Noch offen/);
  assert.match(show.text, /Kein Ziel \/ Ergebnis beschrieben/);
  // Übergeordnete Pakete: nur der Hinweis auf die RACI-Matrix, keine Formularfelder
  const p = wps.listWithMeta(c.db, 1, '2026-11-27').find((w) => w.id === parent.id);
  assert.deepEqual(p.hints, ['Kein Verantwortlicher (A) in der RACI-Matrix']);
});

test('alle neuen Seiten rendern (leer)', async () => {
  const c = await setup();
  for (const url of [
    '/stakeholder',
    '/stakeholder/matrix',
    '/stakeholder/erwartungen',
    '/stakeholder/neu',
    '/arbeitspakete',
    '/arbeitspakete/neu',
    '/raci',
    '/meilensteine',
    '/meilensteine/historie',
    '/meilensteine/neu',
  ]) {
    const res = await c.get(url);
    assert.equal(res.status, 200, url);
  }
  assert.equal((await c.get('/stakeholder/999')).status, 404);
  assert.equal((await c.get('/arbeitspakete/999')).status, 404);
  assert.equal((await c.get('/meilensteine/999')).status, 404);
});

test('Stakeholder: Validierung, Anlegen, Matrix, Kontakt, Erwartung, Archiv', async () => {
  const c = await setup();
  const bad = await c.post('/stakeholder/neu', {});
  assert.equal((await c.post('/stakeholder/neu', { name: 'A', influence: 'X' })).status, 422);
  assert.equal(bad.status, 422);
  assert.match(bad.text, /mindestens Name, Funktion oder Rolle/);

  const ok = await c.post('/stakeholder/neu', {
    name: 'Erika Muster',
    role: 'Auftraggeber',
    influence: 'H',
    interest: 'H',
    attitude: '+',
    phone: '0151 1234567',
    email: 'erika@example.org',
  });
  assert.equal(ok.status, 302);
  assert.equal((await c.post('/stakeholder/neu', { name: 'B', email: 'kaputt' })).status, 422);
  const s = one(c, 'SELECT * FROM stakeholders');
  assert.equal(s.code, 'S-01');

  const detail = await c.get(`/stakeholder/${s.id}`);
  assert.match(detail.text, /mailto:erika@example.org/);
  assert.match(detail.text, /tel:01511234567/);
  const matrix = await c.get('/stakeholder/matrix');
  assert.match(matrix.text, /Eng steuern/);
  assert.match(matrix.text, /Erika Muster/);

  await c.post(`/stakeholder/${s.id}/kontakt`, {
    contact_date: '2020-01-01',
    note: 'Kickoff',
    next_contact: '2020-02-01',
  });
  const show = await c.get(`/stakeholder/${s.id}`);
  assert.match(show.text, /Kontakt überfällig/);
  assert.match(show.text, /01\.02\.2020/);
  assert.equal((await c.post(`/stakeholder/${s.id}/kontakt`, {})).status, 422);
  assert.match((await c.get('/stakeholder?contact=1')).text, /Erika Muster/);

  await c.post(`/stakeholder/${s.id}/erwartungen`, { description: 'Go-live im Q4' });
  const e = one(c, 'SELECT * FROM expectations');
  const hx = await c.agent
    .post(`/stakeholder/erwartungen/${e.id}/status?s=${s.id}`)
    .set('X-CSRF-Token', c.token)
    .set('HX-Request', 'true')
    .type('form')
    .send({ status: 'erfüllt' });
  assert.equal(hx.status, 200);
  assert.match(hx.text, /Go-live im Q4/);
  assert.equal(one(c, 'SELECT status FROM expectations').status, 'erfüllt');

  await c.post(`/stakeholder/${s.id}/archivieren`);
  assert.ok(one(c, 'SELECT archived_at FROM stakeholders').archived_at);
  assert.doesNotMatch((await c.get('/stakeholder')).text, /Erika Muster/);
  assert.match((await c.get('/stakeholder?archiv=1')).text, /Erika Muster/);
  await c.post(`/stakeholder/${s.id}/wiederherstellen`);
  assert.equal(one(c, 'SELECT archived_at FROM stakeholders').archived_at, null);
});

test('Arbeitspakete, Abhängigkeiten, Checklisten, RACI-Prüfung', async () => {
  const c = await setup();
  assert.equal((await c.post('/arbeitspakete/neu', { title: '' })).status, 422);
  await c.post('/arbeitspakete/neu', { title: 'Architektur', status: 'offen' });
  await c.post('/arbeitspakete/neu', { title: 'Server', end_date: '2020-01-01' });
  const [a, b] = c.db.prepare('SELECT * FROM work_packages ORDER BY id').all();
  assert.deepEqual([a.code, b.code], ['AP-1', 'AP-2']);

  // Unterpaket und ungültiges Elternpaket
  await c.post('/arbeitspakete/neu', { title: 'Detail', parent_id: String(a.id) });
  assert.equal(one(c, "SELECT code FROM work_packages WHERE title='Detail'").code, 'AP-1.1');
  const loop = await c.post(`/arbeitspakete/${a.id}/bearbeiten`, {
    title: 'Architektur',
    parent_id: String(one(c, "SELECT id FROM work_packages WHERE title='Detail'").id),
  });
  assert.equal(loop.status, 422);
  assert.match(loop.text, /eigenen Unterpaket/);

  // Abhängigkeit inkl. Zyklus
  await c.post(`/arbeitspakete/${b.id}/abhaengigkeiten`, { depends_on_id: String(a.id) });
  assert.equal(one(c, 'SELECT COUNT(*) n FROM wp_dependencies').n, 1);
  await c.post(`/arbeitspakete/${a.id}/abhaengigkeiten`, { depends_on_id: String(b.id) });
  assert.equal(one(c, 'SELECT COUNT(*) n FROM wp_dependencies').n, 1);

  // Checkliste mit htmx-Umschalten
  await c.post(`/arbeitspakete/${a.id}/checkliste`, { kind: 'deliverable', text: 'Konzept' });
  const item = one(c, 'SELECT * FROM wp_checklist');
  const tog = await c.agent
    .post(`/arbeitspakete/checkliste/${item.id}/umschalten`)
    .set('X-CSRF-Token', c.token)
    .set('HX-Request', 'true');
  assert.equal(tog.status, 200);
  assert.equal(one(c, 'SELECT done FROM wp_checklist').done, 1);

  // Inline-Status per htmx rendert die Tabelle
  const st = await c.agent
    .post(`/arbeitspakete/${b.id}/status`)
    .set('X-CSRF-Token', c.token)
    .set('HX-Request', 'true')
    .set('HX-Target', 'wp-table')
    .type('form')
    .send({ status: 'erledigt' });
  assert.equal(st.status, 200);
  assert.match(st.text, /AP-2/);
  assert.equal(one(c, 'SELECT progress FROM work_packages WHERE id=?', b.id).progress, 100);

  // RACI: Prüfung greift
  await c.post('/stakeholder/neu', { name: 'Anna', influence: 'H', interest: 'H' });
  await c.post('/raci/spalten', {
    stakeholder_id: String(one(c, 'SELECT id FROM stakeholders').id),
    label: '',
  });
  await c.post('/raci/spalten', { label: 'Architekt' });
  assert.equal((await c.post('/raci/spalten', {})).status, 422);
  const [c1, c2] = c.db.prepare('SELECT id FROM raci_columns ORDER BY id').all();
  let page = await c.get('/raci');
  assert.match(page.text, /verletzen die Prüfregeln/);
  assert.match(page.text, /Kein A/);

  const set = (wp, col, value) =>
    c.agent
      .post(`/raci/zelle/${wp}/${col}`)
      .set('X-CSRF-Token', c.token)
      .set('HX-Request', 'true')
      .type('form')
      .send({ value });
  await set(a.id, c1.id, 'A');
  await set(a.id, c2.id, 'R');
  const after = await set(a.id, c2.id, 'A');
  assert.match(after.text, /2× A/);
  await set(a.id, c2.id, 'R');
  const sub = one(c, "SELECT id FROM work_packages WHERE title='Detail'").id;
  await set(sub, c1.id, 'A/R');
  await set(b.id, c1.id, 'A/R');
  page = await c.get('/raci');
  assert.match(page.text, /erfüllen die Prüfregeln/);
  assert.equal((await set(a.id, c1.id, 'Z')).status, 404);

  // Steckbrief zeigt Verantwortliche aus RACI
  const show = await c.get(`/arbeitspakete/${a.id}`);
  assert.match(show.text, /Anna/);
  assert.match(show.text, /Architekt/);
  assert.doesNotMatch(show.text, /Kein Verantwortlicher/);

  // Archivieren
  await c.post(`/arbeitspakete/${b.id}/archivieren`);
  assert.doesNotMatch((await c.get('/arbeitspakete')).text, />Server</);
  assert.match((await c.get('/arbeitspakete?archiv=1')).text, />Server</);
});

test('Meilensteine: Terminverschiebung braucht Begründung, Historie, Verknüpfung', async () => {
  const c = await setup();
  assert.equal((await c.post('/meilensteine/neu', { title: '' })).status, 422);
  await c.post('/meilensteine/neu', { title: 'Architektur abgenommen', plan_date: '2099-07-01' });
  const m = one(c, 'SELECT * FROM milestones');
  assert.equal(m.code, 'M-01');

  const noReason = await c.post(`/meilensteine/${m.id}/bearbeiten`, {
    title: 'Architektur abgenommen',
    plan_date: '2099-07-15',
  });
  assert.equal(noReason.status, 422);
  assert.match(noReason.text, /Terminverschiebung begründen/);
  assert.match(noReason.text, /value="2099-07-15"/);

  const ok = await c.post(`/meilensteine/${m.id}/bearbeiten`, {
    title: 'Architektur abgenommen',
    plan_date: '2099-07-15',
    shift_reason: 'Review verschoben',
    shift_approved_by: 'CR-001',
  });
  assert.equal(ok.status, 302);
  const hist = await c.get('/meilensteine/historie');
  assert.match(hist.text, /Review verschoben/);
  assert.match(hist.text, /01\.07\.2099/);
  assert.match(hist.text, /CR-001/);

  // Manuelle Ampel braucht Begründung
  const amp = await c.post(`/meilensteine/${m.id}/bearbeiten`, {
    title: 'Architektur abgenommen',
    plan_date: '2099-07-15',
    ampel_override: 'rot',
  });
  assert.equal(amp.status, 422);
  assert.match(amp.text, /manuelle Ampel begründen/);

  // Verknüpfung mit Arbeitspaket
  await c.post('/arbeitspakete/neu', { title: 'Konzept' });
  const wp = one(c, 'SELECT id FROM work_packages');
  await c.post(`/meilensteine/${m.id}/arbeitspakete`, { wp_id: String(wp.id) });
  assert.match((await c.get(`/meilensteine/${m.id}`)).text, /Konzept/);
  assert.match((await c.get(`/arbeitspakete/${wp.id}`)).text, /M-01/);

  // Inline-Status
  const st = await c.agent
    .post(`/meilensteine/${m.id}/status`)
    .set('X-CSRF-Token', c.token)
    .set('HX-Request', 'true')
    .set('HX-Target', 'ms-table')
    .type('form')
    .send({ status: 'abgenommen' });
  assert.equal(st.status, 200);
  assert.equal(one(c, 'SELECT status FROM milestones').status, 'abgenommen');
  assert.match((await c.get('/meilensteine')).text, /Im Plan/);

  await c.post(`/meilensteine/${m.id}/archivieren`);
  assert.doesNotMatch((await c.get('/meilensteine')).text, /Architektur abgenommen/);
  await c.post(`/meilensteine/${m.id}/wiederherstellen`);
  assert.match((await c.get('/meilensteine')).text, /Architektur abgenommen/);
});

test('Planungsdaten sind projektbezogen', async () => {
  const c = await setup();
  await c.post('/stakeholder/neu', { name: 'Nur Demo' });
  const id = one(c, 'SELECT id FROM stakeholders').id;
  await c.post('/projekte', { name: 'Zweites' });
  assert.equal((await c.get(`/stakeholder/${id}`)).status, 404);
  assert.doesNotMatch((await c.get('/stakeholder')).text, /Nur Demo/);
});
