-- Einstellungen dieser Instanz (keine Projektdaten, kein Cache): Bearbeitername und Instanz-ID.
-- Die Instanz-ID unterscheidet Bearbeiter gleichen Namens auf verschiedenen Rechnern.
CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO app_settings (key, value) VALUES ('instance_id', lower(hex(randomblob(8))));
INSERT INTO app_settings (key, value) VALUES ('user_name', '');
