# CLAUDE.md – Projektleitungs-Cockpit

## Ziel
Lokale Einzelnutzer-Webanwendung für einen Projektleiter (Client-Server-Implementierungsprojekt, wenig PL-Erfahrung). Sie ersetzt die Markdown-Sammlung in `projekt-handbuch/` (**fachliche Spezifikation, nie verändern**). Die vollständige Aufgabenbeschreibung steht in `prompt-claude-code.md`.

## Techstack
Node.js (LTS, getestet mit 24) · Express 5 · Nunjucks (SSR) · htmx 2 (lokal in `public/vendor/`) · SQLite über das eingebaute `node:sqlite` (FTS5, Hülle in `src/db/index.js`) · `zod` · `helmet` · Tests mit `node:test` + `supertest` · ESLint + Prettier. Kein SPA, kein Frontend-Build, keine CDNs.

## Befehle
```
npm install
npm start            # http://127.0.0.1:3000
npm test             # node:test
npm run lint         # eslint + prettier --check
npm run format
npm run backup       # konsistente Sicherung aller Projekte nach BACKUP_DIR/<uid>/ (-- <uid> = nur eines)
npm run seed:demo    # Demo-Projekt als normales Projekt im Datenordner (-- --force ersetzt das vorhandene Demo-Projekt)
npm run desktop      # Electron-Fenster aus dem Quellcode (Daten im Benutzerordner, nicht ./data)
npm run dist         # Installer für das aktuelle System nach dist/ (dist:win|dist:mac|dist:linux), Anleitung docs/desktop.md
```
Konfiguration per Umgebungsvariablen: `PORT` (3000), `DATA_DIR` (`./data`), `BACKUP_DIR` (`<DATA_DIR>/backups`), `LOG_DIR` (`<DATA_DIR>/logs`).

## Konventionen
- UI vollständig deutsch, **Anrede „Sie“** (auch Hilfetexte, Meldungen, Benutzerhandbuch; `test/anrede.test.js` prüft auf Du-Pronomen), Datum Anzeige `TT.MM.JJJJ`, Speicherung ISO `JJJJ-MM-TT`. Code/Bezeichner/Commits englisch, Kommentare knapp deutsch.
- Schichten: `routes/` (HTTP, Validierung) → `services/` (Fachlogik, kein HTTP) → `db/` (SQL). **Keine Geschäftslogik in Templates.**
- Alle Daten hängen an `project_id`. Alle Queries parametrisiert. **Jedes Projekt hat eine eigene Datenbank** (`data/projects/<uid>/project.db`); `project_id` ist dort immer 1 (siehe M7).
- Soft-Delete über `archived_at`; endgültiges Löschen nur mit Bestätigung.
- Änderungen an Projektdaten protokollieren Trigger automatisch (`audit_log`, M8). Angezeigt wird der Verlauf über `services/auditview.js` + `partials/_history.njk` (aufklappbar, lädt per htmx `/verlauf/:type/:id`); die Route übergibt `historyRef: { type, id }`. Services schreiben **keinen** Verlauf selbst; `change_log` ist nur noch Altbestand (nur gelesen, Anzeige mit „Unbekannt“). Information, die in keiner Spalte steht, als Ereignis: `logAuditEvent` (`db/audit.js`, Schlüssel `Ereignis` = Titel im Verlauf). Tests prüfen den Verlauf mit `auditOf`/`auditValues`/`auditRows` aus `test/helpers.js`.
- IDs (`R-001`, `AP-2.1` …) vergibt ausschließlich `services/ids.js`, nie wiederverwendet.
- Ampel-/Überfälligkeitslogik zentral in `services/status.js` (rein, deterministisch, mit Tests; „heute“ wird injiziert).
- CSP ohne Inline-Skripte/-Styles: JS nur in `public/js/`, Styles nur in `public/css/`. Kein `style=""`, kein `onclick`.
- CSRF: Token-Cookie + Header `X-CSRF-Token` (htmx) bzw. Feld `_csrf` (Formulare).
- Status nie nur per Farbe, immer Symbol + Text (Makro `badge`).
- Migrationen: zwei Linien, `migrations/project/NNN_name.sql` (Projektdaten, je Projekt-DB) und `migrations/app/NNN_name.sql` (Registry); nur vorwärts, nie nachträglich ändern.
- Keine Passwörter speichern (nur Fundorte).
- Register-Module (Aufgaben, RAID, Entscheidungen, …) bauen auf `services/register.js` + `routes/crud.js` (`mountRegister`) auf. Bei htmx-Statuswechsel wird `_table.njk` neu gerendert (`tableId` = Ziel-ID). Neue Objekttypen mit Detailseite in `services/references.js` (REGISTRY) eintragen, damit „Verknüpft mit / Erwähnt in“ sie kennt, und `partials/_refs.njk` + `_history.njk` einbinden.
- Lieferungs-IDs hängen am Lieferanten (`L-01.1`), Mängel heißen `MG-001`, Schnittstellenfragen `Q-001`.
- M4-IDs: Besprechung `BP-001`, Tagebuch `TB-001`, Abnahme `AB-001`, Lessons `LL-001`, Glossar `G-001`, Regeltermin `RT-01`, Bericht `BR-01`.
- Protokoll → Aufgaben/Entscheidungen/RAID nur über `services/meetings.js` (`createFromProtocol`, eine Transaktion, nutzt die Create-Funktionen der Zielmodule). Das Tagebuch hat bewusst keine Änderungsfunktion (nur `addAddition`, `archive` mit Begründung). Abnahmeergebnis → Meilensteinstatus über `status.milestoneStatusFor` + `milestones.setStatus`.
- M5: Statusbericht `SB-001`. Ampelregeln (Dimensionen, Gesamt, Trend, Review-/Backup-Fälligkeit) stehen in `status.js`; `services/cockpit.js` sammelt die Signale, `services/gaps.js` die Hinweise der Module. Gespeicherte Statusberichte sind unveränderlich (kein Bearbeiten, DB-Trigger), Korrektur = neue Version. Keine Passwörter: Eingaben laufen durch `lib/secrets.js` (Warnung, keine Sperre).
- Mehrere `mountRegister`-Aufrufe brauchen je einen eigenen Router (`router.param('id')` gilt je Router).
- M7: **Eine Datenbank je Projekt.** `src/db/manager.js` hält die Registry `data/app.db` (Tabelle `project_registry`, nur ein **wiederherstellbarer Cache**) und je Projekt `data/projects/<uid>/project.db` (die Projekt-DB ist die Wahrheit; `meta` enthält `uid`, beim Demo-Projekt `demo=1`). UID = 16 Hexzeichen, serverseitig erzeugt, **nie aus Eingaben in einen Pfad** (`manager.isUid`). Routen nutzen `req.db` (Projekt-DB) und `req.projects` (Manager), nie eine globale DB. Nach Änderung von Name/Auftraggeber/PL/Zeitraum/Archivstatus `req.projects.refresh(uid)`. Migration beim ersten Öffnen; Schema neuer als Code → `SCHEMA_NEWER`, Projekt wird nicht geöffnet. Beim Beenden `manager.close()` (Checkpoint, damit `data/` kopierbar ist; keine absoluten Pfade in Daten). Tests: `createTestManager`/`appForDb`/`createClient` in `test/helpers.js` (Speichermodus `dataDir: ':memory:'`).
- M6: Globale Suche über FTS5 (`search_index`, Migration 008, per **Trigger** aktuell). **Neuer Objekttyp mit Detailseite → `references.js` (REGISTRY), `nav.js` UND die Suche pflegen** (neue Migration mit Triggern; ein Test erinnert daran). Suchtreffer nie ungeprüft als HTML ausgeben (Filter `mark`, `lib/highlight.js`). Zeitleiste in `services/timeline.js` (rein, „heute“ injiziert). Fehlerseiten in `middleware/errors.js` (500 mit Fehler-ID, Stacktrace nur im Log). Demo-Daten nur über `scripts/seed-demo.js` (Services, nie rohes SQL für Fachdaten, nie `app.db`). Benutzerhandbuch `docs/benutzerhandbuch.md` wird in der App gerendert (`/hilfe/handbuch`); bei Änderungen an Bedienung mitpflegen.
- M8: **Bearbeiter je Installation** in `app.db` (`app_settings`: `user_name`, `instance_id`; App-Migration 002, kein Cache, wird nicht gesichert). `services/appsettings.js`, Middleware `userContext` → `req.user` / `res.locals.user` = `{ name, instanceId }`, Seite `/einstellungen` (ohne Projekt erreichbar). Kennzeichnung, kein Login; leerer Name nur Hinweis. **Prüfprotokoll** `audit_log` (Migration 010) per Trigger aus `src/db/audit.js`: jede Änderung, nur geänderte Spalten, Bearbeiter, Instanz, Aktions-ID je Anfrage, Herkunft, Objekt (`entity_type`/`entity_id` wie REGISTRY, Teile beim Elternobjekt), ms-Zeitstempel UTC; unveränderlich. Kontext über SQL-Funktionen `audit_*()` aus `db.audit` (`manager.setAuditContext`, `withAudit`). **Neue Tabelle → `ENTITIES` + Trigger, neue Spalte → Trigger neu anlegen** (`node scripts/gen-audit-triggers.js <tabelle>` in die neue Migration; `test/audit.test.js` prüft). Rohes SQL außerhalb von `openDb` braucht die Funktionen. **Verlauf je Seite** aus dem Prüfprotokoll (`auditview.js`): gruppiert je Aktion, Feldnamen in `FIELDS`/`BY_TABLE`, Tabellennamen in `TABLE_LABELS` (**neue Spalte/Tabelle → Namen ergänzen**, `test/auditview.test.js` prüft), Verweise aufgelöst, mitausgelöste Änderungen an anderen Objekten werden genannt (ab 10 Objekten zusammengefasst). **Ausdrucke** (`layout-print.njk`): Kopfzeile als `<thead>` (wiederholt sich je Seite) mit „Gedruckt am … von <Bearbeiter>“ (`res.locals.printedAt`); Verfasser/„Angelegt von“ über `auditview.createdBy`.
- M9 Desktop: `desktop/main.js` (Electron) startet den Server **im selben Prozess** über `src/start.js` (`start(config)` → `{ port, url, manager, close }`, Port 0 = frei; `server.js` nutzt dieselbe Funktion). Daten in `<userData>/data` (`DATA_DIR` überschreibt; portable Windows-Version = ZIP: `Projektleitung-Daten` neben der Exe, erkannt am fehlenden `Uninstall Projektleitung.exe`). Zugang nur mit Zufallstoken-Cookie `pl_access` (`accessGuard`, aktiv nur bei `config.accessToken`). Eine Instanz, Beenden = `close()` mit Checkpoint. Fenster sandboxed ohne Node/Preload; fremde URLs → Systembrowser. Electron nie direkt mit gesetztem `ELECTRON_RUN_AS_NODE` starten (VS-Code-Terminal), immer `npm run desktop`. Neue Laufzeitdateien außerhalb von `src/`, `public/`, `migrations/` → `build.files` in `package.json` ergänzen. Nach Änderungen an der Hülle `npm run desktop` + `npm run dist` von Hand prüfen.
- Export/Import einzelner Projekte (`*.plprojekt` = Projekt-DB per `VACUUM INTO`, kein ZIP): `services/transfer.js` + `routes/transfer.js`, Einsetzen nur über `manager.install` (atomar, Rollback). Importdatei ist fremde Eingabe: Schema muss exakt `migrate(…, {upTo})` entsprechen. Konflikt gleiche UID → abbrechen / überschreiben (vorher Sicherung) / Kopie (neue UID). Kein Merge. Import = Ereignis im Prüfprotokoll (`logAuditEvent`), aber kein Eintrag in `change_log` (verfälschte „zuletzt geändert“).

## Orientierung
Bei Fragen zum Stand oder zu Funktionen der Anwendung **zuerst** `docs/architektur.md` lesen (Abschnitte „Module im Überblick“ und „Übergreifende Mechanismen“: Felder, IDs, Beziehungen, Regeln und Grenzen je Objekttyp), für die Bedienung `docs/benutzerhandbuch.md`; erst für Details in den Code schauen. Ändern sich Felder, Beziehungen oder Regeln eines Moduls, die Übersicht im selben Commit mitpflegen. Verzeichnisse und Entscheidungen je Meilenstein: ebenfalls `docs/architektur.md`. Annahmen: `docs/annahmen.md`.

## Stand / Meilensteine
M1 Gerüst ✔ · M2 Stammdaten/Planung ✔ · M3 Steuerung ✔ · M4 Verlauf/Berichte ✔ · M5 Cockpit ✔ · M7 Datenbank je Projekt ✔ · M6 Feinschliff ✔ (Suche, Zeitleiste, Demo-Seed, Fehlerseiten, Benutzerhandbuch, README) · M8 Nachvollziehbarkeit ✔ (Bearbeitername, Prüfprotokoll, Verlauf je Seite, Ausdrucke) · M9 Desktop-Anwendung ✔ (Electron, Installer Win/macOS/Linux). Aktueller Stand steht im letzten Git-Commit und in `docs/architektur.md` (Abschnitt „Fortschritt“).
Nicht bauen: Login, Markdown-Import/-Export, Docker, Cloud, Mail, Mehrbenutzer, Auto-Update. Nicht pushen.
