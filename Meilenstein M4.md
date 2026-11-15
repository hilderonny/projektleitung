# Prompt für den Folgechat: Meilenstein M4 (Verlauf und Berichte)

> Anleitung: Starte in diesem Verzeichnis eine neue Claude-Code-Sitzung und füge alles unterhalb der Linie als erste Nachricht ein. (Diese Datei ersetzt den ursprünglichen Gesamtauftrag. Dessen Fachregeln, die für M4–M6 relevant bleiben, stehen unten unter „Fachregeln und Qualitätsanforderungen“.)

---

Wir arbeiten am Projekt „Projektleitungs-Cockpit“ im aktuellen Verzeichnis (lokale Einzelnutzer-Webanwendung für einen Projektleiter, ersetzt die Markdown-Sammlung in `projekt-handbuch/`). M1, M2 und M3 sind fertig und committet (77 grüne Tests, Lint sauber). Bitte jetzt **M4 (Verlauf und Berichte)** umsetzen. M5 und M6 erst nach meinem Go.

## 1. Zuerst lesen (nichts programmieren, bevor du das getan hast)

1. `CLAUDE.md`, `docs/architektur.md` (v. a. „M3-Entscheidungen“, Datenmodell, Routen), `docs/annahmen.md` (Annahmen 1–35; neue ab Nr. 36 fortführen).
2. Handbuch (`projekt-handbuch/` ist die fachliche Spezifikation und **darf nie verändert werden**): `README.md` (IDs, Statuswerte, Pflegeroutine), `grundlagen/06-kommunikationsplan.md`, alle Dateien in `verlauf/` (projekttagebuch, lessons-learned, Beispiele in `besprechungen/` und `abnahmen/` falls vorhanden), `steuerung/glossar.md`, `vorlagen/besprechungsprotokoll.md`, `vorlagen/abnahmeprotokoll.md`.
3. Die vorhandenen Bausteine, die du wiederverwenden sollst (Muster nachlesen, nicht neu erfinden):
   - `src/services/register.js` (Lesen, Anlegen, Teiländerung `patch` mit Verlauf, Archiv) und `src/routes/crud.js` (`mountRegister`: Liste, Neu, Detail, Bearbeiten, Status, Archiv; `sourceModel`/`linkSource` für „… dazu anlegen“ per `?von=typ:id`).
   - `src/services/references.js` (REGISTRY, „Verknüpft mit“/„Erwähnt in“, `linkByCode`, `linkedCodes`, `describe`), Partials `views/partials/_refs.njk` und `_history.njk`.
   - `src/services/status.js` (zentrale Regeln, „heute“ wird injiziert; neue Regeln hier ergänzen, mit Tests), `services/ids.js`, `services/history.js`, `lib/validate.js`, `lib/list.js`, `lib/url.js`, `lib/options.js`, `views/macros/ui.njk` (badge, status, status_select, th, tabs, hints, confirm_btn, help, empty), `nav.js` (`ready`, `also`, `quickCreate`).
   - Beispiele für ein komplettes Modul: `services/tasks.js` + `routes/tasks.js` + `views/aufgaben/`, für Abhängigkeiten zwischen Objekten `services/deliveries.js` (Lieferung ↔ Mangel).
   - Tests: `test/helpers.js` (`createClient`, `createTestDb`), Stil in `test/steuerung.*.test.js` und `test/partners.*.test.js`.

## 2. Umfang M4

Datenmodell laut `docs/architektur.md`: `meetings`, `diary_entries`, `acceptances`, `acceptance_items`, `lessons`, `glossary`, `comm_events`, `comm_reports`, `comm_stakeholder`. Eine Migration `migrations/006_*.sql` (nie bestehende Migrationen ändern); nur Tabellen, die du wirklich brauchst, Abweichungen in `docs/architektur.md` begründen. Fachliche IDs vergibt ausschließlich `services/ids.js` (Präfixe für Besprechung, Abnahme, Lessons Learned, Glossar prüfst du im Handbuch; falls dort keine stehen, wähle eindeutige und dokumentiere sie). Neue Objekttypen mit Detailseite in die REGISTRY von `references.js` eintragen und in `nav.js` (Gruppe „Verlauf“) sowie im „+ Neu“-Menü anbieten.

| Modul | Quelle | Kernfunktionen |
|---|---|---|
| **Besprechungen** | `vorlagen/besprechungsprotokoll.md` | Protokoll mit Termin, Teilnehmern (Stakeholder und Freitext), Agenda, Ergebnissen. **Aus einem Protokoll heraus in einem Schritt Aufgaben, Entscheidungen und RAID-Einträge anlegen** (mehrere Zeilen auf einmal, z. B. Formular mit dynamischen Zeilen ohne Inline-JS), jeweils mit **Rückverweis** auf das Protokoll (Tabelle `links`, Verlauf) und Anzeige der erzeugten Objekte am Protokoll. Abnahmekriterium: *Ein Protokoll erzeugt verknüpfte Aufgaben, Entscheidungen und RAID-Einträge in einem Schritt* (transaktional: alles oder nichts). Die vorhandenen Services (`tasks.create`, `decisions.create`, `raid.create`) wiederverwenden, nicht duplizieren. |
| **Projekttagebuch** | `verlauf/projekttagebuch.md` | Chronologische Einträge (**neueste oben**), Wochenrückblick, Verweise auf andere Objekte über ID (Textverweise werden von „Erwähnt in“ bereits erkannt, Tagebuch in `references.js` aufnehmen). **Einträge sind nach dem Speichern nur ergänzbar**: Korrekturen als neuer Eintrag oder mit sichtbarer Änderungsmarkierung (kein stilles Überschreiben, kein Löschen, nur Archivieren mit Begründung). |
| **Abnahmen** | `vorlagen/abnahmeprotokoll.md` | Abnahme je Meilenstein: Prüfung der Abnahmekriterien (aus `milestones.acceptance_criteria` vorbefüllen, je Kriterium bestanden/nicht bestanden), Mängel, Ergebnis (abgenommen / mit Mängeln / nicht abgenommen). **Das Ergebnis setzt den Meilenstein-Status** (über den vorhandenen Meilenstein-Service, mit Verlauf; Annahme 15: `in Abnahme`, `abgenommen`). Bei Abnahme eines Meilensteins Hinweis auf Lessons Learned / Retro. |
| **Lessons Learned** | `verlauf/lessons-learned.md` | Einträge (Kategorie, Was lief gut / was nicht, Empfehlung, Bezug zu Meilenstein) und **Meilenstein-Retros** (Anlage aus einem Meilenstein heraus). |
| **Kommunikationsplan** | `grundlagen/06-kommunikationsplan.md` | Regeltermine (Rhythmus, Teilnehmer, Zweck), Berichtswesen (Bericht, Empfänger, Rhythmus, Verantwortlicher, **Hinweis auf fällige Berichte** über eine zentrale, getestete Regel in `status.js`, z. B. letzter Versand + Rhythmus), Kommunikation je Stakeholder (Kanal, Inhalt, Häufigkeit; Verbindung zu `stakeholders`). |
| **Glossar** | `steuerung/glossar.md` | Begriffe mit Definition, durchsuchbar (Suchfeld über Begriff und Definition; die globale FTS5-Suche kommt erst in M6, plane aber keine Hürde dagegen ein). |

Alle Listen: Filter, Sortierung, Gruppierung, Filterzustand in der URL, Inline-Statuswechsel per htmx wo sinnvoll (Muster: `mountRegister`, `_table.njk`). Jede Detailseite zeigt „Verknüpft mit“ / „Erwähnt in“ und den Änderungsverlauf. Hinweise statt Hürden (Lücken anzeigen, nicht erzwingen), außer den ausdrücklichen Regeln (Tagebuch nur ergänzbar, Abnahme setzt Meilensteinstatus). Leere Zustände mit Erklärung und Beispiel, einklappbare Hilfetexte (aus dem Handbuch abgeleitet), da der Nutzer wenig Projektleitungserfahrung hat.

## 3. Fachregeln und Querschnittsfunktionen (gelten weiter)

- **Ampel:** 🟢 im Plan · 🟡 Gefahr, Gegenmaßnahme läuft · 🔴 Plan verfehlt, Entscheidung nötig. Status nie nur per Farbe: immer Symbol + Text (Makro `badge`).
- Statuswerte wie im Handbuch/README; „überfällig“ = Fälligkeit < heute und Status nicht abgeschlossen. Ampel-/Überfälligkeitslogik zentral in `services/status.js`, rein und deterministisch, mit Tests.
- **IDs** nie wiederverwendet; **Soft-Delete** über `archived_at`, endgültiges Löschen nur mit Bestätigung; alle Daten hängen an `project_id`, alle Queries parametrisiert.
- **Änderungsverlauf** je Objekt (Feld alt → neu, ohne Benutzer) über `services/history.js`.
- **Keine Passwörter speichern**, nur Fundorte.
- Nicht bauen: Login, Markdown-Import/-Export, Docker, Cloud, Mail, Mehrbenutzer. **Nicht pushen.**
- Technik/Konventionen (Details in `CLAUDE.md`): Node 24, Express 5, Nunjucks SSR, htmx lokal, better-sqlite3, zod, helmet; UI deutsch, Datum `TT.MM.JJJJ` (Speicherung ISO), Code/Commits englisch, Kommentare knapp deutsch; Schichten routes → services → db, keine Logik in Templates; **CSP ohne Inline-Skripte/-Styles** (JS nur in `public/js/`, CSS nur in `public/css/`, kein `style=""`, kein `onclick`); CSRF-Token bei allen schreibenden Anfragen; Barrierefreiheit (WCAG AA, Tastatur, sichtbarer Fokus).

## 4. Abnahme M4

Daten anlegen, bearbeiten, archivieren, verknüpfen; Prüfregeln und Hinweise wirken; **ein Protokoll erzeugt verknüpfte Aufgaben, Entscheidungen und RAID-Einträge in einem Schritt**; Abnahme setzt den Meilenstein-Status; Tagebucheinträge sind nur ergänzbar; Hinweis auf fällige Berichte. Tests für Fachlogik und Routen (inkl. Transaktionsverhalten beim Protokoll, CSRF, 404, Validierung, Projekttrennung). `npm test` und `npm run lint` grün. App mit Beispieldaten starten und die Seiten per Headless-Chrome-Screenshot prüfen (Chrome: `C:\Program Files\Google\Chrome\Application\chrome.exe --headless=new --screenshot=… --window-size=1400,1000 URL`); Auffälligkeiten beheben, bevor du M4 als fertig meldest.

## 5. Vorgehen

- Arbeite in **zwei Etappen** mit je eigenem Zwischenstand, damit der Kontext reicht: (1) Besprechungen inkl. Erzeugen von Aufgaben/Entscheidungen/RAID, Projekttagebuch, Abnahmen; (2) Lessons Learned, Kommunikationsplan, Glossar.
- Danach in **kleinen thematischen Commits** committen (Commit-Nachrichten englisch, am Ende `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`), `docs/architektur.md` (Fortschritt, Datenmodell, Routen, „M4-Entscheidungen“), `docs/annahmen.md` und `CLAUDE.md` (Stand M4 ✔) aktualisieren und kurz berichten (was gebaut, Abweichungen, Annahmen). Nicht pushen. Weiter mit M5 erst nach meinem Go.
- Triff bei Unklarheiten eine vernünftige Annahme, dokumentiere sie in `docs/annahmen.md` und arbeite weiter; frage nur, wenn eine falsche Annahme teuren Umbau bedeuten würde.

## 6. Erfahrungen aus M3 (spart dir Zeit)

- Umgebung ist Windows mit Git Bash und PowerShell. **Lange Heredocs in der Bash-Umgebung brechen gelegentlich** (Quote-Fehler): Dateien mit dem Write-Tool schreiben, Mehrfach-Ersetzungen als Node-Skript in einer Datei im Scratchpad ausführen. `sed` verschluckt Backslashes in Regexen; Regex-Änderungen mit dem Edit-Tool machen.
- `npx prettier --write` formatiert auch Tests und Templates um; danach Regexe und Strings in Tests neu prüfen. Immer `npm run lint` und `npm test` vor dem Commit.
- Einen Hintergrund-Server auf Port 3917 beendest du mit PowerShell (`Get-NetTCPConnection -LocalPort 3917 -State Listen` → `Stop-Process`), `pkill` wirkt nicht. Beispieldaten für Screenshots in einer eigenen DB per `DB_PATH` (Seed-Skript im Scratchpad, nicht im Repo; `npm run seed:demo` ist M6).
- `projects.createProject` kennt nur Name, Auftraggeber und Projektleiter; Planwerte (Budget, Toleranzen, Endtermin) in Tests per SQL `UPDATE projects` setzen. `formatNumber` zeigt ohne feste Nachkommastellen (`112.500 €`).
- Muster, die sich bewährt haben: Objekte, die nach dem Anlegen fest zugeordnet bleiben (z. B. Lieferant einer Lieferung), im Formular nur anzeigen und serverseitig über `body(req, item)` erzwingen; „Zuordnung id → Zeile“ inkl. archivierter Zeilen laden, damit Verweise nach dem Archivieren nicht leer werden; Pluralisierung und Zähler in Hinweisen mit Tests absichern.
