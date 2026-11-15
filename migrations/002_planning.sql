-- M2: Stakeholder, Arbeitspakete, RACI, Meilensteine.

CREATE TABLE stakeholders (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  function_area TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  influence TEXT NOT NULL DEFAULT 'M' CHECK (influence IN ('H', 'M', 'N')),
  interest TEXT NOT NULL DEFAULT 'M' CHECK (interest IN ('H', 'M', 'N')),
  attitude TEXT NOT NULL DEFAULT '0' CHECK (attitude IN ('+', '0', '-')),
  expectation TEXT NOT NULL DEFAULT '',
  fear TEXT NOT NULL DEFAULT '',
  strategy TEXT NOT NULL DEFAULT '',
  contact_owner TEXT NOT NULL DEFAULT '',
  contact_interval_days INTEGER CHECK (contact_interval_days IS NULL OR contact_interval_days > 0),
  last_contact TEXT,
  next_contact TEXT,
  contact_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_stakeholders_project ON stakeholders(project_id);

-- Kontaktprotokoll (Beziehungspflege)
CREATE TABLE stakeholder_contacts (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  stakeholder_id INTEGER NOT NULL REFERENCES stakeholders(id),
  contact_date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_contacts_stakeholder ON stakeholder_contacts(stakeholder_id);

CREATE TABLE expectations (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  stakeholder_id INTEGER NOT NULL REFERENCES stakeholders(id),
  description TEXT NOT NULL,
  response TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'offen' CHECK (status IN ('offen', 'in Klärung', 'erfüllt', 'abgelehnt')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT
);
CREATE INDEX idx_expectations_stakeholder ON expectations(stakeholder_id);

CREATE TABLE work_packages (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  parent_id INTEGER REFERENCES work_packages(id),
  position INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  start_date TEXT,
  end_date TEXT,
  effort_plan REAL,
  effort_actual REAL,
  effort_rest REAL,
  status TEXT NOT NULL DEFAULT 'offen'
    CHECK (status IN ('offen', 'in Arbeit', 'blockiert', 'in Abnahme', 'erledigt', 'abgebrochen')),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  goal TEXT NOT NULL DEFAULT '',
  inputs TEXT NOT NULL DEFAULT '',
  open_points TEXT NOT NULL DEFAULT '',
  risks_note TEXT NOT NULL DEFAULT '',
  ampel_override TEXT CHECK (ampel_override IS NULL OR ampel_override IN ('gruen', 'gelb', 'rot')),
  override_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_wp_project ON work_packages(project_id);
CREATE INDEX idx_wp_parent ON work_packages(parent_id);

-- "wp_id ist abhängig von depends_on_id"
CREATE TABLE wp_dependencies (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  wp_id INTEGER NOT NULL REFERENCES work_packages(id),
  depends_on_id INTEGER NOT NULL REFERENCES work_packages(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (wp_id, depends_on_id),
  CHECK (wp_id <> depends_on_id)
);
CREATE INDEX idx_wpdep_dep ON wp_dependencies(depends_on_id);

-- Checklisten am Steckbrief: Lieferobjekte und Abnahmekriterien
CREATE TABLE wp_checklist (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  wp_id INTEGER NOT NULL REFERENCES work_packages(id),
  kind TEXT NOT NULL CHECK (kind IN ('deliverable', 'criterion')),
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT
);
CREATE INDEX idx_wpcheck_wp ON wp_checklist(wp_id);

-- RACI: Spalten sind Stakeholder oder freie Rollen
CREATE TABLE raci_columns (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  label TEXT NOT NULL DEFAULT '',
  stakeholder_id INTEGER REFERENCES stakeholders(id),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT
);
CREATE INDEX idx_raci_columns_project ON raci_columns(project_id);

CREATE TABLE raci_cells (
  project_id INTEGER NOT NULL REFERENCES projects(id),
  wp_id INTEGER NOT NULL REFERENCES work_packages(id),
  column_id INTEGER NOT NULL REFERENCES raci_columns(id),
  value TEXT NOT NULL CHECK (value IN ('R', 'A', 'A/R', 'C', 'I')),
  PRIMARY KEY (wp_id, column_id)
);

CREATE TABLE milestones (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  plan_date TEXT,
  forecast_date TEXT,
  status TEXT NOT NULL DEFAULT 'offen'
    CHECK (status IN ('offen', 'in Arbeit', 'in Abnahme', 'abgenommen', 'abgebrochen')),
  responsible_id INTEGER REFERENCES stakeholders(id),
  acceptance_by_id INTEGER REFERENCES stakeholders(id),
  acceptance_criteria TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  ampel_override TEXT CHECK (ampel_override IS NULL OR ampel_override IN ('gruen', 'gelb', 'rot')),
  override_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_milestones_project ON milestones(project_id);

-- Terminhistorie: jede Verschiebung von Plan- oder Prognosetermin mit Begründung
CREATE TABLE milestone_history (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  milestone_id INTEGER NOT NULL REFERENCES milestones(id),
  changed_on TEXT NOT NULL,
  date_kind TEXT NOT NULL CHECK (date_kind IN ('plan', 'forecast')),
  old_date TEXT NOT NULL,
  new_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  approved_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_mshist_milestone ON milestone_history(milestone_id);
