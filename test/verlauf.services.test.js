const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestDb } = require('./helpers');
const status = require('../src/services/status');
const meetings = require('../src/services/meetings');
const diary = require('../src/services/diary');
const acceptances = require('../src/services/acceptances');
const ms = require('../src/services/milestones');
const references = require('../src/services/references');
const sh = require('../src/services/stakeholders');
const projects = require('../src/services/projects');
const { parseForm } = require('../src/lib/validate');
const fmt = require('../src/lib/format');
const { auditOf, auditRows, auditValues } = require('./helpers');

const TODAY = '2026-06-15'; // Montag

const person = (db, pid, name) =>
  sh.createStakeholder(db, pid, parseForm(sh.stakeholderSchema, { name }).data);

function setup() {
  const { db } = createTestDb();
  const pid = projects.createProject(db, { name: 'Test', client: '', manager: '' });
  return { db, pid };
}
const count = (db, table, pid) =>
  db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE project_id = ?`).get(pid).n;

// --- Datums-Helfer ---
test('Kalenderwoche, Freitag der Woche, Arbeitstage', () => {
  assert.deepEqual(fmt.isoWeek('2026-01-01'), { year: 2026, week: 1 });
  assert.deepEqual(fmt.isoWeek('2026-06-15'), { year: 2026, week: 25 });
  assert.deepEqual(fmt.isoWeek('2027-01-01'), { year: 2026, week: 53 }); // KW 53 des Vorjahres
  assert.deepEqual(fmt.isoWeek('2024-12-30'), { year: 2025, week: 1 });
  assert.equal(fmt.weekFriday(2026, 25), '2026-06-19');
  assert.equal(fmt.weekFriday(2026, 1), '2026-01-02'); // KW 1 beginnt am 29.12.2025
  assert.equal(fmt.addWorkdays('2026-06-12', 3), '2026-06-17'); // Fr + 3 Arbeitstage = Mi
  assert.equal(fmt.addWorkdays('2026-06-15', 3), '2026-06-18');
  assert.equal(fmt.weekdayShort('2026-06-15'), 'Mo');
});

// --- Regeln in status.js ---
test('Protokollfrist: 24 Stunden, danach überfällig; Einwandfrist nach 3 Arbeitstagen', () => {
  const m = (over) => ({ status: 'Entwurf', meeting_date: '2026-06-15', sent_on: null, ...over });
  assert.equal(status.protocolState(m(), '2026-06-15').state, 'offen');
  assert.equal(status.protocolState(m(), '2026-06-16').state, 'faellig');
  const late = status.protocolState(m(), '2026-06-18');
  assert.equal(late.state, 'ueberfaellig');
  assert.match(late.text, /seit 3 Tagen/);
  assert.equal(
    status.protocolState(m({ status: 'versendet', sent_on: '2026-06-15' }), '2026-06-18').state,
    'ok',
  );
  const ok = status.protocolState(m({ status: 'versendet', sent_on: '2026-06-15' }), '2026-06-18');
  assert.match(ok.text, /Einwände bis 18\.06\.2026/);
  assert.equal(
    status.protocolState(m({ status: 'versendet', sent_on: '2026-06-15' }), '2026-06-19').state,
    'einspruchsfrist',
  );
  assert.equal(status.protocolState(m({ status: 'genehmigt' }), '2026-12-01').state, 'ok');
});

test('Wochenrückblick fehlt: nur Wochen mit Einträgen und erreichtem Freitag, laufende Woche ab Freitag', () => {
  const tag = (d) => ({ kind: 'tag', entry_date: d });
  // KW 24 (08.–12.06.) hat Tageseinträge, aber keinen Rückblick
  const gaps = status.missingWeekReviews([tag('2026-06-09'), tag('2026-06-10')], '2026-06-15');
  assert.deepEqual(
    gaps.map((g) => g.label),
    ['KW 24 / 2026'],
  );
  // mit Rückblick: keine Lücke
  assert.equal(
    status.missingWeekReviews(
      [tag('2026-06-09'), { kind: 'woche', entry_date: '2026-06-12' }],
      '2026-06-15',
    ).length,
    0,
  );
  // laufende Woche vor dem Freitag: nichts fällig; am Freitag: fällig, auch ohne Eintrag
  assert.equal(status.missingWeekReviews([tag('2026-06-15')], '2026-06-18').length, 0);
  assert.deepEqual(
    status.missingWeekReviews([tag('2026-06-15')], '2026-06-19').map((g) => g.label),
    ['KW 25 / 2026'],
  );
  assert.deepEqual(
    status.missingWeekReviews([], '2026-06-19').map((g) => g.label),
    ['KW 25 / 2026'],
  );
  assert.deepEqual(status.missingWeekReviews([], '2026-06-17'), []);
});

test('Fällige Berichte: letzter Versand (sonst Anlage) plus Rhythmus', () => {
  const r = (over) => ({
    last_sent: null,
    created_at: '2026-06-01 08:00:00',
    intervalDays: 14,
    ...over,
  });
  assert.equal(status.reportDue(r({ intervalDays: null }), TODAY).state, 'keine');
  // nie versendet: Anlage + 14 Tage = 15.06. -> heute fällig
  const today = status.reportDue(r(), TODAY);
  assert.equal(today.state, 'bald');
  assert.match(today.text, /Heute fällig.*noch nie versendet/);
  assert.equal(status.reportDue(r(), '2026-06-16').state, 'ueberfaellig');
  assert.match(status.reportDue(r(), '2026-06-18').text, /Seit 3 Tagen fällig/);
  assert.match(
    status.reportDue(r({ last_sent: '2026-06-14' }), TODAY).text,
    /Nächster Versand bis 28\.06\.2026/,
  );
  assert.equal(status.reportDue(r({ last_sent: '2026-06-14' }), TODAY).state, 'ok');
  assert.equal(status.reportDue(r({ last_sent: '2026-06-02' }), TODAY).state, 'bald'); // fällig 16.06.
  assert.match(
    status.reportDue(r({ last_sent: '2026-06-02' }), '2026-06-15').text,
    /Fällig in 1 Tag$/,
  );
  assert.equal(status.reportDue(r({ last_sent: '2026-06-01' }), TODAY).state, 'bald'); // heute fällig
  assert.equal(status.reportDue(r({ last_sent: '2026-05-31' }), TODAY).state, 'ueberfaellig');
});

test('Abnahmeergebnis -> Meilensteinstatus', () => {
  assert.equal(status.milestoneStatusFor('offen', 'in Arbeit'), 'in Abnahme');
  assert.equal(status.milestoneStatusFor('abgenommen', 'in Abnahme'), 'abgenommen');
  assert.equal(status.milestoneStatusFor('mit Mängeln', 'in Abnahme'), 'abgenommen');
  assert.equal(status.milestoneStatusFor('nicht abgenommen', 'in Abnahme'), 'in Arbeit');
  assert.equal(status.milestoneStatusFor('abgenommen', 'abgenommen'), null);
  assert.equal(status.milestoneStatusFor('abgenommen', 'abgebrochen'), null);
});

// --- Besprechungen ---
const meetingData = (over = {}) =>
  parseForm(meetings.meetingSchema, {
    title: 'Lenkungskreis',
    meeting_date: '2026-06-12',
    ...over,
  }).data;

test('Besprechung: Teilnehmer, Versanddatum folgt dem Status, Verlauf', () => {
  const { db, pid } = setup();
  const a = person(db, pid, 'Anna');
  const b = person(db, pid, 'Bernd');
  const id = meetings.create(
    db,
    pid,
    meetingData({ attendee: [String(a), String(b)], excused: String(b) }),
    TODAY,
  );
  const att = meetings.getAttendees(db, id);
  assert.equal(att.length, 2);
  assert.equal(att.find((x) => x.stakeholder_id === b).excused, 1); // entschuldigt hat Vorrang
  assert.equal(meetings.get(db, pid, id).code, 'BP-001');
  // Status "versendet" setzt "versendet am" auf heute
  meetings.setStatus(db, pid, id, 'versendet', TODAY);
  assert.equal(meetings.get(db, pid, id).sent_on, TODAY);
  assert.equal(meetings.setStatus(db, pid, id, 'quatsch', TODAY), false);
  // Teilnehmer ändern landet im Verlauf
  meetings.update(db, pid, id, meetingData({ attendee: [String(a)], status: 'versendet' }), TODAY);
  const log = auditOf(db, 'meeting', id);
  assert.ok(log.some((e) => e.tbl === 'meeting_attendees'));
  assert.ok(log.some((e) => e.tbl === 'meetings' && e.changes.status));
  // fremde Stakeholder werden nicht übernommen
  const other = projects.createProject(db, { name: 'Anderes', client: '', manager: '' });
  const foreign = person(db, other, 'Fremd');
  meetings.update(db, pid, id, meetingData({ attendee: [String(a), String(foreign)] }), TODAY);
  assert.deepEqual(
    meetings.getAttendees(db, id).map((x) => x.stakeholder_id),
    [a],
  );
});

test('Besprechungsliste: Filter, Sicht "zu versenden", Monatsgruppen', () => {
  const { db, pid } = setup();
  meetings.create(db, pid, meetingData({ title: 'Alt', meeting_date: '2026-05-20' }), TODAY);
  meetings.create(db, pid, meetingData({ title: 'Gestern', meeting_date: '2026-06-14' }), TODAY);
  meetings.create(
    db,
    pid,
    meetingData({ title: 'Versandt', meeting_date: '2026-06-01', status: 'versendet' }),
    TODAY,
  );
  const all = meetings.listItems(db, pid, TODAY);
  assert.deepEqual(
    all.map((m) => m.title),
    ['Gestern', 'Versandt', 'Alt'],
  );
  assert.deepEqual(
    meetings.listItems(db, pid, TODAY, { view: 'zu-versenden' }).map((m) => m.title),
    ['Gestern', 'Alt'],
  );
  assert.equal(meetings.listItems(db, pid, TODAY, { status: 'versendet' }).length, 1);
  assert.equal(meetings.listItems(db, pid, TODAY, { q: 'gestern' }).length, 1);
  const groups = meetings.groupByMonth(all);
  assert.deepEqual(
    groups.map((g) => [g.label, g.items.length]),
    [
      ['Juni 2026', 2],
      ['Mai 2026', 1],
    ],
  );
  assert.deepEqual(meetings.viewCounts(db, pid, TODAY), { alle: 3, 'zu-versenden': 2 });
});

function protocol(db, pid) {
  const anna = person(db, pid, 'Anna');
  const id = meetings.create(db, pid, meetingData(), TODAY);
  return { anna, meeting: meetings.get(db, pid, id), id };
}
const rowsOf = (anna) => ({
  tasks: [
    { title: 'Freigabe einholen', responsible_id: String(anna), due_date: '2026-06-30' },
    { title: '', responsible_id: '', due_date: '' }, // leere Zeile
    { title: 'Konzept schicken', responsible_id: '', due_date: '' },
  ],
  decisions: [
    { title: 'Go-live-Termin', decider_id: String(anna), decision: 'Start am 1.9.' },
    { title: 'Hosting', decider_id: '', decision: '' },
  ],
  raid: [{ type: 'risk', title: 'Lieferant verspätet', responsible_id: '', due_date: '' }],
});

test('Protokoll erzeugt Aufgaben, Entscheidungen und RAID in einem Schritt, verknüpft und protokolliert', () => {
  const { db, pid } = setup();
  const { anna, meeting } = protocol(db, pid);
  db.audit.action = 'protokoll'; // eine Aktion, wie bei einer Anfrage über die Oberfläche
  const res = meetings.createFromProtocol(db, pid, meeting, rowsOf(anna), TODAY);
  db.audit.action = '';
  assert.equal(res.ok, true);
  assert.equal(res.created.tasks.length, 2);
  assert.equal(res.created.decisions.length, 2);
  assert.equal(res.created.raid.length, 1);
  assert.equal(
    meetings.createdSummary(res.created),
    '2 Aufgaben, 2 Entscheidungen, 1 RAID-Eintrag angelegt und mit dem Protokoll verknüpft.',
  );
  // Rückverweis: alle Objekte zeigen auf das Protokoll
  const produced = meetings.producedObjects(db, pid, meeting.id);
  assert.equal(produced.total, 5);
  assert.equal(produced.tasks[0].title, 'Freigabe einholen');
  assert.equal(produced.tasks[0].responsible_id, anna);
  const refs = references.forEntity(db, pid, 'task', produced.tasks[0].id);
  assert.deepEqual(
    refs.linked.map((r) => r.code),
    ['BP-001'],
  );
  assert.equal(references.forEntity(db, pid, 'meeting', meeting.id).mentioned.length, 5);
  // Entscheidungen: mit Beschluss -> beschlossen am Besprechungstag, sonst vorgeschlagen; Quelle gesetzt
  const [d1, d2] = produced.decisions;
  assert.equal(d1.status, 'beschlossen');
  assert.equal(d1.decided_on, '2026-06-12');
  assert.equal(d1.source, 'BP-001 Lenkungskreis');
  assert.equal(d2.status, 'vorgeschlagen');
  // Verlauf auf Objekt und Protokoll
  assert.ok(
    auditOf(db, 'task', produced.tasks[0].id).some(
      (e) => e.tbl === 'links' && e.changes.to_type?.[1] === 'meeting',
    ),
  );
  const created = auditRows(db, "action_id = 'protokoll' AND op = 'insert'");
  assert.equal(created.filter((e) => e.tbl === 'tasks').length, 2);
  assert.ok(created.some((e) => e.tbl === 'raid_items'));
  // IDs aus dem Zähler
  assert.deepEqual(
    produced.tasks.map((t) => t.code),
    ['T-001', 'T-002'],
  );
  assert.equal(produced.raid[0].code, 'R-001');
});

test('Protokoll: Eingabefehler legen nichts an, leere Eingabe wird gemeldet', () => {
  const { db, pid } = setup();
  const { anna, meeting } = protocol(db, pid);
  const other = projects.createProject(db, { name: 'Anderes', client: '', manager: '' });
  const foreign = person(db, other, 'Fremd');
  const bad = rowsOf(anna);
  bad.tasks.push({ title: 'Zu spät', responsible_id: '', due_date: '31.12.2026' }); // kein ISO-Datum
  bad.raid.push({ type: 'unbekannt', title: 'X', responsible_id: '', due_date: '' });
  bad.decisions.push({ title: 'Fremd', decider_id: String(foreign), decision: '' });
  const res = meetings.createFromProtocol(db, pid, meeting, bad, TODAY);
  assert.equal(res.ok, false);
  assert.deepEqual(
    res.errors.map((e) => `${e.kind}:${e.row}`),
    ['Aufgabe:4', 'Entscheidung:3', 'RAID:2'],
  );
  for (const t of ['tasks', 'decisions', 'raid_items'])
    assert.equal(count(db, t, pid), 0, `${t} bleibt leer`);
  assert.equal(count(db, 'links', pid), 0);
  // nichts ausgefüllt
  const empty = meetings.createFromProtocol(db, pid, meeting, meetings.formRows({}), TODAY);
  assert.deepEqual([empty.ok, empty.empty], [false, true]);
});

test('Protokoll: Fehler mitten im Anlegen rollt alles zurück (alles oder nichts)', () => {
  const { db, pid } = setup();
  const { anna, meeting } = protocol(db, pid);
  const { rows } = meetings.parseProtocolRows(db, pid, meeting, rowsOf(anna));
  // letzte Zeile verletzt den Fremdschlüssel erst beim Schreiben
  rows.raid.push({ ...rows.raid[0], title: 'Kaputt', responsible_id: 9999 });
  assert.throws(() => meetings.applyProtocolRows(db, pid, meeting, rows, TODAY), /FOREIGN KEY/);
  for (const t of ['tasks', 'decisions', 'raid_items', 'links'])
    assert.equal(count(db, t, pid), 0, `${t} ist leer`);
  // auch die ID-Zähler laufen zurück: der nächste Versuch beginnt wieder bei T-001
  assert.equal(
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM id_counters WHERE project_id = ? AND prefix IN ('T', 'E', 'R')",
      )
      .get(pid).n,
    0,
  );
  meetings.applyProtocolRows(
    db,
    pid,
    meeting,
    rows.raid.length ? { ...rows, raid: [rows.raid[0]] } : rows,
    TODAY,
  );
  assert.equal(db.prepare('SELECT code FROM tasks ORDER BY id').get().code, 'T-001');
});

test('Protokoll: Pluralformen in der Meldung', () => {
  const c = (t, d, r) => ({
    tasks: Array(t).fill({}),
    decisions: Array(d).fill({}),
    raid: Array(r).fill({}),
  });
  assert.equal(
    meetings.createdSummary(c(1, 0, 0)),
    '1 Aufgabe angelegt und mit dem Protokoll verknüpft.',
  );
  assert.equal(
    meetings.createdSummary(c(0, 3, 1)),
    '3 Entscheidungen, 1 RAID-Eintrag angelegt und mit dem Protokoll verknüpft.',
  );
});

test('Besprechungen sind projektgetrennt', () => {
  const { db, pid } = setup();
  const other = projects.createProject(db, { name: 'Anderes', client: '', manager: '' });
  const id = meetings.create(db, pid, meetingData(), TODAY);
  assert.equal(meetings.get(db, other, id), undefined);
  assert.equal(meetings.listItems(db, other, TODAY).length, 0);
  assert.equal(references.describe(db, other, 'meeting', id), null);
  assert.equal(meetings.update(db, other, id, meetingData(), TODAY), false);
});

// --- Tagebuch ---
const entry = (over = {}) =>
  parseForm(diary.diarySchema, {
    kind: 'tag',
    entry_date: '2026-06-10',
    body: 'Telefonat',
    ...over,
  });

test('Tagebuch: Validierung je Art, Rückblick-Felder nur bei Wochenrückblick', () => {
  assert.match(entry({ body: '' }).errors.body, /Stichpunkt/);
  assert.match(entry({ entry_date: '' }).errors.entry_date, /Pflichtfeld/);
  assert.ok(entry({ kind: 'woche', body: '' }).errors.achieved);
  const day = entry({ ampel: 'rot', achieved: 'x' }).data;
  assert.equal(day.ampel, null);
  assert.equal(day.achieved, '');
  const week = entry({ kind: 'woche', body: '', ampel: 'gelb', achieved: 'Viel' }).data;
  assert.equal(week.ampel, 'gelb');
  assert.equal(week.achieved, 'Viel');
});

test('Tagebuch: Einträge sind nur ergänzbar, nie überschreibbar; Archivieren nur mit Begründung', () => {
  const { db, pid } = setup();
  const id = diary.create(db, pid, entry().data);
  assert.equal(diary.get(db, pid, id).code, 'TB-001');
  assert.equal(diary.update, undefined, 'es gibt keine Änderungsfunktion');
  assert.equal(diary.register.patch.length >= 0, true);
  // Ergänzung und Korrektur: Original bleibt, Zusätze mit Zeitstempel
  assert.equal(
    diary.addAddition(db, pid, id, { kind: 'Korrektur', body: 'Es waren 3 Tage' }),
    true,
  );
  const d = diary.getDetail(db, pid, id);
  assert.equal(d.body, 'Telefonat');
  assert.equal(d.additions.length, 1);
  assert.equal(d.additions[0].kind, 'Korrektur');
  assert.ok(d.additions[0].created_at);
  assert.ok(
    auditValues(db, 'diary_entry', id, 'kind', 'diary_additions').some(
      ([, n]) => n === 'Korrektur',
    ),
  );
  // Archivieren verlangt eine Begründung (Schema) und merkt sie sich
  assert.ok(parseForm(diary.archiveSchema, { reason: ' ' }).errors.reason);
  assert.equal(diary.archive(db, pid, id, 'Doppelt erfasst'), true);
  const row = diary.get(db, pid, id);
  assert.ok(row.archived_at);
  assert.equal(row.archive_reason, 'Doppelt erfasst');
  assert.equal(diary.addAddition(db, pid, id, { kind: 'Ergänzung', body: 'x' }), false);
  assert.equal(diary.listItems(db, pid).length, 0);
  assert.equal(diary.listItems(db, pid, { archived: true }).length, 1);
  assert.equal(diary.restore(db, pid, id), true);
  assert.equal(diary.listItems(db, pid).length, 1);
  // endgültiges Löschen gibt es nicht: die Zeile bleibt in der Tabelle
  assert.equal(count(db, 'diary_entries', pid), 1);
});

test('Tagebuch: neueste oben, je Kalenderwoche gruppiert, Rückblick zuerst, Verweise erkannt', () => {
  const { db, pid } = setup();
  ms.createMilestone(db, pid, parseForm(ms.milestoneSchema, { title: 'Pilot' }).data);
  diary.create(db, pid, entry({ entry_date: '2026-06-09', body: 'Dienstag' }).data);
  diary.create(db, pid, entry({ entry_date: '2026-06-10', body: 'Mittwoch zu M-01' }).data);
  diary.create(db, pid, entry({ entry_date: '2026-06-10', body: 'Mittwoch später' }).data);
  diary.create(
    db,
    pid,
    entry({ entry_date: '2026-06-12', kind: 'woche', body: '', ampel: 'gruen', achieved: 'Alles' })
      .data,
  );
  diary.create(db, pid, entry({ entry_date: '2026-06-15', body: 'Montag danach' }).data);
  const rows = diary.listItems(db, pid);
  assert.deepEqual(
    rows.map((r) => r.body || r.achieved),
    ['Montag danach', 'Alles', 'Mittwoch später', 'Mittwoch zu M-01', 'Dienstag'],
  );
  const weeks = diary.groupWeeks(rows);
  assert.deepEqual(
    weeks.map((w) => [w.label, w.reviews.length, w.days.length]),
    [
      ['KW 25 / 2026', 0, 1],
      ['KW 24 / 2026', 1, 3],
    ],
  );
  assert.deepEqual(
    rows.find((r) => r.body.includes('M-01')).refs.map((r) => r.code),
    ['M-01'],
  );
  // "Erwähnt in" am Meilenstein kennt das Tagebuch
  const mentioned = references.forEntity(db, pid, 'milestone', 1).mentioned;
  assert.deepEqual(
    mentioned.map((r) => [r.type, r.code]),
    [['diary_entry', 'TB-002']],
  );
  assert.equal(diary.listItems(db, pid, { q: 'mittwoch' }).length, 2);
  assert.equal(diary.listItems(db, pid, { kind: 'woche' }).length, 1);
  assert.deepEqual(
    diary.reviewGaps(db, pid, '2026-06-19').map((g) => g.label),
    ['KW 25 / 2026'],
  );
});

test('Textverweise: nur bekannte IDs, ohne Doppelte, Datum ist keine ID', () => {
  const { db, pid } = setup();
  ms.createMilestone(db, pid, parseForm(ms.milestoneSchema, { title: 'Pilot' }).data);
  const text = 'Am 2026-06-10 zu M-01 und m-01, aber X-99 gibt es nicht. (M-01.)';
  assert.deepEqual(
    references.extractRefs(db, pid, text).map((r) => r.code),
    ['M-01'],
  );
  assert.deepEqual(references.extractRefs(db, pid, ''), []);
});

// --- Abnahmen ---
function withMilestone(db, pid, over = {}) {
  const id = ms.createMilestone(
    db,
    pid,
    parseForm(ms.milestoneSchema, {
      title: 'Pilot',
      status: 'in Arbeit',
      acceptance_criteria: '- Login funktioniert\n* [ ] Daten migriert\n3. Schulung erfolgt\n\n',
      ...over,
    }).data,
  );
  return id;
}
const accData = (over = {}) =>
  parseForm(acceptances.acceptanceSchema, { acceptor: 'Auftraggeber', ...over }).data;
const milestoneStatus = (db, id) =>
  db.prepare('SELECT status FROM milestones WHERE id = ?').get(id).status;

test('Abnahme: Kriterien kommen vom Meilenstein, Anlage setzt "in Abnahme"', () => {
  const { db, pid } = setup();
  const m = withMilestone(db, pid);
  const res = acceptances.create(db, pid, accData({ milestone_id: String(m) }));
  assert.equal(acceptances.get(db, pid, res.id).code, 'AB-001');
  assert.deepEqual(res.milestoneChange, { code: 'M-01', from: 'in Arbeit', to: 'in Abnahme' });
  assert.equal(milestoneStatus(db, m), 'in Abnahme');
  const d = acceptances.getDetail(db, pid, res.id, TODAY);
  assert.deepEqual(
    d.criteria.map((c) => c.text),
    ['Login funktioniert', 'Daten migriert', 'Schulung erfolgt'],
  );
  assert.ok(d.criteria.every((c) => c.result === 'offen'));
  // Verlauf am Meilenstein und an der Abnahme
  assert.ok(auditValues(db, 'milestone', m, 'status').some(([, n]) => n === 'in Abnahme'));
  // Verknüpfung Abnahme -> Meilenstein
  assert.deepEqual(
    references.forEntity(db, pid, 'acceptance', res.id).linked.map((r) => r.code),
    ['M-01'],
  );
  assert.equal(acceptances.criteriaOf({ acceptance_criteria: '' }).length, 0);
});

test('Abnahme: Ergebnis setzt den Meilensteinstatus (mit Verlauf), abgebrochen bleibt', () => {
  const { db, pid } = setup();
  const m = withMilestone(db, pid);
  const { id } = acceptances.create(db, pid, accData({ milestone_id: String(m) }));
  const flow = [
    ['abgenommen', 'abgenommen'],
    ['nicht abgenommen', 'in Arbeit'],
    ['mit Mängeln', 'abgenommen'],
    ['offen', 'in Abnahme'],
  ];
  for (const [result, expected] of flow) {
    assert.equal(acceptances.setStatus(db, pid, id, result), true);
    assert.equal(milestoneStatus(db, m), expected, result);
  }
  assert.equal(acceptances.setStatus(db, pid, id, 'quatsch'), false);
  const statusChanges = auditValues(db, 'milestone', m, 'status').filter(([o]) => o !== null);
  assert.deepEqual(
    statusChanges.map(([, n]) => n),
    ['in Abnahme', 'abgenommen', 'in Arbeit', 'abgenommen', 'in Abnahme'],
  );
  // abgebrochene Meilensteine fasst die Abnahme nicht an
  ms.setStatus(db, pid, m, 'abgebrochen');
  acceptances.setStatus(db, pid, id, 'abgenommen');
  assert.equal(milestoneStatus(db, m), 'abgebrochen');
  // Bearbeiten ändert den Meilenstein nicht, solange das Ergebnis gleich bleibt
  const r = acceptances.update(db, pid, id, accData({ result: 'abgenommen', notes: 'x' }));
  assert.equal(r.milestoneChange, null);
});

test('Abnahme: eine offene Abnahme stuft einen abgenommenen Meilenstein nicht zurück; Ergebnis beim Anlegen zählt', () => {
  const { db, pid } = setup();
  const done = withMilestone(db, pid, { status: 'abgenommen' });
  acceptances.create(db, pid, accData({ milestone_id: String(done) }));
  assert.equal(milestoneStatus(db, done), 'abgenommen');
  const m2 = withMilestone(db, pid, { title: 'Zwei' });
  acceptances.create(db, pid, accData({ milestone_id: String(m2), result: 'nicht abgenommen' }));
  assert.equal(milestoneStatus(db, m2), 'in Arbeit');
});

test('Abnahme: Meilenstein fest, nur eigene Projekte, Prüfung und Mängel', () => {
  const { db, pid } = setup();
  const other = projects.createProject(db, { name: 'Anderes', client: '', manager: '' });
  const foreignMs = withMilestone(db, other);
  const m = withMilestone(db, pid);
  const m2 = withMilestone(db, pid, { title: 'Zwei' });
  assert.match(acceptances.checkMilestone(db, pid, foreignMs), /gibt es nicht/);
  assert.match(acceptances.checkMilestone(db, pid, null), /wählen/);
  assert.equal(acceptances.checkMilestone(db, pid, m), null);
  const { id } = acceptances.create(db, pid, accData({ milestone_id: String(m) }));
  // milestone_id wird beim Ändern ignoriert
  acceptances.update(db, pid, id, accData({ milestone_id: String(m2), notes: 'n' }));
  assert.equal(acceptances.get(db, pid, id).milestone_id, m);
  // Prüfung speichern
  const crit = acceptances.getDetail(db, pid, id, TODAY).criteria;
  const changed = acceptances.saveCriteria(db, pid, id, [
    { id: crit[0].id, result: 'erfüllt', evidence: 'Test 12', remark: '' },
    { id: crit[1].id, result: 'quatsch', evidence: '', remark: '' },
    { id: 999, result: 'erfüllt', evidence: '', remark: '' },
  ]);
  assert.equal(changed, 1);
  assert.equal(
    acceptances.saveCriteria(db, pid, id, [
      { id: crit[0].id, result: 'erfüllt', evidence: 'Test 12', remark: '' },
    ]),
    0,
  );
  assert.ok(
    auditValues(db, 'acceptance', id, 'result', 'acceptance_items').some(
      ([, n]) => n === 'erfüllt',
    ),
  );
  // Mängel
  const defect = parseForm(acceptances.defectSchema, {
    text: 'Druck fehlt',
    severity: 'wesentlich',
  });
  assert.equal(defect.data.severity, 'wesentlich');
  assert.ok(parseForm(acceptances.defectSchema, { text: '' }).errors.text);
  assert.ok(
    parseForm(acceptances.defectSchema, { text: 'x', severity: 'schlimm' }).errors.severity,
  );
  acceptances.addDefect(db, pid, id, defect.data);
  acceptances.addCriterion(db, pid, id, { text: 'Backup getestet' });
  let d = acceptances.getDetail(db, pid, id, TODAY);
  assert.equal(d.criteria.length, 4);
  assert.deepEqual([d.stats.defects, d.stats.defectsOpen, d.stats.met], [1, 1, 1]);
  assert.equal(acceptances.toggleDefect(db, pid, id, d.defects[0].id), true);
  assert.equal(acceptances.getDetail(db, pid, id, TODAY).stats.defectsOpen, 0);
  // fremde Abnahme: keine Positionen anfassbar
  const otherAcc = acceptances.create(db, other, accData({ milestone_id: String(foreignMs) })).id;
  assert.equal(
    acceptances.removeItem(
      db,
      pid,
      id,
      acceptances.getDetail(db, other, otherAcc, TODAY).criteria[0].id,
    ),
    false,
  );
  assert.equal(acceptances.removeItem(db, pid, id, d.criteria[3].id), true);
  d = acceptances.getDetail(db, pid, id, TODAY);
  assert.equal(d.criteria.length, 3);
  assert.equal(acceptances.getDetail(db, other, id, TODAY), null);
  assert.equal(acceptances.checkPerson(db, pid, 12345) !== null, true);
  assert.equal(acceptances.checkPerson(db, pid, null), null);
});

test('Abnahme: Hinweise (Lücken statt Hürden) und Retro-Hinweis', () => {
  const { db, pid } = setup();
  const m = withMilestone(db, pid);
  const { id } = acceptances.create(db, pid, accData({ milestone_id: String(m), acceptor: '' }));
  const hints = (over = {}) => {
    acceptances.update(db, pid, id, accData({ acceptor: 'AG', ...over }));
    return acceptances.getDetail(db, pid, id, TODAY);
  };
  let d = acceptances.getDetail(db, pid, id, TODAY);
  assert.ok(d.hints.includes('Noch kein Abnahmedatum.'));
  assert.ok(d.hints.includes('3 Kriterien sind noch nicht geprüft.'));
  assert.ok(d.hints.includes('Keine abnehmende Person angegeben.'));
  d = hints({ result: 'abgenommen', acceptance_date: TODAY });
  assert.ok(d.hints.some((h) => /Abgenommen, aber 3 Kriterien sind nicht als erfüllt/.test(h)));
  assert.equal(d.needsRetro, true);
  d = hints({ result: 'mit Mängeln', acceptance_date: TODAY });
  assert.ok(d.hints.includes('„Mit Mängeln“ gewählt, aber keine Mängel erfasst.'));
  assert.ok(d.hints.includes('Keine Frist für die Nachbesserung angegeben.'));
  d = hints({ result: 'nicht abgenommen', acceptance_date: TODAY });
  assert.ok(d.hints.includes('Keine Begründung für die Nicht-Abnahme.'));
  assert.ok(d.hints.includes('Kein Neutermin genannt.'));
  assert.equal(d.needsRetro, false);
  // Retro vorhanden -> kein Hinweis mehr
  db.prepare(
    "INSERT INTO lessons (project_id, code, kind, lesson_date, milestone_id, title) VALUES (?, 'LL-001', 'retro', ?, ?, 'Retro')",
  ).run(pid, TODAY, m);
  d = hints({ result: 'abgenommen', acceptance_date: TODAY });
  assert.equal(d.needsRetro, false);
  assert.equal(acceptances.retroCount(db, pid, m), 1);
  // Nachbesserungsfrist abgelaufen
  acceptances.addDefect(db, pid, id, {
    text: 'Mangel',
    severity: null,
    due_date: null,
    responsible_id: null,
  });
  d = hints({ result: 'mit Mängeln', reservation_until: '2026-06-01' });
  assert.ok(d.hints.some((h) => /Nachbesserungsfrist abgelaufen, 1 Mangel offen/.test(h)));
  assert.ok(d.hints.some((h) => /1 offener Mangel hat keine Frist/.test(h)));
});

test('Abnahmeliste: Filter, Sortierung, Gruppierung nach Meilenstein', () => {
  const { db, pid } = setup();
  const m1 = withMilestone(db, pid);
  const m2 = withMilestone(db, pid, { title: 'Zwei' });
  acceptances.create(
    db,
    pid,
    accData({ milestone_id: String(m1), acceptance_date: '2026-06-01', result: 'abgenommen' }),
  );
  acceptances.create(db, pid, accData({ milestone_id: String(m2), acceptance_date: '2026-06-10' }));
  acceptances.create(
    db,
    pid,
    accData({
      milestone_id: String(m1),
      acceptance_date: '2026-06-12',
      result: 'nicht abgenommen',
    }),
  );
  assert.deepEqual(
    acceptances.listItems(db, pid, TODAY).map((a) => a.code),
    ['AB-003', 'AB-002', 'AB-001'],
  );
  assert.equal(acceptances.listItems(db, pid, TODAY, { result: 'offen' }).length, 1);
  assert.equal(acceptances.listItems(db, pid, TODAY, { milestone: m1 }).length, 2);
  assert.equal(acceptances.listItems(db, pid, TODAY, { q: 'zwei' }).length, 1);
  assert.deepEqual(
    acceptances
      .listItems(db, pid, TODAY, { sort: 'milestone', dir: 'asc' })
      .map((a) => a.milestone.code),
    ['M-01', 'M-01', 'M-02'],
  );
  const groups = acceptances.groupByMilestone(
    acceptances.listItems(db, pid, TODAY, { sort: 'milestone', dir: 'asc' }),
  );
  assert.deepEqual(
    groups.map((g) => [g.label, g.items.length]),
    [
      ['M-01 Pilot', 2],
      ['M-02 Zwei', 1],
    ],
  );
  assert.equal(acceptances.forMilestone(db, pid, m1, TODAY).length, 2);
});
