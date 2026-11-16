// M5, Etappe 2: Statusberichte (Generator, Versionen, Druckansicht) und Datensicherung
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createClient, createTestDb } = require('./helpers');
const { parseForm } = require('../src/lib/validate');
const { addDays, todayIso } = require('../src/lib/format');
const projects = require('../src/services/projects');
const reports = require('../src/services/statusreports');
const comm = require('../src/services/comm');
const backup = require('../src/services/backup');
const references = require('../src/services/references');
const ms = require('../src/services/milestones');
const raid = require('../src/services/raid');
const tasks = require('../src/services/tasks');
const decisions = require('../src/services/decisions');
const changes = require('../src/services/changes');
const overrides = require('../src/services/overrides');
const { getHistory } = require('../src/services/history');

const TODAY = '2026-06-15';
const form = (schema, body) => {
  const r = parseForm(schema, body);
  assert.ok(r.data, JSON.stringify(r.errors));
  return r.data;
};
const reportData = (over = {}) =>
  form(reports.reportSchema, { title: 'Bericht', report_date: TODAY, ...over });

function setup() {
  const { db } = createTestDb();
  const pid = projects.createProject(db, { name: 'Test', client: 'ACME', manager: 'PL' });
  db.prepare(
    `UPDATE projects SET budget_total = 100000, tolerance_budget_pct = 10, tolerance_days = 5,
       effort_internal_pt = 200 WHERE id = ?`,
  ).run(pid);
  return { db, pid, project: () => projects.getProject(db, pid) };
}

function seed({ db, pid }) {
  ms.createMilestone(
    db,
    pid,
    form(ms.milestoneSchema, { title: 'Pilot', plan_date: '2026-06-01' }),
  );
  ms.createMilestone(
    db,
    pid,
    form(ms.milestoneSchema, { title: 'Go-Live', plan_date: '2026-09-01' }),
  );
  raid.create(
    db,
    pid,
    form(raid.raidSchema, { type: 'risk', title: 'Ausfall', probability: '2', impact: '2' }),
    TODAY,
  );
  decisions.create(
    db,
    pid,
    form(decisions.decisionSchema, {
      title: 'Cloud?',
      due_date: '2026-06-20',
      recommendation: 'Cloud nehmen',
      consequence_if_late: 'Termin wackelt',
    }),
    TODAY,
  );
  changes.create(
    db,
    pid,
    form(changes.changeSchema, { title: 'Zusatzmodul', status: 'genehmigt', cost_eur: '3.000' }),
    TODAY,
  );
}

test('Generator: Datenstand mit festem heute (Ampeln, Meilensteine, Risiken, Entscheidungen, Änderungen, Budget)', () => {
  const s = setup();
  seed(s);
  const snap = reports.buildSnapshot(s.db, s.project(), TODAY);
  assert.equal(snap.generatedOn, TODAY);
  assert.equal(snap.project.name, 'Test');
  assert.equal(snap.ampel.termine.value, 'rot'); // Pilot am 01.06. überschritten
  assert.equal(snap.ampel.gesamt.value, 'rot');
  assert.equal(snap.ampel.gesamt.trend, null);
  assert.deepEqual(
    snap.milestones.map((m) => m.title),
    ['Pilot', 'Go-Live'],
  );
  assert.equal(snap.milestones[0].ampel.value, 'rot');
  assert.equal(snap.risks.length, 1);
  assert.equal(snap.risks[0].value, 4);
  assert.equal(snap.risks[0].change, null); // kein früherer Bericht
  assert.deepEqual(Object.keys(snap.riskValues), [snap.risks[0].code]);
  assert.equal(snap.decisions[0].title, 'Cloud?');
  assert.equal(snap.decisions[0].recommendation, 'Cloud nehmen');
  assert.equal(snap.decisions[0].overdue, false);
  assert.equal(snap.changes[0].title, 'Zusatzmodul');
  assert.match(snap.changes[0].impact, /3000 €/);
  assert.equal(snap.budget.plan, 100000);
  assert.equal(snap.budget.current, 103000);
  assert.equal(snap.effort.plan, 200);
  // derselbe Stand, anderes heute: nur Datum und davon abhängige Werte ändern sich
  const later = reports.buildSnapshot(s.db, s.project(), '2026-06-25');
  assert.equal(later.generatedOn, '2026-06-25');
  assert.equal(later.decisions[0].overdue, true);
  assert.equal(reports.buildSnapshot(s.db, s.project(), '2026-06-20').decisions[0].overdue, false); // am Fristtag noch nicht überfällig
});

test('Entwurf: Zeitraum, Kommentare je Dimension, Vorschläge für Erreicht und Geplant', () => {
  const s = setup();
  seed(s);
  tasks.create(
    s.db,
    s.pid,
    form(tasks.taskSchema, { title: 'Server bestellt', status: 'erledigt' }),
  );
  tasks.create(
    s.db,
    s.pid,
    form(tasks.taskSchema, { title: 'Test planen', due_date: '2026-06-20' }),
  );
  const d = reports.draftFor(s.db, s.project(), TODAY);
  assert.equal(d.values.report_date, TODAY);
  assert.equal(d.values.period_to, TODAY);
  assert.equal(d.values.period_from, '2026-06-01'); // 14 Tage zurück
  assert.equal(d.values.author, 'PL');
  assert.match(d.values.achieved, /Server bestellt \(Aufgabe erledigt\)/);
  assert.match(d.values.planned, /Test planen \(bis 20\.06\.2026\)/);
  assert.match(d.values.comment_termine, /1 Meilenstein rot/);
  assert.equal(d.values.previous_id, '');
});

test('Speichern: ID SB-001, Version, eingefroren, nie wiederverwendete IDs', () => {
  const s = setup();
  seed(s);
  const id1 = reports.create(s.db, s.project(), reportData({ summary: 'Läuft' }), TODAY);
  const r1 = reports.getDetail(s.db, s.pid, id1);
  assert.equal(r1.code, 'SB-001');
  assert.equal(r1.version, 1);
  assert.equal(r1.summary, 'Läuft');
  assert.equal(r1.snapshot.milestones.length, 2);
  assert.equal(r1.comments.gesamt, '');

  // spätere Datenänderungen berühren den gespeicherten Bericht nicht
  ms.createMilestone(
    s.db,
    s.pid,
    form(ms.milestoneSchema, { title: 'Neu', plan_date: '2026-12-01' }),
  );
  overrides.setOverride(s.db, s.pid, 'gesamt', { ampel: 'gruen', reason: 'egal' });
  const again = reports.getDetail(s.db, s.pid, id1);
  assert.deepEqual(again.snapshot, r1.snapshot);
  assert.equal(again.snapshot.ampel.gesamt.manual, false);

  // Datenbank-Trigger: weder Texte noch Datenstand lassen sich nachträglich ändern
  for (const col of ['title', 'summary', 'snapshot', 'report_date', 'comments', 'version']) {
    const val = col === 'version' ? 5 : 'x';
    assert.throws(
      () => s.db.prepare(`UPDATE status_reports SET ${col} = ? WHERE id = ?`).run(val, id1),
      /nicht verändert/,
      col,
    );
  }

  // Archivieren ist erlaubt und ändert nur archived_at
  assert.equal(reports.setArchived(s.db, s.pid, id1, true), true);
  assert.equal(reports.listItems(s.db, s.pid).length, 0);
  assert.equal(reports.listItems(s.db, s.pid, { archived: true }).length, 1);
  reports.setArchived(s.db, s.pid, id1, false);

  const id2 = reports.create(s.db, s.project(), reportData(), TODAY);
  assert.equal(reports.get(s.db, s.pid, id2).code, 'SB-002');
  reports.setArchived(s.db, s.pid, id2, true);
  const id3 = reports.create(s.db, s.project(), reportData(), TODAY);
  assert.equal(reports.get(s.db, s.pid, id3).code, 'SB-003'); // SB-002 wird nicht wiederverwendet

  const log = getHistory(s.db, 'status_report', id1);
  assert.ok(log.some((l) => l.new_value === 'gespeichert'));
  assert.ok(log.some((l) => l.field === 'Archiv'));
});

test('Korrektur = neue Version: Verweis auf das Original, Vergleichsstand bleibt erhalten', () => {
  const s = setup();
  seed(s);
  const id1 = reports.create(s.db, s.project(), reportData({ summary: 'Alt' }), TODAY);
  // Risiko steigt, zweiter Bericht zeigt die Veränderung gegenüber dem ersten
  const risk = s.db.prepare('SELECT id FROM raid_items').get();
  raid.update(
    s.db,
    s.pid,
    risk.id,
    {
      ...s.db.prepare('SELECT * FROM raid_items WHERE id = ?').get(risk.id),
      probability: 4,
      impact: 3,
    },
    TODAY,
  );
  const id2 = reports.create(
    s.db,
    s.project(),
    reportData({ title: 'Zwei', report_date: '2026-06-22' }),
    '2026-06-22',
  );
  assert.equal(reports.getDetail(s.db, s.pid, id2).snapshot.risks[0].change.key, 'hoeher');
  assert.equal(reports.getDetail(s.db, s.pid, id2).snapshot.previous.code, 'SB-001');

  // Korrektur von SB-002: Version 2, vergleicht weiter mit SB-001 (nicht mit sich selbst)
  const id3 = reports.create(
    s.db,
    s.project(),
    reportData({ title: 'Zwei', previous_id: String(id2), summary: 'Korrigiert' }),
    '2026-06-23',
  );
  const r3 = reports.getDetail(s.db, s.pid, id3);
  assert.equal(r3.version, 2);
  assert.equal(r3.previousReport.code, 'SB-002');
  assert.equal(r3.snapshot.previous.code, 'SB-001');
  assert.equal(r3.snapshot.risks[0].change.key, 'hoeher');
  // das Original bleibt unverändert und kennt die neuere Version
  const r2 = reports.getDetail(s.db, s.pid, id2);
  assert.equal(r2.summary, '');
  assert.equal(r2.newerVersions[0].code, 'SB-003');
  // Entwurf der Korrektur übernimmt Texte des Originals
  const draft = reports.draftFor(s.db, s.project(), '2026-06-24', { basisId: id3 });
  assert.equal(draft.values.summary, 'Korrigiert');
  assert.equal(draft.values.previous_id, String(id3));
  // unbekanntes Original wird abgelehnt
  assert.throws(
    () => reports.create(s.db, s.project(), reportData({ previous_id: '9999' }), TODAY),
    /existiert nicht/,
  );
  assert.ok(id1);
});

test('Liste: Filter, Sortierung, nur aktuelle Versionen', () => {
  const s = setup();
  seed(s);
  const a = reports.create(s.db, s.project(), reportData({ title: 'Alpha', author: 'Eva' }), TODAY);
  s.db.prepare('UPDATE projects SET budget_total = NULL').run(); // anderer Stand, gleiche Ampel
  reports.create(
    s.db,
    s.project(),
    reportData({ title: 'Beta', report_date: '2026-06-22', previous_id: String(a) }),
    '2026-06-22',
  );
  const all = reports.listItems(s.db, s.pid);
  assert.deepEqual(
    all.map((r) => r.title),
    ['Beta', 'Alpha'],
  ); // neueste zuerst
  assert.deepEqual(
    reports.listItems(s.db, s.pid, { sort: 'date', dir: 'asc' }).map((r) => r.title),
    ['Alpha', 'Beta'],
  );
  assert.deepEqual(
    reports.listItems(s.db, s.pid, { aktuell: true }).map((r) => r.title),
    ['Beta'],
  );
  assert.equal(reports.listItems(s.db, s.pid, { q: 'eva' }).length, 1);
  assert.equal(reports.listItems(s.db, s.pid, { ampel: 'rot' }).length, 2);
  assert.equal(reports.listItems(s.db, s.pid, { ampel: 'gruen' }).length, 0);
  assert.equal(reports.listItems(s.db, s.pid, { sort: 'version', dir: 'desc' })[0].title, 'Beta');
});

test('Versandvermerk: Kommunikationsplan wird verknüpft und auf heute gesetzt', () => {
  const s = setup();
  const br = comm.reports.create(
    s.db,
    s.pid,
    form(comm.reportSchema, { title: 'Statusbericht an Lenkungskreis', rhythm: 'wöchentlich' }),
  );
  const brRow = comm.reports.get(s.db, s.pid, br);
  assert.equal(brRow.last_sent, null);
  const id = reports.create(
    s.db,
    s.project(),
    reportData({ comm_report_id: String(br), mark_sent: '1' }),
    TODAY,
  );
  assert.equal(comm.reports.get(s.db, s.pid, br).last_sent, TODAY);
  const r = reports.getDetail(s.db, s.pid, id);
  assert.equal(r.sent_on, TODAY);
  assert.equal(r.commReport.code, brRow.code);
  assert.ok(
    references
      .forEntity(s.db, s.pid, 'status_report', id)
      .linked.some((l) => l.code === brRow.code),
  );

  // ohne Häkchen wird nichts als versendet vermerkt
  const br2 = comm.reports.create(s.db, s.pid, form(comm.reportSchema, { title: 'Zweiter' }));
  const id2 = reports.create(s.db, s.project(), reportData({ comm_report_id: String(br2) }), TODAY);
  assert.equal(comm.reports.get(s.db, s.pid, br2).last_sent, null);
  assert.equal(reports.get(s.db, s.pid, id2).sent_on, null);
  // fremder Bericht aus anderem Projekt wird abgelehnt
  const other = projects.createProject(s.db, { name: 'Anderes', client: '', manager: '' });
  const foreign = comm.reports.create(s.db, other, form(comm.reportSchema, { title: 'Fremd' }));
  assert.throws(
    () => reports.create(s.db, s.project(), reportData({ comm_report_id: String(foreign) }), TODAY),
    /existiert nicht/,
  );
});

test('Projekttrennung: Berichte eines Projekts sind im anderen unsichtbar', () => {
  const s = setup();
  const id = reports.create(s.db, s.project(), reportData(), TODAY);
  const other = projects.createProject(s.db, { name: 'Zwei', client: '', manager: '' });
  assert.equal(reports.get(s.db, other, id), undefined);
  assert.equal(reports.getDetail(s.db, other, id), null);
  assert.equal(reports.listItems(s.db, other).length, 0);
  assert.equal(reports.setArchived(s.db, other, id, true), false);
  // IDs zählen je Projekt
  const p2 = projects.getProject(s.db, other);
  const id2 = reports.create(s.db, p2, reportData(), TODAY);
  assert.equal(reports.get(s.db, other, id2).code, 'SB-001');
});

test('Schema: Titel und Datum Pflicht, Zeitraum muss stimmig sein', () => {
  const bad = (body) => parseForm(reports.reportSchema, body).errors;
  assert.ok(bad({ title: '', report_date: TODAY }).title);
  assert.ok(bad({ title: 'x', report_date: '' }).report_date);
  assert.ok(bad({ title: 'x', report_date: 'gestern' }).report_date);
  assert.ok(
    bad({ title: 'x', report_date: TODAY, period_from: '2026-06-10', period_to: '2026-06-01' })
      .period_to,
  );
  assert.equal(bad({ title: 'x', report_date: TODAY, period_from: '2026-06-01' }), undefined);
});

// --- Datensicherung ---
test('Backup: VACUUM INTO erzeugt eine vollständige, lesbare Kopie mit Zeitstempel', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-backup-'));
  try {
    const s = setup();
    seed(s);
    const when = new Date(2026, 5, 15, 9, 8, 7);
    assert.equal(backup.backupName(when), 'project-20260615-090807.db');
    const { file, bytes } = backup.createBackup(s.db, path.join(dir, 'neu', 'ordner'), when);
    assert.ok(bytes > 0);
    assert.equal(path.basename(file), 'project-20260615-090807.db');
    const copy = new DatabaseSync(file);
    assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM milestones').get().n, 2);
    assert.equal(copy.prepare('SELECT name FROM projects').get().name, 'Test');
    copy.close();
    // zweite Sicherung in derselben Sekunde wird nicht überschrieben
    assert.throws(
      () => backup.createBackup(s.db, path.join(dir, 'neu', 'ordner'), when),
      /existiert bereits/,
    );
    backup.createBackup(s.db, path.join(dir, 'neu', 'ordner'), new Date(2026, 5, 16, 1, 2, 3));
    const list = backup.listBackups(path.join(dir, 'neu', 'ordner'));
    assert.deepEqual(
      list.map((b) => b.date),
      ['2026-06-16', '2026-06-15'],
    );
    assert.equal(backup.lastBackupDate(path.join(dir, 'neu', 'ordner')), '2026-06-16');
    // fremde Dateien und fehlende Ordner stören nicht
    fs.writeFileSync(path.join(dir, 'neu', 'ordner', 'notizen.txt'), 'x');
    assert.equal(backup.listBackups(path.join(dir, 'neu', 'ordner')).length, 2);
    assert.equal(backup.lastBackupDate(path.join(dir, 'gibt-es-nicht')), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- Routen ---
const REAL_TODAY = todayIso();

async function webSetup() {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  return c;
}
const one = (c, sql, ...a) => c.db.prepare(sql).get(...a);

test('Routen: Liste, Generator, Speichern, Anzeige, Druckansicht', async () => {
  const c = await webSetup();
  await c.post('/meilensteine/neu', { title: 'Pilot', plan_date: addDays(REAL_TODAY, -2) });
  await c.post('/entscheidungen/neu', {
    title: 'Cloud oder Hausrechner',
    due_date: addDays(REAL_TODAY, 3),
  });

  let res = await c.get('/statusberichte');
  assert.equal(res.status, 200);
  assert.match(res.text, /Noch keine Statusberichte/);
  assert.match(res.text, /href="\/statusberichte\/neu"/);

  res = await c.get('/statusberichte/neu');
  assert.equal(res.status, 200);
  assert.match(res.text, /Cloud oder Hausrechner/);
  assert.match(res.text, /name="comment_termine"/);
  assert.doesNotMatch(res.text, /style="/);

  // ohne CSRF-Token
  const nocsrf = await c.agent.post('/statusberichte/neu').type('form').send({ title: 'x' });
  assert.equal(nocsrf.status, 403);

  // Validierung
  const bad = await c.post('/statusberichte/neu', {
    title: '',
    report_date: REAL_TODAY,
    summary: 'bleibt',
  });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Der Titel ist ein Pflichtfeld/);
  assert.match(bad.text, />bleibt</);
  assert.equal(one(c, 'SELECT COUNT(*) AS n FROM status_reports').n, 0);

  const ok = await c.post('/statusberichte/neu', {
    title: 'Statusbericht Test',
    report_date: REAL_TODAY,
    summary: 'Alles im Griff',
    achieved: '- Server bestellt\n- Test geplant',
    comment_termine: 'Pilot verschoben',
  });
  assert.equal(ok.status, 302);
  const url = ok.headers.location;
  assert.match(url, /^\/statusberichte\/\d+$/);

  res = await c.get(url);
  assert.equal(res.status, 200);
  for (const t of [
    'SB-001',
    'Version 1',
    'Alles im Griff',
    'Pilot verschoben',
    'Cloud oder Hausrechner',
    '1. Auf einen Blick',
    '9. Sonstiges',
    'Server bestellt',
    'Plan verfehlt',
  ])
    assert.ok(res.text.includes(t), `fehlt: ${t}`);
  assert.match(res.text, /<li>Server bestellt<\/li>/);
  assert.match(res.text, /id="verknuepfungen"/); // Verknüpft mit / Erwähnt in
  assert.match(res.text, /Änderungsverlauf/);

  // Druckansicht ohne Navigation, mit Druckknopf
  const print = await c.get(`${url}/druck`);
  assert.equal(print.status, 200);
  assert.match(print.text, /print-page/);
  assert.match(print.text, /data-action="print"/);
  assert.doesNotMatch(print.text, /class="sidebar"/);
  assert.doesNotMatch(print.text, /style="/);
  assert.match(print.text, /Statusbericht Test/);

  res = await c.get('/statusberichte');
  assert.match(res.text, /SB-001/);
  assert.match(res.text, /Statusbericht Test/);
  for (const q of [
    '?q=test',
    '?ampel=rot',
    '?aktuell=1',
    '?sort=ampel&dir=asc',
    '?archiv=1',
    '?sort=nix',
  ]) {
    assert.equal((await c.get(`/statusberichte${q}`)).status, 200, q);
  }
  assert.match((await c.get('/statusberichte?q=zzz')).text, /Keine Berichte für diese Auswahl/);
});

test('Routen: gespeicherte Berichte sind unveränderlich, Korrektur ergibt neue Version', async () => {
  const c = await webSetup();
  const ok = await c.post('/statusberichte/neu', {
    title: 'Original',
    report_date: REAL_TODAY,
    summary: 'Erster Stand',
  });
  const url = ok.headers.location;
  const id = Number(url.split('/').pop());

  // keine Bearbeiten-Route, kein Überschreiben per POST
  assert.equal((await c.get(`${url}/bearbeiten`)).status, 404);
  assert.equal((await c.post(`${url}/bearbeiten`, { title: 'Hack' })).status, 404);
  assert.equal((await c.post(url, { title: 'Hack' })).status, 404);
  assert.equal(one(c, 'SELECT title FROM status_reports WHERE id = ?', id).title, 'Original');

  // Korrektur: Formular mit Texten des Originals, Speichern ergibt Version 2
  const draft = await c.get(`/statusberichte/neu?basis=${id}`);
  assert.equal(draft.status, 200);
  assert.match(draft.text, /Neue Version von SB-001/);
  assert.match(draft.text, /Erster Stand/);
  const fix = await c.post('/statusberichte/neu', {
    title: 'Original',
    report_date: REAL_TODAY,
    summary: 'Korrigierter Stand',
    previous_id: String(id),
  });
  assert.equal(fix.status, 302);
  const v2 = await c.get(fix.headers.location);
  assert.match(v2.text, /Version 2/);
  assert.match(v2.text, /Korrektur von SB-001/);
  const v1 = await c.get(url);
  assert.match(v1.text, /Erster Stand/);
  assert.doesNotMatch(v1.text, /Korrigierter Stand/);
  assert.match(v1.text, /neuere Version/);

  assert.equal((await c.get('/statusberichte/neu?basis=9999')).status, 404);
  const badPrev = await c.post('/statusberichte/neu', {
    title: 'x',
    report_date: REAL_TODAY,
    previous_id: '9999',
  });
  assert.equal(badPrev.status, 404);

  // Archiv (kein Löschen) mit Wiederherstellung
  assert.equal((await c.post(`${url}/archivieren`)).status, 302);
  assert.doesNotMatch((await c.get('/statusberichte')).text, new RegExp(`href="${url}"`));
  assert.match((await c.get('/statusberichte?archiv=1')).text, new RegExp(`href="${url}"`));
  assert.equal((await c.post(`${url}/wiederherstellen`)).status, 302);
  assert.match((await c.get('/statusberichte')).text, new RegExp(`href="${url}"`));
});

test('Routen: 404 für unbekannte Berichte, Projekttrennung, Versandvermerk', async () => {
  const c = await webSetup();
  for (const u of ['/statusberichte/9', '/statusberichte/9/druck'])
    assert.equal((await c.get(u)).status, 404, u);
  assert.equal((await c.post('/statusberichte/9/archivieren')).status, 404);

  await c.post('/kommunikation/berichte/neu', { title: 'Statusbericht an Lenkungskreis' });
  const br = one(c, 'SELECT * FROM comm_reports');
  const ok = await c.post('/statusberichte/neu', {
    title: 'Mit Versand',
    report_date: REAL_TODAY,
    comm_report_id: String(br.id),
    mark_sent: '1',
  });
  assert.equal(ok.status, 302);
  assert.equal(
    one(c, 'SELECT last_sent FROM comm_reports WHERE id = ?', br.id).last_sent,
    REAL_TODAY,
  );
  const page = await c.get(ok.headers.location);
  assert.match(page.text, new RegExp(`href="/kommunikation/berichte/${br.id}"`));

  // unbekannter Bericht im Kommunikationsplan: 422, nichts gespeichert
  const count = one(c, 'SELECT COUNT(*) AS n FROM status_reports').n;
  const bad = await c.post('/statusberichte/neu', {
    title: 'x',
    report_date: REAL_TODAY,
    comm_report_id: '9999',
  });
  assert.equal(bad.status, 422);
  assert.equal(one(c, 'SELECT COUNT(*) AS n FROM status_reports').n, count);

  // anderes Projekt sieht den Bericht nicht
  await c.post('/projekte', { name: 'Zweit' });
  const second = one(c, "SELECT id FROM projects WHERE name = 'Zweit'").id;
  await c.post(`/projekte/${second}/wechseln`);
  assert.equal((await c.get(ok.headers.location)).status, 404);
  assert.match((await c.get('/statusberichte')).text, /Noch keine Statusberichte/);
});

test('Dashboard: letzter Statusbericht und Sicherungshinweis aus BACKUP_DIR', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-backup-web-'));
  const old = process.env.BACKUP_DIR;
  process.env.BACKUP_DIR = dir;
  try {
    const c = await webSetup();
    let home = await c.get('/');
    assert.match(home.text, /Noch keine Datensicherung vorhanden/);
    // Sicherungen liegen je Projekt in BACKUP_DIR/<uid>/; die eines anderen Projekts zählt nicht
    backup.createBackup(c.db, path.join(dir, 'ffffffffffffffff'));
    home = await c.get('/');
    assert.match(home.text, /Noch keine Datensicherung vorhanden/);
    backup.createBackup(c.db, backup.backupDirFor(dir, c.uidOf('Demo')));
    await c.post('/statusberichte/neu', { title: 'Bericht', report_date: REAL_TODAY });
    home = await c.get('/');
    assert.match(home.text, /Letzte Datensicherung heute/);
    assert.match(home.text, /zuletzt <a href="\/statusberichte\/\d+">SB-001<\/a>/);
    assert.doesNotMatch(home.text, /Noch keine Datensicherung/);
    // Trend: Gesamtampel vergleicht jetzt mit dem Statusbericht
    assert.match(home.text, /Trend gegenüber Statusbericht SB-001/);
  } finally {
    if (old === undefined) delete process.env.BACKUP_DIR;
    else process.env.BACKUP_DIR = old;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
