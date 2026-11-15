-- M1: Kern. Jede Fachtabelle hängt an project_id.
CREATE TABLE projects (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  client TEXT NOT NULL DEFAULT '',
  manager TEXT NOT NULL DEFAULT '',
  deputy TEXT NOT NULL DEFAULT '',
  start_date TEXT,
  end_date TEXT,
  budget_total REAL,
  budget_external REAL,
  effort_internal_pt REAL,
  approved_on TEXT,
  approved_by TEXT NOT NULL DEFAULT '',
  background TEXT NOT NULL DEFAULT '',
  main_goal TEXT NOT NULL DEFAULT '',
  scope_in TEXT NOT NULL DEFAULT '',
  scope_out TEXT NOT NULL DEFAULT '',
  tolerance_days INTEGER,
  tolerance_budget_pct REAL,
  doc_version TEXT NOT NULL DEFAULT '1.0',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT
);

CREATE TABLE project_criteria (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  position INTEGER NOT NULL DEFAULT 0,
  criterion TEXT NOT NULL,
  metric TEXT NOT NULL DEFAULT '',
  target TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT
);
CREATE INDEX idx_criteria_project ON project_criteria(project_id);

CREATE TABLE project_constraints (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  area TEXT NOT NULL,
  requirement TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT
);
CREATE INDEX idx_constraints_project ON project_constraints(project_id);

CREATE TABLE project_versions (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  version TEXT NOT NULL,
  version_date TEXT NOT NULL,
  description TEXT NOT NULL,
  approved_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_versions_project ON project_versions(project_id);

-- Zähler für fachliche IDs; Wert wird nie zurückgesetzt => IDs werden nie wiederverwendet.
CREATE TABLE id_counters (
  project_id INTEGER NOT NULL REFERENCES projects(id),
  prefix TEXT NOT NULL,
  last_value INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (project_id, prefix)
);

-- Änderungsverlauf (ohne Benutzerangabe, Einzelnutzer)
CREATE TABLE change_log (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  field TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  changed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_changelog_entity ON change_log(entity_type, entity_id);

-- Allgemeine Verknüpfungen zwischen Objekten
CREATE TABLE links (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  from_type TEXT NOT NULL,
  from_id INTEGER NOT NULL,
  to_type TEXT NOT NULL,
  to_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (from_type, from_id, to_type, to_id)
);
CREATE INDEX idx_links_to ON links(to_type, to_id);

-- Schlüssel/Wert je Projekt (z. B. letzte Sicherung, letzte Review)
CREATE TABLE settings (
  project_id INTEGER NOT NULL DEFAULT 0,
  key TEXT NOT NULL,
  value TEXT,
  PRIMARY KEY (project_id, key)
);
