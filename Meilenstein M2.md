Wir arbeiten am Projekt "Projektleitungs-Cockpit" im aktuellen Verzeichnis.

Lies zuerst CLAUDE.md, docs/architektur.md, docs/annahmen.md und prompt-claude-code.md
(Auftrag mit allen Fachregeln und dem Meilensteinplan). projekt-handbuch/ ist die
fachliche Spezifikation und darf nie verändert werden. Lies die Handbuchdateien, die
für M2 relevant sind: grundlagen/02-stakeholder, 03-raci, 04-arbeitspakete,
05-meilensteine.

Stand: M1 ist fertig und committet (Gerüst, Designsystem, Migrationen, Projektstammdaten,
12 grüne Tests). Bitte jetzt M2 umsetzen: Stakeholder (inkl. Einfluss-Interesse-Matrix,
Kontaktpflege, Erwartungsmanagement), Arbeitspakete (Baum, Steckbrief, Abhängigkeiten,
Checklisten, Aufwand), RACI mit automatischer Prüfung (genau ein A, mindestens ein R)
und Meilensteine mit Terminhistorie.

Nutze die vorhandenen Bausteine: services/ids.js, services/history.js, lib/validate.js,
macros/ui.njk, nav.js (ready-Flag setzen), Migration 002_*.sql. Beachte die Konventionen
aus CLAUDE.md (Schichten, CSP ohne Inline-Styles, Badges mit Symbol und Text, Soft-Delete).
Abnahme: Daten anlegen, bearbeiten, archivieren, verknüpfen, Prüfregeln wirken, Tests für
die Fachlogik, npm test und npm run lint grün, App starten und Seiten per Headless-Chrome-
Screenshot prüfen. Danach committen (kleine, thematische Commits), docs/architektur.md
und CLAUDE.md aktualisieren und kurz berichten. Nicht pushen. Weiter mit M3 erst nach
meinem Go.