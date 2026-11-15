const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestDb } = require('./helpers');
const status = require('../src/services/status');
const changes = require('../src/services/changes');
const suppliers = require('../src/services/suppliers');
const deliveries = require('../src/services/deliveries');
const interfaces = require('../src/services/interfaces');
const references = require('../src/services/references');
const projects = require('../src/services/projects');
const wps = require('../src/services/workpackages');
const { parseForm } = require('../src/lib/validate');
const { getHistory } = require('../src/services/history');

const TODAY = '2026-06-15';
const day = (n) => {
  const d = new Date(`${TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// Projekt anlegen; Planwerte (Budget, Toleranzen …) per SQL setzen, weil createProject sie nicht kennt
function setup(project = {}) {
  const { db } = createTestDb();
  const pid = projects.createProject(db, { name: 'Test', client: '', manager: '' });
  for (const [key, value] of Object.entries(project))
    db.prepare(`UPDATE projects SET ${key} = ? WHERE id = ?`).run(value, pid);
  return { db, pid };
}
const form = (schema, body) => {
  const res = parseForm(schema, body);
  assert.ok(res.data, JSON.stringify(res.errors));
  return res.data;
};
const crData = (over = {}) => form(changes.changeSchema, { title: 'Änderung', ...over });
const supplier = (db, pid, name = 'Firma') =>
  suppliers.create(db, pid, form(suppliers.supplierSchema, { name }));
const delivery = (db, pid, supplierId, over = {}) =>
  deliveries.createDelivery(
    db,
    pid,
    form(deliveries.deliverySchema, {
      supplier_id: String(supplierId),
      title: 'Lieferung',
      ...over,
    }),
  );

// --- status.js ---
test('Änderungsantrag: Toleranzprüfung (Termin und Budget) und Anmahnung nach 7 Tagen', () => {
  const project = { tolerance_days: 5, tolerance_budget_pct: 10, budget_total: 100000 };
  const tol = (cr) => status.changeTolerance(cr, project);
  assert.equal(tol({ shift_days: 5, cost_eur: 10000 }).exceeds, false); // genau an der Grenze
  assert.equal(tol({ shift_days: 6 }).exceeds, true);
  assert.equal(tol({ cost_eur: 10001 }).exceeds, true);
  assert.equal(tol({ shift_days: 6, cost_eur: 20000 }).reasons.length, 2);
  assert.equal(tol({ shift_days: -30, cost_eur: -5000 }).exceeds, false);
  assert.equal(status.changeTolerance({ shift_days: 99, cost_eur: 99999 }, {}).exceeds, false);

  const pend = (st, d) => status.pendingState({ status: st, request_date: d }, TODAY);
  assert.equal(pend('beantragt', day(-7)).pending, false);
  assert.equal(pend('beantragt', day(-8)).pending, true);
  assert.equal(pend('bewertet', day(-30)).pending, false);
  assert.equal(pend('beantragt', null).pending, false);
});

test('Lieferungs-Nachfrage: Fenster 14–21 Tage vor Fälligkeit', () => {
  const ask = (due, st = 'bestellt', last = null) =>
    status.deliveryAsk({ due_date: due, status: st, last_asked: last }, TODAY);
  assert.equal(ask(day(22)).state, null);
  assert.equal(ask(day(21)).state, 'jetzt');
  assert.equal(ask(day(14)).state, 'jetzt');
  assert.equal(ask(day(13)).state, null);
  assert.equal(ask(day(-3)).state, null);
  assert.equal(ask(null).state, null);
  assert.equal(ask(day(15), 'in Arbeit').state, 'jetzt');
  assert.equal(ask(day(15), 'verspätet').state, 'jetzt');
  for (const st of ['geliefert', 'abgenommen', 'in Prüfung', 'Mangel'])
    assert.equal(ask(day(15), st).state, null, st);
  // kürzlich nachgefragt: Hinweis ruht 7 Tage
  assert.equal(ask(day(15), 'bestellt', day(-6)).state, 'gefragt');
  assert.equal(ask(day(15), 'bestellt', day(-7)).state, 'jetzt');
  assert.equal(ask(day(15)).days, 15);
});

test('Lieferungs-Ampel', () => {
  const amp = (over, ctx = {}) =>
    status.deliveryAmpel(
      { status: 'bestellt', due_date: null, promised_date: null, ...over },
      { today: TODAY, ...ctx },
    ).value;
  assert.equal(amp({}), null);
  assert.equal(amp({ due_date: day(-1) }), 'rot');
  assert.equal(amp({ due_date: day(10), promised_date: day(12) }), 'gelb');
  assert.equal(amp({ due_date: day(10) }), 'gruen');
  assert.equal(amp({ due_date: day(-9), status: 'geliefert' }), 'gruen');
  assert.equal(amp({ due_date: day(10), status: 'verspätet' }), 'rot');
  assert.equal(amp({ status: 'Mangel' }), 'gelb');
  assert.equal(amp({ status: 'Mangel' }, { defectOverdue: true }), 'rot');
  const manual = status.deliveryAmpel(
    {
      status: 'bestellt',
      due_date: day(-5),
      ampel_override: 'gelb',
      override_reason: 'Zusage telefonisch',
    },
    { today: TODAY },
  );
  assert.deepEqual(
    [manual.value, manual.manual, manual.reason],
    ['gelb', true, 'Zusage telefonisch'],
  );
});

test('Schnittstellen-Ampel', () => {
  const amp = (over) =>
    status.interfaceAmpel(
      { spec_status: 'Entwurf', impl_status: 'offen', testable_from: null, ...over },
      { today: TODAY },
    ).value;
  assert.equal(amp({}), null);
  assert.equal(amp({ testable_from: day(-1) }), 'rot');
  assert.equal(
    amp({ testable_from: day(-1), spec_status: 'abgestimmt', impl_status: 'in Arbeit' }),
    'rot',
  );
  assert.equal(
    amp({ testable_from: day(-1), spec_status: 'abgestimmt', impl_status: 'umgesetzt' }),
    'gruen',
  );
  assert.equal(amp({ testable_from: day(30) }), 'gelb'); // Entwurf, 30 Tage
  assert.equal(amp({ testable_from: day(31) }), 'gruen');
  assert.equal(amp({ testable_from: day(10), spec_status: 'eingefroren' }), 'gruen');
  assert.equal(amp({ testable_from: day(-50), impl_status: 'getestet' }), 'gruen');
});

// --- Änderungen ---
test('Änderungen: IDs, Daten automatisch, Summen nur aus genehmigten/umgesetzten', () => {
  const { db, pid } = setup({
    budget_total: 100000,
    effort_internal_pt: 200,
    end_date: '2026-12-31',
  });
  const project = projects.getProject(db, pid);
  const mk = (over) => changes.create(db, pid, crData(over), TODAY);
  const a = mk({
    title: 'A',
    cost_eur: '5000',
    effort_pt: '10',
    effort_external_pt: '4',
    shift_days: '7',
  });
  const b = mk({ title: 'B', cost_eur: '2.000,50', effort_pt: '3', shift_days: '-2' });
  const c = mk({ title: 'C', cost_eur: '99999', effort_pt: '99', shift_days: '99' });
  const d = mk({ title: 'D', cost_eur: '1000', effort_pt: '1', shift_days: '1' });
  const e = mk({ title: 'E', cost_eur: '500' });
  assert.equal(changes.get(db, pid, a).code, 'CR-001');

  changes.setStatus(db, pid, a, 'genehmigt', TODAY);
  changes.setStatus(db, pid, b, 'umgesetzt', TODAY);
  changes.setStatus(db, pid, c, 'abgelehnt', TODAY);
  changes.setStatus(db, pid, d, 'bewertet', TODAY);
  // e bleibt "beantragt"

  assert.equal(changes.get(db, pid, a).decided_on, TODAY);
  assert.equal(changes.get(db, pid, b).implemented_on, TODAY);
  assert.equal(changes.get(db, pid, e).decided_on, null);

  const s = changes.summary(db, pid, TODAY, project);
  assert.equal(s.count, 2);
  assert.deepEqual(s.budget, { original: 100000, delta: 7000.5, current: 107000.5 });
  // intern: (10 - 4) + 3 = 9 PT; extern 4 PT
  assert.deepEqual(s.effort, { original: 200, delta: 9, current: 209 });
  assert.equal(s.externalPt, 4);
  assert.deepEqual(s.endDate, { original: '2026-12-31', deltaDays: 5, current: '2027-01-05' });
  assert.deepEqual(s.pending, { count: 1, cost: 1000, effort: 1, days: 1 });

  // Ohne Planwerte im Projektauftrag bleibt "ursprünglich" leer, die Änderungen werden trotzdem summiert
  const blank = changes.impactSummary(changes.listItems(db, pid, TODAY, {}), {});
  assert.equal(blank.budget.original, null);
  assert.equal(blank.budget.current, null);
  assert.equal(blank.budget.delta, 7000.5);
  assert.equal(blank.endDate.current, null);
  // Archivierte Anträge zählen nicht
  changes.setArchived(db, pid, a, true);
  assert.equal(changes.summary(db, pid, TODAY, project).count, 1);
});

test('Änderungen: Validierung, Verlauf, Hinweise, Filter', () => {
  const { db, pid } = setup({ tolerance_days: 5, tolerance_budget_pct: 10, budget_total: 10000 });
  const project = projects.getProject(db, pid);
  assert.ok(parseForm(changes.changeSchema, { title: '' }).errors.title);
  assert.ok(parseForm(changes.changeSchema, { title: 'x', cost_eur: 'viel' }).errors.cost_eur);
  assert.ok(parseForm(changes.changeSchema, { title: 'x', shift_days: '1,5' }).errors.shift_days);
  assert.ok(
    parseForm(changes.changeSchema, { title: 'x', effort_pt: '2', effort_external_pt: '3' }).errors
      .effort_external_pt,
  );
  assert.ok(parseForm(changes.changeSchema, { title: 'x', priority: 'egal' }).errors.priority);

  const id = changes.create(
    db,
    pid,
    crData({ title: 'Teuer', request_date: day(-10), cost_eur: '5000', shift_days: '9' }),
    TODAY,
  );
  const row = () => changes.getDetail(db, pid, id, TODAY, project);
  assert.equal(row().pending.pending, true);
  assert.equal(row().tolerance.exceeds, true);
  assert.ok(row().hints.some((h) => /unbewertet/.test(h)));
  assert.ok(row().hints.some((h) => /Über der Toleranz/.test(h)));

  // Verknüpftes Arbeitspaket und Entscheidungslog-Eintrag räumen die Hinweise ab
  changes.setStatus(db, pid, id, 'genehmigt', TODAY);
  assert.ok(row().hints.some((h) => /betroffenen Arbeitspakete/.test(h)));
  assert.ok(row().hints.some((h) => /Entscheidungslog/.test(h)));
  const ap = wps.createWorkPackage(db, pid, form(wps.workPackageSchema, { title: 'Server' }));
  assert.ok(ap);
  references.linkByCode(db, pid, 'change_request', id, 'AP-1');
  assert.deepEqual(
    row().affected.map((a) => a.code),
    ['AP-1'],
  );
  assert.ok(!row().hints.some((h) => /betroffenen Arbeitspakete/.test(h)));

  const hist = getHistory(db, 'change_request', id);
  assert.ok(hist.some((h) => h.field === 'Status' && h.new_value === 'genehmigt'));
  assert.ok(hist.some((h) => h.field === 'Entscheidung am'));

  assert.equal(changes.setStatus(db, pid, id, 'quatsch', TODAY), false);
  assert.equal(changes.listItems(db, pid, TODAY, project, { open: true }).length, 0);
  assert.equal(changes.listItems(db, pid, TODAY, project, { status: 'genehmigt' }).length, 1);
  assert.equal(changes.listItems(db, pid, TODAY, project, { priority: 'kritisch' }).length, 0);
  assert.equal(changes.listItems(db, pid, TODAY, project, { q: 'teuer' }).length, 1);
});

// --- Lieferanten und Lieferungen ---
test('Lieferanten: Checkliste, Lieferungsnummern je Lieferant, Statistik mit schlechtester Ampel', () => {
  const { db, pid } = setup();
  const s1 = supplier(db, pid, 'Alpha');
  const s2 = supplier(db, pid, 'Beta');
  assert.equal(suppliers.get(db, pid, s1).code, 'L-01');
  assert.equal(suppliers.get(db, pid, s2).code, 'L-02');
  const chk = suppliers.listChecklist(db, s1);
  assert.equal(chk.total, 8);
  assert.equal(chk.done, 0);
  const supplierId = suppliers.toggleChecklistItem(db, pid, chk.items[0].id);
  assert.equal(supplierId, s1);
  assert.equal(suppliers.listChecklist(db, s1).done, 1);
  suppliers.toggleChecklistItem(db, pid, chk.items[0].id);
  assert.equal(suppliers.listChecklist(db, s1).done, 0);
  assert.equal(suppliers.toggleChecklistItem(db, pid, 99999), null);
  assert.ok(getHistory(db, 'supplier', s1).some((h) => h.field === 'Checkliste'));

  const d1 = delivery(db, pid, s1, { due_date: day(40) });
  const d2 = delivery(db, pid, s1, { due_date: day(-2) }); // überfällig -> rot
  const d3 = delivery(db, pid, s2, { due_date: day(20), status: 'geliefert' });
  assert.deepEqual(
    [d1, d2, d3].map((id) => deliveries.deliveries.get(db, pid, id).code),
    ['L-01.1', 'L-01.2', 'L-02.1'],
  );
  const stats = deliveries.deliveryStats(db, pid, TODAY);
  assert.deepEqual(stats.get(s1), { open: 2, total: 2, ask: 0, ampel: 'rot' });
  assert.deepEqual(stats.get(s2), { open: 0, total: 1, ask: 0, ampel: 'gruen' });
  const rows = suppliers.listItems(db, pid, TODAY, stats, { sort: 'ampel' });
  assert.deepEqual(
    rows.map((r) => r.name),
    ['Alpha', 'Beta'],
  );
  assert.ok(rows[0].hints.some((h) => /Checkliste/.test(h)));

  // Archivierter Lieferant: Lieferungen behalten ihren Namen
  suppliers.setArchived(db, pid, s2, true);
  assert.equal(deliveries.getDelivery(db, pid, d3, TODAY).supplierName, 'Beta');
  assert.equal(suppliers.listItems(db, pid, TODAY, stats, {}).length, 1);
  // Neue Lieferung nach Archivierung: Nummer wird nie wiederverwendet
  assert.equal(deliveries.deliveries.get(db, pid, delivery(db, pid, s1)).code, 'L-01.3');
  assert.ok(deliveries.checkSupplier(db, pid, 9999));
  assert.equal(deliveries.checkSupplier(db, pid, s1), null);
  assert.ok(parseForm(deliveries.deliverySchema, { title: 'x' }).errors.supplier_id);
  assert.ok(
    parseForm(suppliers.supplierSchema, {
      name: 'x',
      contract_start: '2026-05-01',
      contract_end: '2026-01-01',
    }).errors.contract_end,
  );
});

test('Lieferungen: Nachfragen, Filter, Hinweise, Verknüpfung zu AP/Meilenstein', () => {
  const { db, pid } = setup();
  const sup = supplier(db, pid, 'Alpha');
  const soon = delivery(db, pid, sup, {
    title: 'Bald',
    due_date: day(18),
    acceptance_criteria: 'Review',
  });
  delivery(db, pid, sup, { title: 'Weit', due_date: day(60) });
  delivery(db, pid, sup, { title: 'Ohne Termin' });
  const list = (opts) => deliveries.listDeliveries(db, pid, TODAY, opts).map((d) => d.title);
  assert.deepEqual(list({ nachfragen: true }), ['Bald']);
  assert.deepEqual(list({}), ['Bald', 'Weit', 'Ohne Termin']); // nach Fälligkeit, ohne Termin zuletzt
  assert.deepEqual(list({ q: 'weit' }), ['Weit']);
  assert.deepEqual(list({ status: 'verspätet' }), []);

  assert.equal(deliveries.markAsked(db, pid, soon, TODAY), true);
  assert.deepEqual(list({ nachfragen: true }), []); // ruht
  assert.equal(deliveries.getDelivery(db, pid, soon, TODAY).ask.state, 'gefragt');
  assert.equal(deliveries.setDeliveryStatus(db, pid, soon, 'geliefert'), true);
  assert.equal(deliveries.setDeliveryStatus(db, pid, soon, 'kaputt'), false);

  const weit = deliveries.listDeliveries(db, pid, TODAY, { q: 'weit' })[0];
  assert.ok(weit.hints.includes('Lieferung ohne Abnahmekriterium.'));
  const ohne = deliveries.listDeliveries(db, pid, TODAY, { q: 'Ohne Termin' })[0];
  assert.ok(ohne.hints.includes('Kein Fälligkeitstermin.'));

  const ap = wps.createWorkPackage(db, pid, form(wps.workPackageSchema, { title: 'Client' }));
  assert.ok(ap);
  assert.equal(references.linkByCode(db, pid, 'delivery', weit.id, 'AP-1').ok, true);
  assert.deepEqual(
    deliveries.getDelivery(db, pid, weit.id, TODAY).dependents.map((d) => d.code),
    ['AP-1'],
  );
});

test('Mängel: setzen Lieferung auf "Mangel", Frist überschritten macht rot', () => {
  const { db, pid } = setup();
  const sup = supplier(db, pid);
  const del = delivery(db, pid, sup, { status: 'geliefert', due_date: day(-5) });
  const dData = (over = {}) =>
    form(deliveries.defectSchema, { delivery_id: String(del), title: 'Fehler', ...over });
  assert.ok(deliveries.checkDelivery(db, pid, 999));
  assert.ok(parseForm(deliveries.defectSchema, { title: 'x' }).errors.delivery_id);

  const m = deliveries.createDefect(db, pid, dData({ fix_due: day(-1) }), TODAY);
  assert.equal(deliveries.defects.get(db, pid, m).code, 'MG-001');
  assert.equal(deliveries.defects.get(db, pid, m).reported_on, TODAY);
  assert.equal(deliveries.deliveries.get(db, pid, del).status, 'Mangel');
  const detail = () => deliveries.getDelivery(db, pid, del, TODAY);
  assert.equal(detail().ampel.value, 'rot');
  assert.equal(detail().openDefects, 1);
  const row = deliveries.listDefects(db, pid, TODAY, {})[0];
  assert.equal(row.overdue, true);
  assert.equal(row.deliveryCode, 'L-01.1');

  // Behoben: Frist zählt nicht mehr, Lieferung zeigt gelb und Hinweis zum Status
  deliveries.setDefectStatus(db, pid, m, 'behoben');
  assert.equal(deliveries.listDefects(db, pid, TODAY, {})[0].overdue, false);
  assert.equal(detail().ampel.value, 'gelb');
  assert.ok(detail().hints.some((h) => /kein offener Mangel/.test(h)));
  assert.equal(deliveries.setDefectStatus(db, pid, m, 'kaputt'), false);

  // Bereits behobener Mangel an gelieferter Lieferung ändert den Status nicht
  const del2 = delivery(db, pid, sup, { status: 'in Prüfung' });
  deliveries.createDefect(
    db,
    pid,
    form(deliveries.defectSchema, { delivery_id: String(del2), title: 'alt', status: 'behoben' }),
    TODAY,
  );
  assert.equal(deliveries.deliveries.get(db, pid, del2).status, 'in Prüfung');
  assert.equal(deliveries.listDefects(db, pid, TODAY, { delivery: del2 }).length, 1);
  assert.equal(deliveries.listDefects(db, pid, TODAY, { status: 'offen' }).length, 0);
});

// --- Schnittstellen ---
const ifData = (over = {}) =>
  form(interfaces.interfaceSchema, { name: 'Client ↔ Server API', ...over });

test('Schnittstellen: IDs, Liste, Ampel, Fragen und Verknüpfungen', () => {
  const { db, pid } = setup();
  const a = interfaces.create(
    db,
    pid,
    ifData({ testable_from: day(-1), impl_status: 'in Arbeit' }),
  );
  const b = interfaces.create(
    db,
    pid,
    ifData({ name: 'DB', spec_status: 'abgestimmt', agreed_on: day(-3), spec_link: 'wiki/db' }),
  );
  assert.equal(interfaces.get(db, pid, a).code, 'IF-01');
  assert.equal(interfaces.get(db, pid, b).code, 'IF-02');
  assert.equal(interfaces.listItems(db, pid, TODAY, { ampel: 'rot' }).length, 1);
  assert.equal(interfaces.listItems(db, pid, TODAY, { spec: 'abgestimmt' })[0].id, b);
  assert.equal(interfaces.listItems(db, pid, TODAY, { sort: 'name', dir: 'desc' })[0].name, 'DB');
  assert.ok(parseForm(interfaces.interfaceSchema, { name: '' }).errors.name);
  assert.ok(
    parseForm(interfaces.interfaceSchema, { name: 'x', spec_status: 'fertig' }).errors.spec_status,
  );

  // Fragen: Standard nur offene, überfällige werden erkannt und an der Schnittstelle gezählt
  const q = (over) =>
    interfaces.questions.create(
      db,
      pid,
      form(interfaces.questionSchema, { question: 'Timeout?', ...over }),
    );
  const q1 = q({ interface_id: String(a), due_date: day(-2), addressee: 'Architekt' });
  q({ interface_id: String(a), status: 'beantwortet', answer: 'Ja' });
  assert.equal(interfaces.questions.get(db, pid, q1).code, 'Q-001');
  assert.equal(interfaces.listQuestions(db, pid, TODAY, {}).length, 1);
  assert.equal(interfaces.listQuestions(db, pid, TODAY, { status: 'alle' }).length, 2);
  assert.equal(interfaces.listQuestions(db, pid, TODAY, {})[0].overdue, true);
  const detail = interfaces.getDetail(db, pid, a, TODAY);
  assert.deepEqual(detail.questions, { open: 1, overdue: 1 });
  assert.ok(detail.hints.some((h) => /überfällig/.test(h)));
  assert.ok(detail.hints.some((h) => /Verantwortlicher/.test(h)));
  assert.equal(interfaces.checkInterface(db, pid, 999) !== null, true);
  assert.equal(interfaces.checkInterface(db, pid, null), null);
  assert.equal(interfaces.setQuestionStatus(db, pid, q1, 'beantwortet'), true);
  assert.equal(interfaces.getDetail(db, pid, a, TODAY).questions.open, 0);

  // Verknüpfung zu Lieferant und Arbeitspaket erscheint in der Liste
  const sup = supplier(db, pid, 'Fremd');
  assert.ok(sup);
  references.linkByCode(db, pid, 'interface', a, 'L-01');
  assert.deepEqual(
    interfaces.listItems(db, pid, TODAY, { q: 'Client' })[0].linked.map((l) => l.code),
    ['L-01'],
  );
});

test('Schnittstellen: eingefrorene Spezifikation nur mit genehmigtem CR änderbar', () => {
  const { db, pid } = setup();
  const id = interfaces.create(
    db,
    pid,
    ifData({
      spec_status: 'eingefroren',
      spec_version: '1.0',
      spec_link: 'wiki/api',
      agreed_on: day(-1),
    }),
  );
  const frozen = () => interfaces.get(db, pid, id);
  const edit = (over) =>
    ifData({ spec_status: 'eingefroren', spec_version: '1.0', spec_link: 'wiki/api', ...over });
  const check = (over) => interfaces.checkFrozen(db, pid, frozen(), edit(over));

  assert.equal(check({ notes: 'nur Notiz' }), null); // keine Spezifikationsänderung
  assert.match(check({ spec_version: '1.1' }).change_ref, /eingefroren/);
  assert.match(check({ spec_status: 'abgestimmt' }).change_ref, /eingefroren/);
  assert.match(check({ spec_link: 'wiki/neu' }).change_ref, /CR-ID/);
  assert.match(check({ spec_version: '1.1', change_ref: 'XX-1' }).change_ref, /CR-ID/);
  assert.match(check({ spec_version: '1.1', change_ref: 'T-001' }).change_ref, /CR-ID/); // kein CR

  const cr = changes.create(db, pid, crData({ title: 'API ändern' }), TODAY);
  assert.match(
    check({ spec_version: '1.1', change_ref: 'CR-001' }).change_ref,
    /noch nicht genehmigt/,
  );
  changes.setStatus(db, pid, cr, 'genehmigt', TODAY);
  assert.equal(check({ spec_version: '1.1', change_ref: 'cr-001' }), null);

  assert.equal(
    interfaces.update(db, pid, id, edit({ spec_version: '1.1', change_ref: 'CR-001' })),
    true,
  );
  assert.equal(frozen().spec_version, '1.1');
  const hist = getHistory(db, 'interface', id);
  assert.ok(
    hist.some(
      (h) => h.field === 'Änderung an eingefrorener Spezifikation' && h.new_value === 'CR-001',
    ),
  );
  assert.ok(hist.some((h) => h.field === 'Spezifikation (Version)' && h.new_value === '1.1'));
  assert.deepEqual(
    references.forEntity(db, pid, 'interface', id).linked.map((l) => l.code),
    ['CR-001'],
  );
  assert.equal(interfaces.update(db, pid, id, edit({ spec_version: '2.0' })), false); // ohne CR abgelehnt
  assert.equal(frozen().spec_version, '1.1');

  // Inline-Wechsel: Einfrieren ist erlaubt, Auftauen nicht
  const open = interfaces.create(db, pid, ifData({ name: 'Offen' }));
  assert.equal(interfaces.setSpecStatus(db, pid, open, 'abgestimmt').ok, true);
  assert.equal(interfaces.setSpecStatus(db, pid, open, 'eingefroren').ok, true);
  assert.deepEqual(interfaces.setSpecStatus(db, pid, open, 'Entwurf'), { ok: false, frozen: true });
  assert.equal(interfaces.get(db, pid, open).spec_status, 'eingefroren');
  assert.equal(interfaces.setSpecStatus(db, pid, open, 'quatsch').ok, false);
  assert.equal(interfaces.setImplStatus(db, pid, open, 'getestet'), true);
  assert.equal(interfaces.setImplStatus(db, pid, open, 'quatsch'), false);
});

test('Verknüpfungen Etappe 2: Lieferungs-IDs mit Punkt und Wortgrenze', () => {
  const { db, pid } = setup();
  const sup = supplier(db, pid);
  const del = delivery(db, pid, sup, { title: 'Spezifikation' });
  assert.equal(references.resolveCode(db, pid, 'l-01.1').type, 'delivery');
  assert.equal(references.resolveCode(db, pid, 'L-01').type, 'supplier');
  const cr = changes.create(
    db,
    pid,
    crData({ title: 'Wegen L-01.1 und IF-09', description: 'siehe L-01.10' }),
    TODAY,
  );
  assert.ok(cr);
  const ment = (type, id) => references.forEntity(db, pid, type, id).mentioned.map((r) => r.code);
  assert.deepEqual(ment('delivery', del), ['CR-001']);
  assert.deepEqual(ment('supplier', sup), []); // "L-01.1" ist nicht "L-01"
  assert.equal(references.linkByCode(db, pid, 'change_request', cr, 'L-01.1').ok, true);
  assert.deepEqual(ment('delivery', del), ['CR-001']); // nur einmal, trotz Link und Text
});
