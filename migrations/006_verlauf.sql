-- M4: Verlauf und Berichte (Besprechungen, Tagebuch, Abnahmen, Lessons Learned,
-- Kommunikationsplan, Glossar). Alle Tabellen hängen an project_id.

-- Regeltermine des Kommunikationsplans (RT-01 ...)
CREATE TABLE comm_events (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  rhythm TEXT NOT NULL DEFAULT '',
  duration_min INTEGER CHECK (duration_min IS NULL OR duration_min > 0),
  participants TEXT NOT NULL DEFAULT '',
  purpose TEXT NOT NULL DEFAULT '',
  leader TEXT NOT NULL DEFAULT '',
  recorder TEXT NOT NULL DEFAULT '',
  storage TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_comm_events_project ON comm_events(project_id);

-- Besprechungsprotokolle (BP-001 ...). Teilnehmer: Stakeholder (meeting_attendees) und Freitext.
CREATE TABLE meetings (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  event_id INTEGER REFERENCES comm_events(id),
  meeting_date TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '',
  end_time TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  leader TEXT NOT NULL DEFAULT '',
  recorder TEXT NOT NULL DEFAULT '',
  participants_text TEXT NOT NULL DEFAULT '',
  excused_text TEXT NOT NULL DEFAULT '',
  distribution TEXT NOT NULL DEFAULT '',
  next_date TEXT,
  agenda TEXT NOT NULL DEFAULT '',
  results TEXT NOT NULL DEFAULT '',
  open_points TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Entwurf'
    CHECK (status IN ('Entwurf', 'versendet', 'genehmigt')),
  sent_on TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_meetings_project ON meetings(project_id, meeting_date);

CREATE TABLE meeting_attendees (
  meeting_id INTEGER NOT NULL REFERENCES meetings(id),
  stakeholder_id INTEGER NOT NULL REFERENCES stakeholders(id),
  excused INTEGER NOT NULL DEFAULT 0 CHECK (excused IN (0, 1)),
  PRIMARY KEY (meeting_id, stakeholder_id)
);

-- Projekttagebuch (TB-001 ...). Einträge werden nie umgeschrieben, nur ergänzt (diary_additions).
CREATE TABLE diary_entries (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'tag' CHECK (kind IN ('tag', 'woche')),
  entry_date TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  ampel TEXT CHECK (ampel IS NULL OR ampel IN ('gruen', 'gelb', 'rot')),
  achieved TEXT NOT NULL DEFAULT '',
  missed TEXT NOT NULL DEFAULT '',
  new_risks TEXT NOT NULL DEFAULT '',
  decisions_note TEXT NOT NULL DEFAULT '',
  next_week TEXT NOT NULL DEFAULT '',
  mood TEXT NOT NULL DEFAULT '',
  archive_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_diary_project ON diary_entries(project_id, entry_date);

CREATE TABLE diary_additions (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  entry_id INTEGER NOT NULL REFERENCES diary_entries(id),
  kind TEXT NOT NULL DEFAULT 'Ergänzung' CHECK (kind IN ('Ergänzung', 'Korrektur')),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_diary_additions_entry ON diary_additions(entry_id);

-- Abnahmen je Meilenstein (AB-001 ...). Das Ergebnis setzt den Meilensteinstatus (Service).
CREATE TABLE acceptances (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  milestone_id INTEGER NOT NULL REFERENCES milestones(id),
  acceptance_date TEXT,
  contractor TEXT NOT NULL DEFAULT '',
  acceptor TEXT NOT NULL DEFAULT '',
  participants TEXT NOT NULL DEFAULT '',
  basis TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT 'offen'
    CHECK (result IN ('offen', 'abgenommen', 'mit Mängeln', 'nicht abgenommen')),
  reservation_until TEXT,
  reject_reason TEXT NOT NULL DEFAULT '',
  new_date TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_acceptances_project ON acceptances(project_id);
CREATE INDEX idx_acceptances_milestone ON acceptances(milestone_id);

-- Kriterien (kind = criterion) und festgestellte Mängel (kind = defect) einer Abnahme
CREATE TABLE acceptance_items (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  acceptance_id INTEGER NOT NULL REFERENCES acceptances(id),
  kind TEXT NOT NULL CHECK (kind IN ('criterion', 'defect')),
  position INTEGER NOT NULL DEFAULT 0,
  text TEXT NOT NULL,
  result TEXT NOT NULL DEFAULT 'offen'
    CHECK (result IN ('offen', 'erfüllt', 'teilweise', 'nicht erfüllt')),
  evidence TEXT NOT NULL DEFAULT '',
  remark TEXT NOT NULL DEFAULT '',
  severity TEXT CHECK (severity IS NULL OR severity IN ('kritisch', 'wesentlich', 'geringfügig')),
  due_date TEXT,
  responsible_id INTEGER REFERENCES stakeholders(id),
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_acceptance_items ON acceptance_items(acceptance_id, kind, position);

-- Lessons Learned (LL-001 ...) und Meilenstein-Retros (kind = retro)
CREATE TABLE lessons (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'lesson' CHECK (kind IN ('lesson', 'retro')),
  lesson_date TEXT NOT NULL,
  milestone_id INTEGER REFERENCES milestones(id),
  category TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  what_happened TEXT NOT NULL DEFAULT '',
  went_well TEXT NOT NULL DEFAULT '',
  went_bad TEXT NOT NULL DEFAULT '',
  cause TEXT NOT NULL DEFAULT '',
  learned TEXT NOT NULL DEFAULT '',
  recommendation TEXT NOT NULL DEFAULT '',
  next_steps TEXT NOT NULL DEFAULT '',
  areas TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_lessons_project ON lessons(project_id);

-- Berichtswesen (BR-01 ...); interval_days überschreibt den Abstand aus dem Rhythmus
CREATE TABLE comm_reports (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  recipients TEXT NOT NULL DEFAULT '',
  rhythm TEXT NOT NULL DEFAULT '',
  interval_days INTEGER CHECK (interval_days IS NULL OR interval_days > 0),
  format TEXT NOT NULL DEFAULT '',
  sender_id INTEGER REFERENCES stakeholders(id),
  template TEXT NOT NULL DEFAULT '',
  last_sent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_comm_reports_project ON comm_reports(project_id);

-- Kommunikation je Stakeholder (eine Zeile je Stakeholder)
CREATE TABLE comm_stakeholder (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  stakeholder_id INTEGER NOT NULL REFERENCES stakeholders(id),
  info_need TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT '',
  rhythm TEXT NOT NULL DEFAULT '',
  responsible_id INTEGER REFERENCES stakeholders(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (project_id, stakeholder_id)
);

-- Glossar (G-001 ...)
CREATE TABLE glossary (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  code TEXT NOT NULL,
  term TEXT NOT NULL,
  definition TEXT NOT NULL DEFAULT '',
  remark TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_glossary_project ON glossary(project_id);
