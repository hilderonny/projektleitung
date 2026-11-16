# Architektur

## Fortschritt
| M | Status |
|---|---|
| M1 Gerüst | fertig |
| M2 Stammdaten/Planung | fertig |
| M3 Steuerung | fertig |
| M4–M6 | offen |

## Verzeichnisstruktur
```
projekt-handbuch/        Fachliche Spezifikation (read-only)
src/
  server.js              Einstieg: Config, DB, Migrationen, listen auf 127.0.0.1
  app.js                 createApp({db, config}) – Middleware, Routen, Fehlerseiten
  config.js              Umgebungsvariablen
  logger.js              Konsole + Datei mit Zeitstempel
  db/                    index.js (open, PRAGMAs), migrate.js
  services/              Fachlogik (ids, history, links, references, register, status, …)
  routes/                HTTP-Handler je Modul (crud.js: gemeinsame Register-Routen)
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
Route (parsen, zod-validieren, Service aufrufen, rendern/redirect) → Service (Regeln, Transaktionen, Verlauf, IDs) → SQL (`node:sqlite` über die Hülle in `db/index.js`, synchron, Prepared Statements). Templates erhalten fertig berechnete Werte (z. B. `ampel`, `ueberfaellig`).

## Datenmodell (Übersicht, wächst mit Meilensteinen)
Gemeinsam: jede Tabelle hat `id` (PK), `project_id` (FK), `created_at`, `updated_at`, `archived_at` (NULL = aktiv). Fachliche ID (`R-001`) steht in `code` (UNIQUE je Projekt).

| Gruppe | Tabellen | M |
|---|---|---|
| Kern | `projects`, `project_criteria`, `project_constraints`, `project_versions`, `id_counters`, `change_log`, `schema_migrations`, `settings` | 1 |
| Planung | `stakeholders`, `stakeholder_contacts`, `expectations`, `work_packages`, `wp_checklist` (Lieferobjekte + Abnahmekriterien, Spalte `kind`), `wp_dependencies`, `raci_columns`, `raci_cells`, `milestones`, `milestone_history` | 2 |
| Steuerung | `tasks`, `raid_items` (type = risk/assumption/issue/dependency), `decisions` (Migration 004) · `change_requests`, `suppliers`, `supplier_checklist`, `deliveries`, `defects`, `interfaces`, `interface_questions` (Migration 005) | 3 |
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
| `node:sqlite` (synchron) statt better-sqlite3 | Keine native Zusatzbibliothek (kein Build, keine Prebuilds), FTS5 enthalten. `src/db/index.js` ergänzt `transaction()` (verschachtelt über Savepoints), `pragma()`, Array-Parameter und ignoriert unbenutzte Named-Parameter; Zeilen sind einfache Objekte |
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

## Routen (M3)
`/aufgaben` (Sichten per `?sicht=heute|14tage|blockiert|verantwortlich`) · `/raid?typ=risk|assumption|issue|dependency` (`POST /raid/:id/geprueft`, `/raid/:id/umwandeln`) · `/entscheidungen?ansicht=offen|getroffen|ersetzt|alle` · `/aenderungen` (mit Summen) · `/lieferanten` (+ `/lieferanten/checkliste/:iid/umschalten`) · `/lieferungen` (`POST …/:id/nachgefragt`) · `/maengel` · `/schnittstellen` (`POST …/:id/spezifikation`) · `/fragen` · `POST /verknuepfungen`, `/verknuepfungen/:id/entfernen`. Jedes Register-Modul hat zusätzlich `/neu`, `/:id`, `/:id/bearbeiten`, `/:id/status`, `/:id/archivieren`, `/:id/wiederherstellen`. Filter, Sortierung (`sort`, `dir`) und Sicht stehen in der URL.

## M3-Entscheidungen
| Entscheidung | Begründung |
|---|---|
| `services/register.js` (Lesen, Anlegen, Teiländerung mit Verlauf, Archiv) und `routes/crud.js` (Liste, Neu, Detail, Bearbeiten, Status, Archiv) tragen alle Register-Module; Module liefern nur Schema, Anreicherung (Ampel, Hinweise) und Views | Sieben neue Module ohne Copy-and-paste, einheitliches Verhalten (Verlauf, Soft-Delete, htmx-Neurendern) |
| Verknüpfungen zentral in `services/references.js` mit Registry (Typ → Tabelle, URL, Freitextspalten); Eingabe per fachlicher ID (`R-007`, `AP-2.1`, `L-01.1`) | Ein Eingabeweg für alle Typen, neue Typen brauchen nur einen Registry-Eintrag. „Verknüpft mit“ = ausgehende Links, „Erwähnt in“ = eingehende Links + Textverweise auf die ID (Wortgrenze) |
| Eine Tabelle `raid_items` mit `type`, Status je Typ im Service geprüft | Gleiche Felder und Listenlogik, Umwandlung Risiko → Issue ist ein Insert plus Link; `CHECK` erlaubt die Vereinigungsmenge der Status |
| Risikowert, Einstufung, Prüfwarnung, Abhängigkeits-, Lieferungs- und Schnittstellenampel, Nachfrage-Fenster, Toleranzprüfung in `services/status.js` (rein, `today` injiziert) | Eine Stelle, deterministisch testbar |
| Eingefrorene Schnittstellenspezifikation: Änderung nur mit genehmigter CR-ID (harte Prüfung, ergänzt Verknüpfung und Verlauf) | Handbuch: „eingefroren (Änderung nur per CR)“ |
| Lieferant (bei Lieferungen) und Lieferung (bei Mängeln) sind nach dem Anlegen fest zugeordnet | Die Lieferungsnummer `L-01.x` hängt am Lieferanten, IDs bleiben stabil |
| Lieferanten-Ampel = schlechteste Ampel seiner Lieferungen (`deliveryStats`) | Vorbereitung für die Dimension „Zulieferer“ im Dashboard (M5) |
| „… dazu anlegen“ (`?von=typ:id`) legt Aufgaben und Entscheidungen mit Rückverweis an | Vorbereitung für Protokoll → Aufgaben/Entscheidungen (M4) |

## Routen (M2)
`/stakeholder` (Register, Filter/Sortierung in der URL) · `/stakeholder/matrix` · `/stakeholder/erwartungen` · `/stakeholder/neu|:id|:id/bearbeiten|archivieren|wiederherstellen|kontakt|erwartungen` · `/arbeitspakete` (Baum, htmx-Statuswechsel) · `/arbeitspakete/neu|:id|:id/bearbeiten|status|checkliste|abhaengigkeiten|archivieren|wiederherstellen` · `/raci` (Zelle `POST /raci/zelle/:wp/:col`, Spalten) · `/meilensteine` · `/meilensteine/historie` · `/meilensteine/neu|:id|:id/bearbeiten|status|arbeitspakete`.

## M2-Entscheidungen
| Entscheidung | Begründung |
|---|---|
| Verantwortlicher (A) und Ausführende (R) eines Arbeitspakets kommen ausschließlich aus der RACI-Matrix | Eine Quelle der Wahrheit, keine Synchronisation |
| Arbeitspaket-Codes hierarchisch (`AP-2.1`), Zähler je Elternpaket in `id_counters`; Code bleibt beim Umhängen stabil | IDs nie wiederverwendet, Verweise bleiben gültig |
| Aufwand und Fortschritt von Elternpaketen werden aus den Blättern summiert (`wptree.rollup`), Fortschritt nach Plan-Aufwand gewichtet | Keine doppelte Pflege |
| Meilenstein ↔ Arbeitspaket über die allgemeine Tabelle `links` | Vorbereitung für „Verknüpft mit / Erwähnt in“ |
| Checklisten als eine Tabelle `wp_checklist` mit `kind` statt zwei Tabellen | Gleiche Felder, ein Code-Pfad |
| Inline-Statuswechsel rendert per htmx die ganze Liste neu (Filter aus `HX-Current-URL`), Detailseiten laden per `HX-Refresh` neu | Abgeleitete Werte (Ampel, Summen) bleiben konsistent |
| Prüf-/Ampellogik in `services/status.js` (rein, `today` injiziert), RACI-Prüfung in `services/raci.js` | Testbar, zentral |

## Routen (M1)
`GET /` Startseite/Dashboard-Rahmen · `GET/POST /projekt` (Stammdaten anzeigen/bearbeiten) · `POST /projekt/kriterien…`, `/projekt/rahmen…` · `GET/POST /projekte`, `/projekte/neu`, `POST /projekte/:id/wechseln|archivieren|wiederherstellen` · `GET /hilfe` · `GET /health`. Weitere Routen werden je Meilenstein ergänzt.

## Teststrategie
`node:test` + `supertest` gegen `createApp` mit In-Memory-DB (Migrationen laufen real). Schwerpunkte: reine Fachlogik (Ampeln, Fristen, Risikowert, RACI-Prüfung, IDs, Terminhistorie), Migrationen (vorwärts, idempotent, Constraints), Routen (Anlegen/Bearbeiten/Archivieren inkl. CSRF), Berichtsgenerator. `npm test` und `npm run lint` müssen grün sein, bevor ein Meilenstein committet wird.
