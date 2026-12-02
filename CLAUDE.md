# CLAUDE.md – Projektleitungs-Cockpit (PWA)

## Ziel
Einzelnutzer-Anwendung für einen Projektleiter (Client-Server-Implementierungsprojekt, wenig PL-Erfahrung), als **PWA auf GitHub Pages**. Alle Daten bleiben lokal im Browser (IndexedDB). `projekt-handbuch/` ist die **fachliche Spezifikation, nie verändern**. Ursprüngliche Aufgabenbeschreibung: `prompt-claude-code.md` (Technikteil überholt; es gilt diese Datei).

## Techstack
Vue 3 (Global-Build mit Template-Compiler) + Vue Router (Hash-Modus) aus `app/vendor/`, **kein Build-Schritt**: Komponenten sind `.mjs`-Module mit `template`-Strings (`/*html*/`). Dexie 4 (`app/vendor/dexie.mjs`) über IndexedDB. Tests: `node:test` + `fake-indexeddb` (Logik), Playwright (E2E, vorinstalliert). ESLint + Prettier. Keine CDNs, keine Server.

## Befehle
```
npm install
npm start            # http://127.0.0.1:8080 (statischer Server für app/)
npm test             # Logik-Tests (Node)
npm run test:e2e     # Oberfläche (Chromium)
npm run lint         # eslint + prettier --check
npm run format
npm run sw           # app/sw.js neu erzeugen – nach JEDER Änderung in app/ (Test prüft)
npm run icons        # PNG-Icons aus app/icons/icon.svg
```
Veröffentlichung: `.github/workflows/pages.yml` lädt `app/` auf GitHub Pages (Branch `main`).

## Aufbau
- `app/js/core/`: `schema.mjs` (Tabellen, `ENTITIES` für das Prüfprotokoll, `SCHEMA_VERSION` + `MIGRATIONS`), `store.mjs` (Projekt im Speicher, Aktionen, Rückrollen, Persistenz, Prüfprotokoll), `storage.mjs` (Dexie-Schema), `transfer.mjs` (Export/Import JSON).
- `app/js/lib/`: reine Helfer (Datum, Zahlen …).
- `app/js/logic/`: Fachlogik ohne DOM/Vue (testbar in Node).
- `app/js/ui/`: gemeinsame Komponenten. `app/js/views/`: Seiten je Modul (exportieren `routes`). `app/js/main.mjs`: Router + Start. `app/js/context.mjs`: Store-Instanz.

## Konventionen
- UI vollständig deutsch, **Anrede „Sie“** (Test prüft auf Du-Pronomen), Datum Anzeige `TT.MM.JJJJ`, Speicherung ISO. Code/Bezeichner/Commits englisch, Kommentare knapp deutsch.
- **Fachlogik nie in Komponenten**: Logikmodule in `app/js/logic/` arbeiten auf dem Store, sind synchron und ohne Vue/DOM; „heute“ wird injiziert (`store.today()` bzw. Parameter).
- Datenzugriff nur über den Store: Lesen `store.all/active/get/where`, Schreiben nur in `store.action(herkunft, fn)` mit `insert/update/remove/archive`. Eine Aktion ist atomar (Fehler → Rückrollen). Das Prüfprotokoll entsteht zentral im Store; Module schreiben **nie** selbst einen Verlauf. Information ohne eigene Spalte: `store.event(type, id, { Ereignis: … })`.
- Neue Tabelle → `ENTITIES` in `schema.mjs`. Geänderte Datenstruktur → `SCHEMA_VERSION` erhöhen + Migration in `MIGRATIONS` (gilt auch für Importdateien).
- IDs (`R-001`, `AP-2.1` …) über `store.nextNumber(präfix)`, nie wiederverwendet.
- Soft-Delete über `archived_at`; endgültiges Löschen nur mit Bestätigung (`confirmAction`).
- Status nie nur per Farbe, immer Symbol + Text (`ui-badge`, `ui-status`).
- Keine Passwörter speichern (nur Fundorte).
- Export/Import: `*.plprojekt.json` mit allen Tabellen, Zählern und Prüfprotokoll; Import prüft streng (`parseImport`), Konflikt gleiche UID → abbrechen / überschreiben / Kopie. Kein Merge.

## Orientierung
Architektur, Datenmodell und Regeln je Modul: `docs/architektur.md` (bei neuen Tabellen/Regeln mitpflegen). Annahmen: `docs/annahmen.md`. Bedienung: `app/benutzerhandbuch.md` (wird in der App unter Hilfe angezeigt; bei UI-Änderungen mitpflegen). Demo-Projekt: `app/js/logic/demo.mjs` (neue Module dort mit Beispieldaten versorgen; `test/demo.test.mjs`). Vor jedem Commit `npm run check` – nur committen, wenn es grün ist.
Nicht bauen: Login, Server, Cloud-Sync, Mail, Mehrbenutzer. Nicht pushen.
