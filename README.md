<div align="center">

<img src="build/icon.png" alt="" width="96" height="96">

# Projektleitungs-Cockpit

**Ein lokales Werkzeug für Projektleiterinnen und Projektleiter, die noch nicht jeden Kniff kennen.**<br>
Aufgaben, Risiken, Meilensteine, Entscheidungen, Lieferanten und Statusberichte an einem Ort,<br>
mit Ampeln, die erklären, warum sie rot sind, und Hilfetexten, die sagen, was als Nächstes zu tun ist.

![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2022.13-5FA04E?logo=nodedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite%20%2B%20FTS5-003B57?logo=sqlite&logoColor=white)
![htmx](https://img.shields.io/badge/htmx-2-3366CC)
![Electron](https://img.shields.io/badge/Desktop-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-47848F?logo=electron&logoColor=white)
![Offline](https://img.shields.io/badge/Cloud-keine-success)
[![Lizenz: 0BSD](https://img.shields.io/badge/Lizenz-0BSD-blue)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/cockpit-dunkel.png">
  <img src="docs/screenshots/cockpit.png" alt="Startseite mit Projektampel: Gesamtstatus und die Dimensionen Termine, Budget, Umfang, Ressourcen und Zulieferer, jeweils mit Begründung" width="900">
</picture>

</div>

## Worum es geht

Die Anwendung begleitet die Leitung eines **Client-Server-Implementierungsprojekts** vom Projektauftrag bis zur Abnahme. Sie ist aus einer Sammlung von Markdown-Vorlagen ([`projekt-handbuch/`](projekt-handbuch/)) entstanden und macht daraus etwas, das mitdenkt: Listen, die überfällige Punkte markieren, Verknüpfungen zwischen allen Objekten und eine Wochenreview, die durch die Pflege des Projekts führt.

Alles läuft **auf dem eigenen Rechner**: ohne Anmeldung, ohne Cloud, ohne E-Mail-Versand. Jedes Projekt ist eine einzelne SQLite-Datei.

## Funktionen

| | |
|---|---|
| 🚦 **Projektampel** | Fünf Dimensionen (Termine, Budget, Umfang, Ressourcen, Zulieferer) mit nachvollziehbaren Regeln, Trend und begründetem manuellen Überschreiben |
| 📋 **Planung** | Projektauftrag, Stakeholder, Arbeitspakete (PSP), RACI-Matrix, Meilensteine mit Verschiebungshistorie |
| 🛡️ **Steuerung** | Aufgaben, RAID-Log mit Risikobewertung, Entscheidungen, Änderungsanträge, Lieferanten mit Lieferungen und Mängeln, Schnittstellen und offene Fragen |
| 📝 **Verlauf** | Besprechungsprotokolle (daraus direkt Aufgaben, Entscheidungen, Risiken), Projekttagebuch, Abnahmen, Lessons Learned, Kommunikationsplan, Glossar |
| 📊 **Berichte** | Versionierte Statusberichte, Wochenreview mit Checkliste, Heads-up-Notizen auf der Startseite, Einarbeitung und Übergabe für Vertretungen |
| 🔍 **Überblick** | Globale Volltextsuche, Zeitleiste über alle Ereignisse, „Lücken & Hinweise“ zu fehlenden Angaben |
| 🔗 **Nachvollziehbarkeit** | Prüfprotokoll jeder Änderung mit Bearbeiter, Verlauf auf jeder Detailseite, Verknüpfungen in beide Richtungen |
| 🖨️ **Ausdrucke** | Druckansichten mit Kopfzeile auf jeder Seite, in der Desktop-Version mit PDF-Vorschau |
| 💾 **Ihre Daten** | Eine Datei je Projekt, Export/Import als `*.plprojekt`, Sicherung per Befehl, helles und dunkles Design |

## Einblicke

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/raid.png" alt="RAID-Log mit Risiken, Risikowert und Eskalationshinweis"><br><sub><b>RAID-Log</b>: Risiken mit Wert aus Wahrscheinlichkeit × Auswirkung, Hinweis auf Eskalation</sub></td>
    <td width="50%"><img src="docs/screenshots/raid-detail.png" alt="Detailseite eines Risikos mit Stand, Maßnahme und Verknüpfungen"><br><sub><b>Detailseite</b>: Stand, Maßnahme, Verknüpfungen und Erwähnungen in anderen Objekten</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/zeitleiste.png" alt="Zeitleiste mit Meilensteinen nach Monaten"><br><sub><b>Zeitleiste</b>: Meilensteine nach Monaten, Verschiebungen, Abnahmen und Entscheidungen</sub></td>
    <td><img src="docs/screenshots/review.png" alt="Wochenreview mit Checkliste und aktuellen Zahlen"><br><sub><b>Wochenreview</b>: geführte Checkliste mit den aktuellen Zahlen je Punkt</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/aufgaben.png" alt="Aufgabenliste mit Fälligkeiten und Status"><br><sub><b>Aufgaben</b>: Fälligkeiten, Überfälliges auf einen Blick, Status direkt in der Liste ändern</sub></td>
    <td><img src="docs/screenshots/suche.png" alt="Suchergebnisse mit hervorgehobenen Treffern"><br><sub><b>Suche</b>: Volltext über alle Bereiche, auch nach IDs wie <code>R-001</code> oder <code>AP-4.2</code></sub></td>
  </tr>
</table>

Status steht nie nur in Farbe, sondern immer als Symbol und Text. Die Oberfläche ist vollständig deutsch.

## Schnellstart

**Als Desktop-Anwendung:** Installer bzw. portable Version für Windows, macOS und Linux selbst bauen, siehe [docs/desktop.md](docs/desktop.md). Die fertigen Pakete brauchen kein Node.js.

**Aus dem Quellcode** (Node.js ≥ 22.13, getestet mit Node 24; keine nativen Zusatzbibliotheken):

```
npm install
npm run seed:demo    # optional: Demo-Projekt mit realistischen Beispieldaten
npm start            # http://127.0.0.1:3000
```

Beim ersten Start legen Sie ein Projekt an oder importieren eine vorhandene Projektdatei. Das Demo-Projekt erscheint als ganz normales Projekt im Projektumschalter oben links; Ihre eigenen Projekte bleiben unberührt (`npm run seed:demo -- --force` ersetzt nur ein vorhandenes Demo-Projekt). Beenden mit <kbd>Strg</kbd>+<kbd>C</kbd>.

Die Bedienung erklärt das **[Benutzerhandbuch](docs/benutzerhandbuch.md)** (auch in der Anwendung unter „Hilfe“).

## Weiterentwicklung

Das Projekt wurde mit [Claude Code](https://claude.com/claude-code) gebaut und ist darauf ausgelegt, dass Menschen wie KI-Assistenten schnell den Einstieg finden. Lesereihenfolge:

1. **[CLAUDE.md](CLAUDE.md)**: Techstack, Befehle, verbindliche Konventionen (Schichten, IDs, Prüfprotokoll, CSP, Migrationen) und was bewusst **nicht** gebaut wird.
2. **[docs/architektur.md](docs/architektur.md)**: Module im Überblick (Felder, IDs, Beziehungen, Regeln je Objekttyp), übergreifende Mechanismen, Entscheidungen je Meilenstein, Fortschritt.
3. **[docs/benutzerhandbuch.md](docs/benutzerhandbuch.md)**: die Bedienung aus Anwendersicht; bei Änderungen an der Oberfläche mitpflegen.
4. **[docs/annahmen.md](docs/annahmen.md)**: getroffene Annahmen, wo die Vorlage offen war.
5. **[prompt-claude-code.md](prompt-claude-code.md)** und `Meilenstein M*.md`: ursprüngliche Aufgabenbeschreibung und Meilenstein-Aufträge.

Die fachliche Vorlage [`projekt-handbuch/`](projekt-handbuch/) ist die Spezifikation und wird nie verändert.

### Befehle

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
| `npm run screenshots` | Bilder dieser README nach `docs/screenshots/` neu erzeugen (Demo-Projekt in einem temporären Ordner, `./data` bleibt unberührt) |

### Technik

Node.js, Express 5, Nunjucks (serverseitiges Rendern), htmx 2 (lokal eingebunden), SQLite über das eingebaute `node:sqlite` (FTS5 für die Suche), `zod` zur Validierung, `helmet`. Tests mit `node:test` und `supertest`, Qualitätssicherung mit ESLint und Prettier. Desktop-Hülle mit Electron und electron-builder. **Kein Frontend-Build, keine Single-Page-App, keine CDNs.**

### Verzeichnisstruktur

```
projekt-handbuch/   fachliche Spezifikation (read-only)
src/
  server.js         Einstieg für npm start (ruft start.js)
  start.js          Server starten und sauber beenden (auch für die Desktop-Hülle)
  app.js            Express-App: Middleware, Routen, Fehlerseiten
  nav.js            Navigation (Gruppen, Einträge, „+ Neu“-Menü)
  routes/           HTTP-Handler je Modul (Validierung, Rendern)
  services/         Fachlogik (Ampeln in status.js, Suche, Zeitleiste, Verlauf, IDs …)
  db/               Hülle um node:sqlite, Manager (Registry + je Projekt eine Datenbank), Prüfprotokoll
  middleware/       Kontext (Projekt, Flash, CSRF, Bearbeiter), Fehlerseiten
  views/            Nunjucks-Templates, Makros, Partials
  lib/              Hilfsfunktionen (Validierung, Formatierung, Markdown, Secrets)
migrations/         app/ (Registry) und project/ (Projektdaten): NNN_*.sql, nur vorwärts
public/             css/, js/, vendor/htmx.min.js, icons.svg
scripts/            backup.js, seed-demo.js, screenshots.js, desktop.js (Electron starten), make-icon.js
desktop/            Electron-Hülle (Fenster, Menü, Zugangstoken, Druckvorschau)
build/              icon.svg/icon.png für die Installer
test/               Tests
docs/               benutzerhandbuch.md, architektur.md, annahmen.md, desktop.md, screenshots/
data/               Projektdatenbanken, Sicherungen, Protokolle (nicht im Git)
dist/               gebaute Installer (nicht im Git)
```

## Betrieb

### Konfiguration

Per Umgebungsvariablen (alle optional):

| Variable | Standard | Bedeutung |
|---|---|---|
| `PORT` | `3000` | Port der Anwendung |
| `DATA_DIR` | `./data` | Datenordner (alle Projekte, Sicherungen, Protokoll) |
| `BACKUP_DIR` | `<DATA_DIR>/backups` | Zielordner für Sicherungen |
| `LOG_DIR` | `<DATA_DIR>/logs` | Ordner für das Protokoll `app.log` |

Die Anwendung bindet immer nur an `127.0.0.1`; das ist bewusst nicht einstellbar. Die Desktop-Version speichert ihre Daten im Benutzerordner statt in `./data` (Details in [docs/desktop.md](docs/desktop.md)).

### Datenablage

Jedes Projekt hat eine **eigene Datenbank**. Alles liegt im Ordner `data/` (nicht im Git):

```
data/app.db                             Projektliste (Registry, Cache) und Einstellungen (Bearbeitername)
data/projects/<Projekt-ID>/project.db   alle Daten eines Projekts (SQLite)
data/backups/<Projekt-ID>/              Sicherungen project-JJJJMMTT-HHMMSS.db
data/logs/app.log                       Protokoll (Fehler mit Fehler-ID)
```

Die Projekt-ID ist eine zufällige, 16-stellige Kennung (Kleinbuchstaben und Ziffern); der Projektname steht nicht im Pfad. Die `app.db` lässt sich löschen, ohne Projektdaten zu verlieren: Beim Start wird die Projektliste aus den Projektordnern neu aufgebaut. Verloren gehen nur der Bearbeitername (unter „Einstellungen“ neu eintragen) und die Kennung der Installation.

### Ein Projekt exportieren und importieren

Unter „Projekte“ exportiert **Exportieren** ein einzelnes Projekt als Datei `*.plprojekt` (eine konsistente Kopie seiner Datenbank). Auf einem anderen Rechner liest **Importieren** sie wieder ein: erst prüfen, dann bestätigen. Gibt es dort ein Projekt mit derselben Projekt-ID, warnt die Anwendung und Sie wählen: abbrechen, überschreiben (der vorhandene Stand wird vorher gesichert) oder als Kopie mit neuer ID importieren. Änderungen werden nicht zusammengeführt. Details im Benutzerhandbuch.

### Daten auf einen anderen Rechner übertragen

Der Ordner `data/` ist nicht an den Rechner gebunden (keine absoluten Pfade):

1. Anwendung beenden (<kbd>Strg</kbd>+<kbd>C</kbd>); dabei werden die Datenbanken sauber abgeschlossen. Alternativ `npm run backup` verwenden und die Sicherungsdateien kopieren.
2. Auf dem anderen Rechner das Repository klonen und `npm install` ausführen (Node.js ≥ 22.13).
3. Den Ordner `data/` in das Repository kopieren (oder `DATA_DIR` darauf zeigen lassen) und `npm start` ausführen.

Der Programmstand auf dem anderen Rechner muss mindestens so neu sein wie der, mit dem die Daten zuletzt gespeichert wurden. Ein Projekt aus einer neueren Programmversion wird nicht geöffnet, sondern in der Projektliste als „Nicht lesbar“ gemeldet (dann `git pull`). Ältere Projekte werden beim ersten Öffnen automatisch auf den neuen Stand gebracht.

### Backup und Wiederherstellung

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

### Sicherheitsmodell

Die Anwendung ist für **eine Person auf einem Rechner** gedacht.

- Nur lokal erreichbar (`127.0.0.1`); Anfragen mit fremdem Host-Header werden abgewiesen (Schutz gegen DNS-Rebinding).
- **Content-Security-Policy** ohne Inline-Skripte und Inline-Styles (`script-src 'self'`, `style-src 'self'`); Skripte und Styles liegen in `public/`. htmx ist lokal eingebunden, es gibt keine CDNs.
- **CSRF-Schutz** für alle schreibenden Anfragen (Token-Cookie plus Header `X-CSRF-Token` bei htmx bzw. Formularfeld `_csrf`; Cookies `SameSite=Strict`).
- Alle SQL-Abfragen sind parametrisiert; Ausgaben werden von Nunjucks escaped; Suchtreffer werden erst escaped, dann markiert.
- Fehlerseiten zeigen keinen Stacktrace; Details stehen mit Fehler-ID im Protokoll.
- **Keine Passwörter speichern:** Die Anwendung kennt nur Fundorte von Zugängen und warnt bei passwortähnlichen Eingaben.
- Desktop-Version: freier Port und ein Zufallstoken je Start (Cookie); andere Programme auf dem Rechner erhalten `403`.
- Keine Anmeldung, kein Mehrbenutzerbetrieb. Wer Zugriff auf den Rechner hat, hat Zugriff auf die Daten.

## Lizenz

[0BSD](LICENSE) (Zero-Clause BSD): Sie dürfen den Code ohne Bedingungen nutzen, ändern und weitergeben, auch kommerziell und ohne Namensnennung. Die Software wird ohne Gewährleistung bereitgestellt.
