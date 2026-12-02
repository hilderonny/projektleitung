// Tabellen eines Projekts und ihre Zuordnung zu Objekten (für Prüfprotokoll und Verlauf).
// Ein Projekt wird vollständig in den Speicher geladen; jede Tabelle ist ein Array von Zeilen
// mit numerischer `id` (je Tabelle hochgezählt). Fachliche IDs (R-001 …) stehen in `code`.
//
// type: fester Objekttyp (wie in references.mjs) · typeColumn: Typ steht in einer Spalte (links)
// id: Spalte mit der Objekt-ID (Teile erscheinen im Verlauf des Elternobjekts).
export const ENTITIES = {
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
  // Teile eines übergeordneten Objekts
  project_criteria: { type: 'project', fixedId: 1 },
  project_constraints: { type: 'project', fixedId: 1 },
  project_versions: { type: 'project', fixedId: 1 },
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
  // Projekteinstellungen (letzte Review, letzter Export …), Schlüssel in `key`
  settings: { type: 'setting' },
};

export const TABLES = Object.keys(ENTITIES);

// Version des Datenformats. Erhöhen, wenn sich Tabellen/Felder ändern, und in MIGRATIONS
// eine Funktion ergänzen, die ältere Projekte (auch Importdateien) anhebt.
export const SCHEMA_VERSION = 1;

// MIGRATIONS[n] hebt die Tabellen von Version n auf n + 1 (tables wird verändert).
export const MIGRATIONS = {};

export function migrateTables(tables, from) {
  for (let v = from; v < SCHEMA_VERSION; v++) MIGRATIONS[v](tables);
  return tables;
}

// Unveränderliche Tabellen: nach dem Anlegen dürfen nur diese Felder geändert werden
// (gespeicherte Statusberichte; Korrektur = neue Version)
export const IMMUTABLE = { status_reports: ['archived_at'] };

// Spalten, deren Änderung allein keinen Protokolleintrag erzeugt
export const IGNORED_ON_UPDATE = new Set(['updated_at']);

export function entityOf(table, row) {
  const spec = ENTITIES[table];
  if (!spec) throw new Error(`Unbekannte Tabelle: ${table}`);
  return {
    entity_type: spec.typeColumn ? row[spec.typeColumn] : spec.type,
    entity_id: spec.fixedId ?? (spec.id ? row[spec.id] : null),
  };
}

export function emptyTables() {
  return Object.fromEntries(TABLES.map((t) => [t, []]));
}
