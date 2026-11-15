Wir arbeiten am Projekt "Projektleitungs-Cockpit" im aktuellen Verzeichnis.

Lies zuerst CLAUDE.md, docs/architektur.md, docs/annahmen.md und prompt-claude-code.md
(Auftrag mit allen Fachregeln und dem Meilensteinplan). projekt-handbuch/ ist die
fachliche Spezifikation und darf nie verändert werden. Lies die Handbuchdateien, die
für M3 relevant sind: README.md (IDs, Statuswerte, Pflegeroutine) und alle Dateien in
steuerung/ (raid-log, entscheidungslog, aenderungsliste, lieferanten, schnittstellen,
glossar nur zur Orientierung) sowie vorlagen/aenderungsantrag.md.

Stand: M1 und M2 sind fertig und committet (zuletzt Stakeholder mit Telefon/E-Mail,
Migration 003; 33 grüne Tests). Bitte jetzt M3 umsetzen: Aufgaben, RAID-Log (inkl.
Risikowert W×A, Klassifizierung, Umwandlung Risiko → Issue, "zuletzt geprüft"-Warnung
nach 14 Tagen), Entscheidungslog, Änderungsliste (mit Auswirkungs-Summen),
Lieferanten/Lieferungen/Mängel (Nachfrage-Hinweis 14–21 Tage vor Fälligkeit),
Schnittstellen. Alle Listen mit Filter, Sortierung, Inline-Statuswechsel (htmx);
Verknüpfungen ("Verknüpft mit"/"Erwähnt in") und Änderungsverlauf müssen funktionieren.

Nutze die vorhandenen Bausteine und Muster aus M2: services/ids.js, history.js,
links.js, status.js (Ampel-/Überfälligkeitslogik zentral, "heute" injiziert),
lib/validate.js, lib/url.js, macros/ui.njk (status, status_select, th, tabs, hints,
confirm_btn), das Listenmuster mit _table.njk + htmx-Neurendern (siehe
routes/workpackages.js und milestones.js), nav.js (ready-Flag, quickCreate),
Migration 004_*.sql (nie bestehende Migrationen ändern). Konventionen aus CLAUDE.md
beachten (Schichten, CSP ohne Inline-Styles/-Skripte, Badges mit Symbol und Text,
Soft-Delete, parametrisierte Queries).

Abnahme: Daten anlegen, bearbeiten, archivieren, verknüpfen; Prüfregeln und Hinweise
wirken; Tests für die Fachlogik und Routen; npm test und npm run lint grün; App mit
Beispieldaten starten und Seiten per Headless-Chrome-Screenshot prüfen. Danach in
kleinen thematischen Commits committen, docs/architektur.md, docs/annahmen.md und
CLAUDE.md aktualisieren und kurz berichten. Nicht pushen. Weiter mit M4 erst nach
meinem Go.
Arbeite in zwei Etappen: erst Aufgaben, RAID-Log, Entscheidungen; dann Änderungen, Lieferanten, Schnittstellen