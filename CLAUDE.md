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
npm run backup       # konsistente DB-Sicherung nach BACKUP_DIR
npm run seed:demo    # Demo-Datenbank data/demo.db (-- --force überschreibt); Start: DB_PATH=data/demo.db npm start
```
Konfiguration per Umgebungsvariablen: `PORT` (3000), `DB_PATH` (`./data/app.db`), `BACKUP_DIR` (`./data/backups`), `LOG_DIR` (`./data/logs`), `DEMO_DB_PATH` (`./data/demo.db`).

## Konventionen
- UI vollständig deutsch, Datum Anzeige `TT.MM.JJJJ`, Speicherung ISO `JJJJ-MM-TT`. Code/Bezeichner/Commits englisch, Kommentare knapp deutsch.
- Schichten: `routes/` (HTTP, Validierung) → `services/` (Fachlogik, kein HTTP) → `db/` (SQL). **Keine Geschäftslogik in Templates.**
- Alle Daten hängen an `project_id`. Alle Queries parametrisiert.
- Soft-Delete über `archived_at`; endgültiges Löschen nur mit Bestätigung.
- Änderungen an Objekten laufen über `services/history.js` (Änderungsverlauf).
- IDs (`R-001`, `AP-2.1` …) vergibt ausschließlich `services/ids.js`, nie wiederverwendet.
- Ampel-/Überfälligkeitslogik zentral in `services/status.js` (rein, deterministisch, mit Tests; „heute“ wird injiziert).
- CSP ohne Inline-Skripte/-Styles: JS nur in `public/js/`, Styles nur in `public/css/`. Kein `style=""`, kein `onclick`.
- CSRF: Token-Cookie + Header `X-CSRF-Token` (htmx) bzw. Feld `_csrf` (Formulare).
- Status nie nur per Farbe, immer Symbol + Text (Makro `badge`).
- Migrationen: `migrations/NNN_name.sql`, nur vorwärts, nie nachträglich ändern.
- Keine Passwörter speichern (nur Fundorte).
- Register-Module (Aufgaben, RAID, Entscheidungen, …) bauen auf `services/register.js` + `routes/crud.js` (`mountRegister`) auf. Bei htmx-Statuswechsel wird `_table.njk` neu gerendert (`tableId` = Ziel-ID). Neue Objekttypen mit Detailseite in `services/references.js` (REGISTRY) eintragen, damit „Verknüpft mit / Erwähnt in“ sie kennt, und `partials/_refs.njk` + `_history.njk` einbinden.
- Lieferungs-IDs hängen am Lieferanten (`L-01.1`), Mängel heißen `MG-001`, Schnittstellenfragen `Q-001`.
- M4-IDs: Besprechung `BP-001`, Tagebuch `TB-001`, Abnahme `AB-001`, Lessons `LL-001`, Glossar `G-001`, Regeltermin `RT-01`, Bericht `BR-01`.
- Protokoll → Aufgaben/Entscheidungen/RAID nur über `services/meetings.js` (`createFromProtocol`, eine Transaktion, nutzt die Create-Funktionen der Zielmodule). Das Tagebuch hat bewusst keine Änderungsfunktion (nur `addAddition`, `archive` mit Begründung). Abnahmeergebnis → Meilensteinstatus über `status.milestoneStatusFor` + `milestones.setStatus`.
- M5: Statusbericht `SB-001`. Ampelregeln (Dimensionen, Gesamt, Trend, Review-/Backup-Fälligkeit) stehen in `status.js`; `services/cockpit.js` sammelt die Signale, `services/gaps.js` die Hinweise der Module. Gespeicherte Statusberichte sind unveränderlich (kein Bearbeiten, DB-Trigger), Korrektur = neue Version. Keine Passwörter: Eingaben laufen durch `lib/secrets.js` (Warnung, keine Sperre).
- Mehrere `mountRegister`-Aufrufe brauchen je einen eigenen Router (`router.param('id')` gilt je Router).
- M6: Globale Suche über FTS5 (`search_index`, Migration 008, per **Trigger** aktuell). **Neuer Objekttyp mit Detailseite → `references.js` (REGISTRY), `nav.js` UND die Suche pflegen** (neue Migration mit Triggern; ein Test erinnert daran). Suchtreffer nie ungeprüft als HTML ausgeben (Filter `mark`, `lib/highlight.js`). Zeitleiste in `services/timeline.js` (rein, „heute“ injiziert). Fehlerseiten in `middleware/errors.js` (500 mit Fehler-ID, Stacktrace nur im Log). Demo-Daten nur über `scripts/seed-demo.js` (Services, nie rohes SQL für Fachdaten, nie `app.db`). Benutzerhandbuch `docs/benutzerhandbuch.md` wird in der App gerendert (`/hilfe/handbuch`); bei Änderungen an Bedienung mitpflegen.

## Verzeichnisse
Siehe `docs/architektur.md`. Annahmen: `docs/annahmen.md`.

## Stand / Meilensteine
M1 Gerüst ✔ · M2 Stammdaten/Planung ✔ · M3 Steuerung ✔ · M4 Verlauf/Berichte ✔ · M5 Cockpit ✔ · M6 Feinschliff ✔ (Suche, Zeitleiste, Demo-Seed, Fehlerseiten, Benutzerhandbuch, README). Aktueller Stand steht im letzten Git-Commit und in `docs/architektur.md` (Abschnitt „Fortschritt“).
Nicht bauen: Login, Markdown-Import/-Export, Docker, Cloud, Mail, Mehrbenutzer. Nicht pushen.
