// M5, Etappe 1: Dimensionsampeln, Überschreibungen, Trend, Lücken & Hinweise (Services)
const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestDb } = require('./helpers');
const { parseForm } = require('../src/lib/validate');
const projects = require('../src/services/projects');
const cockpit = require('../src/services/cockpit');
const overrides = require('../src/services/overrides');
const gaps = require('../src/services/gaps');
const headsup = require('../src/services/headsup');
const ms = require('../src/services/milestones');
const tasks = require('../src/services/tasks');
const raid = require('../src/services/raid');
const decisions = require('../src/services/decisions');
const changes = require('../src/services/changes');
const suppliers = require('../src/services/suppliers');
const deliveries = require('../src/services/deliveries');
const meetings = require('../src/services/meetings');
const { getHistory } = require('../src/services/history');

const TODAY = '2026-06-15';

function setup(extra = {}) {
  const { db } = createTestDb();
  const pid = projects.createProject(db, { name: 'Test', client: 'ACME', manager: 'PL' });
  db.prepare(
    `UPDATE projects SET budget_total = ?, tolerance_budget_pct = ?, tolerance_days = ?,
       effort_internal_pt = ? WHERE id = ?`,
  ).run(extra.budget ?? 100000, extra.tolPct ?? 10, extra.tolDays ?? 5, extra.pt ?? 200, pid);
  return { db, pid, project: () => projects.getProject(db, pid) };
}
const form = (schema, body) => {
  const r = parseForm(schema, body);
  assert.ok(r.data, JSON.stringify(r.errors));
  return r.data;
};
const dims = (db, project) => cockpit.ampeln(db, project, TODAY).ampeln;

test('Leeres Projekt: keine Dimension bewertet, Gesamtampel ohne Wert', () => {
  const { db, project } = setup();
  db.prepare('UPDATE projects SET budget_total = NULL, effort_internal_pt = NULL').run();
  const a = dims(db, project());
  for (const k of ['gesamt', 'termine', 'budget', 'umfang', 'ressourcen', 'zulieferer'])
    assert.equal(a[k].value, null, k);
  assert.equal(a.gesamt.trend, null);
});

test('Termine und Gesamt folgen den Meilensteinen; Gesamt = schlechteste Dimension', () => {
  const { db, pid, project } = setup();
  ms.createMilestone(
    db,
    pid,
    form(ms.milestoneSchema, { title: 'Pilot', plan_date: '2026-06-01', status: 'offen' }),
  );
  ms.createMilestone(
    db,
    pid,
    form(ms.milestoneSchema, { title: 'Go-Live', plan_date: '2026-09-01', status: 'offen' }),
  );
  const a = dims(db, project());
  assert.equal(a.termine.value, 'rot');
  assert.match(a.termine.comment, /1 Meilenstein rot/);
  assert.equal(a.gesamt.value, 'rot');
  assert.equal(a.gesamt.manual, false);
});

test('Überschreibung: Pflichtbegründung, Begründung im Modell, aufheben, Verlauf', () => {
  const { db, pid, project } = setup();
  ms.createMilestone(
    db,
    pid,
    form(ms.milestoneSchema, { title: 'Pilot', plan_date: '2026-06-01' }),
  );
  // ohne Begründung ungültig
  assert.ok(parseForm(overrides.overrideSchema, { ampel: 'gelb', reason: '  ' }).errors.reason);
  assert.ok(parseForm(overrides.overrideSchema, { ampel: 'lila', reason: 'x' }).errors.ampel);

  overrides.setOverride(db, pid, 'termine', { ampel: 'gelb', reason: 'Aufholplan steht' }, 'rot');
  let a = dims(db, project());
  assert.equal(a.termine.value, 'gelb');
  assert.equal(a.termine.manual, true);
  assert.equal(a.termine.computed, 'rot');
  assert.equal(a.termine.overrideReason, 'Aufholplan steht');
  // die Gesamtampel rechnet mit dem wirksamen Wert der Dimension
  assert.equal(a.gesamt.value, 'gelb');

  // zweite Überschreibung ersetzt die erste, die erste bleibt im Verlauf
  overrides.setOverride(db, pid, 'termine', { ampel: 'gruen', reason: 'Pilot nachgeholt' }, 'rot');
  assert.equal(overrides.listActive(db, pid).size, 1);
  assert.equal(overrides.listHistory(db, pid, 'termine').length, 2);

  // Gesamtampel kann selbst überschrieben werden
  overrides.setOverride(db, pid, 'gesamt', { ampel: 'rot', reason: 'Lenkungskreis sieht es so' });
  a = dims(db, project());
  assert.equal(a.gesamt.value, 'rot');
  assert.equal(a.gesamt.computed, 'gruen');

  // aufheben: wieder berechnet
  assert.equal(overrides.liftOverride(db, pid, 'termine', 'Pilot ist durch'), true);
  assert.equal(overrides.liftOverride(db, pid, 'termine'), false);
  a = dims(db, project());
  assert.equal(a.termine.manual, false);
  assert.equal(a.termine.value, 'rot');

  // Änderungen stehen im Verlauf
  const log = db
    .prepare("SELECT * FROM change_log WHERE entity_type = 'status_override' ORDER BY id")
    .all();
  assert.ok(log.length >= 4);
  assert.match(log[0].new_value, /Aufholplan steht/);
  assert.ok(getHistory(db, 'status_override', log[0].entity_id).length >= 1);
  assert.equal(overrides.setOverride(db, pid, 'unbekannt', { ampel: 'gelb', reason: 'x' }), false);
});

test('Trend vergleicht mit abgeschlossener Review bzw. neuestem Statusbericht', () => {
  const { db, pid, project } = setup();
  ms.createMilestone(
    db,
    pid,
    form(ms.milestoneSchema, { title: 'Pilot', plan_date: '2026-06-01' }),
  );
  assert.equal(dims(db, project()).termine.trend, null);
  assert.equal(cockpit.ampeln(db, project(), TODAY).baseline, null);

  db.prepare(
    `INSERT INTO review_runs (project_id, started_on, completed_on, snapshot)
     VALUES (?, '2026-06-08', '2026-06-08', ?)`,
  ).run(pid, JSON.stringify({ termine: 'gruen', gesamt: 'gruen', budget: null }));
  const r = cockpit.ampeln(db, project(), TODAY);
  assert.equal(r.ampeln.termine.trend.key, 'schlechter');
  assert.equal(r.ampeln.gesamt.trend.symbol, '↓');
  assert.equal(r.ampeln.budget.trend, null); // keine Vergleichswerte
  assert.equal(r.baseline.label, 'Wochenreview');

  // ein neuerer Statusbericht ist der Vergleichsstand (Snapshot mit Ampelobjekten)
  db.prepare(
    `INSERT INTO status_reports (project_id, code, title, report_date, snapshot)
     VALUES (?, 'SB-001', 'Bericht', '2026-06-12', ?)`,
  ).run(pid, JSON.stringify({ ampel: { termine: { value: 'rot' }, gesamt: { value: 'rot' } } }));
  const r2 = cockpit.ampeln(db, project(), TODAY);
  assert.equal(r2.baseline.label, 'Statusbericht SB-001');
  assert.equal(r2.ampeln.termine.trend.key, 'gleich');
});

test('Budget- und Ressourcenampel aus echten Daten', () => {
  const { db, pid, project } = setup();
  // genehmigte Zusatzkosten über 10 % -> Budget rot
  changes.create(
    db,
    pid,
    form(changes.changeSchema, { title: 'Mehr', status: 'genehmigt', cost_eur: '12.000' }),
    TODAY,
  );
  let a = dims(db, project());
  assert.equal(a.budget.value, 'rot');
  assert.match(a.budget.comment, /über der Toleranz/);

  // Personalrisiko mit Wert 9 -> Ressourcen rot
  raid.create(
    db,
    pid,
    form(raid.raidSchema, {
      type: 'risk',
      title: 'Key Person',
      category: 'Personal',
      probability: '3',
      impact: '3',
    }),
    TODAY,
  );
  a = dims(db, project());
  assert.equal(a.ressourcen.value, 'rot');
  assert.equal(a.gesamt.value, 'rot');
});

test('Zulieferer: schlechteste Lieferanten-Ampel', () => {
  const { db, pid, project } = setup();
  const sid = suppliers.create(db, pid, form(suppliers.supplierSchema, { name: 'Firma X' }));
  deliveries.createDelivery(
    db,
    pid,
    form(deliveries.deliverySchema, {
      supplier_id: String(sid),
      title: 'Server',
      due_date: '2026-06-01',
      status: 'bestellt',
    }),
  );
  const a = dims(db, project());
  assert.equal(a.zulieferer.value, 'rot');
  assert.match(a.zulieferer.comment, /Lieferant rot/);
});

test('Dashboard-Modell: Eskalation, Entscheidungsbedarf, fällige Aufgaben, Heads-up', () => {
  const { db, pid, project } = setup();
  const risk = (title, p, i) =>
    raid.create(
      db,
      pid,
      form(raid.raidSchema, { type: 'risk', title, probability: p, impact: i }),
      TODAY,
    );
  risk('Hoch', '4', '3');
  risk('Mittel', '2', '3');
  const dec = (title, due) =>
    decisions.create(db, pid, form(decisions.decisionSchema, { title, due_date: due }), TODAY);
  dec('Bald', '2026-06-20');
  dec('Spät', '2026-07-30');
  dec('Überfällig', '2026-06-10');
  const task = (title, due) =>
    tasks.create(db, pid, form(tasks.taskSchema, { title, due_date: due }));
  task('Alt', '2026-06-10');
  task('Morgen', '2026-06-16');
  task('Fern', '2026-08-01');
  headsup.create(db, pid, { text: 'Urlaub Team', valid_until: '2026-06-30' });
  headsup.create(db, pid, { text: 'Abgelaufen', valid_until: '2026-06-01' });

  const d = cockpit.build(db, project(), TODAY);
  assert.equal(d.risks.escalate, 1);
  assert.equal(d.risks.top[0].title, 'Hoch');
  assert.deepEqual(
    d.decisions.rows.map((x) => x.title),
    ['Überfällig', 'Bald'],
  );
  assert.equal(d.decisions.open, 3);
  assert.deepEqual(
    d.tasks.rows.map((x) => x.title),
    ['Alt', 'Morgen'],
  );
  assert.equal(d.tasks.overdue, 1);
  assert.deepEqual(
    d.headsUp.map((n) => n.text),
    ['Urlaub Team'],
  );
  assert.equal(d.backup, null); // ohne Sicherungsordner keine Aussage
  assert.equal(d.review.state, 'nie');
});

test('Budget und Aufwand im Dashboard: genehmigte Änderungen eingerechnet', () => {
  const { db, pid, project } = setup();
  changes.create(
    db,
    pid,
    form(changes.changeSchema, {
      title: 'Genehmigt',
      status: 'genehmigt',
      cost_eur: '5.000',
      effort_pt: '10',
      effort_external_pt: '4',
      shift_days: '3',
    }),
    TODAY,
  );
  changes.create(
    db,
    pid,
    form(changes.changeSchema, { title: 'Bewertet', status: 'bewertet', cost_eur: '2.000' }),
    TODAY,
  );
  const d = cockpit.build(db, project(), TODAY);
  assert.equal(d.budget.plan, 100000);
  assert.equal(d.budget.approved, 5000);
  assert.equal(d.budget.current, 105000);
  assert.equal(d.budget.pending, 2000);
  assert.equal(d.budget.deviationPct, 5);
  assert.equal(d.effort.plan, 200);
  assert.equal(d.effort.approved, 6); // nur der interne Anteil
  assert.equal(d.effort.current, 206);
  assert.equal(d.changes.open, 1);
});

test('Lücken & Hinweise sammelt die Module, gruppiert und filtert', () => {
  const { db, pid, project } = setup();
  tasks.create(db, pid, form(tasks.taskSchema, { title: 'Ohne alles' }));
  raid.create(db, pid, form(raid.raidSchema, { type: 'risk', title: 'Ohne Maßnahme' }), TODAY);
  decisions.create(db, pid, form(decisions.decisionSchema, { title: 'Ohne Frist' }), TODAY);
  const sid = suppliers.create(db, pid, form(suppliers.supplierSchema, { name: 'Firma X' }));
  deliveries.createDelivery(
    db,
    pid,
    form(deliveries.deliverySchema, { supplier_id: String(sid), title: 'Lieferung A' }),
  );
  meetings.create(
    db,
    pid,
    form(meetings.meetingSchema, { title: 'Jour fixe', meeting_date: '2026-06-10' }),
    TODAY,
  );
  const g = gaps.collect(db, project(), TODAY);
  const keys = g.modules.map((m) => m.key);
  for (const k of ['aufgaben', 'raid', 'entscheidungen', 'lieferanten', 'besprechungen', 'pflege'])
    assert.ok(keys.includes(k), `${k} fehlt: ${keys}`);
  const all = g.modules.flatMap((m) => m.items.flatMap((i) => i.hints)).join('\n');
  assert.match(all, /Kein Verantwortlicher festgelegt/);
  assert.match(all, /Risiko ohne Maßnahme/);
  assert.match(all, /Entscheidung ohne Frist/);
  assert.match(all, /Lieferung ohne Abnahmekriterium/);
  assert.match(all, /Protokoll seit 5 Tagen nicht versendet/);
  assert.match(all, /Noch keine Wochenreview abgeschlossen/);
  assert.equal(
    g.total,
    g.modules.reduce((n, m) => n + m.count, 0),
  );
  assert.ok(g.hintTotal >= g.total);

  // jedes Objekt verlinkt aufs Objekt
  const risk = g.modules.find((m) => m.key === 'raid').items[0];
  assert.match(risk.url, /^\/raid\/\d+$/);

  // Filter nach Text
  const f = gaps.collect(db, project(), TODAY, { q: 'Lieferung A' });
  assert.deepEqual(
    f.modules.map((m) => m.key),
    ['lieferanten'],
  );
  // Filter nach Modul
  const m = gaps.collect(db, project(), TODAY, { modul: 'raid' });
  assert.deepEqual(
    m.modules.map((x) => x.key),
    ['raid'],
  );
});

test('Lücken: Wochenrückblick fehlt, abgeschlossene Objekte erzeugen keine Hinweise', () => {
  const { db, pid, project } = setup();
  tasks.create(db, pid, form(tasks.taskSchema, { title: 'Fertig', status: 'erledigt' }));
  const g = gaps.collect(db, project(), TODAY);
  assert.equal(
    g.modules.find((m) => m.key === 'aufgaben'),
    undefined,
  );
  // laufende Woche (15.06.2026 ist ein Montag): Freitag noch nicht erreicht -> kein Hinweis
  assert.equal(
    g.modules.find((m) => m.key === 'tagebuch'),
    undefined,
  );
  const later = gaps.collect(db, project(), '2026-06-19');
  assert.match(later.modules.find((m) => m.key === 'tagebuch').items[0].hints[0], /KW 25 \/ 2026/);
});

test('Projekttrennung: Überschreibungen, Heads-up und Lücken gehören zum Projekt', () => {
  const a = setup();
  const pid2 = projects.createProject(a.db, { name: 'Zweit', client: '', manager: '' });
  overrides.setOverride(a.db, a.pid, 'budget', { ampel: 'rot', reason: 'Projekt A' });
  headsup.create(a.db, a.pid, { text: 'Nur A', valid_until: null });
  tasks.create(a.db, a.pid, form(tasks.taskSchema, { title: 'Nur in A' }));
  assert.equal(overrides.listActive(a.db, pid2).size, 0);
  assert.equal(headsup.listActive(a.db, pid2, TODAY).length, 0);
  const p2 = projects.getProject(a.db, pid2);
  assert.equal(dims(a.db, p2).budget.manual, false);
  assert.equal(
    gaps.collect(a.db, p2, TODAY).modules.find((m) => m.key === 'aufgaben'),
    undefined,
  );
  assert.equal(overrides.liftOverride(a.db, pid2, 'budget'), false);
});

test('Heads-up: Zustände, Erledigen, Archivieren, Verlauf', () => {
  const { db, pid } = setup();
  const id = headsup.create(db, pid, { text: 'Wartungsfenster', valid_until: '2026-06-20' });
  const old = headsup.create(db, pid, { text: 'Alt', valid_until: '2026-06-01' });
  assert.equal(headsup.get(db, pid, id).valid_until, '2026-06-20');
  assert.deepEqual(
    headsup.list(db, pid, TODAY).map((n) => n.text),
    ['Wartungsfenster'],
  );
  assert.equal(headsup.list(db, pid, TODAY, { view: 'abgelaufen' })[0].text, 'Alt');
  headsup.setDone(db, pid, id, true);
  assert.equal(headsup.list(db, pid, TODAY).length, 0);
  assert.equal(headsup.counts(db, pid, TODAY).erledigt, 1);
  headsup.setDone(db, pid, id, false);
  assert.equal(headsup.list(db, pid, TODAY).length, 1);
  headsup.setArchived(db, pid, old, true);
  assert.equal(headsup.list(db, pid, TODAY, { view: 'alle' }).length, 1);
  assert.equal(headsup.list(db, pid, TODAY, { archived: true }).length, 1);
  headsup.update(db, pid, id, { text: 'Wartung verschoben', valid_until: '2026-06-25' });
  const h = getHistory(db, 'heads_up', id);
  assert.ok(h.some((x) => x.field === 'Notiz' && x.new_value === 'Wartung verschoben'));
  assert.ok(h.some((x) => x.field === 'Status'));
  assert.equal(headsup.setDone(db, pid + 1, id, true), false);
});
