# Projektleitungs-Cockpit

Lokale Webanwendung für einen Projektleiter (Client-Server-Implementierungsprojekt). Sie ersetzt die Markdown-Sammlung in `projekt-handbuch/` durch eine Anwendung mit Listen, Ampeln, Verknüpfungen, Wochenreview, Statusberichten, Suche und Zeitleiste. Alles läuft auf dem eigenen Rechner, ohne Anmeldung, Cloud oder E-Mail-Versand.

- **Desktop-Anwendung (Windows, macOS, Linux) bauen:** [docs/desktop.md](docs/desktop.md)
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

Danach im Browser `http://127.0.0.1:3000` öffnen. Beim ersten Start legen Sie Ihr Projekt an. Beenden mit <kbd>Strg</kbd>+<kbd>C</kbd>.

### Als Desktop-Anwendung

`npm run desktop` startet die Anwendung in einem eigenen Fenster (Electron), `npm run dist` baut daraus einen Installer für das aktuelle System. Die Desktop-Version speichert ihre Daten im Benutzerordner statt in `./data`. Anleitung: [docs/desktop.md](docs/desktop.md).

### Start per Doppelklick (Windows, ohne Installer)

Alternativ startet `start.vbs` die Anwendung wie eine Desktop-App, ohne Konsolenfenster (nach `npm install`):

1. `start.vbs` doppelklicken. Es ruft `AppStarten.ps1` unsichtbar auf.
2. Das Skript startet den Server (`node src\server.js`) im Hintergrund und öffnet nach 2 Sekunden Microsoft Edge im App-Modus (ohne Adressleiste) auf `http://127.0.0.1:3000`. Dafür nutzt Edge ein eigenes, temporäres Profil unter `%TEMP%\EdgeNodeAppProfile`.
3. Schließen Sie das Edge-Fenster, beendet das Skript den Server automatisch.

Hinweise: Node.js und Edge müssen installiert sein. Der Port ist fest `3000`; bei abweichendem `PORT` muss `AppStarten.ps1` angepasst werden. Der Server wird beim Schließen hart beendet.

Zum Ausprobieren mit Beispieldaten:

```
npm run seed:demo
```

Das legt ein **Demo-Projekt** als ganz normales Projekt neben Ihren eigenen an. Es erscheint nach einem Neustart (bzw. sofort nach einem Neuladen) im Projektumschalter oben links. Ein vorhandenes Demo-Projekt wird nur mit `npm run seed:demo -- --force` ersetzt; Ihre anderen Projekte bleiben unberührt.

## Befehle

| Befehl | Wirkung |
|---|---|
| `npm start` | Anwendung starten (`http://127.0.0.1:3000`) |
| `npm run dev` | Start mit automatischem Neustart bei Codeänderungen |
| `npm test` | Tests (`node:test` und `supertest`, Datenbanken im Arbeitsspeicher) |
| `npm run lint` | ESLint und `prettier --check` |
| `npm run format` | Code mit Prettier formatieren |
| `npm run backup` | konsistente Sicherung **aller** Projekte nach `BACKUP_DIR/<Projekt-ID>/` (`-- <Projekt-ID>` sichert nur eines) |
| `npm run seed:demo` | Demo-Projekt anlegen (`-- --force` ersetzt ein vorhandenes Demo-Projekt) |
| `npm run desktop` | Desktop-Version (Electron) aus dem Quellcode starten |
| `npm run dist` | Installer für das aktuelle System nach `dist/` bauen (`dist:win`, `dist:mac`, `dist:linux`), siehe [docs/desktop.md](docs/desktop.md) |
| `npm run desktop:icon` | `build/icon.png` aus `build/icon.svg` erzeugen |

## Konfiguration

Per Umgebungsvariablen (alle optional):

| Variable | Standard | Bedeutung |
|---|---|---|
| `PORT` | `3000` | Port der Anwendung |
| `DATA_DIR` | `./data` | Datenordner (alle Projekte, Sicherungen, Protokoll) |
| `BACKUP_DIR` | `<DATA_DIR>/backups` | Zielordner für Sicherungen |
| `LOG_DIR` | `<DATA_DIR>/logs` | Ordner für das Protokoll `app.log` |

Die Anwendung bindet immer nur an `127.0.0.1`; das ist bewusst nicht einstellbar.

## Datenablage

Jedes Projekt hat eine **eigene Datenbank**. Alles liegt im Ordner `data/` (nicht im Git):

```
data/app.db                          Projektliste (Registry, Cache) und Einstellungen (Bearbeitername)
data/projects/<Projekt-ID>/project.db   alle Daten eines Projekts (SQLite)
data/backups/<Projekt-ID>/           Sicherungen project-JJJJMMTT-HHMMSS.db
data/logs/app.log                    Protokoll (Fehler mit Fehler-ID)
```

Die Projekt-ID ist eine zufällige, 16-stellige Kennung (Kleinbuchstaben und Ziffern); der Projektname steht nicht im Pfad. Die `app.db` lässt sich löschen, ohne Projektdaten zu verlieren: Beim Start wird die Projektliste aus den Projektordnern neu aufgebaut. Verloren gehen nur der Bearbeitername (unter „Einstellungen“ neu eintragen) und die Kennung der Installation.

## Ein Projekt exportieren und importieren

Unter „Projekte“ exportiert **Exportieren** ein einzelnes Projekt als Datei `*.plprojekt` (eine konsistente Kopie seiner Datenbank). Auf einem anderen Rechner liest **Importieren** sie wieder ein: erst prüfen, dann bestätigen. Gibt es dort ein Projekt mit derselben Projekt-ID, warnt die Anwendung und Sie wählen: abbrechen, überschreiben (der vorhandene Stand wird vorher gesichert) oder als Kopie mit neuer ID importieren. Änderungen werden nicht zusammengeführt. Details im Benutzerhandbuch.

## Daten auf einen anderen Rechner übertragen

Der Ordner `data/` ist nicht an den Rechner gebunden (keine absoluten Pfade):

1. Anwendung beenden (<kbd>Strg</kbd>+<kbd>C</kbd>); dabei werden die Datenbanken sauber abgeschlossen. Alternativ `npm run backup` verwenden und die Sicherungsdateien kopieren.
2. Auf dem anderen Rechner das Repository klonen und `npm install` ausführen (Node.js ≥ 22.13).
3. Den Ordner `data/` in das Repository kopieren (oder `DATA_DIR` darauf zeigen lassen) und `npm start` ausführen.

Der Programmstand auf dem anderen Rechner muss mindestens so neu sein wie der, mit dem die Daten zuletzt gespeichert wurden. Ein Projekt aus einer neueren Programmversion wird nicht geöffnet, sondern in der Projektliste als „Nicht lesbar“ gemeldet (dann `git pull`). Ältere Projekte werden beim ersten Öffnen automatisch auf den neuen Stand gebracht.

## Backup und Wiederherstellung

Sichern (auch bei laufender Anwendung möglich):

```
npm run backup
```

Wiederherstellen (eine Datei zurückkopieren), hier für ein Projekt mit der Projekt-ID `<id>`:

1. Anwendung beenden.
2. Vorhandene `data/projects/<id>/project.db` umbenennen und die Dateien `project.db-wal` und `project.db-shm` im selben Ordner löschen.
3. Die gewünschte Sicherung aus `data/backups/<id>/` als `data/projects/<id>/project.db` kopieren.
4. Anwendung starten.

Die Startseite und die Wochenreview erinnern, wenn die letzte Sicherung **des aktiven Projekts** älter als 7 Tage ist.

## Sicherheitsmodell

Die Anwendung ist für **eine Person auf einem Rechner** gedacht.

- Nur lokal erreichbar (`127.0.0.1`); Anfragen mit fremdem Host-Header werden abgewiesen (Schutz gegen DNS-Rebinding).
- **Content-Security-Policy** ohne Inline-Skripte und Inline-Styles (`script-src 'self'`, `style-src 'self'`); Skripte und Styles liegen in `public/`. htmx ist lokal eingebunden, es gibt keine CDNs.
- **CSRF-Schutz** für alle schreibenden Anfragen (Token-Cookie plus Header `X-CSRF-Token` bei htmx bzw. Formularfeld `_csrf`; Cookies `SameSite=Strict`).
- Alle SQL-Abfragen sind parametrisiert; Ausgaben werden von Nunjucks escaped; Suchtreffer werden erst escaped, dann markiert.
- Fehlerseiten zeigen keinen Stacktrace; Details stehen mit Fehler-ID im Protokoll.
- **Keine Passwörter speichern:** Die Anwendung kennt nur Fundorte von Zugängen und warnt bei passwortähnlichen Eingaben.
- Desktop-Version: freier Port und ein Zufallstoken je Start (Cookie); andere Programme auf dem Rechner erhalten `403`.
- Keine Anmeldung, kein Mehrbenutzerbetrieb. Wer Zugriff auf den Rechner hat, hat Zugriff auf die Daten.

## Verzeichnisstruktur

```
projekt-handbuch/   fachliche Spezifikation (read-only)
src/
  server.js         Einstieg für npm start (ruft start.js)
  start.js          Server starten und sauber beenden (auch für die Desktop-Hülle)
  app.js            Express-App: Middleware, Routen, Fehlerseiten
  routes/           HTTP-Handler je Modul (Validierung, Rendern)
  services/         Fachlogik (Ampeln in status.js, Suche, Zeitleiste, Verlauf, IDs …)
  db/               Hülle um node:sqlite, Manager (Registry + je Projekt eine Datenbank), Migrationen
  middleware/       Kontext (Projekt, Flash, CSRF), Fehlerseiten
  views/            Nunjucks-Templates, Makros, Partials
  lib/              Hilfsfunktionen (Validierung, Formatierung, Markdown, Secrets)
migrations/         app/ (Registry) und project/ (Projektdaten): NNN_*.sql, nur vorwärts
public/             css/, js/, vendor/htmx.min.js, icons.svg
scripts/            backup.js, seed-demo.js, desktop.js (Electron starten), make-icon.js
desktop/            main.js: Electron-Hülle (Fenster, Menü, Zugangstoken, Beenden)
build/              icon.svg/icon.png für die Installer
dist/               gebaute Installer (nicht im Git)
test/               Tests
docs/               benutzerhandbuch.md, architektur.md, annahmen.md, desktop.md
data/               Projektdatenbanken, Sicherungen, Protokolle (nicht im Git)
```

Weiteres zu Schichten, Datenmodell und Routen steht in [docs/architektur.md](docs/architektur.md).

## Technik

Node.js, Express 5, Nunjucks (serverseitiges Rendern), htmx 2, SQLite (`node:sqlite`, FTS5 für die Suche), `zod` zur Validierung, `helmet`. Tests mit `node:test` und `supertest`, Qualitätssicherung mit ESLint und Prettier. Kein Frontend-Build, keine Single-Page-App.
