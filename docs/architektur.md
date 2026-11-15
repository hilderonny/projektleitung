# Architektur

## Fortschritt
| M | Status |
|---|---|
| M1 Gerüst | fertig |
| M2–M6 | offen |

## Verzeichnisstruktur
```
projekt-handbuch/        Fachliche Spezifikation (read-only)
src/
  server.js              Einstieg: Config, DB, Migrationen, listen auf 127.0.0.1
  app.js                 createApp({db, config}) – Middleware, Routen, Fehlerseiten
  config.js              Umgebungsvariablen
  logger.js              Konsole + Datei mit Zeitstempel
  db/                    index.js (open, PRAGMAs), migrate.js
  services/              Fachlogik (ids, history, projects, status, …)
  routes/                HTTP-Handler je Modul
  middleware/            csrf, projekt-kontext, flash
  views/                 Nunjucks: layout.njk, partials/, macros/, Modulordner
  nav.js                 Navigationsgruppen
migrations/              NNN_*.sql
public/                  css/app.css, js/app.js, vendor/htmx.min.js, icons.svg
scripts/                 backup.js, seed-demo.js
test/                    node:test
docs/                    architektur, annahmen, benutzerhandbuch
data/                    SQLite, Logs, Backups (nicht im Git)
```

## Schichten
Route (parsen, zod-validieren, Service aufrufen, rendern/redirect) → Service (Regeln, Transaktionen, Verlauf, IDs) → SQL (better-sqlite3, synchron, Prepared Statements). Templates erhalten fertig berechnete Werte (z. B. `ampel`, `ueberfaellig`).

## Datenmodell (Übersicht, wächst mit Meilensteinen)
Gemeinsam: jede Tabelle hat `id` (PK), `project_id` (FK), `created_at`, `updated_at`, `archived_at` (NULL = aktiv). Fachliche ID (`R-001`) steht in `code` (UNIQUE je Projekt).

| Gruppe | Tabellen | M |
|---|---|---|
| Kern | `projects`, `project_criteria`, `project_constraints`, `project_versions`, `id_counters`, `change_log`, `schema_migrations`, `settings` | 1 |
| Planung | `stakeholders`, `stakeholder_contacts`, `expectations`, `work_packages`, `wp_deliverables`, `wp_criteria`, `wp_dependencies`, `raci_columns`, `raci_cells`, `milestones`, `milestone_history` | 2 |
| Steuerung | `tasks`, `raid_items` (type = risk/assumption/issue/dependency), `decisions`, `change_requests`, `suppliers`, `deliveries`, `defects`, `interfaces`, `interface_questions` | 3 |
| Verlauf | `meetings`, `diary_entries`, `acceptances`, `acceptance_items`, `lessons`, `glossary`, `comm_events`, `comm_reports`, `comm_stakeholder` | 4 |
| Cockpit | `status_overrides`, `status_reports`, `review_runs`, `handover`, `access_notes`, `heads_up` | 5 |
| Suche | `search_index` (FTS5, virtuell) | 6 |

`links(project_id, from_type, from_id, to_type, to_id)` bildet allgemeine Verknüpfungen ab („Verknüpft mit“); „Erwähnt in“ ergibt sich aus der Umkehrabfrage plus Textverweisen auf IDs (`R-007` im Freitext).

```mermaid
erDiagram
  projects ||--o{ work_packages : hat
  projects ||--o{ milestones : hat
  projects ||--o{ stakeholders : hat
  work_packages ||--o{ raci_cells : "RACI"
  stakeholders ||--o{ raci_cells : "RACI"
  milestones ||--o{ milestone_history : Terminhistorie
  suppliers ||--o{ deliveries : liefert
  deliveries ||--o{ defects : Mängel
  meetings ||--o{ tasks : erzeugt
  meetings ||--o{ decisions : erzeugt
  meetings ||--o{ raid_items : erzeugt
  projects ||--o{ change_log : Verlauf
```

## Designentscheidungen
| Entscheidung | Begründung |
|---|---|
| better-sqlite3 (synchron) | Einzelnutzer, einfachste Transaktionen, schnell, FTS5 enthalten |
| Express 5 + Nunjucks + htmx | Vorgabe; SSR hält Logik serverseitig, htmx genügt für Inline-Edits |
| Fachliche IDs in `code`, numerischer PK intern | Umbenennung/Verweise stabil, IDs nie wiederverwendet (Zähler in `id_counters`, auch nach Archivierung) |
| Ein `raid_items`-Typ-Tabelle statt vier | Gleiche Felder (Status, Verantwortlicher, Frist, geprüft), einfache Umwandlung Risiko → Issue und gemeinsame Listen |
| Soft-Delete (`archived_at`) | Vorgabe; verhindert ID-Wiederverwendung und verwaiste Verweise |
| Änderungsverlauf generisch (`change_log`) | Ein Service für alle Objekte, Feld alt → neu, ohne Benutzer |
| Datum als ISO-Text | Sortierbar, Vorgabe; Formatierung nur im Template-Filter `datum` |
| Eigener CSRF (Cookie + Header/Feld) | Keine Sessions nötig; SameSite=Strict, htmx sendet Header via `public/js/app.js` |
| CSP `script-src 'self'`, `style-src 'self'` | Vorgabe „keine Inline-Skripte“; htmx mit `includeIndicatorStyles:false`, `allowEval:false` |
| „Heute“ wird in Services injiziert | Deterministische Tests der Fristenlogik |
| Navigation zeigt nur gebaute Module | Kein Prototyp-Eindruck mit toten Links |

## Routen (M1)
`GET /` Startseite/Dashboard-Rahmen · `GET/POST /projekt` (Stammdaten anzeigen/bearbeiten) · `POST /projekt/kriterien…`, `/projekt/rahmen…` · `GET/POST /projekte`, `/projekte/neu`, `POST /projekte/:id/wechseln|archivieren|wiederherstellen` · `GET /hilfe` · `GET /health`. Weitere Routen werden je Meilenstein ergänzt.

## Teststrategie
`node:test` + `supertest` gegen `createApp` mit In-Memory-DB (Migrationen laufen real). Schwerpunkte: reine Fachlogik (Ampeln, Fristen, Risikowert, RACI-Prüfung, IDs, Terminhistorie), Migrationen (vorwärts, idempotent, Constraints), Routen (Anlegen/Bearbeiten/Archivieren inkl. CSRF), Berichtsgenerator. `npm test` und `npm run lint` müssen grün sein, bevor ein Meilenstein committet wird.
