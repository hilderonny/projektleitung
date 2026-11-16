-- Registry der Projekte (wiederherstellbarer Cache). Maßgeblich ist je Projekt die project.db.
CREATE TABLE project_registry (
  uid TEXT PRIMARY KEY CHECK (length(uid) = 16),
  name TEXT NOT NULL,
  client TEXT NOT NULL DEFAULT '',
  manager TEXT NOT NULL DEFAULT '',
  start_date TEXT,
  end_date TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  opened_at TEXT
);
