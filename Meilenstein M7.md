# Umsetzungsplan M7: eine Datenbank je Projekt

> Anleitung: Neue Claude-Code-Sitzung in diesem Verzeichnis starten und diese Datei als erste Nachricht einfügen (oder „Setze `Meilenstein M7.md` um“). Der Plan ist so geschrieben, dass er ohne Rückfragen umgesetzt werden kann. Er ist aus einer Diskussion entstanden; die Entscheidungen in Abschnitt 1 sind getroffen und werden nicht neu verhandelt.

## 0. Zuerst lesen

1. `CLAUDE.md`, `docs/architektur.md`, `docs/annahmen.md` (nächste freie Nummer prüfen), `README.md`.
2. `src/db/index.js`, `src/db/migrate.js`, `src/config.js`, `src/server.js`, `src/app.js`, `src/middleware/context.js`, `src/routes/projects.js`, `src/routes/project.js`, `src/services/projects.js`, `src/services/backup.js`, `scripts/backup.js`, `scripts/seed-demo.js` (Ende: `createDemoDatabase`, `main`), `test/helpers.js`, `test/seed.test.js`, `test/foundation.test.js`, `test/projekt.routes.test.js`, `test/statusberichte.test.js` (Backup-Tests ab Zeile ~340).
3. Ausgangslage festhalten: `git status` (muss sauber sein), `npm test`, `npm run lint`; Anzahl Tests notieren.
4. `projekt-handbuch/` ist Spezifikation und wird nicht verändert.

## 1. Entscheidungen (verbindlich)

| Thema | Entscheidung |
|---|---|
| Bestandsdaten | Keine Migration alter Daten. Die alte `data/app.db` wird nicht übernommen (Neuaufbau). Kein Split-Skript. |
| Aufteilung | `data/app.db` = **Registry** (wiederherstellbarer Cache). `data/projects/<uid>/project.db` = alle Fachdaten **eines** Projekts. |
| `project_id` | Bleibt in allen Tabellen. In jeder Projekt-DB hat das Projekt `id = 1`. Die Services (`services/*`) und alle SQL-Statements bleiben unverändert. |
| Projekt-DB ist die Wahrheit | Die Registry wird beim Start aus `data/projects/` neu aufgebaut (Scan). Fehlt `app.db`, wird sie neu erzeugt, ohne Datenverlust. |
| UID | 16 Zeichen, kleingeschriebenes Hex (`crypto.randomBytes(8).toString('hex')`), serverseitig erzeugt, nie aus Benutzereingaben. Kein Projektname im Pfad. Jede UID wird vor der Pfadbildung gegen `^[0-9a-f]{16}$` geprüft. |
| Projektübergreifendes | Keine Funktionen (keine Portfolio-Sicht, keine Suche über Projekte). Die Registry enthält nur UID, Name, Auftraggeber, PL, Archivstatus, Zeitstempel. Kein Ampel-Cache. |
| Migrationen | Zwei Linien: `migrations/app/` und `migrations/project/`. Die Dateien 001–008 werden **unverändert** nach `migrations/project/` verschoben (`git mv`). Neu: `project/009_meta.sql`, `app/001_registry.sql`. Regel „nur vorwärts, nie ändern“ gilt je Linie. |
| Wann migriert wird | Beim ersten Öffnen einer Projekt-DB im Prozess (lazy). Ein defektes Projekt blockiert den Start nicht und wird in der Liste als Fehler angezeigt. |
| Schema neuer als Code | Enthält `schema_migrations` eine Version, die der Code nicht kennt, wird das Projekt nicht geöffnet (Fehlercode `SCHEMA_NEWER`, Meldung: „stammt aus einer neueren Programmversion, bitte Repository aktualisieren“). Nie migrieren oder verändern. |
| Portabilität | Der Ordner `data/` ist zwischen Rechnern kopierbar (Repository geklont, `npm install` gelaufen, Node-Version passend). Keine absoluten Pfade in Daten, Registry nur mit UIDs. Backups und Logs liegen standardmäßig unter `data/`. Beim Beenden wird je DB `wal_checkpoint(TRUNCATE)` ausgeführt. |
| Backups | Je Projekt: `data/backups/<uid>/project-JJJJMMTT-HHMMSS.db`. Die Registry wird nicht gesichert (wiederherstellbar). |
| Nicht bauen | Import, Export, Login, Docker, Cloud, Mail, Mehrbenutzer. Nicht pushen. |

## 2. Zielbild

```
data/
  app.db                         Registry (Cache), eigene Migrationslinie
  projects/<uid>/project.db      Fachdaten eines Projekts (Migrationslinie project)
  backups/<uid>/project-….db
  logs/
```

### 2.1 Registry (`migrations/app/001_registry.sql`)

```sql
CREATE TABLE project_registry (
  uid TEXT PRIMARY KEY CHECK (length(uid) = 16),
  name TEXT NOT NULL,
  client TEXT NOT NULL DEFAULT '',
  manager TEXT NOT NULL DEFAULT '',
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  opened_at TEXT
);
```

### 2.2 Projekt-Meta (`migrations/project/009_meta.sql`)

```sql
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
```

Der Manager schreibt nach dem Migrieren `INSERT OR IGNORE INTO meta VALUES ('uid', …)`. Der Ordnername ist maßgeblich; weicht `meta.uid` ab (Ordner umbenannt), gewinnt der Ordnername, es gibt eine Log-Warnung.

### 2.3 DB-Manager (`src/db/manager.js`, neu)

```
createManager({ dataDir, appMigrationsDir, projectMigrationsDir, logger }) → manager
  dataDir ':memory:' → Speichermodus (Registry und Projekte im Arbeitsspeicher, nie entfernt; für Tests)
manager.registry                Registry-Handle (Database)
manager.list({ archived })      Zeilen { uid, name, client, manager, archived_at, created_at, error? } nach Name sortiert
manager.get(uid)                Projekt-DB-Handle oder null (ungültige/unbekannte UID, Fehlerzustand). Migriert beim ersten Öffnen,
                                cached das Handle; bei SCHEMA_NEWER/Fehler wird der Fehler im Manager gemerkt (erscheint in list()).
manager.provision()             → { uid, db }: neuer Ordner, Datei angelegt, migriert, meta.uid gesetzt, noch NICHT registriert
manager.register(uid)           liest die Zeile aus projects (id 1) der Projekt-DB, schreibt/aktualisiert die Registry
manager.refresh(uid)            = register; wird nach Änderung von Name/Auftraggeber/PL/Archivstatus aufgerufen
manager.discard(uid)            schließt und löscht den Ordner (nur für fehlgeschlagenes Anlegen, nach Bestätigung auch endgültiges Löschen)
manager.scan()                  Ordner in projects/ lesen (ohne zu migrieren), Registry abgleichen: ergänzen, aktualisieren, entfernen
                                (Eintrag ohne Ordner); Ordner ohne projects-Zeile → Warnung, kein Eintrag; Schemastand prüfen (SCHEMA_NEWER)
manager.projectDir(uid)         Pfad (im Speichermodus null)
manager.close()                 je DB wal_checkpoint(TRUNCATE), schließen
```

`migrate.js` wird ergänzt: `latestVersion(dir)`, `appliedVersion(db)`, und `migrate()` wirft bei `appliedVersion > latestVersion` einen Fehler mit `code = 'SCHEMA_NEWER'`. Bestehendes Verhalten (idempotent, Transaktion je Datei) bleibt.

`openDb` bleibt (legt Elternordner an, WAL, Fremdschlüssel). In der Hülle `Database` wird nichts geändert.

## 3. Etappen

Je Etappe: Tests schreiben/anpassen, `npm test` und `npm run lint` grün, dann committen (englische Commit-Nachricht, Attribution laut System-Hinweis, nicht pushen). Reihenfolge einhalten, weil spätere Etappen auf früheren aufbauen.

### Etappe 1: Fundament (Config, Migrationslinien, Manager)

1. `git mv migrations/00*.sql migrations/project/`; neue Dateien `migrations/app/001_registry.sql`, `migrations/project/009_meta.sql`. Prüfen, dass kein Code den alten Pfad `migrations/` direkt liest (nur über `config`).
2. `src/config.js`: `dbPath`, `demoDbPath`, `migrationsDir` entfallen. Neu: `dataDir` (`DATA_DIR`, Standard `<root>/data`), `appMigrationsDir`, `projectMigrationsDir`; `backupDir` (`BACKUP_DIR`, Standard `<dataDir>/backups`), `logDir` (`LOG_DIR`, Standard `<dataDir>/logs`).
3. `src/db/migrate.js` erweitern (siehe 2.3). `src/db/manager.js` implementieren.
4. `src/services/registry.js` (neu, nur SQL auf `project_registry`: `list`, `upsert`, `remove`, `touchOpened`); der Manager nutzt ihn.
5. Tests `test/manager.test.js` (Dateimodus in Temp-Ordner und Speichermodus):
   - provision → register → list; `get` liefert dasselbe Handle zweimal; ungültige UIDs (`../x`, groß, zu kurz, leer) liefern `null`.
   - Scan baut Registry aus Ordnern neu auf, nachdem `app.db` gelöscht wurde; Eintrag ohne Ordner wird entfernt; Ordner ohne `projects`-Zeile ergibt Warnung ohne Eintrag.
   - `SCHEMA_NEWER`: künstlich Version 999 in `schema_migrations` eintragen, `get` liefert `null`, `list` enthält `error`, Datei bleibt unverändert.
   - Lazy-Migration: alte Schemastufe (nur Migrationen bis 005 angewendet) wird beim ersten `get` auf den Stand gebracht.
   - `close()` hinterlässt keine `-wal`-Datei (nach Schreibzugriff).
   - Portabilität: Projektordner und `app.db` in neuen Temp-Ordner kopieren, neuer Manager, `scan`, `get` liefert Daten.
   - `discard` entfernt den Ordner.
6. `test/foundation.test.js` und `test/helpers.js` auf `config.projectMigrationsDir` umstellen (`createTestDb` bleibt: In-Memory-**Projekt**-DB mit Projekt-Migrationen, damit die Service-Tests unverändert laufen).

### Etappe 2: Anwendung auf Manager umstellen

1. `createApp({ manager, config, logger })`: `app.locals.manager = manager`; `app.locals.db` entfällt.
2. `middleware/context.js`, `projectContext(manager)`:
   - Cookie `pid` ist die UID, nur akzeptiert bei Treffer `^[0-9a-f]{16}$`.
   - Liste aus `manager.list()` (für den Umschalter, `res.locals.projectList`).
   - Aktuelles Projekt: UID aus Cookie, wenn in der Liste, nicht archiviert und `manager.get(uid)` ein Handle liefert; sonst erstes nicht archiviertes Projekt mit Handle; sonst keines.
   - Setzt `req.projects = manager`, `req.db = <Projekt-DB>`, `req.project = { ...<projects-Zeile id 1>, uid }` (`req.project.id` bleibt 1, weil die Services es als `project_id` nutzen), `res.locals.project = req.project`.
   - Ohne Projekt: wie bisher Weiterleitung auf `/projekte/neu` (Ausnahmeliste behalten).
   - Für das Cookie wird `req.project.uid` gesetzt. `manager.registry` wird per `touchOpened` nur beim Wechsel aktualisiert (nicht bei jedem Request).
3. In `src/services/projects.js` eine Funktion `current(db)` (die eine `projects`-Zeile ordnen nach `id`) ergänzen; `listProjects` bleibt für Tests.
4. Mechanischer Austausch `req.app.locals.db` → `req.db` in allen Routen (ca. 229 Stellen in 31 Dateien; per `sed` oder Skript, danach `grep -rn "locals.db" src` muss leer sein). Ausnahmen manuell:
   - `routes/projects.js` (Liste, Anlegen, Wechseln, Archivieren, Wiederherstellen) arbeitet mit `req.projects`. Param `:id` ist die UID und wird gegen die Regex geprüft (sonst 404):
     - Liste: `req.projects.list()` bzw. `list({archived:true})`.
     - Anlegen: `const { uid, db } = manager.provision(); try { projects.createProject(db, data); manager.register(uid); } catch (e) { manager.discard(uid); throw e; }`, Cookie `pid = uid`, Weiterleitung wie bisher.
     - Wechseln: nur wenn nicht archiviert und `get` ein Handle liefert.
     - Archivieren/Wiederherstellen: `projects.setArchived(manager.get(uid), 1, flag)`, dann `manager.refresh(uid)`.
   - `routes/project.js`: nach dem Speichern der Stammdaten `req.projects.refresh(req.project.uid)`.
   - `/health` und `middleware/errors.js`: prüfen, ob sie `app.locals.db` nutzen; `/health` prüft die Registry (`SELECT 1`).
5. Templates: `views/layout.njk` (Umschalter) und `views/projekt/list.njk` verwenden `p.uid` statt `p.id` für Aktionen und den „aktuell“-Vergleich (`project.uid`). Zeilen mit `error` zeigen eine Hinweiszeile (Symbol + Text, über Makro `badge`) statt „Wechseln“.
6. `src/server.js`: `manager = createManager(...)`, `manager.scan()`, Log-Zeile mit Datenordner und Anzahl Projekte, `createApp({ manager, … })`. `shutdown()` ruft `manager.close()`. Beim Start ohne passendes Node (`node:sqlite` fehlt) bleibt es bei der bestehenden Fehlermeldung; zusätzlich Prüfung der `engines`-Version mit klarer Meldung.
7. `test/helpers.js`, `createClient()`: Manager im Speichermodus, App darauf; Rückgabe wie bisher (`app, agent, token, get, post`) plus `manager` und ein Getter `db`, der die Projekt-DB des **zuletzt angelegten** Projekts liefert (Tests, die vorher mit `c.db` Daten einfügen, laufen damit weiter). Prüfen, wie die 22 `createClient`-Tests `c.db` nutzen, und notfalls `c.dbOf(name)` ergänzen. `post('/projekte', …)` muss die Cookie-UID setzen (Agent speichert sie).
8. Tests anpassen bzw. ergänzen:
   - `projekt.routes.test.js`: Anlegen, Wechseln (UID), Archivieren/Wiederherstellen, ungültige UID → 404, Umbenennen aktualisiert die Registry (Liste zeigt neuen Namen), Fehlerzeile bei `SCHEMA_NEWER`.
   - `foundation.test.js` / `search.test.js`: Projekttrennung. Die Zwei-Projekte-in-einer-DB-Tests bleiben als Service-Test gültig; zusätzlich Route-Test: Daten aus Projekt A erscheinen nach Wechsel zu B nicht (Suche, Aufgabenliste).
   - Lazy: Anwendung startet mit einer „kaputten“ Projektdatei (Zufallsbytes) und ist trotzdem erreichbar; das Projekt erscheint mit Fehler.

### Etappe 3: Backup je Projekt

1. `services/backup.js`: Dateiname `project-JJJJMMTT-HHMMSS.db` (Regex anpassen), `createBackup`, `listBackups`, `lastBackupDate` unverändert in der Mechanik. Neue Hilfe `backupDirFor(backupDir, uid)` = `<backupDir>/<uid>`.
2. Aufrufer `routes/cockpit.js`, `routes/review.js`, `routes/home.js` übergeben `backupDirFor(config.backupDir, req.project.uid)`.
3. `scripts/backup.js`: Manager öffnen, `scan()`, **alle** Projekte (auch archivierte, mit Handle) in `backups/<uid>/` sichern, je Projekt eine Zeile mit Name und Größe; optionales Argument `-- <uid>` für ein einzelnes Projekt; Fehler je Projekt melden, Exit-Code 1 wenn eines fehlschlug. Manager am Ende schließen.
4. `test/statusberichte.test.js` (Backup-Tests) auf den neuen Dateinamen anpassen; Test: Backup von Projekt A zählt nicht für Projekt B; Skript-Funktion (als exportierte Funktion testbar machen) sichert zwei Projekte.

### Etappe 4: Demo-Seed (Demo als echtes Projekt)

Entscheidung nach Rückfrage: Die Demo ist ein **normales Projekt im regulären `data/`-Ordner** (keine eigene Demo-Datenbank, kein `DEMO_DATA_DIR`). Erkennbar an `meta('demo') = '1'`.

1. `scripts/seed-demo.js`: `seedDemo(db, { today })` bleibt unverändert. `createDemoDatabase` wird `createDemoProject(manager, { force, today })`:
   - Existiert bereits ein Demo-Projekt (`meta.demo`), ohne `--force` Fehler mit Hinweis; mit `--force` wird genau dieses Projekt (`manager.discard`) ersetzt. Andere Projekte bleiben unberührt.
   - `provision()`, `meta.demo = '1'`, `seedDemo`, `register(uid)`; bei Fehler `discard` (keine halbfertigen Daten).
   - Gibt `{ uid, today, ...counts }` zurück. Der Speichermodus des Managers funktioniert für Tests.
2. `main()`: Manager auf `config.dataDir`, `scan()`, Demo anlegen, schließen. Das Projekt erscheint im Umschalter; kein Umgebungsvariablen-Start nötig.
3. Der Manager braucht `findByMeta(key, value)` (liest `meta` der Projekt-DBs).
4. `test/seed.test.js`: Tests zu `createDemoDatabase` auf `createDemoProject` umstellen (wiederholbar mit `--force`, anderes Projekt bleibt unberührt, Fehler ohne `--force`, Aufräumen bei Fehler).

### Etappe 5: Portabilität, Doku, Aufräumen

1. Ende-zu-Ende-Test (`test/portability.test.js`): Daten in Temp-Ordner A mit zwei Projekten anlegen (Manager, echte Dateien), `close()`, Ordner nach B kopieren, `app.db` dort löschen, App (`createApp`) auf B starten, per supertest beide Projekte sehen, Wechsel, Suche und Zeitleiste liefern 200 und zeigen Daten.
2. Doku aktualisieren (alles gehört zur Fertigstellung):
   - `CLAUDE.md`: Befehle (`DATA_DIR`, Demo-Projekt), Techstack-Zeile zu `src/db/` (Manager), Konvention „zwei Migrationslinien“, „Registry = Cache, Projekt-DB = Wahrheit“, „UID nie aus Eingaben“, Stand: M7 ✔.
   - `docs/architektur.md`: Verzeichnisstruktur (`data/`, `migrations/app|project`, `db/manager.js`, `services/registry.js`), Datenmodell (zwei Datenbanken, Tabelle `project_registry`, `meta`), Fortschrittstabelle (M7), Abschnitt „M7-Entscheidungen“ (aus Abschnitt 1 dieser Datei), Routen (`/projekte/:uid/...`), Teststrategie (Manager im Speichermodus).
   - `docs/annahmen.md`: neue Annahmen (fortlaufend): Aufteilung und Registry als Cache, `project_id = 1`, lazy Migration, `SCHEMA_NEWER`, Backup je Projekt, Portabilitätsregeln (App beenden vor dem Kopieren), UID-Format.
   - `README.md`: Konfigurationstabelle (`DATA_DIR`, `BACKUP_DIR`, `LOG_DIR`; `DB_PATH`/`DEMO_DB_PATH` entfernen), Demo-Projekt (`npm run seed:demo`), neuer Abschnitt „Daten auf einen anderen Rechner übertragen“ (App beenden, Ordner `data/` kopieren, Repository klonen, `npm install`, starten; gleiche oder neuere Programmversion nötig, passende Node-Version), Backup/Wiederherstellung (Projektdatei aus `backups/<uid>/` nach `projects/<uid>/project.db` zurückkopieren, App beenden, evtl. `-wal`/`-shm` löschen).
   - `docs/benutzerhandbuch.md`: Abschnitte zu Backup, Wiederherstellung, Demo-Daten und Datenordner; Hinweis auf die Projektliste (Fehlerzeile). Die App rendert dieses Handbuch; Test `help.test.js` prüfen.
   - `Meilenstein M7.md` bleibt als Arbeitsprotokoll im Repository (wie M1–M6).
3. Aufräumen: `grep -rn "DB_PATH\|dbPath\|demoDbPath\|migrationsDir\|createDemoDatabase\|locals.db" . --include=*.js --include=*.md --include=*.njk` (ohne `node_modules`, `Meilenstein M*.md`, `prompt-claude-code.md`) darf nichts Veraltetes mehr finden. Unbenutzte Exporte entfernen. `npm run lint` und `npm test` grün.
4. Manuelle Prüfung (Skill `run` bzw. `npm start`): `DATA_DIR` auf einen Temp-Ordner, `npm run seed:demo -- --force`, `npm start`, im Browser oder per `curl`: Dashboard, Suche, Zeitleiste, Projektliste. Zusätzlich ein eigenes Projekt anlegen, App beenden (Strg+C), prüfen, dass im Projektordner keine `-wal`-Datei zurückbleibt, `npm run backup` ausführen.
5. Letzter Commit; Zusammenfassung mit Teststand (vorher/nachher) und bewusst offenen Punkten.

## 4. Risiken und Gegenmaßnahmen

| Risiko | Maßnahme |
|---|---|
| Der Massenaustausch von `req.app.locals.db` übersieht Sonderfälle (z. B. Routen vor dem Projektkontext, Fehlerseiten) | Danach `grep`, alle Route-Tests laufen lassen, `/health`, 404 und 500 ohne Projekt gezielt prüfen. |
| Namenskonflikt `project.id` (1) und Registry-`uid` in Templates | Registry-Zeilen haben kein `id`, nur `uid`; Templates mit `grep -rn "project.id\|p.id" src/views` durchgehen. |
| Registry und Projekt-DB laufen auseinander (Name geändert, Registry nicht) | `refresh` an den zwei Schreibstellen (Stammdaten speichern, Archivieren); Scan beim Start glättet den Rest; Test „Umbenennen“. |
| Halbfertig angelegtes Projekt (Absturz zwischen `provision` und `register`) | Scan ignoriert Ordner ohne `projects`-Zeile und warnt; Test vorhanden. |
| Kopieren bei laufender App ergibt unvollständige DB | `wal_checkpoint(TRUNCATE)` beim Beenden; Hinweis in README; `npm run backup` als sichere Kopie. |
| `--force` löscht einen falschen Ordner | Löschen nur bei erkennbarem Datenordner (enthält `app.db`) oder leerem Ordner, und nie den produktiven. |
| Große Testumstellung | Service-Tests bleiben unverändert (`createTestDb` liefert weiter eine Projekt-DB); nur Route- und Seed-Tests ändern sich. |

## 5. Fertig, wenn

- `npm test` und `npm run lint` grün, Testanzahl nicht kleiner als zu Beginn plus neue Tests.
- Frische Installation ohne `data/` startet, legt `data/app.db` und je Projekt `data/projects/<uid>/project.db` an.
- Löschen von `data/app.db` bei vorhandenen Projekten verliert nichts (Scan).
- Kopie des `data/`-Ordners auf einen anderen Rechner funktioniert (Test und README beschreiben es).
- Keine Referenzen auf `DB_PATH`, `app.db` als Fachdatenbank oder `createDemoDatabase` mehr in Code und Docs.
- Alles committet, nichts gepusht.
