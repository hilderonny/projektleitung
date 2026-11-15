-- M3 (Etappe 1): Aufgaben, RAID-Log, Entscheidungslog.

CREATE TABLE tasks (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT '',
  responsible_id INTEGER REFERENCES stakeholders(id),
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'offen'
    CHECK (status IN ('offen', 'in Arbeit', 'blockiert', 'in Abnahme', 'erledigt', 'abgebrochen')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_tasks_project ON tasks(project_id);
CREATE INDEX idx_tasks_due ON tasks(due_date);

-- RAID: eine Tabelle für Risiko (R), Annahme (A), Issue (I), Abhängigkeit (D).
-- Welche Spalten je Typ gelten und welche Status erlaubt sind, prüft der Service.
CREATE TABLE raid_items (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  type TEXT NOT NULL CHECK (type IN ('risk', 'assumption', 'issue', 'dependency')),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  probability INTEGER CHECK (probability IS NULL OR probability BETWEEN 1 AND 4),
  impact INTEGER CHECK (impact IS NULL OR impact BETWEEN 1 AND 4),
  measure TEXT NOT NULL DEFAULT '',
  responsible_id INTEGER REFERENCES stakeholders(id),
  due_date TEXT,
  promised_date TEXT,
  status TEXT NOT NULL
    CHECK (status IN ('offen', 'beobachtet', 'eingetreten', 'geschlossen',
                      'ungeprüft', 'bestätigt', 'widerlegt',
                      'in Arbeit',
                      'angefragt', 'zugesagt', 'erfüllt', 'abgebrochen')),
  last_reviewed TEXT,
  basis TEXT NOT NULL DEFAULT '',
  consequence TEXT NOT NULL DEFAULT '',
  priority TEXT CHECK (priority IS NULL OR priority IN ('hoch', 'mittel', 'niedrig')),
  escalate INTEGER NOT NULL DEFAULT 0 CHECK (escalate IN (0, 1)),
  origin_id INTEGER REFERENCES raid_items(id),
  direction TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  ampel_override TEXT CHECK (ampel_override IS NULL OR ampel_override IN ('gruen', 'gelb', 'rot')),
  override_reason TEXT NOT NULL DEFAULT '',
  closed_on TEXT,
  result TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_raid_project ON raid_items(project_id, type);
CREATE INDEX idx_raid_origin ON raid_items(origin_id);

CREATE TABLE decisions (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  context TEXT NOT NULL DEFAULT '',
  options TEXT NOT NULL DEFAULT '',
  recommendation TEXT NOT NULL DEFAULT '',
  decider_id INTEGER REFERENCES stakeholders(id),
  due_date TEXT,
  consequence_if_late TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'vorgeschlagen'
    CHECK (status IN ('vorgeschlagen', 'beschlossen', 'verworfen', 'überholt')),
  decided_on TEXT,
  decision TEXT NOT NULL DEFAULT '',
  rationale TEXT NOT NULL DEFAULT '',
  rejected TEXT NOT NULL DEFAULT '',
  participants TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  impact TEXT NOT NULL DEFAULT '',
  superseded_by_id INTEGER REFERENCES decisions(id),
  supersede_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_decisions_project ON decisions(project_id);
