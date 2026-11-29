const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestDb } = require('./helpers');
const status = require('../src/services/status');
const tasks = require('../src/services/tasks');
const raid = require('../src/services/raid');
const decisions = require('../src/services/decisions');
const references = require('../src/services/references');
const sh = require('../src/services/stakeholders');
const projects = require('../src/services/projects');
const { parseForm } = require('../src/lib/validate');
const { auditOf, auditValues } = require('./helpers');

const TODAY = '2026-06-15';

const person = (db, pid, name) =>
  sh.createStakeholder(db, pid, parseForm(sh.stakeholderSchema, { name }).data);

function setup() {
  const { db } = createTestDb();
  const pid = projects.createProject(db, { name: 'Test', client: '', manager: '' });
  return { db, pid };
}

const taskData = (over = {}) => ({
  title: 'Aufgabe',
  outcome: '',
  responsible_id: null,
  due_date: null,
  status: 'offen',
  notes: '',
  ...over,
});

const raidData = (over = {}) => ({
  type: 'risk',
  title: 'Risiko',
  notes: '',
  category: '',
  probability: null,
  impact: null,
  measure: '',
  responsible_id: null,
  due_date: null,
  promised_date: null,
  status: 'offen',
  last_reviewed: null,
  basis: '',
  consequence: '',
  priority: null,
  escalate: 0,
  direction: '',
  contact: '',
  ampel_override: null,
  override_reason: '',
  result: '',
  ...over,
});

const decisionData = (over = {}) => ({
  title: 'Frage',
  context: '',
  options: '',
  recommendation: '',
  decider_id: null,
  due_date: null,
  consequence_if_late: '',
  status: 'vorgeschlagen',
  decided_on: null,
  decision: '',
  rationale: '',
  rejected: '',
  participants: '',
  source: '',
  impact: '',
  superseded_by_id: null,
  supersede_reason: '',
  ...over,
});

// --- status.js ---
test('Risikowert und Klassifizierung (Grenzen 4/5 und 8/9)', () => {
  assert.equal(status.riskValue(3, 3), 9);
  assert.equal(status.riskValue(null, 3), null);
  const cls = (v) => status.riskClass(v);
  assert.equal(cls(1).key, 'niedrig');
  assert.equal(cls(4).key, 'niedrig');
  assert.equal(cls(5).key, 'mittel');
  assert.equal(cls(8).key, 'mittel');
  assert.equal(cls(9).key, 'hoch');
  assert.equal(cls(16).key, 'hoch');
  assert.equal(cls(9).escalate, true);
  assert.equal(cls(8).escalate, false);
  assert.equal(cls(null).key, null);
});

test('"Zuletzt geprüft": nach 14 Tagen noch ok, ab 15 veraltet', () => {
  const item = (d) => ({ last_reviewed: d, created_at: '2026-01-01 08:00:00' });
  assert.equal(status.reviewState(item('2026-06-01'), false, TODAY).stale, false); // 14 Tage
  assert.equal(status.reviewState(item('2026-05-31'), false, TODAY).stale, true); // 15 Tage
  assert.equal(status.reviewState(item('2026-05-01'), true, TODAY).stale, false); // geschlossen
  // ohne Prüfdatum zählt das Anlagedatum
  const never = status.reviewState(item(null), false, TODAY);
  assert.equal(never.stale, true);
  assert.match(never.text, /Noch nie geprüft/);
  assert.equal(
    status.reviewState({ last_reviewed: null, created_at: '2026-06-10 10:00:00' }, false, TODAY)
      .stale,
    false,
  );
});

test('Abhängigkeits-Ampel und Überschreibung', () => {
  const dep = (over) => ({ status: 'angefragt', due_date: null, promised_date: null, ...over });
  const amp = (d, closed = false) => status.dependencyAmpel(d, { today: TODAY, closed }).value;
  assert.equal(amp(dep({})), null);
  assert.equal(amp(dep({ due_date: '2026-06-14' })), 'rot');
  assert.equal(amp(dep({ due_date: '2026-06-20', promised_date: '2026-06-25' })), 'gelb');
  assert.equal(amp(dep({ due_date: '2026-06-25' })), 'gelb'); // 10 Tage, keine Zusage
  assert.equal(amp(dep({ due_date: '2026-08-01' })), 'gruen');
  assert.equal(amp(dep({ due_date: '2026-06-01', status: 'erfüllt' }), true), 'gruen');
  const manual = status.dependencyAmpel(
    dep({ due_date: '2026-06-01', ampel_override: 'gelb', override_reason: 'Zusage mündlich' }),
    { today: TODAY },
  );
  assert.deepEqual([manual.value, manual.manual], ['gelb', true]);
});

test('Entscheidungsfrist: 7 Tage Vorlauf, überfällig, nur offene', () => {
  const due = (d, st = 'vorgeschlagen') => status.decisionDue({ status: st, due_date: d }, TODAY);
  assert.equal(due('2026-06-14').state, 'ueberfaellig');
  assert.equal(due('2026-06-14').days, 1);
  assert.equal(due('2026-06-15').state, 'bald');
  assert.equal(due('2026-06-22').state, 'bald');
  assert.equal(due('2026-06-23').state, 'ok');
  assert.equal(due(null).state, null);
  assert.equal(due('2026-06-01', 'beschlossen').state, null);
});

test('isOverdue kennt die neuen Abschlussstatus', () => {
  for (const s of ['geschlossen', 'bestätigt', 'erfüllt', 'beschlossen', 'überholt'])
    assert.equal(status.isOverdue('2026-06-01', s, TODAY), false, s);
  assert.equal(status.isOverdue('2026-06-01', 'angefragt', TODAY), true);
  assert.equal(status.isOverdue('2026-06-15', 'offen', TODAY), false);
});

// --- Aufgaben ---
test('Aufgaben: IDs, Verlauf, Sichten und Gruppierung', () => {
  const { db, pid } = setup();
  const anna = person(db, pid, 'Anna');
  const ben = person(db, pid, 'Ben');
  const mk = (over) => tasks.create(db, pid, taskData(over));
  const a = mk({ title: 'Überfällig', due_date: '2026-06-10', responsible_id: anna });
  const b = mk({ title: 'Heute', due_date: TODAY, responsible_id: ben });
  mk({ title: 'In 14 Tagen', due_date: '2026-06-29', responsible_id: anna });
  mk({ title: 'In 15 Tagen', due_date: '2026-06-30' });
  mk({ title: 'Blockiert', status: 'blockiert', due_date: '2026-06-01', responsible_id: ben });
  mk({ title: 'Fertig', status: 'erledigt', due_date: '2026-06-01' });
  assert.equal(tasks.get(db, pid, a).code, 'T-001');

  const view = (v) => tasks.listItems(db, pid, TODAY, { view: v }).map((t) => t.title);
  assert.deepEqual(view('heute').sort(), ['Blockiert', 'Heute', 'Überfällig']);
  assert.deepEqual(view('14tage'), ['In 14 Tagen']);
  assert.deepEqual(view('blockiert'), ['Blockiert']);
  assert.equal(tasks.listItems(db, pid, TODAY, {}).at(-1).title, 'Fertig'); // Erledigte zuletzt

  const groups = tasks.groupByResponsible(
    tasks.listItems(db, pid, TODAY, { view: 'verantwortlich' }),
  );
  assert.deepEqual(
    groups.map((g) => [g.name, g.items.length]),
    [
      ['Anna', 2],
      ['Ben', 2],
      ['Ohne Verantwortlichen', 1],
    ],
  );

  const overdue = tasks.listItems(db, pid, TODAY, {}).find((t) => t.id === a);
  assert.equal(overdue.overdue, true);
  assert.equal(tasks.listItems(db, pid, TODAY, {}).find((t) => t.id === b).overdue, false);
  assert.equal(counts(db, pid)['14tage'], 1);

  // Statuswechsel landet im Verlauf, ungültiger wird abgelehnt
  assert.equal(tasks.setStatus(db, pid, a, 'erledigt'), true);
  assert.equal(tasks.setStatus(db, pid, a, 'quatsch'), false);
  assert.ok(
    auditValues(db, 'task', a, 'status').some(([o, n]) => o === 'offen' && n === 'erledigt'),
  );
});
const counts = (db, pid) => tasks.viewCounts(db, pid, TODAY);

test('Aufgaben: Hinweise, Filter und Archiv', () => {
  const { db, pid } = setup();
  const id = tasks.create(db, pid, taskData({ title: 'Nackt' }));
  const row = tasks.listItems(db, pid, TODAY, {})[0];
  assert.equal(row.hints.length, 3);
  assert.equal(tasks.listItems(db, pid, TODAY, { q: 'nack' }).length, 1);
  assert.equal(tasks.listItems(db, pid, TODAY, { status: 'erledigt' }).length, 0);
  tasks.setArchived(db, pid, id, true);
  assert.equal(tasks.listItems(db, pid, TODAY, {}).length, 0);
  assert.equal(tasks.listItems(db, pid, TODAY, { archived: true }).length, 1);
  // Archivierte Aufgabe behält ihre ID; neue Aufgabe bekommt eine neue
  assert.equal(tasks.get(db, pid, tasks.create(db, pid, taskData())).code, 'T-002');
});

// --- RAID ---
test('RAID: eigene ID-Kreise je Typ, Schema prüft Status zum Typ', () => {
  const { db, pid } = setup();
  const codes = ['risk', 'assumption', 'issue', 'dependency', 'risk'].map((type) => {
    const st = raid.TYPES[type].statuses[0];
    return raid.get(db, pid, raid.create(db, pid, raidData({ type, status: st }), TODAY)).code;
  });
  assert.deepEqual(codes, ['R-001', 'A-001', 'I-001', 'D-001', 'R-002']);

  const body = { type: 'assumption', title: 'X', status: 'offen' };
  assert.ok(parseForm(raid.raidSchema, body).errors.status);
  const ok = parseForm(raid.raidSchema, { type: 'risk', title: 'X', probability: '5' });
  assert.ok(ok.errors.probability);
  const d = parseForm(raid.raidSchema, { type: 'dependency', title: 'D' }).data;
  assert.equal(d.status, 'offen');
  // Typfremde Felder werden geleert
  const a = parseForm(raid.raidSchema, {
    type: 'assumption',
    title: 'A',
    probability: '3',
    impact: '3',
    priority: 'hoch',
    escalate: '1',
  }).data;
  assert.deepEqual([a.probability, a.priority, a.escalate, a.status], [null, null, 0, 'ungeprüft']);
  assert.ok(
    parseForm(raid.raidSchema, { type: 'dependency', title: 'D', ampel_override: 'rot' }).errors
      .override_reason,
  );
});

test('RAID: Liste mit Risikowert, Klasse, Sortierung, Filter und veralteter Pflege', () => {
  const { db, pid } = setup();
  const mk = (title, p, i, over = {}) =>
    raid.create(
      db,
      pid,
      raidData({ title, probability: p, impact: i, measure: 'm', last_reviewed: TODAY, ...over }),
      TODAY,
    );
  mk('niedrig', 1, 4);
  mk('mittel', 2, 4);
  const hoch = mk('hoch', 4, 4);
  mk('offen ohne Bewertung', null, null);
  mk('geschlossen', 4, 4, { status: 'geschlossen' });
  const stale = mk('veraltet', 1, 1, { last_reviewed: '2026-05-01' });

  const list = (opts) => raid.listItems(db, pid, TODAY, { type: 'risk', ...opts });
  assert.deepEqual(
    list({}).map((r) => r.title),
    ['hoch', 'mittel', 'niedrig', 'veraltet', 'offen ohne Bewertung'],
  );
  assert.equal(list({}).find((r) => r.id === hoch).cls.escalate, true);
  assert.equal(list({}).find((r) => r.id === hoch).value, 16);
  assert.deepEqual(
    list({ klasse: 'mittel' }).map((r) => r.title),
    ['mittel'],
  );
  assert.equal(list({ status: 'alle' }).length, 6);
  assert.equal(list({ status: 'geschlossen' }).length, 1);
  assert.deepEqual(
    list({ stale: true }).map((r) => r.id),
    [stale],
  );
  assert.equal(raid.listItems(db, pid, TODAY, { type: 'issue' }).length, 0);
  assert.equal(raid.typeCounts(db, pid, TODAY).risk.stale, 1);
  assert.equal(raid.typeCounts(db, pid, TODAY).risk.high, 1);
  // Hinweise: Risiko ohne Maßnahme
  const noMeasure = raid.listItems(db, pid, TODAY, { type: 'risk', q: 'ohne Bewertung' })[0];
  assert.ok(noMeasure.hints.some((h) => /Noch nicht bewertet/.test(h)));
});

test('RAID: closed_on folgt dem Status, Verlauf und "geprüft"', () => {
  const { db, pid } = setup();
  const id = raid.create(db, pid, raidData({ last_reviewed: '2026-05-01' }), TODAY);
  assert.equal(raid.setStatus(db, pid, id, 'geschlossen', TODAY), true);
  assert.equal(raid.get(db, pid, id).closed_on, TODAY);
  assert.equal(raid.setStatus(db, pid, id, 'offen', '2026-07-01'), true);
  assert.equal(raid.get(db, pid, id).closed_on, null);
  assert.equal(raid.setStatus(db, pid, id, 'bestätigt', TODAY), false); // gehört zu Annahmen
  raid.markReviewed(db, pid, id, TODAY);
  assert.equal(raid.get(db, pid, id).last_reviewed, TODAY);
  const cols = auditOf(db, 'raid_item', id)
    .filter((e) => e.op === 'update')
    .flatMap((e) => Object.keys(e.changes));
  assert.ok(cols.includes('status') && cols.includes('last_reviewed'));
  // Edit schließt ebenfalls und lässt den Typ unangetastet
  raid.update(db, pid, id, raidData({ type: 'issue', status: 'geschlossen' }), TODAY);
  assert.equal(raid.get(db, pid, id).type, 'risk');
  assert.equal(raid.get(db, pid, id).closed_on, TODAY);
});

test('RAID: Risiko → Issue (Verknüpfung, Herkunft, idempotent)', () => {
  const { db, pid } = setup();
  const anna = person(db, pid, 'Anna');
  const risk = raid.create(
    db,
    pid,
    raidData({
      title: 'Lieferverzug',
      probability: 3,
      impact: 4,
      measure: 'Mock',
      responsible_id: anna,
    }),
    TODAY,
  );
  const res = raid.convertToIssue(db, pid, risk, TODAY);
  assert.equal(res.ok, true);
  assert.equal(res.code, 'I-001');
  const issue = raid.get(db, pid, res.issueId);
  assert.deepEqual(
    [
      issue.type,
      issue.origin_id,
      issue.priority,
      issue.escalate,
      issue.measure,
      issue.responsible_id,
    ],
    ['issue', risk, 'hoch', 1, 'Mock', anna],
  );
  assert.equal(raid.get(db, pid, risk).status, 'eingetreten');
  const detail = raid.getDetail(db, pid, risk, TODAY);
  assert.equal(detail.convertedCode, 'I-001');
  assert.ok(!detail.hints.some((h) => /Issue/.test(h)));
  assert.equal(raid.getDetail(db, pid, res.issueId, TODAY).originCode, 'R-001');
  // Verlauf auf beiden Seiten, Verknüpfung vorhanden
  // Herkunft steht im neuen Issue (origin_id), beide Änderungen in derselben Aktion
  const issueInsert = auditOf(db, 'raid_item', res.issueId).find((e) => e.op === 'insert');
  assert.equal(issueInsert.changes.origin_id[1], risk);
  assert.equal(references.forEntity(db, pid, 'raid_item', res.issueId).linked[0].code, 'R-001');
  // zweiter Aufruf legt kein zweites Issue an
  const again = raid.convertToIssue(db, pid, risk, TODAY);
  assert.deepEqual([again.existing, again.issueId], [true, res.issueId]);
  assert.equal(raid.listItems(db, pid, TODAY, { type: 'issue', status: 'alle' }).length, 1);
  // Nur Risiken lassen sich umwandeln
  assert.equal(raid.convertToIssue(db, pid, res.issueId, TODAY).ok, false);
  assert.equal(raid.convertToIssue(db, pid, 9999, TODAY).ok, false);
});

test('RAID: eingetretenes Risiko ohne Issue liefert einen Hinweis', () => {
  const { db, pid } = setup();
  const id = raid.create(
    db,
    pid,
    raidData({ status: 'eingetreten', measure: 'x', probability: 1, impact: 1 }),
    TODAY,
  );
  const hints = raid.getDetail(db, pid, id, TODAY).hints;
  assert.ok(hints.some((h) => /als Issue erfassen/.test(h)));
});

// --- Entscheidungen ---
test('Entscheidungen: Datum automatisch, Status, überholt durch', () => {
  const { db, pid } = setup();
  const e1 = decisions.create(db, pid, decisionData({ title: 'SSO?' }), TODAY);
  const e2 = decisions.create(db, pid, decisionData({ title: 'SSO v2' }), TODAY);
  assert.equal(decisions.get(db, pid, e1).code, 'E-001');
  assert.equal(decisions.setStatus(db, pid, e1, 'beschlossen', TODAY), true);
  assert.equal(decisions.get(db, pid, e1).decided_on, TODAY);
  assert.equal(decisions.setStatus(db, pid, e1, 'foo', TODAY), false);
  // überholt: Nachfolger wird gespeichert und angezeigt
  const data = parseForm(decisions.decisionSchema, {
    title: 'SSO?',
    status: 'überholt',
    superseded_by_id: String(e2),
  }).data;
  assert.equal(decisions.checkSuperseded(db, pid, e1, data.superseded_by_id), null);
  decisions.update(db, pid, e1, data, TODAY);
  const row = decisions.listItems(db, pid, TODAY, { view: 'ersetzt' })[0];
  assert.equal(row.supersededBy.code, 'E-002');
  assert.equal(decisions.get(db, pid, e1).decided_on, TODAY, 'bleibt erhalten');
  // Rücksetzen entfernt den Verweis; Selbstverweis und fremde IDs werden abgelehnt
  decisions.setStatus(db, pid, e1, 'vorgeschlagen', TODAY);
  assert.equal(decisions.get(db, pid, e1).superseded_by_id, null);
  assert.match(decisions.checkSuperseded(db, pid, e1, e1), /selbst/);
  assert.match(decisions.checkSuperseded(db, pid, e1, 999), /gibt es nicht/);
  // Nicht-überholte Entscheidungen verlieren einen mitgeschickten Verweis
  const plain = parseForm(decisions.decisionSchema, {
    title: 'X',
    status: 'beschlossen',
    superseded_by_id: String(e2),
  }).data;
  assert.equal(plain.superseded_by_id, null);
});

test('Entscheidungen: Ansichten, Fälligkeitsfilter, Hinweise', () => {
  const { db, pid } = setup();
  const mk = (over) => decisions.create(db, pid, decisionData(over), TODAY);
  mk({ title: 'bald', due_date: '2026-06-20' });
  mk({ title: 'überfällig', due_date: '2026-06-01' });
  mk({ title: 'später', due_date: '2026-09-01' });
  mk({ title: 'ohne Frist' });
  mk({ title: 'fertig', status: 'beschlossen' });
  mk({ title: 'verworfen', status: 'verworfen' });
  const l = (opts) => decisions.listItems(db, pid, TODAY, opts).map((d) => d.title);
  assert.deepEqual(l({ view: 'offen' }), ['überfällig', 'bald', 'später', 'ohne Frist']);
  assert.deepEqual(l({ view: 'offen', faellig: true }), ['überfällig', 'bald']);
  assert.deepEqual(l({ view: 'getroffen' }), ['fertig']);
  assert.deepEqual(l({ view: 'ersetzt' }), ['verworfen']);
  assert.equal(l({ view: 'alle' }).length, 6);
  assert.deepEqual(decisions.viewCounts(db, pid), { offen: 4, getroffen: 1, ersetzt: 1, alle: 6 });
  const open = decisions.listItems(db, pid, TODAY, { view: 'offen', q: 'ohne Frist' })[0];
  assert.ok(open.hints.includes('Entscheidung ohne Frist.'));
  const done = decisions.listItems(db, pid, TODAY, { view: 'getroffen' })[0];
  assert.ok(done.hints.includes('Keine Begründung festgehalten.'));
});

// --- Verknüpfungen ---
test('Verknüpfungen: per ID, Duplikate, Selbstverweis, Umkehrung, Entfernen', () => {
  const { db, pid } = setup();
  const r = raid.create(db, pid, raidData({ title: 'Ein Risiko' }), TODAY);
  const t = tasks.create(db, pid, taskData({ title: 'Maßnahme' }));
  const e = decisions.create(db, pid, decisionData({ title: 'Entscheiden' }), TODAY);

  assert.equal(references.linkByCode(db, pid, 'task', t, ' r-001 ').ok, true); // Groß/klein, Leerraum
  assert.match(references.linkByCode(db, pid, 'task', t, 'R-001').error, /bereits verknüpft/);
  assert.match(references.linkByCode(db, pid, 'raid_item', r, 'T-001').error, /bereits verknüpft/); // andere Richtung
  assert.match(references.linkByCode(db, pid, 'task', t, 'T-001').error, /selbst/);
  assert.match(references.linkByCode(db, pid, 'task', t, 'X-9').error, /kein Objekt/);
  assert.match(references.linkByCode(db, pid, 'task', 999, 'R-001').error, /Ausgangsobjekt/);
  assert.equal(references.linkByCode(db, pid, 'task', t, 'E-001').ok, true);

  const task = references.forEntity(db, pid, 'task', t);
  assert.deepEqual(
    task.linked.map((x) => x.code),
    ['R-001', 'E-001'],
  );
  // Gegenrichtung: "Erwähnt in"
  assert.deepEqual(
    references.forEntity(db, pid, 'raid_item', r).mentioned.map((x) => x.code),
    ['T-001'],
  );
  assert.deepEqual(
    references.forEntity(db, pid, 'decision', e).mentioned.map((x) => x.code),
    ['T-001'],
  );

  const linkLog = () => auditOf(db, 'task', t).filter((e) => e.tbl === 'links');
  assert.ok(linkLog().some((e) => e.op === 'insert' && e.changes.to_type[1] === 'raid_item'));
  assert.equal(references.unlink(db, pid, task.linked[0].linkId), true);
  assert.equal(references.unlink(db, pid, 99999), false);
  assert.deepEqual(
    references.forEntity(db, pid, 'task', t).linked.map((x) => x.code),
    ['E-001'],
  );
  assert.ok(linkLog().some((e) => e.op === 'delete' && e.changes.to_type[0] === 'raid_item'));
});

test('Verknüpfungen: Textverweise auf IDs ("Erwähnt in") mit sauberer Wortgrenze', () => {
  const { db, pid } = setup();
  const wps = require('../src/services/workpackages');
  const wpData = (title, goal = '') => ({
    title,
    parent_id: null,
    start_date: null,
    end_date: null,
    effort_plan: null,
    effort_actual: null,
    effort_rest: null,
    status: 'offen',
    progress: 0,
    goal,
    inputs: '',
    open_points: '',
    risks_note: '',
    ampel_override: null,
    override_reason: '',
  });
  const ap1 = wps.createWorkPackage(db, pid, wpData('Server'));
  const ap11 = wps.createWorkPackage(db, pid, wpData('Unterpaket', '', ap1));
  assert.ok(ap11);
  const risk = raid.create(db, pid, raidData({ title: 'Wegen AP-1 und M-04 gefährdet' }), TODAY);
  raid.create(db, pid, raidData({ title: 'Betrifft nur AP-1.1 oder XAP-1' }), TODAY);
  const mentioned = (type, id) =>
    references.forEntity(db, pid, type, id).mentioned.map((x) => x.code);
  assert.deepEqual(mentioned('work_package', ap1), ['R-001']); // AP-1.1 und XAP-1 zählen nicht
  const task = tasks.create(db, pid, taskData({ title: 'Siehe R-001', notes: 'auch R-0011' }));
  assert.ok(task);
  assert.deepEqual(mentioned('raid_item', risk), ['T-001']);
  assert.match('AP-1.1', references.mentionRegex('AP-1.1'));
  assert.doesNotMatch('AP-1.12', references.mentionRegex('AP-1.1'));
  assert.match('(siehe ap-1.)', references.mentionRegex('AP-1'));
  assert.doesNotMatch('AP-1.2', references.mentionRegex('AP-1'));
});

test('Mandantentrennung: fremde Projekte sind nicht lesbar oder verknüpfbar', () => {
  const { db, pid } = setup();
  const other = projects.createProject(db, { name: 'Anderes', client: '', manager: '' });
  const id = tasks.create(db, pid, taskData());
  assert.equal(tasks.get(db, other, id), undefined);
  assert.equal(tasks.setStatus(db, other, id, 'erledigt'), false);
  const foreign = raid.create(db, other, raidData({ title: 'fremd' }), TODAY);
  assert.ok(foreign);
  assert.match(references.linkByCode(db, pid, 'task', id, 'R-001').error, /kein Objekt/);
});
