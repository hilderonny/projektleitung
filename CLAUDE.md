# CLAUDE.md – Projektleitungs-Cockpit

## Ziel
Anwendung für Projektleiter (Client-Server-Implementierungsprojekt, wenig PL-Erfahrung), **mehrbenutzerfähig** auf einem internen Server hinter einem Reverse Proxy (Umstellung 2026-12-15, vorher PWA mit IndexedDB auf GitHub Pages). Daten zentral in SQLite auf dem Server. `projekt-handbuch/` ist die **fachliche Spezifikation, nie verändern**. Ursprüngliche Aufgabenbeschreibung: `prompt-claude-code.md` (Technikteil überholt; es gilt diese Datei).

## Techstack
- **Server** `server/`: Node.js ≥ 22.13, **nur eingebaute Module** (`node:http`, `node:sqlite`, `node:crypto`), keine npm-Pakete, nur HTTP (TLS macht der Proxy). Liefert `app/` aus und bietet die JSON-API unter `api/`.
- **Browser** `app/`: Vue 3 (Global-Build mit Template-Compiler) + Vue Router (Hash-Modus) aus `app/vendor/`, **kein Build-Schritt**: Komponenten sind `.mjs`-Module mit `template`-Strings (`/*html*/`). Nur relative Pfade (`api/…`, `css/…`), damit die App unter einem Unterpfad läuft.
- Tests: `node:test` (Logik und Server-Module direkt auf SQLite im Speicher, `test/helpers.mjs`), Playwright (E2E gegen den echten Server, vorinstalliert). ESLint + Prettier (nur Entwicklung). Keine CDNs, kein Service Worker, kein GitHub Pages.

## Befehle
```
npm install
npm start            # Server http://127.0.0.1:8080, DB data/projektleitung.db (PL_ADMIN_PASSWORD setzen)
npm test             # Logik- und Server-Tests (Node)
npm run test:e2e     # Oberfläche (Chromium gegen echten Server)
npm run lint         # eslint + prettier --check
npm run format
npm run icons        # PNG-Icons aus app/icons/icon.svg
node server/server.mjs reset-password <benutzer> <passwort>
```
Betrieb (systemd, nginx, Sicherung): `README.md`. CI: `.github/workflows/ci.yml` (lint + test).

## Aufbau
- `server/`: `server.mjs` (HTTP, Routen, Auslieferung von `app/`), `projects.mjs` (Projekte speichern, Revision/Konflikt, Prüfungen, Bearbeiter), `auth.mjs` (Benutzer, Rollen `admin`/`author`, Sitzungen), `database.mjs` (SQLite-Schema).
- `app/js/core/`: `schema.mjs` (Tabellen, `ENTITIES`, `SCHEMA_VERSION` + `MIGRATIONS`; auch vom Server importiert, daher rein), `store.mjs` (Projekt im Speicher, Aktionen, Rückrollen, Persistenz über das Backend, Prüfprotokoll), `backend.mjs` (HTTP-Zugriff auf die API), `transfer.mjs` (Export/Import JSON).
- `app/js/lib/`: reine Helfer (Datum, Zahlen …).
- `app/js/logic/`: Fachlogik ohne DOM/Vue (testbar in Node).
- `app/js/ui/`: gemeinsame Komponenten. `app/js/views/`: Seiten je Modul (exportieren `routes`; `login.mjs`, `account.mjs` = Konto/Benutzerverwaltung). `app/js/main.mjs`: Anmeldung oder Router + Start. `app/js/context.mjs`: Backend, Store-Instanz, Abgleich alle 15 s (`store.refresh`).

## Konventionen
- UI vollständig deutsch, **Anrede „Sie“** (Test prüft auf Du-Pronomen), Datum Anzeige `TT.MM.JJJJ`, Speicherung ISO. Code/Bezeichner/Commits englisch, Kommentare knapp deutsch.
- **Fachlogik läuft im Browser** (Entscheidung 2026-12-15), der Server speichert nur. **Fachlogik nie in Komponenten**: Logikmodule in `app/js/logic/` arbeiten auf dem Store, sind synchron und ohne Vue/DOM; „heute“ wird injiziert (`store.today()` bzw. Parameter).
- Datenzugriff nur über den Store: Lesen `store.all/active/get/where`, Schreiben nur in `store.action(herkunft, fn)` mit `insert/update/remove/archive`. Eine Aktion ist atomar (Fehler → Rückrollen) und wird als **ein** Änderungssatz an den Server geschickt (`POST api/projects/:uid/commit`, eine SQLite-Transaktion). Das Prüfprotokoll entsteht zentral im Store; Module schreiben **nie** selbst einen Verlauf. Information ohne eigene Spalte: `store.event(type, id, { Ereignis: … })`.
- **Konflikte nur melden** (Entscheidung 2026-12-15): Jeder Änderungssatz nennt die Projekt-Revision, auf der er beruht; veraltet → 409, der Store verwirft den eigenen Stand, lädt neu und setzt `state.conflict`. Kein Zusammenführen, kein automatisches Wiederholen.
- Bearbeiter = angemeldeter Benutzer; der Server setzt `actor` (Anzeigename) und `instance_id` (Benutzername) im Prüfprotokoll selbst (Ausnahme: „Demo-Daten“). Server prüft Tabellen, Feldnamen, `IMMUTABLE`.
- Rollen: `admin` (verwaltet Benutzer) und `author`; beide bearbeiten alle Projekte. Keine Rechte je Projekt.
- Neue Tabelle → `ENTITIES` in `schema.mjs`. Geänderte Datenstruktur → `SCHEMA_VERSION` erhöhen + Migration in `MIGRATIONS` (gilt auch für Importdateien).
- IDs (`R-001`, `AP-2.1` …) über `store.nextNumber(präfix)`, nie wiederverwendet.
- Soft-Delete über `archived_at`; endgültiges Löschen nur mit Bestätigung (`confirmAction`).
- Status nie nur per Farbe, immer Symbol + Text (`ui-badge`, `ui-status`).
- Keine Passwörter speichern (nur Fundorte).
- Export/Import: `*.plprojekt.json` mit allen Tabellen, Zählern und Prüfprotokoll; Import prüft streng (`parseImport`), Konflikt gleiche UID → abbrechen / überschreiben / Kopie. Kein Merge.

## Orientierung
Architektur, Datenmodell und Regeln je Modul: `docs/architektur.md` (bei neuen Tabellen/Regeln mitpflegen). Annahmen: `docs/annahmen.md`. Bedienung: `app/benutzerhandbuch.md` (wird in der App unter Hilfe angezeigt; bei UI-Änderungen mitpflegen). Demo-Projekt: `app/js/logic/demo.mjs` (neue Module dort mit Beispieldaten versorgen; `test/demo.test.mjs`). Vor jedem Commit `npm run check` – nur committen, wenn es grün ist.
Nicht bauen: Cloud-Sync, Mail, Offline-Betrieb/Service Worker, GitHub Pages, Zusammenführen von Änderungen, npm-Pakete im Server.
