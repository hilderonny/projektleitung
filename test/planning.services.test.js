const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestDb } = require('./helpers');
const status = require('../src/services/status');
const tree = require('../src/services/wptree');
const raci = require('../src/services/raci');
const wps = require('../src/services/workpackages');
const ms = require('../src/services/milestones');
const sh = require('../src/services/stakeholders');
const projects = require('../src/services/projects');
const { nextWorkPackageId } = require('../src/services/ids');
const { getHistory } = require('../src/services/history');

const TODAY = '2026-06-15';

function setup() {
  const { db } = createTestDb();
  const pid = projects.createProject(db, { name: 'Test', client: '', manager: '' });
  return { db, pid };
}

const wpData = (over = {}) => ({
  title: 'Paket',
  parent_id: null,
  start_date: null,
  end_date: null,
  effort_plan: null,
  effort_actual: null,
  effort_rest: null,
  status: 'offen',
  progress: 0,
  goal: '',
  inputs: '',
  open_points: '',
  risks_note: '',
  ampel_override: null,
  override_reason: '',
  ...over,
});

const msData = (over = {}) => ({
  title: 'Meilenstein',
  plan_date: null,
  forecast_date: null,
  status: 'offen',
  responsible_id: null,
  acceptance_by_id: null,
  acceptance_criteria: '',
  notes: '',
  ampel_override: null,
  override_reason: '',
  shift_reason: '',
  shift_approved_by: '',
  ...over,
});

// --- status.js ---
test('Meilenstein-Ampel: Plan, Toleranz, Überfälligkeit, Override', () => {
  const ctx = { today: TODAY, toleranceDays: 5 };
  const m = (o) => ({ status: 'offen', plan_date: '2026-07-01', forecast_date: null, ...o });
  assert.equal(status.milestoneAmpel(m({}), ctx).value, 'gruen');
  assert.equal(status.milestoneAmpel(m({ forecast_date: '2026-07-04' }), ctx).value, 'gelb');
  assert.equal(status.milestoneAmpel(m({ forecast_date: '2026-07-10' }), ctx).value, 'rot');
  assert.equal(status.milestoneAmpel(m({ plan_date: '2026-06-01' }), ctx).value, 'rot');
  assert.equal(
    status.milestoneAmpel(m({ plan_date: '2026-06-01', status: 'abgenommen' }), ctx).value,
    'gruen',
  );
  assert.equal(status.milestoneAmpel(m({ plan_date: null }), ctx).value, null);
  const o = status.milestoneAmpel(
    m({ ampel_override: 'gelb', override_reason: 'Lieferant spät' }),
    ctx,
  );
  assert.deepEqual([o.value, o.manual, o.reason], ['gelb', true, 'Lieferant spät']);
  // ohne Projekttoleranz gilt der Standard von 5 Tagen
  assert.equal(
    status.milestoneAmpel(m({ forecast_date: '2026-07-06' }), { today: TODAY }).value,
    'gelb',
  );
  assert.equal(status.milestoneDeviation('2026-07-01', '2026-07-04'), 3);
  assert.equal(status.milestoneDeviation('2026-07-01', null), 0);
});

test('Arbeitspaket-Ampel: überfällig, blockiert, Aufwand', () => {
  const ctx = { today: TODAY, tolerancePct: 10 };
  const w = (o) => ({
    status: 'in Arbeit',
    end_date: '2026-08-01',
    effort_plan: 10,
    effort_actual: 3,
    effort_rest: 5,
    ...o,
  });
  assert.equal(status.workPackageAmpel(w({}), ctx).value, 'gruen');
  assert.equal(status.workPackageAmpel(w({ end_date: '2026-06-14' }), ctx).value, 'rot');
  assert.equal(
    status.workPackageAmpel(w({ status: 'erledigt', end_date: '2026-06-14' }), ctx).value,
    'gruen',
  );
  assert.equal(status.workPackageAmpel(w({ status: 'blockiert' }), ctx).value, 'gelb');
  assert.equal(status.workPackageAmpel(w({ effort_rest: 7.5 }), ctx).value, 'gelb');
  assert.equal(status.workPackageAmpel(w({ effort_rest: 9 }), ctx).value, 'rot');
  assert.equal(status.workPackageAmpel(w({ status: 'abgebrochen' }), ctx).value, null);
  assert.equal(
    status.workPackageAmpel(w({ status: 'offen', start_date: '2026-06-01' }), ctx).value,
    'gelb',
  );
});

test('isOverdue: Fälligkeit < heute und nicht abgeschlossen', () => {
  assert.equal(status.isOverdue('2026-06-14', 'offen', TODAY), true);
  assert.equal(status.isOverdue(TODAY, 'offen', TODAY), false);
  assert.equal(status.isOverdue('2026-06-14', 'erledigt', TODAY), false);
  assert.equal(status.isOverdue('2026-06-14', 'abgebrochen', TODAY), false);
  assert.equal(status.isOverdue(null, 'offen', TODAY), false);
});

test('Stakeholder-Quadrant folgt den Beispielen des Handbuchs', () => {
  const q = (influence, interest) => status.stakeholderQuadrant({ influence, interest }).key;
  assert.equal(q('H', 'H'), 'steuern');
  assert.equal(q('H', 'M'), 'steuern'); // S-02
  assert.equal(q('H', 'N'), 'zufriedenstellen'); // S-03, S-05
  assert.equal(q('M', 'H'), 'einbeziehen'); // S-04
  assert.equal(q('N', 'N'), 'beobachten');
});

test('Kontaktpflege: überfällig, geplant, veraltet, unbekannt', () => {
  const quad = status.QUADRANTS.steuern; // 14 Tage
  const st = (o) =>
    status.contactState({ last_contact: null, next_contact: null, ...o }, quad, TODAY);
  assert.equal(st({}).state, 'unbekannt');
  assert.equal(st({ next_contact: '2026-06-10' }).state, 'ueberfaellig');
  assert.equal(st({ next_contact: '2026-06-18' }).state, 'bald');
  assert.equal(st({ next_contact: '2026-08-01' }).state, 'ok');
  assert.equal(st({ last_contact: '2026-06-10' }).state, 'ok');
  const stale = st({ last_contact: '2026-05-01' });
  assert.equal(stale.state, 'ueberfaellig');
  assert.match(stale.text, /Seit 45 Tagen kein Kontakt/);
  // eigenes Intervall hat Vorrang vor dem Quadranten-Standard
  assert.equal(st({ last_contact: '2026-05-01', contact_interval_days: 60 }).state, 'ok');
  // geplanter Kontakt in der Zukunft verdeckt einen veralteten letzten Kontakt
  assert.equal(st({ last_contact: '2026-01-01', next_contact: '2026-06-20' }).state, 'bald');
});

// --- RACI-Prüfung ---
test('RACI-Prüfung: genau ein A, mindestens ein R', () => {
  assert.equal(raci.checkRow(['A', 'R', 'C', 'I']).ok, true);
  assert.equal(raci.checkRow(['A/R', 'C']).ok, true);
  assert.match(raci.checkRow(['R', 'C']).problems[0], /Kein A/);
  assert.match(raci.checkRow(['A', 'A', 'R']).problems[0], /2× A/);
  assert.match(raci.checkRow(['A', 'C']).problems[0], /Kein R/);
  assert.deepEqual(raci.checkRow(['A/R', 'A']).problems, ['2× A (es darf genau ein A geben)']);
  assert.equal(raci.checkRow([]).problems.length, 2);
});

// --- Baum, Aufsummierung, Zyklen ---
test('Baum: Reihenfolge, Tiefe, Aufsummierung', () => {
  const rows = [
    {
      id: 1,
      parent_id: null,
      position: 1,
      effort_plan: null,
      effort_actual: null,
      effort_rest: null,
      progress: 0,
    },
    {
      id: 2,
      parent_id: 1,
      position: 2,
      effort_plan: 10,
      effort_actual: 5,
      effort_rest: 5,
      progress: 100,
    },
    {
      id: 3,
      parent_id: 1,
      position: 1,
      effort_plan: 30,
      effort_actual: 0,
      effort_rest: 30,
      progress: 0,
    },
    {
      id: 4,
      parent_id: null,
      position: 2,
      effort_plan: 4,
      effort_actual: 1,
      effort_rest: 3,
      progress: 50,
    },
  ];
  const roots = tree.buildTree(rows);
  assert.deepEqual(
    tree.flatten(roots).map((n) => [n.id, n.depth]),
    [
      [1, 0],
      [3, 1],
      [2, 1],
      [4, 0],
    ],
  );
  const agg = tree.rollup(roots);
  assert.deepEqual(agg.get(1), {
    effort_plan: 40,
    effort_actual: 5,
    effort_rest: 35,
    progress: 25,
  });
  assert.equal(agg.get(4).progress, 50);
  assert.deepEqual([...tree.descendantIds(rows, 1)].sort(), [2, 3]);
});

test('Abhängigkeiten: Zyklen werden erkannt', () => {
  const edges = [
    { wp_id: 2, depends_on_id: 1 },
    { wp_id: 3, depends_on_id: 2 },
  ];
  assert.equal(tree.wouldCreateCycle(edges, 1, 3), true); // 1 -> 3 -> 2 -> 1
  assert.equal(tree.wouldCreateCycle(edges, 1, 1), true);
  assert.equal(tree.wouldCreateCycle(edges, 3, 1), false);
  assert.equal(tree.wouldCreateCycle(edges, 4, 3), false);
});

// --- IDs ---
test('Arbeitspaket-IDs sind hierarchisch und werden nicht wiederverwendet', () => {
  const { db, pid } = setup();
  const a = wps.createWorkPackage(db, pid, wpData({ title: 'A' }));
  const b = wps.createWorkPackage(db, pid, wpData({ title: 'B' }));
  const a1 = wps.createWorkPackage(db, pid, wpData({ title: 'A1', parent_id: a }));
  const a2 = wps.createWorkPackage(db, pid, wpData({ title: 'A2', parent_id: a }));
  const code = (id) => wps.getWorkPackage(db, pid, id).code;
  assert.deepEqual([a, b, a1, a2].map(code), ['AP-1', 'AP-2', 'AP-1.1', 'AP-1.2']);
  wps.setArchived(db, pid, a2, true);
  const a3 = wps.createWorkPackage(db, pid, wpData({ title: 'A3', parent_id: a }));
  assert.equal(code(a3), 'AP-1.3');
  assert.equal(nextWorkPackageId(db, pid), 'AP-3');
});

// --- Arbeitspakete: Prüfungen und Verlauf ---
test('Arbeitspaket: Elternprüfung, Abhängigkeiten, Status, Verlauf', () => {
  const { db, pid } = setup();
  const a = wps.createWorkPackage(db, pid, wpData({ title: 'A' }));
  const a1 = wps.createWorkPackage(db, pid, wpData({ title: 'A1', parent_id: a }));
  const b = wps.createWorkPackage(db, pid, wpData({ title: 'B' }));

  assert.match(wps.checkParent(db, pid, a1, a), /eigenen Unterpaket/);
  assert.match(wps.checkParent(db, pid, a, a), /sich selbst/);
  assert.equal(wps.checkParent(db, pid, b, a), null);

  assert.equal(wps.addDependency(db, pid, b, a).ok, true);
  assert.match(wps.addDependency(db, pid, b, a).error, /besteht schon/);
  assert.match(wps.addDependency(db, pid, a, b).error, /Zirkulär/);
  assert.match(wps.addDependency(db, pid, a, a).error, /von sich selbst/);
  const deps = wps.listDependencies(db, pid, b);
  assert.deepEqual(
    deps.predecessors.map((p) => p.code),
    ['AP-1'],
  );
  wps.removeDependency(db, pid, deps.predecessors[0].dep_id);
  assert.equal(wps.listDependencies(db, pid, b).predecessors.length, 0);

  wps.setStatus(db, pid, b, 'erledigt');
  const row = wps.getWorkPackage(db, pid, b);
  assert.equal([row.status, row.progress].join(), 'erledigt,100');
  assert.equal(wps.setStatus(db, pid, b, 'unsinn'), false);

  wps.updateWorkPackage(db, pid, a1, wpData({ title: 'A1 neu', parent_id: b }));
  const log = getHistory(db, 'work_package', a1).map(
    (h) => `${h.field}: ${h.old_value}→${h.new_value}`,
  );
  assert.ok(log.includes('Titel: A1→A1 neu'));
  assert.ok(log.includes('Übergeordnet: AP-1→AP-2'));
  assert.equal(wps.getWorkPackage(db, pid, a1).code, 'AP-1.1'); // Code bleibt stabil
});

test('Arbeitspaket-Checklisten und Hinweise', () => {
  const { db, pid } = setup();
  const a = wps.createWorkPackage(db, pid, wpData({ title: 'A' }));
  wps.addChecklistItem(db, pid, a, { kind: 'deliverable', text: 'Konzept' });
  wps.addChecklistItem(db, pid, a, { kind: 'criterion', text: 'Review bestanden' });
  let lists = wps.listChecklist(db, a);
  assert.equal(lists.deliverables.length, 1);
  assert.equal(lists.criteria.length, 1);
  wps.toggleChecklistItem(db, pid, lists.deliverables[0].id);
  assert.equal(wps.listChecklist(db, a).deliverables[0].done, 1);
  wps.archiveChecklistItem(db, pid, lists.criteria[0].id);
  lists = wps.listChecklist(db, a);
  assert.equal(lists.criteria.length, 0);

  const [row] = wps.listWithMeta(db, pid, TODAY);
  assert.ok(row.hints.some((h) => /Kein Verantwortlicher/.test(h)));
  assert.ok(row.hints.some((h) => /Kein Endtermin/.test(h)));
});

// --- RACI mit Datenbank ---
test('RACI: Zellen setzen, prüfen, Verantwortliche ableiten', () => {
  const { db, pid } = setup();
  const s1 = sh.createStakeholder(db, pid, {
    name: 'Anna',
    function_area: '',
    role: '',
    influence: 'H',
    interest: 'H',
    attitude: '+',
    expectation: '',
    fear: '',
    strategy: '',
    contact_owner: '',
    contact_interval_days: null,
  });
  const a = wps.createWorkPackage(db, pid, wpData({ title: 'A' }));
  const b = wps.createWorkPackage(db, pid, wpData({ title: 'B' }));
  const c1 = raci.addColumn(db, pid, { stakeholder_id: s1, label: '' });
  const c2 = raci.addColumn(db, pid, { stakeholder_id: null, label: 'Architekt' });

  assert.equal(raci.getMatrix(db, pid).invalidCount, 2);
  assert.equal(raci.setCell(db, pid, a, c1, 'A').ok, true);
  assert.equal(raci.setCell(db, pid, a, c2, 'R').ok, true);
  assert.equal(raci.setCell(db, pid, b, c1, 'A/R').ok, true);
  assert.equal(raci.setCell(db, pid, b, c2, 'A').ok, true);
  assert.equal(raci.setCell(db, pid, b, c2, 'X').ok, false);

  let m = raci.getMatrix(db, pid);
  assert.equal(m.columns[0].display, 'Anna');
  assert.equal(m.rows[0].check.ok, true);
  assert.equal(m.rows[1].check.ok, false);
  assert.match(m.rows[1].check.problems[0], /2× A/);
  assert.equal(m.invalidCount, 1);

  raci.setCell(db, pid, b, c2, '');
  assert.equal(raci.getMatrix(db, pid).invalidCount, 0);

  const assign = raci.assignmentsByWp(db, pid);
  assert.deepEqual(assign.get(a), { a: ['Anna'], r: ['Architekt'] });
  const meta = wps.listWithMeta(db, pid, TODAY);
  assert.deepEqual(meta[0].responsible, ['Anna']);
  assert.ok(!meta[0].hints.some((h) => /Verantwortlicher/.test(h)));

  // Spalte archivieren entfernt sie aus Matrix und Prüfung
  raci.archiveColumn(db, pid, c2);
  m = raci.getMatrix(db, pid);
  assert.equal(m.columns.length, 1);
  assert.equal(m.rows[0].check.ok, false); // kein R mehr
  assert.ok(getHistory(db, 'work_package', a).some((h) => h.field === 'RACI: Anna'));
});

// --- Meilensteine ---
test('Meilensteine: Verschiebung braucht Begründung und landet in der Terminhistorie', () => {
  const { db, pid } = setup();
  const id = ms.createMilestone(
    db,
    pid,
    msData({ title: 'Architektur abgenommen', plan_date: '2026-07-01' }),
  );
  assert.equal(ms.getMilestone(db, pid, id).code, 'M-01');

  // Erstmals Prognose setzen: keine Begründung nötig, keine Historie
  let res = ms.updateMilestone(
    db,
    pid,
    id,
    msData({ plan_date: '2026-07-01', forecast_date: '2026-07-03' }),
    TODAY,
  );
  assert.equal(res.ok, true);
  assert.equal(ms.listHistory(db, pid, id).length, 0);

  // Verschieben ohne Begründung wird abgelehnt und ändert nichts
  res = ms.updateMilestone(
    db,
    pid,
    id,
    msData({ plan_date: '2026-07-01', forecast_date: '2026-07-10' }),
    TODAY,
  );
  assert.equal(res.ok, false);
  assert.ok(res.errors.shift_reason);
  assert.equal(ms.getMilestone(db, pid, id).forecast_date, '2026-07-03');

  // Plan und Prognose gleichzeitig mit Begründung
  res = ms.updateMilestone(
    db,
    pid,
    id,
    msData({
      plan_date: '2026-07-08',
      forecast_date: '2026-07-10',
      shift_reason: 'Lieferant verspätet',
      shift_approved_by: 'CR-001',
    }),
    TODAY,
  );
  assert.equal(res.ok, true);
  assert.equal(res.shifts, 2);
  const hist = ms.listHistory(db, pid, id);
  assert.equal(hist.length, 2);
  assert.deepEqual(
    hist
      .map((h) => [h.date_kind, h.old_date, h.new_date, h.reason, h.approved_by, h.changed_on])
      .sort(),
    [
      ['forecast', '2026-07-03', '2026-07-10', 'Lieferant verspätet', 'CR-001', TODAY],
      ['plan', '2026-07-01', '2026-07-08', 'Lieferant verspätet', 'CR-001', TODAY],
    ],
  );
  // unveränderte Termine erzeugen keine Historie
  res = ms.updateMilestone(
    db,
    pid,
    id,
    msData({ title: 'Neu', plan_date: '2026-07-08', forecast_date: '2026-07-10' }),
    TODAY,
  );
  assert.equal(res.ok, true);
  assert.equal(ms.listHistory(db, pid, id).length, 2);
});

test('Meilensteine: Liste mit Abweichung/Ampel, Status, Verknüpfung mit Arbeitspaketen', () => {
  const { db, pid } = setup();
  const m1 = ms.createMilestone(
    db,
    pid,
    msData({ title: 'A', plan_date: '2026-07-01', forecast_date: '2026-07-09' }),
  );
  ms.createMilestone(db, pid, msData({ title: 'B', plan_date: '2026-06-01' }));
  ms.createMilestone(db, pid, msData({ title: 'C' }));
  const list = ms.listWithMeta(db, pid, TODAY, { toleranceDays: 5 });
  assert.deepEqual(
    list.map((m) => m.title),
    ['B', 'A', 'C'],
  ); // nach Plantermin, ohne Termin zuletzt
  assert.equal(list[0].ampel.value, 'rot');
  assert.equal(list[0].overdue, true);
  assert.equal(list[1].deviation, 8);
  assert.equal(list[1].ampel.value, 'rot');
  assert.equal(list[2].ampel.value, null);

  ms.setStatus(db, pid, m1, 'abgenommen');
  assert.equal(ms.listWithMeta(db, pid, TODAY).find((m) => m.id === m1).ampel.value, 'gruen');
  assert.equal(ms.setStatus(db, pid, m1, 'quatsch'), false);

  const w = wps.createWorkPackage(db, pid, wpData({ title: 'AP' }));
  assert.equal(ms.linkWorkPackage(db, pid, m1, w), true);
  assert.equal(ms.linkWorkPackage(db, pid, m1, w), true); // idempotent
  assert.deepEqual(
    ms.listLinkedWorkPackages(db, pid, m1).map((x) => x.code),
    ['AP-1'],
  );
  assert.deepEqual(
    wps.milestonesOf(db, pid, w).map((x) => x.code),
    ['M-01'],
  );
  ms.unlinkWorkPackage(db, pid, m1, w);
  assert.equal(ms.listLinkedWorkPackages(db, pid, m1).length, 0);
});

// --- Stakeholder ---
test('Stakeholder: IDs, Filter, Kontaktpflege, Erwartungen', () => {
  const { db, pid } = setup();
  const mk = (o) =>
    sh.createStakeholder(db, pid, {
      name: '',
      function_area: '',
      role: '',
      influence: 'M',
      interest: 'M',
      attitude: '0',
      expectation: '',
      fear: '',
      strategy: '',
      contact_owner: '',
      contact_interval_days: null,
      ...o,
    });
  const s1 = mk({ name: 'Auftraggeber', influence: 'H', interest: 'H', attitude: '+' });
  const s2 = mk({ function_area: 'IT-Sicherheit', influence: 'H', interest: 'N' });
  mk({ function_area: 'Fachabteilung', influence: 'M', interest: 'H', attitude: '-' });

  const all = sh.listStakeholders(db, pid, TODAY);
  assert.deepEqual(
    all.map((s) => s.code),
    ['S-01', 'S-02', 'S-03'],
  );
  assert.equal(sh.listStakeholders(db, pid, TODAY, { attitude: '-' }).length, 1);
  assert.deepEqual(
    sh.listStakeholders(db, pid, TODAY, { quadrant: 'zufriedenstellen' }).map((s) => s.code),
    ['S-02'],
  );
  const groups = sh.groupByQuadrant(all);
  assert.equal(groups.steuern.length, 1);
  assert.equal(groups.einbeziehen.length, 1);
  assert.equal(all[1].label, 'IT-Sicherheit');

  // Kontakt festhalten setzt letzten/nächsten Kontakt; ältere Kontakte überschreiben nichts
  sh.addContact(db, pid, s1, {
    contact_date: '2026-06-10',
    note: 'Jour fixe',
    next_contact: '2026-06-12',
  });
  assert.equal(sh.getStakeholder(db, pid, s1, TODAY).contact.state, 'ueberfaellig');
  assert.equal(sh.listStakeholders(db, pid, TODAY, { contact: '1' }).length, 1);
  sh.addContact(db, pid, s1, {
    contact_date: '2026-05-01',
    note: 'nachgetragen',
    next_contact: '2026-06-30',
  });
  const row = sh.getStakeholder(db, pid, s1, TODAY);
  assert.equal(row.last_contact, '2026-06-10');
  assert.equal(row.next_contact, '2026-06-30');
  assert.equal(sh.listContacts(db, s1).length, 2);

  sh.addExpectation(db, pid, s2, {
    description: 'Pentest vor Livegang',
    response: '',
    status: 'offen',
  });
  const [e] = sh.listExpectations(db, pid, { stakeholderId: s2 });
  assert.equal(e.s_label, 'IT-Sicherheit');
  assert.equal(sh.setExpectationStatus(db, pid, e.id, 'erfüllt'), true);
  assert.equal(sh.setExpectationStatus(db, pid, e.id, 'egal'), false);
  assert.equal(sh.listExpectations(db, pid, { status: 'offen' }).length, 0);

  // Archivieren blendet aus, Wiederherstellen holt zurück; Code bleibt reserviert
  sh.setArchived(db, pid, s2, true);
  assert.equal(sh.listStakeholders(db, pid, TODAY).length, 2);
  assert.equal(sh.listStakeholders(db, pid, TODAY, { archived: true }).length, 1);
  assert.equal(mk({ name: 'Neu' }) && sh.listStakeholders(db, pid, TODAY).pop().code, 'S-04');
});

test('Daten sind je Projekt getrennt', () => {
  const { db, pid } = setup();
  const other = projects.createProject(db, { name: 'Anderes', client: '', manager: '' });
  const a = wps.createWorkPackage(db, pid, wpData({ title: 'A' }));
  assert.equal(wps.getWorkPackage(db, other, a), undefined);
  assert.equal(wps.setArchived(db, other, a, true), false);
  assert.equal(wps.listWithMeta(db, other, TODAY).length, 0);
  const b = wps.createWorkPackage(db, other, wpData({ title: 'B' }));
  assert.equal(wps.getWorkPackage(db, other, b).code, 'AP-1'); // eigener Zähler je Projekt
  assert.equal(wps.addDependency(db, pid, a, b).ok, false);
});
