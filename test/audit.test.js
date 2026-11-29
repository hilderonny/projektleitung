// Prüfprotokoll (audit_log): Abdeckung aller Tabellen, Inhalt der Einträge, Unveränderlichkeit
const test = require('node:test');
const assert = require('node:assert/strict');
const audit = require('../src/db/audit');
const { withAudit } = require('../src/db');
const { parseForm } = require('../src/lib/validate');
const tasks = require('../src/services/tasks');
const { createClient, createTestDb } = require('./helpers');

const norm = (sql) => sql.replace(/\s+/g, ' ').trim().replace(/;$/, '');
const entries = (db, where = '1', ...args) =>
  db
    .prepare(`SELECT * FROM audit_log WHERE ${where} ORDER BY id`)
    .all(...args)
    .map((e) => ({ ...e, changes: JSON.parse(e.changes) }));

function addTask(db, title) {
  const r = parseForm(tasks.taskSchema, { title });
  assert.ok(r.data, JSON.stringify(r.errors));
  return tasks.create(db, 1, r.data);
}

test('Abdeckung: jede Tabelle hat Trigger, die genau zum aktuellen Schema passen', () => {
  const { db } = createTestDb();
  const tables = audit.auditedTables(db);
  // Jede Tabelle braucht eine Zuordnung, jede Zuordnung eine Tabelle (keine Altlasten)
  for (const t of tables) assert.ok(audit.ENTITIES[t], `Zuordnung fehlt: ${t} (src/db/audit.js)`);
  for (const t of Object.keys(audit.ENTITIES)) assert.ok(tables.includes(t), `Tabelle fehlt: ${t}`);

  const actual = new Map(
    db
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'audit_%'")
      .all()
      .map((r) => [r.name, norm(r.sql)]),
  );
  for (const t of audit.generateTriggers(db)) {
    assert.ok(
      actual.has(t.name),
      `Trigger ${t.name} fehlt. Neue Tabelle oder Spalte? SQL für eine neue Migration: node scripts/gen-audit-triggers.js ${t.table}`,
    );
    assert.equal(
      actual.get(t.name),
      norm(t.sql),
      `Trigger ${t.name} passt nicht zum Schema (neue Spalte?). SQL für eine neue Migration: node scripts/gen-audit-triggers.js ${t.table}`,
    );
  }
});

test('Anlegen, Ändern, Löschen: nur betroffene Spalten, alt und neu, Zeitpunkt mit Millisekunden', () => {
  const { db } = createTestDb();
  db.prepare("INSERT INTO projects (name) VALUES ('P')").run();
  Object.assign(db.audit, { actor: 'Erika Muster', instance: 'abc', action: 'a1', origin: 'Test' });
  const id = addTask(db, 'Firewall freischalten');

  const [created] = entries(db, "tbl = 'tasks' AND op = 'insert'");
  assert.equal(created.actor, 'Erika Muster');
  assert.equal(created.instance_id, 'abc');
  assert.equal(created.action_id, 'a1');
  assert.equal(created.origin, 'Test');
  assert.equal(created.entity_type, 'task');
  assert.equal(created.entity_id, id);
  assert.match(created.at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.deepEqual(created.changes.title, [null, 'Firewall freischalten']);
  assert.equal(created.changes.archived_at, undefined, 'leere Spalten entfallen');

  db.prepare("UPDATE tasks SET title = 'Firewall prüfen', updated_at = 'x' WHERE id = ?").run(id);
  const [changed] = entries(db, "tbl = 'tasks' AND op = 'update'");
  assert.deepEqual(changed.changes, { title: ['Firewall freischalten', 'Firewall prüfen'] });

  // Nur updated_at oder gar nichts geändert: kein Eintrag
  db.prepare("UPDATE tasks SET updated_at = 'y' WHERE id = ?").run(id);
  db.prepare('UPDATE tasks SET title = title WHERE id = ?').run(id);
  assert.equal(entries(db, "tbl = 'tasks' AND op = 'update'").length, 1);

  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  const [deleted] = entries(db, "tbl = 'tasks' AND op = 'delete'");
  assert.deepEqual(deleted.changes.title, ['Firewall prüfen', null]);
});

test('Teile eines Objekts erscheinen bei ihm (Teilnehmer, Verknüpfungen), Einstellungen ohne Objekt', () => {
  const { db } = createTestDb();
  db.prepare("INSERT INTO projects (name) VALUES ('P')").run();
  db.prepare("INSERT INTO stakeholders (project_id, code, name) VALUES (1, 'S-01', 'A')").run();
  db.prepare(
    "INSERT INTO meetings (project_id, code, title, meeting_date) VALUES (1, 'BP-001', 'Jour fixe', '2026-11-30')",
  ).run();
  db.prepare('INSERT INTO meeting_attendees (meeting_id, stakeholder_id) VALUES (1, 1)').run();
  db.prepare(
    "INSERT INTO links (project_id, from_type, from_id, to_type, to_id) VALUES (1, 'task', 7, 'raid_item', 3)",
  ).run();
  db.prepare("INSERT INTO settings (project_id, key, value) VALUES (1, 'last_backup', 'x')").run();

  const [att] = entries(db, "tbl = 'meeting_attendees'");
  assert.deepEqual([att.entity_type, att.entity_id], ['meeting', 1]);
  const [link] = entries(db, "tbl = 'links'");
  assert.deepEqual([link.entity_type, link.entity_id], ['task', 7]);
  const [setting] = entries(db, "tbl = 'settings'");
  assert.deepEqual([setting.entity_type, setting.entity_id], ['setting', null]);
});

test('Ohne Kontext bleibt der Bearbeiter leer; withAudit setzt ihn nur vorübergehend', () => {
  const { db } = createTestDb();
  db.prepare("INSERT INTO projects (name) VALUES ('P')").run();
  withAudit(db, { actor: 'System', origin: 'Migration' }, () =>
    db.prepare("UPDATE projects SET name = 'Q'").run(),
  );
  db.prepare("UPDATE projects SET name = 'R'").run();
  const log = entries(db, "tbl = 'projects'");
  assert.deepEqual(
    log.map((e) => [e.op, e.actor, e.origin]),
    [
      ['insert', '', ''],
      ['update', 'System', 'Migration'],
      ['update', '', ''],
    ],
  );
});

test('Das Protokoll ist unveränderlich; abgebrochene Transaktionen hinterlassen keine Einträge', () => {
  const { db } = createTestDb();
  db.prepare("INSERT INTO projects (name) VALUES ('P')").run();
  assert.throws(() => db.prepare("UPDATE audit_log SET actor = 'X'").run(), /unveränderlich/);
  assert.throws(() => db.prepare('DELETE FROM audit_log').run(), /unveränderlich/);
  const before = entries(db).length;
  assert.throws(() =>
    db.transaction(() => {
      addTask(db, 'wird zurückgerollt');
      throw new Error('Abbruch');
    })(),
  );
  assert.equal(entries(db).length, before);
});

test('Über die Oberfläche: Bearbeiter, Instanz, Herkunft und eine Aktions-ID je Anfrage', async () => {
  const c = await createClient();
  await c.post('/einstellungen', { user_name: 'Erika Muster' });
  await c.post('/projekte', { name: 'Portal' });
  const res = await c.post('/aufgaben/neu', { title: 'Firewall freischalten' });
  assert.equal(res.status, 302);
  const { db } = c;
  const id = db.prepare('SELECT id FROM tasks').get().id;
  await c.post(`/aufgaben/${id}/bearbeiten`, { title: 'Firewall prüfen' });

  const log = entries(db, "entity_type = 'task' AND entity_id = ?", id);
  assert.deepEqual(
    log.map((e) => e.op),
    ['insert', 'update'],
  );
  const instance = c.manager.registry
    .prepare("SELECT value FROM app_settings WHERE key = 'instance_id'")
    .get().value;
  for (const e of log) {
    assert.equal(e.actor, 'Erika Muster');
    assert.equal(e.instance_id, instance);
    assert.match(e.action_id, /^[0-9a-f]{12}$/);
  }
  assert.equal(log[0].origin, 'POST /aufgaben/neu');
  assert.equal(log[1].origin, `POST /aufgaben/${id}/bearbeiten`);
  assert.notEqual(log[0].action_id, log[1].action_id);
  assert.deepEqual(log[1].changes.title, ['Firewall freischalten', 'Firewall prüfen']);
});

test('Abdeckung erkennt eine neue Spalte ohne angepasste Trigger', () => {
  const { db } = createTestDb();
  db.exec('ALTER TABLE tasks ADD COLUMN extra TEXT');
  const stale = audit
    .generateTriggers(db)
    .filter((t) => t.table === 'tasks')
    .map((t) => norm(t.sql));
  const actual = db
    .prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'tasks' AND name LIKE 'audit_%'",
    )
    .all()
    .map((r) => norm(r.sql));
  assert.ok(stale.every((s) => !actual.includes(s)));
  // Das Skript liefert das SQL zum Neuanlegen, danach passt es wieder
  db.exec(audit.regenerateSql(db, 'tasks'));
  const fixed = db
    .prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'tasks' AND name LIKE 'audit_%'",
    )
    .all()
    .map((r) => norm(r.sql));
  assert.deepEqual(fixed.sort(), stale.sort());
});
