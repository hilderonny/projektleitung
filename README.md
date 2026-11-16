# Projektleitungs-Cockpit

Lokale Webanwendung für einen Projektleiter (Client-Server-Implementierungsprojekt). Sie ersetzt die Markdown-Sammlung in `projekt-handbuch/` durch eine Anwendung mit Listen, Ampeln, Verknüpfungen, Wochenreview, Statusberichten, Suche und Zeitleiste. Alles läuft auf dem eigenen Rechner, ohne Anmeldung, Cloud oder E-Mail-Versand.

- **Benutzerhandbuch:** [docs/benutzerhandbuch.md](docs/benutzerhandbuch.md) (in der Anwendung unter „Hilfe“)
- **Architektur und Entscheidungen:** [docs/architektur.md](docs/architektur.md)
- **Annahmen:** [docs/annahmen.md](docs/annahmen.md)
- **Fachliche Vorlage:** `projekt-handbuch/` (wird nie verändert)

## Voraussetzungen

- **Node.js ≥ 22.13** (getestet mit Node 24). Die Datenbank ist das in Node eingebaute `node:sqlite`; es wird keine native Zusatzbibliothek gebaut.
- Windows, macOS oder Linux. Unter Windows funktionieren Git Bash und PowerShell.
- Ein aktueller Browser (Edge, Chrome, Firefox).

## Installation und Start

```
npm install
npm start
```

Danach im Browser `http://127.0.0.1:3000` öffnen. Beim ersten Start legst du dein Projekt an. Beenden mit <kbd>Strg</kbd>+<kbd>C</kbd>.

Zum Ausprobieren mit Beispieldaten:

```
npm run seed:demo
```

Start mit der Demo-Datenbank in Git Bash / Linux / macOS:

```
DB_PATH=data/demo.db npm start
```

Start mit der Demo-Datenbank in der PowerShell:

```
$env:DB_PATH="data/demo.db"; npm start
```

(Die Umgebungsvariable gilt nur für das aktuelle PowerShell-Fenster. Ohne `DB_PATH` arbeitet die Anwendung wieder mit deiner echten Datenbank.)

## Befehle

| Befehl | Wirkung |
|---|---|
| `npm start` | Anwendung starten (`http://127.0.0.1:3000`) |
| `npm run dev` | Start mit automatischem Neustart bei Codeänderungen |
| `npm test` | Tests (`node:test` und `supertest`, In-Memory-Datenbank) |
| `npm run lint` | ESLint und `prettier --check` |
| `npm run format` | Code mit Prettier formatieren |
| `npm run backup` | konsistente Datensicherung nach `BACKUP_DIR` |
| `npm run seed:demo` | Demo-Datenbank `data/demo.db` erzeugen (`-- --force` überschreibt eine vorhandene) |

## Konfiguration

Per Umgebungsvariablen (alle optional):

| Variable | Standard | Bedeutung |
|---|---|---|
| `PORT` | `3000` | Port der Anwendung |
| `DB_PATH` | `./data/app.db` | Datenbankdatei |
| `BACKUP_DIR` | `./data/backups` | Zielordner für Sicherungen |
| `LOG_DIR` | `./data/logs` | Ordner für das Protokoll `app.log` |
| `DEMO_DB_PATH` | `./data/demo.db` | Zieldatei von `npm run seed:demo` |

Die Anwendung bindet immer nur an `127.0.0.1`; das ist bewusst nicht einstellbar.

## Datenablage

Alles liegt im Ordner `data/` (nicht im Git):

```
data/app.db         Deine Projektdaten (SQLite)
data/demo.db        Demo-Datenbank (nur nach npm run seed:demo)
data/backups/       Sicherungen app-JJJJMMTT-HHMMSS.db
data/logs/app.log   Protokoll (Fehler mit Fehler-ID)
```

`npm run seed:demo` fasst `app.db` nie an. Existiert `demo.db` schon, bricht das Skript ab; mit `npm run seed:demo -- --force` wird sie neu aufgebaut (Termine liegen dabei immer relativ zu „heute“).

## Backup und Wiederherstellung

Sichern (auch bei laufender Anwendung möglich):

```
npm run backup
```

Wiederherstellen (eine Datei zurückkopieren):

1. Anwendung beenden.
2. Vorhandene `data/app.db` umbenennen und die Dateien `app.db-wal` und `app.db-shm` im selben Ordner löschen.
3. Die gewünschte Sicherung aus `data/backups/` als `data/app.db` kopieren.
4. Anwendung starten.

Die Startseite und die Wochenreview erinnern, wenn die letzte Sicherung älter als 7 Tage ist.

## Sicherheitsmodell

Die Anwendung ist für **eine Person auf einem Rechner** gedacht.

- Nur lokal erreichbar (`127.0.0.1`); Anfragen mit fremdem Host-Header werden abgewiesen (Schutz gegen DNS-Rebinding).
- **Content-Security-Policy** ohne Inline-Skripte und Inline-Styles (`script-src 'self'`, `style-src 'self'`); Skripte und Styles liegen in `public/`. htmx ist lokal eingebunden, es gibt keine CDNs.
- **CSRF-Schutz** für alle schreibenden Anfragen (Token-Cookie plus Header `X-CSRF-Token` bei htmx bzw. Formularfeld `_csrf`; Cookies `SameSite=Strict`).
- Alle SQL-Abfragen sind parametrisiert; Ausgaben werden von Nunjucks escaped; Suchtreffer werden erst escaped, dann markiert.
- Fehlerseiten zeigen keinen Stacktrace; Details stehen mit Fehler-ID im Protokoll.
- **Keine Passwörter speichern:** Die Anwendung kennt nur Fundorte von Zugängen und warnt bei passwortähnlichen Eingaben.
- Keine Anmeldung, kein Mehrbenutzerbetrieb. Wer Zugriff auf den Rechner hat, hat Zugriff auf die Daten.

## Verzeichnisstruktur

```
projekt-handbuch/   fachliche Spezifikation (read-only)
src/
  server.js         Einstieg: Konfiguration, Datenbank, Migrationen, Start
  app.js            Express-App: Middleware, Routen, Fehlerseiten
  routes/           HTTP-Handler je Modul (Validierung, Rendern)
  services/         Fachlogik (Ampeln in status.js, Suche, Zeitleiste, Verlauf, IDs …)
  db/               Hülle um node:sqlite, Migrationen
  middleware/       Kontext (Projekt, Flash, CSRF), Fehlerseiten
  views/            Nunjucks-Templates, Makros, Partials
  lib/              Hilfsfunktionen (Validierung, Formatierung, Markdown, Secrets)
migrations/         NNN_*.sql, nur vorwärts
public/             css/, js/, vendor/htmx.min.js, icons.svg
scripts/            backup.js, seed-demo.js
test/               Tests
docs/               benutzerhandbuch.md, architektur.md, annahmen.md
data/               Datenbank, Sicherungen, Protokolle (nicht im Git)
```

Weiteres zu Schichten, Datenmodell und Routen steht in [docs/architektur.md](docs/architektur.md).

## Technik

Node.js, Express 5, Nunjucks (serverseitiges Rendern), htmx 2, SQLite (`node:sqlite`, FTS5 für die Suche), `zod` zur Validierung, `helmet`. Tests mit `node:test` und `supertest`, Qualitätssicherung mit ESLint und Prettier. Kein Frontend-Build, keine Single-Page-App.
