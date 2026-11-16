# Prompt für den Folgechat: Kostenbetrachtung entfernen

> Anleitung: Starte in diesem Verzeichnis eine neue Claude-Code-Sitzung und füge alles unterhalb der Linie als erste Nachricht ein. Empfehlung: Diese Aufgabe **vor** Meilenstein M6 umsetzen, damit Demo-Daten und Benutzerhandbuch keine Kosten mehr enthalten.

---

Wir arbeiten am Projekt „Projektleitungs-Cockpit“ im aktuellen Verzeichnis (lokale Einzelnutzer-Webanwendung für einen Projektleiter, ersetzt die Markdown-Sammlung in `projekt-handbuch/`). M1 bis M5 sind fertig und committet (182 grüne Tests, Lint sauber). Bitte jetzt die **Kostenbetrachtung vollständig entfernen**. M6 ist nicht Teil dieser Aufgabe.

## 1. Hintergrund und Ziel

Das Tool wird für Projekte eingesetzt, in denen keine Kosten getrackt werden oder Kosten keine Rolle spielen. Kosten, Budget und Budget-Toleranz sollen deshalb aus Oberfläche, Fachlogik und Datenbank verschwinden. **Personentage (Aufwand) bleiben** und sind künftig die einzige Mengengröße neben Terminen. `projekt-handbuch/` ist die fachliche Spezifikation und **darf nie verändert werden** (dort stehende Kostenbegriffe bleiben, sie sind für diese App nicht mehr maßgeblich; die Abweichung wird in `docs/annahmen.md` dokumentiert).

## 2. Zuerst lesen (nichts ändern, bevor du das getan hast)

1. `CLAUDE.md`, `docs/architektur.md` (Datenmodell, „M3-/M4-/M5-Entscheidungen“), `docs/annahmen.md` (neue Annahmen am Ende fortführen).
2. Alle Fundstellen selbst ermitteln, z. B. mit Grep nach `budget|cost_eur|kosten|zusatzkosten|extern|€|Toleranz` (Groß-/Kleinschreibung ignorieren) über `src/`, `migrations/`, `test/`, `scripts/`, `public/`, `docs/`. Bisher bekannte Schwerpunkte:
   - **Projektstammdaten:** `budget_total`, `budget_external`, `tolerance_budget_pct` (Migration 001, `services/projects.js`, `routes/project.js`, `views/projekt/`, Hinweis in `routes/home.js`, Einarbeitung).
   - **Änderungsanträge:** `cost_eur` („Zusatzkosten“) in `services/changes.js` (Schema, Labels, Hinweise, Sortierung `cost`, Auswirkungssummen `impact.budget`, `pending`-Summe), `routes/changes.js` (`NUMERIC`), `views/aenderungen/` (Formular, Liste, Tabelle, Detail), `services/statusreports.js`.
   - **Toleranzprüfung** in `services/status.js` (Funktion rund um `cr.cost_eur` und `tolerance_budget_pct`) sowie `routes/workpackages.js` / `services/gaps.js` / `services/cockpit.js` (`tolerancePct`).
   - **Ampel:** Dimension `budget` (`DIMENSIONS`, `budgetAmpel`, `budgetSignals`, `overallAmpel`, Overrides, `status_overrides.dimension` CHECK-Constraint, Trend, Dashboard-Karte, Ampel-Seite `/ampel/:dim`, Statusbericht-Snapshot und -Kommentare `comment_budget`, Review-Checkliste, Einarbeitung, `raid.js` Kategorie „Budget“, `views/raid/`, `views/entscheidungen/`, `views/besprechungen/`).
   - **Tests:** ca. 80 Stellen in `test/cockpit.*.test.js`, `statusberichte.test.js`, `partners.*.test.js`, `projekt.routes.test.js`.

## 3. Was zu tun ist (Variante: Kosten entfernen, Datenbankspalten mit Migration bereinigen)

1. **Neue Migration** `migrations/008_remove_costs.sql` (nie bestehende Migrationen ändern, nur vorwärts):
   - `projects`: `budget_total`, `budget_external`, `tolerance_budget_pct` entfernen.
   - `change_requests` (Tabellenname im Schema prüfen): `cost_eur` entfernen.
   - Dimension `budget` aus allen Tabellen mit Dimensionsbezug entfernen, v. a. `status_overrides` (CHECK-Constraint, vorhandene Overrides der Dimension `budget` löschen oder beenden) und gespeicherte Daten, soweit sie davon abhängen. **Gespeicherte Statusberichte sind unveränderlich** (Trigger `trg_status_reports_frozen`): deren `snapshot`/`comments` (JSON) bleiben unverändert; die Anzeige muss alte Berichte mit Budget-Daten weiterhin fehlerfrei darstellen (Budget-Abschnitt dann einfach nicht zeigen oder als „historisch“ ausblenden). Die Spalte `comment_budget`, falls als eigene Spalte vorhanden, wird **nicht** entfernt, wenn dafür der Trigger umgangen werden müsste; entscheide und dokumentiere.
   - SQLite-Hinweis: `ALTER TABLE … DROP COLUMN` scheitert bei Spalten in Indizes, CHECKs, Triggern und Views; ggf. Tabelle neu aufbauen (neue Tabelle, Daten kopieren, alte löschen, umbenennen) und Trigger/Indizes neu anlegen. FTS-Tabellen und Verweise prüfen. Migration an einer Kopie einer befüllten DB testen (z. B. eine Demo-DB mit Änderungsanträgen, Overrides und Statusbericht).
2. **Ampel neu zuschneiden:** Die Dimension „Budget“ entfällt. Die verbleibenden Dimensionen (Termine, Umfang, Ressourcen, Zulieferer) bleiben. Prüfe, ob die bisherige Kombination „Budget und Planaufwand“ (`budgetAmpel` bewertet Kosten und Aufwand) sinnvoll als eigene Dimension **„Aufwand“** (Planaufwand gegen Ist + Rest, Toleranz in Prozent aus `tolerance_effort_pct` o. Ä., falls vorhanden; sonst vorhandene Regel übernehmen) erhalten bleibt oder in „Umfang“/„Ressourcen“ aufgeht. Entscheide, begründe in `docs/annahmen.md` und halte die Gesamtampel (schlechteste Dimension) konsistent. Alle Regeln bleiben rein und deterministisch in `services/status.js` (mit Tests, „heute“ injiziert).
3. **Änderungsanträge:** Auswirkung nur noch in Personentagen (intern/extern) und Terminverschiebung. Hinweise und Summen anpassen (z. B. „Genehmigt, aber ohne Aufwand- oder Terminangabe“). Sortierung nach Kosten entfällt.
4. **Oberfläche:** Alle Kostenfelder, -spalten, -karten und -texte aus Formularen, Listen, Detailseiten, Dashboard, Ampel-Seite, Statusbericht (Generator, Ansicht, Druckansicht), Review-Assistent, Einarbeitung, Lücken-Seite und Hilfetexten entfernen. Das Dashboard hat danach eine Karte weniger; Layout (Grid) prüfen, damit keine Lücke entsteht.
5. **Prüf- und Lückenhinweise** zu Budget/Kosten entfernen (`services/gaps.js`, Projekt-Vollständigkeit „Budgetrahmen“), Review-Checkliste anpassen (Punkte mit Budgetbezug streichen oder auf Aufwand umformulieren).
6. **RAID-Kategorie „Budget“** (`services/raid.js`) bleibt als frei wählbare Risikokategorie möglich, ist aber keine Kostenbetrachtung; belasse sie oder ersetze sie durch „Aufwand“. Entscheide und dokumentiere.
7. **Tests:** Bestehende Tests anpassen, nicht einfach löschen: Was die verbleibende Logik prüft (Toleranz Termine, Auswirkungssumme in Personentagen, Overrides je Dimension, Gesamtampel, Snapshot-Unveränderlichkeit) muss weiter getestet bleiben. Neu: Test für die Migration 008 (befüllte DB vorher/nachher), Test, dass ein **alter** Statusbericht mit Budget-Daten im Snapshot weiterhin fehlerfrei angezeigt wird, Test, dass `/ampel/budget` 404 liefert.
8. **Dokumentation:** `docs/architektur.md` (Datenmodell, Ampel-Dimensionen, M5-Entscheidungen, Fortschritt „Kosten entfernt“), `docs/annahmen.md` (neue Annahme: Kosten bewusst entfernt, Handbuch bleibt unverändert, Entscheidung zur Dimension „Aufwand“, Umgang mit alten Berichten), `CLAUDE.md` (Techstack/Konventionen, Hinweis, dass keine Kosten geführt werden).

## 4. Abnahme

Keine Kostenfelder, -begriffe oder -summen mehr in Oberfläche, Services, Migrationen-Ergebnis (Schema) und Dokumentation (außer in Historie/Annahme, die die Entfernung beschreibt). `npm test` und `npm run lint` grün. Danach die App mit Beispieldaten starten (eigene DB per `DB_PATH`, Seed im Scratchpad, nicht im Repo) und per Headless-Edge-/Chrome-Screenshot prüfen: Dashboard (Ampeln und Karten), Projektseite und -formular, Änderungsantrag (Formular, Liste, Detail), Statusbericht (neu **und** ein mit Altdaten erzeugter), Ampel-Seite, Review. Auffälligkeiten beheben, bevor du die Aufgabe als fertig meldest. Schlussgrep nach `budget|cost|kosten|€` über `src/`, `views`, `test/`, `docs/` und Rest erklären oder entfernen.

## 5. Vorgehen

- Eine kleine Aufgabe, aber breit: erst Fundstellen vollständig sammeln, dann Schicht für Schicht (Migration → Services/`status.js` → Routen → Views → Tests → Doku) ändern, nach jeder Schicht `npm test`.
- Thematische Commits (englisch, am Ende `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`), z. B. (1) Migration und Services, (2) Oberfläche, (3) Tests, (4) Doku. Nicht pushen. Die vom Nutzer geänderte Datei `prompt-claude-code.md` (falls geändert) nicht committen.
- Triff bei Unklarheiten eine vernünftige Annahme, dokumentiere sie in `docs/annahmen.md` und arbeite weiter.
- Abschließend kurz berichten: was entfernt wurde, Abweichungen, Annahmen. Weiter mit M6 nur nach meinem Go.

## 6. Erfahrungen aus M3 bis M5 (spart dir Zeit)

- Umgebung ist Windows mit Git Bash und PowerShell. **Lange Heredocs in Bash brechen gelegentlich**: Dateien mit dem Write-Tool schreiben, Änderungen mit dem Edit-Tool machen (kein `sed`/Regex-Skript; CRLF im Arbeitsverzeichnis lässt Node-String-Ersetzungen still scheitern).
- `npx prettier --write` formatiert auch Tests und Templates um; danach Regexe und Strings in Tests prüfen. Immer `npm run lint` und `npm test` vor dem Commit.
- Einen Hintergrund-Server auf Port 3917 beendest du mit PowerShell (`Get-NetTCPConnection -LocalPort 3917 -State Listen` → `Stop-Process`). Screenshots mit Edge: `msedge --headless=new --screenshot=… --window-size=1400,1000 URL`.
- Planwerte eines Projekts (Termine, Toleranzen) in Tests per SQL `UPDATE projects` setzen; `projects.createProject` kennt nur Name, Auftraggeber, Projektleiter.
- In Tests fehlende Verknüpfungen mit `href="/…/ID"` auf Abwesenheit prüfen, nicht nur Text.
