// Prüfprotokoll (audit_log): Jede Änderung an Projektdaten schreibt per Trigger einen Eintrag
// (Zeitpunkt UTC mit Millisekunden, Bearbeiter, Instanz, Aktion, Herkunft, geänderte Spalten
// alt -> neu). Die Trigger erzeugt generateTriggers() aus dem Schema; Migrationen enthalten das
// Ergebnis als festen Text, test/audit.test.js prüft, dass Trigger und Schema zusammenpassen.
//
// Bearbeiter, Instanz, Aktion und Herkunft liefern die SQL-Funktionen audit_actor(),
// audit_instance(), audit_action() und audit_origin(); src/db/index.js registriert sie je
// Verbindung und liest sie aus db.audit (gesetzt von Manager und Middleware).

// Tabellen ohne Protokoll: Technik, abgeleitete Daten, das Protokoll selbst
const EXCLUDED = new Set(['schema_migrations', 'meta', 'change_log', 'id_counters', 'audit_log']);
const isExcluded = (table) => EXCLUDED.has(table) || table.startsWith('search_index');

// Spalten, deren Änderung allein keinen Eintrag erzeugt (Zeitpunkt steht im Eintrag selbst)
const IGNORED_ON_UPDATE = new Set(['updated_at']);

// Zu welchem Objekt (Typ wie in references.js / change_log, interne ID) gehört eine Zeile?
// type: fester Typ · typeColumn: Typ steht in einer Spalte (links) · id: Spalte mit der Objekt-ID
// (fehlt id, gibt es kein einzelnes Objekt, z. B. Einstellungen).
const ENTITIES = {
  // Objekte mit eigener Seite
  projects: { type: 'project', id: 'id' },
  stakeholders: { type: 'stakeholder', id: 'id' },
  work_packages: { type: 'work_package', id: 'id' },
  milestones: { type: 'milestone', id: 'id' },
  tasks: { type: 'task', id: 'id' },
  raid_items: { type: 'raid_item', id: 'id' },
  decisions: { type: 'decision', id: 'id' },
  change_requests: { type: 'change_request', id: 'id' },
  suppliers: { type: 'supplier', id: 'id' },
  deliveries: { type: 'delivery', id: 'id' },
  defects: { type: 'defect', id: 'id' },
  interfaces: { type: 'interface', id: 'id' },
  interface_questions: { type: 'interface_question', id: 'id' },
  meetings: { type: 'meeting', id: 'id' },
  diary_entries: { type: 'diary_entry', id: 'id' },
  acceptances: { type: 'acceptance', id: 'id' },
  lessons: { type: 'lesson', id: 'id' },
  glossary: { type: 'glossary_term', id: 'id' },
  comm_events: { type: 'comm_event', id: 'id' },
  comm_reports: { type: 'comm_report', id: 'id' },
  status_reports: { type: 'status_report', id: 'id' },
  heads_up: { type: 'heads_up', id: 'id' },
  handover: { type: 'handover', id: 'id' },
  access_notes: { type: 'access_note', id: 'id' },
  status_overrides: { type: 'status_override', id: 'id' },
  review_runs: { type: 'review_run', id: 'id' },
  raci_columns: { type: 'raci_column', id: 'id' },
  // Teile eines übergeordneten Objekts (erscheinen in dessen Verlauf)
  project_criteria: { type: 'project', id: 'project_id' },
  project_constraints: { type: 'project', id: 'project_id' },
  project_versions: { type: 'project', id: 'project_id' },
  expectations: { type: 'stakeholder', id: 'stakeholder_id' },
  stakeholder_contacts: { type: 'stakeholder', id: 'stakeholder_id' },
  comm_stakeholder: { type: 'stakeholder', id: 'stakeholder_id' },
  wp_checklist: { type: 'work_package', id: 'wp_id' },
  wp_dependencies: { type: 'work_package', id: 'wp_id' },
  raci_cells: { type: 'work_package', id: 'wp_id' },
  milestone_history: { type: 'milestone', id: 'milestone_id' },
  supplier_checklist: { type: 'supplier', id: 'supplier_id' },
  meeting_attendees: { type: 'meeting', id: 'meeting_id' },
  diary_additions: { type: 'diary_entry', id: 'entry_id' },
  acceptance_items: { type: 'acceptance', id: 'acceptance_id' },
  // Verknüpfungen gehören zum Ausgangsobjekt
  links: { typeColumn: 'from_type', id: 'from_id' },
  // Projekteinstellungen (letzte Sicherung, letzte Review …)
  settings: { type: 'setting' },
};

const IDENT = /^[a-z_][a-z0-9_]*$/;
function ident(name) {
  if (!IDENT.test(name)) throw new Error(`Unerwarteter Bezeichner im Schema: ${name}`);
  return name;
}
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

// Tabellen mit Protokollpflicht (aus dem Schema, ohne Ausnahmen)
function auditedTables(db) {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all()
    .map((r) => r.name)
    .filter((n) => !n.startsWith('sqlite_') && !isExcluded(n));
}

function columnsOf(db, table) {
  return db
    .prepare(`PRAGMA table_info(${ident(table)})`)
    .all()
    .map((c) => ident(c.name));
}

const triggerName = (table, op) => `audit_${table}_${op}`;

// CREATE TRIGGER-Anweisungen für eine Tabelle (Einfügen, Ändern, Löschen)
function tableTriggers(table, columns) {
  const spec = ENTITIES[table];
  if (!spec)
    throw new Error(
      `Tabelle ${table} hat keine Zuordnung im Prüfprotokoll (src/db/audit.js, ENTITIES).`,
    );
  const t = ident(table);
  const entity = (row) => [
    spec.typeColumn ? `${row}.${ident(spec.typeColumn)}` : lit(spec.type),
    spec.id ? `${row}.${ident(spec.id)}` : 'NULL',
  ];
  // {spalte: [alt, neu]} nur für tatsächlich betroffene Spalten (json_patch entfernt NULL-Werte)
  const diff = (cols, cond, pair) =>
    `json_patch('{}', json_object(${cols
      .map((c) => `'${c}', CASE WHEN ${cond(c)} THEN json_array(${pair(c)}) END`)
      .join(', ')}))`;
  const insert = (op, row, changes) => {
    const [type, id] = entity(row);
    return `INSERT INTO audit_log (actor, instance_id, action_id, origin, op, tbl, row_id, entity_type, entity_id, changes)
  VALUES (audit_actor(), audit_instance(), audit_action(), audit_origin(), '${op}', '${t}', ${row}.rowid, ${type}, ${id}, ${changes});`;
  };
  const tracked = columns.filter((c) => !IGNORED_ON_UPDATE.has(c));
  const changed = (c) => `OLD.${c} IS NOT NEW.${c}`;
  return [
    `CREATE TRIGGER ${triggerName(t, 'ins')} AFTER INSERT ON ${t} BEGIN
  ${insert(
    'insert',
    'NEW',
    diff(
      columns,
      (c) => `NEW.${c} IS NOT NULL`,
      (c) => `NULL, NEW.${c}`,
    ),
  )}
END;`,
    `CREATE TRIGGER ${triggerName(t, 'upd')} AFTER UPDATE ON ${t}
WHEN ${tracked.map(changed).join(' OR ')} BEGIN
  ${insert(
    'update',
    'NEW',
    diff(tracked, changed, (c) => `OLD.${c}, NEW.${c}`),
  )}
END;`,
    `CREATE TRIGGER ${triggerName(t, 'del')} AFTER DELETE ON ${t} BEGIN
  ${insert(
    'delete',
    'OLD',
    diff(
      columns,
      (c) => `OLD.${c} IS NOT NULL`,
      (c) => `OLD.${c}, NULL`,
    ),
  )}
END;`,
  ];
}

// Alle Trigger für das aktuelle Schema: [{ table, name, sql }]
function generateTriggers(db) {
  const out = [];
  for (const table of auditedTables(db)) {
    const sqls = tableTriggers(table, columnsOf(db, table));
    ['ins', 'upd', 'del'].forEach((op, i) =>
      out.push({ table, name: triggerName(table, op), sql: sqls[i] }),
    );
  }
  return out;
}

// SQL, um die Trigger einer Tabelle nach einer Schemaänderung (neue Spalte) neu anzulegen;
// für spätere Migrationen: node scripts/gen-audit-triggers.js <tabelle>
function regenerateSql(db, table) {
  const ops = ['ins', 'upd', 'del'];
  return [
    ...ops.map((op) => `DROP TRIGGER IF EXISTS ${triggerName(ident(table), op)};`),
    ...tableTriggers(table, columnsOf(db, table)),
  ].join('\n');
}

// Eintrag ohne Datenänderung (z. B. Import) mit dem aktuellen Kontext der Verbindung
function logAuditEvent(db, { tbl = 'projects', entityType = 'project', entityId = 1, details }) {
  db.prepare(
    `INSERT INTO audit_log (actor, instance_id, action_id, origin, op, tbl, row_id, entity_type, entity_id, changes)
     VALUES (audit_actor(), audit_instance(), audit_action(), audit_origin(), 'event', ?, NULL, ?, ?, ?)`,
  ).run(tbl, entityType, entityId, JSON.stringify(details ?? {}));
}

module.exports = {
  ENTITIES,
  EXCLUDED,
  isExcluded,
  auditedTables,
  generateTriggers,
  regenerateSql,
  triggerName,
  logAuditEvent,
};
