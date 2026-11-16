-- M5: Cockpit (Ampel-Überschreibungen, Statusberichte, Wochenreview, Übergabe, Fundorte, Heads-up).
-- Alle Tabellen hängen an project_id. Keine Passwörter: access_notes speichert nur Fundorte.

-- Manuelle Überschreibung einer Dimensionsampel (Pflichtbegründung). Je Dimension höchstens eine
-- aktive Überschreibung (ended_at IS NULL); aufgehobene bleiben als Verlauf erhalten.
CREATE TABLE status_overrides (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  dimension TEXT NOT NULL
    CHECK (dimension IN ('gesamt', 'termine', 'budget', 'umfang', 'ressourcen', 'zulieferer')),
  ampel TEXT NOT NULL CHECK (ampel IN ('gruen', 'gelb', 'rot')),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  computed_ampel TEXT CHECK (computed_ampel IS NULL OR computed_ampel IN ('gruen', 'gelb', 'rot')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at TEXT,
  end_note TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX uq_status_override_active
  ON status_overrides(project_id, dimension) WHERE ended_at IS NULL;
CREATE INDEX idx_status_overrides_project ON status_overrides(project_id, dimension);

-- Gespeicherte Statusberichte (SB-001 ...). Der Datenstand (snapshot) wird beim Speichern
-- eingefroren; eine Korrektur ist ein neuer Bericht mit previous_id und höherer Version.
CREATE TABLE status_reports (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  report_date TEXT NOT NULL,
  period_from TEXT,
  period_to TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  previous_id INTEGER REFERENCES status_reports(id),
  author TEXT NOT NULL DEFAULT '',
  recipients TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  achieved TEXT NOT NULL DEFAULT '',
  planned TEXT NOT NULL DEFAULT '',
  other TEXT NOT NULL DEFAULT '',
  comments TEXT NOT NULL DEFAULT '{}',
  snapshot TEXT NOT NULL,
  comm_report_id INTEGER REFERENCES comm_reports(id),
  sent_on TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_status_reports_project ON status_reports(project_id, report_date);

-- Nur Archivieren/Wiederherstellen ist erlaubt; alles andere bleibt eingefroren.
CREATE TRIGGER trg_status_reports_frozen BEFORE UPDATE ON status_reports
WHEN NEW.project_id IS NOT OLD.project_id OR NEW.code IS NOT OLD.code
  OR NEW.title IS NOT OLD.title OR NEW.report_date IS NOT OLD.report_date
  OR NEW.period_from IS NOT OLD.period_from OR NEW.period_to IS NOT OLD.period_to
  OR NEW.version IS NOT OLD.version OR NEW.previous_id IS NOT OLD.previous_id
  OR NEW.author IS NOT OLD.author OR NEW.recipients IS NOT OLD.recipients
  OR NEW.summary IS NOT OLD.summary OR NEW.achieved IS NOT OLD.achieved
  OR NEW.planned IS NOT OLD.planned OR NEW.other IS NOT OLD.other
  OR NEW.comments IS NOT OLD.comments OR NEW.snapshot IS NOT OLD.snapshot
  OR NEW.comm_report_id IS NOT OLD.comm_report_id OR NEW.sent_on IS NOT OLD.sent_on
BEGIN
  SELECT RAISE(ABORT, 'Gespeicherte Statusberichte werden nicht verändert.');
END;

-- Wochenreview: ein Durchlauf (offen bis completed_on gesetzt ist). checked = JSON-Liste der
-- abgehakten Punkte, snapshot = Ampeln bei Abschluss (Trend-Vergleich), draft = vorbereiteter
-- Tagebucheintrag (Wochenrückblick).
CREATE TABLE review_runs (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  started_on TEXT NOT NULL,
  completed_on TEXT,
  checked TEXT NOT NULL DEFAULT '[]',
  snapshot TEXT,
  draft TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX uq_review_open ON review_runs(project_id) WHERE completed_on IS NULL;
CREATE INDEX idx_review_runs_project ON review_runs(project_id, completed_on);

-- Übergabeprotokoll bei Vertretung (VERTRETUNG.md, Abschnitt 9) samt offenen Zusagen (Abschnitt 8)
CREATE TABLE handover (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  period_from TEXT,
  period_to TEXT,
  handed_over_on TEXT,
  deputy TEXT NOT NULL DEFAULT '',
  emergency_contact TEXT NOT NULL DEFAULT '',
  status_date TEXT,
  special_notes TEXT NOT NULL DEFAULT '',
  commitments TEXT NOT NULL DEFAULT '',
  confirmation TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT
);
CREATE INDEX idx_handover_project ON handover(project_id);

-- Fundorte von Zugängen: System, wo liegt der Zugang, wer vergibt ihn. KEINE Zugangsdaten.
CREATE TABLE access_notes (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  system TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT
);
CREATE INDEX idx_access_notes_project ON access_notes(project_id);

-- Heads-up-Notizen fürs Dashboard (optional mit Ablaufdatum, erledigbar)
CREATE TABLE heads_up (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  text TEXT NOT NULL,
  valid_until TEXT,
  done_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT
);
CREATE INDEX idx_heads_up_project ON heads_up(project_id);
