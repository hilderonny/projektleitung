-- M3 (Etappe 2): Änderungsanträge, Lieferanten, Lieferungen, Mängel, Schnittstellen.

CREATE TABLE change_requests (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  requester TEXT NOT NULL DEFAULT '',
  request_date TEXT,
  priority TEXT NOT NULL DEFAULT 'mittel' CHECK (priority IN ('niedrig', 'mittel', 'hoch', 'kritisch')),
  wanted_by TEXT,
  effort_pt REAL,
  effort_external_pt REAL,
  cost_eur REAL,
  shift_days INTEGER,
  quality_impact TEXT NOT NULL DEFAULT '',
  new_risks TEXT NOT NULL DEFAULT '',
  risk_note TEXT NOT NULL DEFAULT '',
  heard TEXT NOT NULL DEFAULT '',
  options_text TEXT NOT NULL DEFAULT '',
  decider_id INTEGER REFERENCES stakeholders(id),
  status TEXT NOT NULL DEFAULT 'beantragt'
    CHECK (status IN ('beantragt', 'bewertet', 'genehmigt', 'abgelehnt', 'zurückgestellt', 'umgesetzt')),
  decided_on TEXT,
  decision_reason TEXT NOT NULL DEFAULT '',
  conditions TEXT NOT NULL DEFAULT '',
  implemented_on TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_cr_project ON change_requests(project_id);

CREATE TABLE suppliers (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  service TEXT NOT NULL DEFAULT '',
  contract_ref TEXT NOT NULL DEFAULT '',
  contract_value REAL,
  contract_start TEXT,
  contract_end TEXT,
  contact_name TEXT NOT NULL DEFAULT '',
  contact_info TEXT NOT NULL DEFAULT '',
  responsible_id INTEGER REFERENCES stakeholders(id),
  escalation_contact TEXT NOT NULL DEFAULT '',
  meeting_rhythm TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT '',
  collab_notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_suppliers_project ON suppliers(project_id);

-- Checkliste "neuer Lieferant" (Vorlage aus dem Handbuch, je Lieferant abhakbar)
CREATE TABLE supplier_checklist (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_supchk_supplier ON supplier_checklist(supplier_id);

CREATE TABLE deliveries (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  title TEXT NOT NULL,
  due_date TEXT,
  promised_date TEXT,
  last_asked TEXT,
  status TEXT NOT NULL DEFAULT 'bestellt'
    CHECK (status IN ('bestellt', 'in Arbeit', 'geliefert', 'in Prüfung', 'abgenommen', 'verspätet', 'Mangel')),
  acceptance_criteria TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  ampel_override TEXT CHECK (ampel_override IS NULL OR ampel_override IN ('gruen', 'gelb', 'rot')),
  override_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_deliveries_project ON deliveries(project_id);
CREATE INDEX idx_deliveries_supplier ON deliveries(supplier_id);

CREATE TABLE defects (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  delivery_id INTEGER NOT NULL REFERENCES deliveries(id),
  title TEXT NOT NULL,
  reported_on TEXT,
  fix_due TEXT,
  status TEXT NOT NULL DEFAULT 'offen' CHECK (status IN ('offen', 'in Nachbesserung', 'behoben')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_defects_delivery ON defects(delivery_id);

CREATE TABLE interfaces (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT '',
  consumer TEXT NOT NULL DEFAULT '',
  spec_link TEXT NOT NULL DEFAULT '',
  spec_version TEXT NOT NULL DEFAULT '',
  spec_status TEXT NOT NULL DEFAULT 'Entwurf' CHECK (spec_status IN ('Entwurf', 'abgestimmt', 'eingefroren')),
  impl_status TEXT NOT NULL DEFAULT 'offen' CHECK (impl_status IN ('offen', 'in Arbeit', 'umgesetzt', 'getestet')),
  testable_from TEXT,
  responsible_id INTEGER REFERENCES stakeholders(id),
  ampel_override TEXT CHECK (ampel_override IS NULL OR ampel_override IN ('gruen', 'gelb', 'rot')),
  override_reason TEXT NOT NULL DEFAULT '',
  purpose TEXT NOT NULL DEFAULT '',
  protocol TEXT NOT NULL DEFAULT '',
  auth TEXT NOT NULL DEFAULT '',
  load_info TEXT NOT NULL DEFAULT '',
  error_behavior TEXT NOT NULL DEFAULT '',
  test_env TEXT NOT NULL DEFAULT '',
  security TEXT NOT NULL DEFAULT '',
  privacy TEXT NOT NULL DEFAULT '',
  contacts TEXT NOT NULL DEFAULT '',
  change_process TEXT NOT NULL DEFAULT '',
  agreed_on TEXT,
  agreed_by TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_interfaces_project ON interfaces(project_id);

CREATE TABLE interface_questions (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  interface_id INTEGER REFERENCES interfaces(id),
  question TEXT NOT NULL,
  addressee TEXT NOT NULL DEFAULT '',
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'offen' CHECK (status IN ('offen', 'beantwortet')),
  answer TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_ifq_interface ON interface_questions(interface_id);
