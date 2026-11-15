# Prompt für Claude Code: Projektsteuerungs-App (Node.js + SQLite)

> Anleitung: Lege den entpackten Ordner `projekt-handbuch/` in ein leeres Arbeitsverzeichnis (zum Beispiel `projektleiter-app/`), starte dort Claude Code und füge alles unterhalb der Linie als erste Nachricht ein.

---

## Rolle und Ziel

Du bist ein erfahrener Full-Stack-Entwickler mit Gespür für Produktdesign. Baue mir eine **professionell aussehende, lokal laufende Webanwendung zur Unterstützung meiner Projektleitung**. Ich bin Projektleiter in einem Client-Server-Implementierungsprojekt, habe wenig Projektleitungserfahrung und brauche ein Werkzeug, das mich führt, mir den Überblick sichert und mir hilft, nichts zu vergessen.

Die Anwendung ersetzt eine Sammlung von Markdown-Dokumenten, die im Verzeichnis `./projekt-handbuch/` liegt. Diese Sammlung ist deine **fachliche Spezifikation**.

## Rahmenbedingungen (feststehend)

- **Nutzer:** nur ich, ein Einzelnutzer. **Kein Login, keine Benutzerverwaltung, keine Rollen.**
- **Betrieb:** lokal auf meinem Rechner (`npm install && npm start`, Aufruf im Browser unter `http://localhost:PORT`). Kein Docker, kein Cloud-Deployment.
- **Technik:** Node.js (aktuelle LTS-Version), Express, SQLite, serverseitig gerenderte Seiten mit Templates (Nunjucks oder EJS) und **htmx** für Interaktivität. Kein SPA-Framework, kein aufwendiger Frontend-Build.
- **Datenhaltung:** SQLite ist der einzige Speicher. **Kein Import und kein Export von Markdown**, ich übertrage vorhandene Daten von Hand. Eine Druckansicht (Druck-CSS) für Berichte ist erlaubt und erwünscht.
- **Sprache:** Oberfläche, Beschriftungen und Fehlermeldungen vollständig auf **Deutsch**. Anzeige von Datumsangaben als `TT.MM.JJJJ`, Speicherung als ISO-Datum (`JJJJ-MM-TT`). Code, Variablen und Commit-Nachrichten auf Englisch, Kommentare knapp auf Deutsch oder Englisch (einheitlich).
- **Offline-fähig:** keine CDNs, Schriften und Bibliotheken (htmx, Icons) lokal einbinden.
- **Minimale Abhängigkeiten:** nur Pakete, die klar Nutzen bringen. SQLite-Anbindung bevorzugt `better-sqlite3`.

## Schritt 0: Zuerst lesen und planen, noch nicht programmieren

1. Lies **alle** Dateien in `./projekt-handbuch/` vollständig, beginnend mit `README.md`. Sie definieren Objekte, Felder, IDs, Statuswerte, Bewertungsregeln und Abläufe.
2. Lege `CLAUDE.md` im Projektstamm an (Projektziel, Techstack, Konventionen, Befehle zum Starten und Testen, Verzeichnisstruktur), damit spätere Sitzungen sofort im Bild sind.
3. Erstelle `docs/architektur.md` mit: Verzeichnisstruktur, Datenmodell (ER-Übersicht als Mermaid oder Tabelle), Routen-Übersicht, Designentscheidungen mit Begründung, Teststrategie.
4. Erstelle `docs/annahmen.md` für alle Annahmen, die du triffst. **Stelle mir Rückfragen nur, wenn eine falsche Annahme teuer zu korrigieren wäre.** Ansonsten triff eine sinnvolle Annahme, dokumentiere sie und arbeite weiter.
5. Zeige mir den Plan mit Meilensteinen (siehe unten) kurz an und warte auf ein weiteres „Go“ von mir.

## Fachlicher Umfang

Bilde die Dokumente des Handbuchs als **Module** mit strukturierten Daten ab. Orientiere dich an Feldern und Tabellenköpfen der Vorlagen, ergänze Sinnvolles, lass Überflüssiges weg und begründe Abweichungen in `docs/architektur.md`.

| Modul | Quelle im Handbuch | Kernfunktionen |
|---|---|---|
| **Dashboard** | `STATUS.md` | Projektstand auf einer Seite: Gesamtampel und Ampeln je Dimension (Termine, Budget, Umfang, Ressourcen, Zulieferer) mit Trend, Meilensteine, Top-Risiken/-Issues, offener Entscheidungsbedarf, offene Änderungsanträge, Budget/Aufwand, Zulieferer-Überblick, fällige und überfällige Aufgaben, „Heads-up“-Notizen |
| **Projektstammdaten / Projektauftrag** | `grundlagen/01` | Eckdaten, Ziel, messbare Erfolgskriterien, Scope (enthalten / nicht enthalten), Rahmenbedingungen, Toleranzen, Freigabe, Versionshistorie |
| **Stakeholder** | `grundlagen/02` | Register mit Einfluss/Interesse/Haltung, automatisch erzeugte Einfluss-Interesse-Matrix, Kontaktpflege (letzter/nächster Kontakt, Hinweis bei überfälligem Kontakt), Erwartungsmanagement |
| **Arbeitspakete** | `grundlagen/04` | Hierarchie (Baum), Steckbrief, Abhängigkeiten, Lieferobjekte und Abnahmekriterien als Checklisten, Fortschritt, Aufwand (Plan/Ist/Rest) |
| **RACI** | `grundlagen/03` | Matrix aus Arbeitspaketen × Beteiligte (Stakeholder oder Rollen), Prüfregeln werden **automatisch geprüft und angezeigt** (genau ein A je Zeile, mindestens ein R) |
| **Meilensteine** | `grundlagen/05` | Plan/Prognose/Abweichung, Ampel, Abnahmekriterien, Terminhistorie (jede Verschiebung mit Begründung), Verknüpfung zu Arbeitspaketen und Lieferungen |
| **Kommunikationsplan** | `grundlagen/06` | Regeltermine, Berichtswesen, Kommunikation je Stakeholder, Hinweis auf fällige Berichte |
| **RAID-Log** | `steuerung/raid-log.md` | Vier Typen (Risiko, Annahme, Issue, Abhängigkeit); Risikowert = Wahrscheinlichkeit × Auswirkung (je 1–4), Klassifizierung niedrig 1–4 / mittel 5–8 / hoch 9–16 automatisch; „zuletzt geprüft“ mit Warnung bei veralteten Einträgen; Risiko → Issue umwandeln; Archiv |
| **Entscheidungslog** | `steuerung/entscheidungslog.md` | Offene und getroffene Entscheidungen, Optionen, Begründung, Entscheider, Frist, Status, „überholt durch“ |
| **Änderungsliste** | `steuerung/aenderungsliste.md` + `vorlagen/aenderungsantrag.md` | Änderungsanträge mit Bewertung, Entscheidung, Auswirkungs-Summen auf Budget/Aufwand/Endtermin |
| **Lieferanten** | `steuerung/lieferanten.md` | Lieferantenstamm, Lieferungen mit Fälligkeit und Ampel (Hinweis „jetzt nachfragen“ 14–21 Tage vor Fälligkeit), Mängelverfolgung, Checkliste für neue Lieferanten |
| **Schnittstellen** | `steuerung/schnittstellen.md` | Register und Steckbriefe, Spezifikationsstatus, Verknüpfung zu Arbeitspaketen, Lieferanten und offenen Fragen |
| **Aufgaben** | querschnittlich | Zentrale Aufgabenverwaltung: ein Verantwortlicher, Fälligkeitsdatum, erwartetes Ergebnis, Status (`offen`, `in Arbeit`, `blockiert`, `in Abnahme`, `erledigt`, `abgebrochen`). Aufgaben können aus Protokollen, Risiken, Entscheidungen usw. entstehen. Sichten: „Heute und überfällig“, „Nächste 14 Tage“, „Blockiert“, „Nach Verantwortlichem“ |
| **Besprechungen** | `vorlagen/besprechungsprotokoll.md` | Protokoll mit Agenda, Ergebnissen, Aufgaben, Entscheidungen und neuen Risiken. **Aus einem Protokoll heraus direkt Aufgaben, Entscheidungen und RAID-Einträge anlegen** (mit Rückverweis) |
| **Projekttagebuch** | `verlauf/projekttagebuch.md` | Chronologische Einträge (neueste oben), Wochenrückblick, Verweise auf andere Objekte über ID; Einträge sind nach dem Speichern nur ergänzbar (Korrekturen als neuer Eintrag oder mit sichtbarer Änderungsmarkierung) |
| **Abnahmen** | `vorlagen/abnahmeprotokoll.md` | Prüfung der Kriterien, Mängel, Ergebnis; Abnahme setzt den Meilenstein-Status |
| **Statusberichte** | `vorlagen/statusbericht.md` | **Generator:** erzeugt den Bericht aus den aktuellen Daten (Ampeln, Meilensteine, Top-Risiken, Entscheidungsbedarf, Änderungen). Ich kann Texte ergänzen, den Bericht als Version speichern und eine saubere **Druckansicht** nutzen |
| **Lessons Learned** | `verlauf/lessons-learned.md` | Einträge und Meilenstein-Retros |
| **Glossar** | `steuerung/glossar.md` | Begriffe, durchsuchbar |
| **Übergabe / Vertretung** | `VERTRETUNG.md` | Eigene Seite „Einarbeitung“: automatisch zusammengestellte Übersicht (Lesereihenfolge, Top-Fakten, Regeltermine, Fälligkeiten der nächsten vier Wochen, Eskalationswege, Fundorte von Zugängen, offene Zusagen) plus Übergabeprotokoll. **Wichtig: Keine Passwörter speichern, nur Hinweise auf Fundorte.** Hinweis in der Oberfläche |
| **Pflege-Assistent** | `README.md` (Pflegeroutine) | Geführte **wöchentliche Review-Checkliste** (Abschnitt „Wöchentliche Review-Checkliste“ im Handbuch), deren Punkte direkt auf die relevanten Listen verlinken und aktuelle Zahlen anzeigen (z. B. „3 Aufgaben überfällig“). Abschluss des Reviews trägt „zuletzt aktualisiert“ ein und kann einen Tagebucheintrag vorbereiten |

### Querschnittsfunktionen

- **IDs** nach den Konventionen des Handbuchs (`R-001`, `E-021`, `CR-003`, `AP-2.1`, `M-04`, `L-02`, `IF-04`, `S-03` …), automatisch vergeben, **nie wiederverwendet**.
- **Verknüpfungen** zwischen Objekten (zum Beispiel Risiko ↔ Arbeitspaket ↔ Meilenstein ↔ Lieferant ↔ Entscheidung ↔ Protokoll). Jede Detailseite zeigt „Verknüpft mit“ und „Erwähnt in“.
- **Änderungsverlauf** je Objekt (wann, welches Feld, alt → neu; da es nur einen Nutzer gibt, ohne Benutzerangabe), sichtbar in der Detailansicht.
- **Archivieren statt Löschen** (Soft-Delete) mit Wiederherstellung. Endgültiges Löschen nur mit Bestätigungsdialog.
- **Ampel- und Überfälligkeitslogik** zentral in einem Service, deterministisch und mit Tests. Ampeln können berechnet sein, ich kann sie **manuell überschreiben** (mit Begründung, die im Dashboard sichtbar ist).
- **Globale Suche** (SQLite FTS5) über alle Module mit Treffern nach Typ gruppiert.
- **Filter, Sortierung, Gruppierung** in allen Listen; Filterzustand in der URL, damit er per Lesezeichen wiederherstellbar ist.
- **Inline-Bearbeitung** für häufige Statusänderungen (htmx), ohne Seitenneuladen.
- **Kalender-/Zeitleistenansicht** für Meilensteine und Aufgaben (einfache serverseitig gerenderte Zeitleiste reicht).
- **Hinweise statt Hürden:** Die App weist auf Lücken hin (z. B. Arbeitspaket ohne Verantwortlichen, Risiko ohne Maßnahme, Lieferung ohne Abnahmekriterium, Entscheidung ohne Frist), zwingt mich aber nicht. Zeige diese Hinweise gesammelt auf einer Seite „Lücken & Hinweise“ und als Kurzzahl im Dashboard.
- **Backup:** Seite oder Befehl `npm run backup`, der die SQLite-Datei konsistent sichert (`VACUUM INTO` oder Backup-API) in einen Zielordner mit Zeitstempel. Konfigurierbar, Hinweis auf letzte Sicherung im Dashboard.
- **Mehrprojektfähigkeit (Annahme, bitte umsetzen):** Alle Daten hängen an einem Projekt (`project_id`). Die Oberfläche startet mit einem Projekt und hat einen unauffälligen Projektumschalter. Das erspart späteren Umbau.
- **Beispieldaten:** Befehl `npm run seed:demo` füllt eine Demo-Datenbank mit realistischem Beispielprojekt (Client-Server-Implementierung) zum Ausprobieren und für Screenshots. Die produktive Datenbank bleibt leer.

## Fachregeln (aus dem Handbuch, bitte exakt übernehmen)

- **Ampel:** 🟢 im Plan · 🟡 Gefahr, Gegenmaßnahme läuft · 🔴 Plan verfehlt, Entscheidung nötig. Neben der Farbe immer auch **Text oder Symbol** anzeigen (Barrierefreiheit).
- **Statuswerte** Arbeitspakete/Aufgaben, Risiken (`offen`, `beobachtet`, `eingetreten`, `geschlossen`), Entscheidungen (`vorgeschlagen`, `beschlossen`, `verworfen`, `überholt`), Änderungsanträge (`beantragt`, `bewertet`, `genehmigt`, `abgelehnt`, `zurückgestellt`, `umgesetzt`) wie im Handbuch.
- **Risikowert** = W × A (Skala 1–4), Einstufung nach Handbuch. Hoher Risikowert (ab 9) erscheint im Dashboard hervorgehoben mit Hinweis „Eskalation an Auftraggeber prüfen“.
- **RACI:** genau ein A pro Zeile, mindestens ein R pro Zeile (automatisch prüfen).
- **Eine Aufgabe = ein Verantwortlicher, ein Datum, ein Ergebnis.**
- **Termine überfällig**, wenn Fälligkeit < heute und Status nicht `erledigt` oder `abgebrochen`.
- **Entscheidungen** mit Frist in den nächsten 7 Tagen oder überfällig erscheinen im Dashboard.
- **Lieferanten-Nachfrage** 14–21 Tage vor Fälligkeit hervorheben, wenn der Status noch nicht `geliefert` oder `abgenommen` ist.
- **Veraltete Pflege:** RAID-Einträge, die länger als 14 Tage nicht geprüft wurden, und Stakeholder ohne Kontakt über den vorgesehenen Zeitraum werden markiert.

## Gestaltung und Bedienung

Die Anwendung soll aussehen und sich anfühlen wie ein **ruhiges, hochwertiges Business-Werkzeug**, nicht wie ein Prototyp.

- Klare Informationshierarchie, großzügiger Weißraum, dichte, gut lesbare Tabellen. Seitliche Navigation mit Gruppen (Überblick · Planung · Steuerung · Verlauf · Hilfen), global sichtbare Suche, Schnellanlage-Menü („+ Neu“).
- Eigene CSS-Basis (CSS-Variablen, Design-Tokens für Farben, Abstände, Schrift), konsistente Komponenten für Karten, Tabellen, Formulare, Badges, Tabs, Dialoge, Toasts. Systemschrift oder lokal eingebundene Schrift. Heller und dunkler Modus über `prefers-color-scheme`, zusätzlich manuell umschaltbar.
- Ampel-/Status-Badges mit Symbol und Text, **nicht nur Farbe**. Kontrast mindestens WCAG AA.
- Desktop-first, aber auf Tablet-Breite nutzbar. Tastaturbedienbar (sichtbarer Fokus, sinnvolle Tab-Reihenfolge, Tastenkürzel wie `/` für Suche und `n` für Neu).
- **Leere Zustände** erklären, was hier hingehört und wie man anfängt (kurz, mit Beispiel und Link zur Hilfe).
- **Kontexthilfe:** an zentralen Stellen kurze Erklärtexte („Was ist ein RAID-Log, wann trage ich etwas ein?“), da ich wenig Projektleitungserfahrung habe. Die Hilfetexte sind einklappbar und leiten sich aus den Hinweisen im Handbuch ab.
- Formulare mit serverseitiger Validierung, verständlichen deutschen Fehlermeldungen, erhaltenen Eingaben bei Fehlern und Speicherbestätigung.
- Druckansichten für Statusbericht, Dashboard, RAID-Log und Meilensteinplan (sauberes `@media print`).
- Dashboard als Startseite, gestaltet wie ein Cockpit: oben Gesamtampel und Kennzahlen, darunter Karten mit den wichtigsten Listen. Alles klickbar zur Detailansicht.

## Technische Qualitätsanforderungen

- **Struktur:** klare Schichten (Routen → Services → Datenzugriff), Templates mit Layout, Partials und Makros für wiederverwendbare Komponenten. Keine Geschäftslogik in Templates.
- **Datenbank:** versionierte SQL-Migrationen (eigene kleine Migrationslogik oder bewährte schlanke Bibliothek), Fremdschlüssel aktiviert (`PRAGMA foreign_keys = ON`), WAL-Modus, sinnvolle Indizes, `CHECK`-Constraints für Statuswerte. Datenbankdatei konfigurierbar per Umgebungsvariable, Standard `./data/app.db` (nicht ins Git).
- **Sicherheit** (auch lokal relevant): nur an `127.0.0.1` binden, parametrisierte Queries ausschließlich, Ausgabe-Escaping, CSRF-Schutz für alle schreibenden Anfragen (htmx-kompatibel), sinnvolle Security-Header (z. B. mit `helmet`), strikte Content-Security-Policy ohne Inline-Skripte, Eingabevalidierung (z. B. mit `zod`).
- **Tests:** automatisierte Tests mit dem eingebauten Node-Testrunner (`node:test`) und `supertest` oder vergleichbar. Mindestens: Fachlogik (Risikobewertung, Ampeln, Überfälligkeit, RACI-Prüfung, ID-Vergabe, Terminhistorie), Migrationen, zentrale Routen (Anlegen, Bearbeiten, Archivieren), Statusbericht-Generator. `npm test` muss grün sein.
- **Qualität:** ESLint und Prettier konfiguriert, `npm run lint` fehlerfrei. Keine unbenutzten Abhängigkeiten.
- **Fehlerbehandlung:** hübsche 404- und 500-Seiten, Logging mit Zeitstempel auf Konsole und Datei, keine Stacktraces in der Oberfläche.
- **Dokumentation:** `README.md` mit Installation, Start, Konfiguration, Backup, Tests und Verzeichnisübersicht. Kurzes Benutzerhandbuch unter `docs/benutzerhandbuch.md` mit den wichtigsten Abläufen (Wochenreview, Protokoll → Aufgaben, Statusbericht erzeugen, Übergabe an Vertretung).

## Vorgehen: Meilensteine

Arbeite **inkrementell** in lauffähigen Schritten. Nach jedem Meilenstein: Tests grün, App startet, kurzer Commit mit aussagekräftiger Nachricht (Git-Repository selbst initialisieren, `.gitignore` für `node_modules` und `data/`), Zwischenstand in zwei bis vier Sätzen berichten, danach direkt weiter.

Achte selbstständig auf Dein Kontextfenster und beurteile, ob mehrere Meilensteine in einem Chat bearbeitet werden können, oder ob pro Meilenstein ein eigener Chat begonnen werden sollte. Überlege Dir die Informationsübergabe zwischen diesen Chats.

| M | Inhalt | Abnahmekriterium |
|---|---|---|
| **M1** | Projektgerüst: Express, Templates, htmx lokal, Layout mit Navigation und Designsystem (CSS-Tokens, Komponenten, Hell/Dunkel), SQLite mit Migrationen, Projektstammdaten, Konfiguration, Lint/Test-Setup, `CLAUDE.md`, `docs/architektur.md`, `docs/annahmen.md` | `npm start` zeigt ein professionell gestaltetes Grundgerüst, `npm test` und `npm run lint` laufen durch |
| **M2** | Stammdaten und Planung: Stakeholder (inkl. Matrix), Arbeitspakete (Baum, Steckbrief, Abhängigkeiten), RACI mit automatischer Prüfung, Meilensteine mit Terminhistorie | Daten anlegen, bearbeiten, archivieren, verknüpfen; Prüfregeln wirken; Tests für Fachlogik |
| **M3** | Steuerung: Aufgaben, RAID-Log (inkl. Risikobewertung, Umwandlung Risiko → Issue), Entscheidungslog, Änderungsliste, Lieferanten/Lieferungen/Mängel, Schnittstellen | Alle Listen mit Filter, Sortierung, Inline-Statuswechsel; Verknüpfungen und Änderungsverlauf funktionieren |
| **M4** | Verlauf und Berichte: Projekttagebuch, Besprechungsprotokolle mit „Aufgaben/Entscheidungen/Risiken direkt anlegen“, Abnahmen, Lessons Learned, Kommunikationsplan, Glossar | Ein Protokoll erzeugt verknüpfte Aufgaben, Entscheidungen und RAID-Einträge in einem Schritt |
| **M5** | Cockpit: Dashboard mit Ampel-Logik und Overrides, Seite „Lücken & Hinweise“, Statusbericht-Generator mit Druckansicht, wöchentlicher Review-Assistent, Übergabe-/Vertretungsseite | Dashboard zeigt alle Kennzahlen aus den echten Daten; Statusbericht lässt sich erzeugen, speichern und drucken |
| **M6** | Feinschliff: globale Suche (FTS5), Zeitleiste, Backup, Demo-Seed, Barrierefreiheit und Tastaturbedienung, leere Zustände und Hilfetexte, Fehlerseiten, Benutzerhandbuch, Aufräumen | Gesamttest mit Demo-Daten durchgeklickt, README und Benutzerhandbuch vollständig |

## Arbeitsweise und Abgrenzung

- Triff bei Unklarheiten eine **vernünftige Annahme**, dokumentiere sie in `docs/annahmen.md` und arbeite weiter. Frage nur, wenn eine falsche Annahme erheblichen Umbau verursachen würde.
- **Nicht bauen:** Benutzerverwaltung/Login, Markdown-Import/-Export, Docker, Cloud-Anbindung, E-Mail-Versand, Mehrbenutzer-Funktionen. Plane aber das Datenmodell so, dass sie später nachrüstbar wären, ohne es vorab zu implementieren.
- **Prüfe deine Arbeit selbst:** Starte die App, rufe die wichtigsten Seiten auf und kontrolliere Darstellung und Funktion (bei Bedarf mit einem Headless-Browser und Screenshots). Behebe Auffälligkeiten, bevor du einen Meilenstein als fertig meldest.
- Halte Commits klein und thematisch. Überschreibe niemals das Verzeichnis `projekt-handbuch/`, es bleibt als Referenz unverändert. Pushe das Git-Repository nicht selbstständig zum Remote.
- Am Ende: kurze Gesamtübersicht (was gebaut wurde, wie man startet, bekannte Einschränkungen, sinnvolle nächste Schritte).

**Beginne jetzt mit Schritt 0** (Handbuch lesen, `CLAUDE.md`, `docs/architektur.md`, `docs/annahmen.md`, Meilensteinplan) und fahre direkt mit Meilenstein 1 fort.
