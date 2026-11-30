# Architektur

Aufbau: **Fortschritt** → **Module im Überblick** (was kann die Anwendung heute, je Objekttyp) → **Übergreifende Mechanismen** → Technik (Verzeichnisse, Schichten, Datenhaltung, Datenmodell) → **Anhang** mit Routen und Entscheidungen je Meilenstein (das *Warum*). Bei Änderungen an Feldern, Beziehungen oder Regeln eines Moduls die Übersicht mitpflegen.

## Fortschritt
| M | Status |
|---|---|
| M1 Gerüst | fertig |
| M2 Stammdaten/Planung | fertig |
| M3 Steuerung | fertig |
| M4 Verlauf und Berichte | fertig (Etappen: node:sqlite · Besprechungen, Tagebuch, Abnahmen · Lessons, Kommunikationsplan, Glossar) |
| M5 Cockpit | fertig (Etappen: Ampeln, Dashboard, Lücken & Hinweise · Statusberichte, Backup · Review, Einarbeitung, Heads-up) |
| M7 Datenbank je Projekt | fertig (Etappen: Manager und Migrationslinien · Anwendung auf `req.db` umgestellt, Demo-Projekt · Backup je Projekt · Portabilitätstest, Doku · Export/Import einzelner Projekte) |
| M6 Feinschliff | fertig (Etappen: Suche, Fehlerseiten · Zeitleiste, Demo-Seed · Hilfetexte, Benutzerhandbuch, README, Aufräumen) |
| M8 Nachvollziehbarkeit | fertig (Etappen: Bearbeitername und Einstellungen · Prüfprotokoll per Trigger mit Abdeckungstest · Verlauf je Seite aus dem Prüfprotokoll · Kopfzeile und Verfasser auf Ausdrucken) |
| M9 Desktop-Anwendung | fertig (Electron-Hülle mit Server im selben Prozess, Zugangstoken, Installer für Windows/macOS/Linux; Windows-Build geprüft, Anleitung `docs/desktop.md`) |

## Module im Überblick
Stand des Codes, je Objekttyp. „Stakeholder-Feld“ = Auswahl aus den Stakeholdern (FK), sonst Freitext. Felder `id`, `project_id`, `created_at`, `updated_at`, `archived_at` sind weggelassen. Bedienung aus Anwendersicht: `docs/benutzerhandbuch.md`.

### Planung
| Modul (Route) · Tabelle · ID | Inhalt / wichtige Felder | Beziehungen | Regeln und Grenzen |
|---|---|---|---|
| Projektauftrag (`/projekt`) · `projects` · keine ID | Name, Auftraggeber, PL, Vertretung, Zeitraum, Budget gesamt/extern, interner Aufwand (PT), Freigabe (Datum, durch), Hintergrund, Hauptziel, Scope in/out, Toleranzen (Tage, Budget-%), Dokumentversion; dazu `project_criteria` (Erfolgskriterien: Kriterium, Messgröße, Zielwert, Methode), `project_constraints` (Rahmenbedingungen je Bereich), `project_versions` (Versionshistorie) | eine Zeile je Projekt-DB (`id` = 1) | Keine Detailseite in der REGISTRY, also keine Verknüpfungen. Änderung von Name/Auftraggeber/PL/Zeitraum/Archiv → `req.projects.refresh(uid)`. Empfohlene Felder in `projects.RECOMMENDED` (plus Kriterien/Rahmenbedingungen); `projects.hints` speist „Lücken & Hinweise“ (Modul `projekt`) und den Kasten „Noch offen“ |
| Stakeholder (`/stakeholder`, `/matrix`, `/erwartungen`) · `stakeholders` · `S-01` | Name, Funktion/Bereich, Rolle, Telefon, E-Mail, Einfluss und Interesse (H/M/N), Haltung (+/0/−), Erwartung, Befürchtung, Strategie, Kontaktverantwortlicher (Text), Kontaktrhythmus (Tage), letzter/nächster Kontakt, Kontaktnotiz; Kontaktprotokoll `stakeholder_contacts`, Erwartungen `expectations` (offen/in Klärung/erfüllt/abgelehnt) | Wird als Stakeholder-Feld genutzt von: Aufgaben, RAID, Entscheidungen (Entscheider), Änderungen (Entscheider), Meilensteinen (verantwortlich, Abnahme durch), Lieferanten (intern verantwortlich), Schnittstellen, Berichten (Absender), Abnahme-Mängeln, Besprechungsteilnehmern, RACI-Spalten, Kommunikation je Stakeholder (`comm_stakeholder`) | Detailseite hat eigenen Änderungsverlauf, aber **kein „Verknüpft mit / Erwähnt in“** (Verknüpfungen nur von der Gegenseite sichtbar). Kein Feld für Firma/Organisation (→ Funktion/Bereich). Kontaktrhythmus erzeugt Fälligkeiten im Cockpit. Empfohlene Felder in `stakeholders.RECOMMENDED`; `stakeholders.hints` (plus „skeptisch ohne Befürchtung“) speist „Lücken & Hinweise“ und den Kasten „Noch offen“ |
| Arbeitspakete (`/arbeitspakete`) · `work_packages` · `AP-1`, `AP-2.1` | Titel, Start/Ende, Aufwand Plan/Ist/Rest, Status (offen, in Arbeit, blockiert, in Abnahme, erledigt, abgebrochen), Fortschritt %, Ziel, Eingangsvoraussetzungen, offene Punkte, Risiken, Ampel-Überschreibung mit Begründung; Checkliste `wp_checklist` (Lieferobjekte und Abnahmekriterien), Abhängigkeiten `wp_dependencies` | Baum über `parent_id`; R/A nur aus der RACI-Matrix; Meilensteine über `links` | Code hierarchisch, bleibt beim Umhängen stabil. Elternpakete summieren Aufwand/Fortschritt aus den Blättern (`wptree.rollup`). Empfohlene Felder in `workpackages.RECOMMENDED` (nur Blätter); `hintsFor` ergänzt „kein A in der RACI-Matrix“ und Überschneidung mit Vorgängern |
| RACI-Matrix (`/raci`) · `raci_columns`, `raci_cells` · keine ID | Zeilen = Arbeitspakete, Spalten = Stakeholder oder freie Rolle, Werte R, A, A/R, C, I | Arbeitspaket × Spalte | Prüfung je Zeile in `services/raci.js`: genau ein A, mindestens ein R |
| Meilensteine (`/meilensteine`, `/historie`) · `milestones` · `M-01` | Titel, Plan- und Prognosetermin, Status (offen, in Arbeit, in Abnahme, abgenommen, abgebrochen), verantwortlich, Abnahme durch, Abnahmekriterien, Notizen, Ampel-Überschreibung; Terminhistorie `milestone_history` (jede Verschiebung mit Begründung, genehmigt durch) | Arbeitspakete (Voraussetzungen) über `links`; Abnahmen, Retros | Status „abgenommen“ usw. setzt die Abnahme über `status.milestoneStatusFor` + `milestones.setStatus`. Empfohlene Felder in `milestones.RECOMMENDED` (Zielanzahl 5–10: `RECOMMENDED_COUNT`); `milestones.hints` nur für offene Meilensteine |

### Steuerung
| Modul (Route) · Tabelle · ID | Inhalt / wichtige Felder | Beziehungen | Regeln und Grenzen |
|---|---|---|---|
| Aufgaben (`/aufgaben`, Sichten heute/14 Tage/blockiert/verantwortlich) · `tasks` · `T-001` | Titel, Ergebnis, verantwortlich, Frist, Status (wie Arbeitspakete), Notizen | „… dazu anlegen“ (`?von=typ:id`) mit Rückverweis; aus Protokollen | Überfälligkeit in `status.js`. Empfohlene Felder in `tasks.RECOMMENDED`; `tasks.hintsFor` (plus „blockiert ohne Notiz“) nur für offene Aufgaben |
| RAID-Log (`/raid?typ=…`) · `raid_items` · `R-001`, `A-001`, `I-001`, `D-001` | Eine Tabelle für Risiko/Annahme/Issue/Abhängigkeit (`type`): Titel, Notizen, Kategorie, Wahrscheinlichkeit und Auswirkung (1–4), Maßnahme, verantwortlich, Frist, Zusagedatum, Status je Typ, zuletzt geprüft, Grundlage, Folge, Priorität, Eskalation, Richtung, Kontakt (Text), Ergebnis, Ampel-Überschreibung | Risiko → Issue umwandeln (`origin_id` + Link) | Risikowert und Prüfwarnung in `status.js`; erlaubte Status je Typ prüft der Service. Empfohlene Felder **je Typ** in `raid.RECOMMENDED[type]` (W und A teilen sich einen Hinweis); `raid.hintsFor` nur für offene Einträge |
| Entscheidungen (`/entscheidungen`) · `decisions` · `E-001` | Titel, Kontext, Optionen, Empfehlung, Entscheider, Frist, Folge bei Verzug, Status (vorgeschlagen, beschlossen, verworfen, überholt), Datum, Entscheidung, Begründung, verworfene Optionen, Beteiligte, Quelle, Auswirkung | `superseded_by_id` (ersetzt durch) | Empfohlene Felder **je Status** in `decisions.RECOMMENDED[status]`; das Formular markiert die Felder des Status, mit dem es geöffnet wird |
| Änderungen (`/aenderungen`) · `change_requests` · `CR-001` | Titel, Beschreibung, Grund, Antragsteller (Text), Priorität, gewünscht bis, Aufwand intern/extern (PT), Kosten, Terminverschiebung (Tage), Qualität, neue Risiken, Angehörte, Optionen, Entscheider, Status (beantragt, bewertet, genehmigt, abgelehnt, zurückgestellt, umgesetzt), Entscheidungsgrund, Auflagen, umgesetzt am | genehmigter CR schaltet eingefrorene Schnittstellen frei | Summen; Toleranzprüfung (`status.changeTolerance`) und Hinweis bei lange unbewerteten Anträgen. Empfohlene Felder je Status über `changes.recommendedFor(status)` (Antragsfelder immer, dazu Bewertung bzw. Entscheidung) |
| Lieferanten (`/lieferanten`) · `suppliers` · `L-01` | Firma, Leistung, Vertrag/Bestellung, Volumen, Laufzeit, **ein** Ansprechpartner (Name + Kontakt, Text), intern verantwortlich (Stakeholder), Eskalationskontakt (Text), Jour-fixe-Rhythmus, Kanal, Notizen zur Zusammenarbeit; Checkliste `supplier_checklist` (Vorlage aus dem Handbuch) | Lieferungen; Personen beim Lieferanten als Stakeholder anlegen und per „Verknüpft mit“ (`S-…`) zuordnen | Ampel = schlechteste Ampel der Lieferungen (Dimension „Zulieferer“). Empfohlene Felder in `suppliers.RECOMMENDED`; dazu Hinweise zu Regeltermin, Vertragsende, Checkliste |
| Lieferungen (`/lieferungen`) · `deliveries` · `L-01.1` | Titel, Fälligkeit, Zusage, zuletzt nachgefragt, Status (bestellt, in Arbeit, geliefert, in Prüfung, abgenommen, verspätet, Mangel), Abnahmekriterien, Notizen, Ampel-Überschreibung | gehört fest zu einem Lieferanten (Code hängt an ihm) | Nachfrage-Fenster in `status.js`. Empfohlene Felder in `deliveries.DELIVERY_RECOMMENDED` (Fälligkeit nur bis zur Lieferung) |
| Mängel (`/maengel`) · `defects` · `MG-001` | Titel, gemeldet am, Nachbesserung bis, Status (offen, in Nachbesserung, behoben), Notizen | gehört fest zu einer Lieferung | Empfohlen: `deliveries.DEFECT_RECOMMENDED` (Frist) |
| Schnittstellen (`/schnittstellen`) · `interfaces` · `IF-01` | Name, Art, Anbieter, Konsument, Spezifikation (Link, Version, Status Entwurf/abgestimmt/eingefroren), Umsetzung (offen … getestet), testbar ab, verantwortlich, Zweck, Protokoll, Authentifizierung, Last, Fehlerverhalten, Testumgebung, Sicherheit, Datenschutz, Ansprechpartner (Text), Änderungsprozess, abgestimmt am/durch | Fragen | Eingefrorene Spezifikation nur mit genehmigter CR-ID änderbar. Empfohlene Felder über `interfaces.recommendedFor(spec_status)` (ab „abgestimmt“ plus Link und Abstimmungsdatum) |
| Schnittstellenfragen (`/fragen`) · `interface_questions` · `Q-001` | Frage, Adressat (Text), Frist, Status (offen, beantwortet), Antwort | optional einer Schnittstelle zugeordnet | Empfohlen je Status: `interfaces.Q_RECOMMENDED` |

### Verlauf
| Modul (Route) · Tabelle · ID | Inhalt / wichtige Felder | Beziehungen | Regeln und Grenzen |
|---|---|---|---|
| Besprechungen (`/besprechungen`) · `meetings` · `BP-001` | Titel, Datum, Uhrzeit, Ort, Leitung, Protokoll, Teilnehmer (Stakeholder über `meeting_attendees`, entschuldigt-Flag, plus Freitext), Verteiler, nächster Termin, Agenda, Ergebnisse, offene Punkte, Status (Entwurf, versendet, genehmigt), versendet am | Regeltermin (`event_id`); erzeugt Aufgaben/Entscheidungen/RAID | Übernahme nur über `meetings.createFromProtocol` (eine Transaktion, alles oder nichts); Protokollfrist in `status.js`. Empfohlene Felder in `meetings.RECOMMENDED` (Leitung, Verteiler, Ergebnisse; Ergebnisse erst ab dem Besprechungstag), Teilnehmer als eigener Hinweis. Übernahme-Tabelle für Aufgaben: Titel, erwartetes Ergebnis (`t_outcome`), Verantwortlicher, Frist. Anlegen aus einem Regeltermin belegt Titel, Leitung, Protokoll, Teilnehmer und Agenda (aus „Ziel / Agenda“) vor. Kein Versand. Druckansicht `/besprechungen/:id/druck` (`meetings.printModel`, Layout `layout-print.njk`): vor der Besprechung ohne Ergebnisse als Einladung mit Agenda, danach als Protokoll nach der Handbuch-Vorlage mit entstandenen Objekten und Einwandfrist; Teilnehmer ohne interne Kennung |
| Projekttagebuch (`/tagebuch`) · `diary_entries` · `TB-001` | Art Tag/Woche, Datum, Text; beim Wochenrückblick Ampel, Erreicht, Verfehlt, neue Risiken, Entscheidungen, nächste Woche, Stimmung; Ergänzungen/Korrekturen `diary_additions` | IDs im Text werden als Verweise erkannt | **Kein Bearbeiten**, nur ergänzen; Archivieren mit Begründung. Fehlende Wochenrückblicke: `status.missingWeekReviews` (laufende Woche ab Freitag fällig) |
| Statusberichte (`/statusberichte`) · `status_reports` · `SB-001` | Titel, Datum, Zeitraum, Version, Autor, Empfänger, Zusammenfassung, Erreicht, Geplant, Sonstiges, Kommentare, eingefrorener Datenstand (`snapshot`), versendet am | `previous_id` (Vorversion), Bericht des Kommunikationsplans | Unveränderlich (DB-Trigger); Korrektur = neue Version; Druckansicht |
| Abnahmen (`/abnahmen`) · `acceptances` · `AB-001` | Meilenstein, Datum, Auftragnehmer, Abnehmer, Teilnehmer, Grundlage, Ergebnis (offen, abgenommen, mit Mängeln, nicht abgenommen), Vorbehalt bis, Ablehnungsgrund, neuer Termin, Notizen; Positionen `acceptance_items` (Kriterien mit Ergebnis/Nachweis, Mängel mit Schwere, Frist, verantwortlich, behoben) | gehört fest zu einem Meilenstein | Ergebnis setzt den Meilensteinstatus. Empfohlene Felder je Ergebnis über `acceptances.recommendedFor(result)`; Kriterien, Mängel und Retro bleiben eigene Hinweise |
| Lessons Learned (`/lessons`) · `lessons` · `LL-001` | Art Lesson/Retro, Datum, Meilenstein, Kategorie, Titel, Was geschah, gut, schlecht, Ursache, gelernt, Empfehlung, nächste Schritte, Bereiche | optional Meilenstein | Empfohlene Felder je Art in `lessons.RECOMMENDED[kind]`; „weder gut noch schlecht“ (Retro) und „schlecht ohne Ursache“ (Erkenntnis) als eigene Hinweise |
| Kommunikationsplan (`/kommunikation/termine`, `/berichte`, `/stakeholder`) · `comm_events` `RT-01`, `comm_reports` `BR-01`, `comm_stakeholder` | Regeltermine (Rhythmus, Dauer, Teilnehmer, Zweck, Leitung, Protokoll, Ablage); Berichte (Empfänger, Rhythmus/Abstand in Tagen, Format, Absender, Vorlage, zuletzt versendet); je Stakeholder Informationsbedarf, Kanal, Rhythmus, verantwortlich | Besprechungen am Regeltermin; Statusberichte am Bericht | Fälligkeit `status.reportDue`. Empfohlene Felder in `comm.RECOMMENDED.event / .report / .stakeholder` |
| Glossar (`/glossar`) · `glossary` · `G-001` | Begriff, Definition, Bemerkung | — | Empfohlen: `glossary.RECOMMENDED` (Bedeutung); doppelte Begriffe als eigener Hinweis |

### Überblick und Cockpit
| Modul (Route) · Tabelle | Inhalt | Regeln und Grenzen |
|---|---|---|
| Dashboard (`/`, `/ampel/:dim`) · `status_overrides` | Projektampel mit Trend, Dimensionen Termine, Budget, Umfang, Ressourcen, Zulieferer, Gesamt; Überschreibung je Dimension mit Pflichtbegründung | Regeln in `status.js`, Signale aus `services/cockpit.js`; aufgehobene Überschreibungen bleiben als Verlauf |
| Lücken & Hinweise (`/luecken`) | Sammelt die `hints` aller Module (`services/gaps.js`) plus veraltete RAID-Prüfung, Nachfragen, fehlende Wochenrückblicke, fällige Berichte, Review/Backup | Keine eigene Fachlogik |
| Wochenreview (`/review`) · `review_runs` | Checkliste je Durchlauf, Ampel-Snapshot, Tagebuch-Entwurf | Ein offener Durchlauf je Projekt |
| Einarbeitung (`/einarbeitung`) · `handover`, `access_notes` | Übersicht aus den Modulen, Übergabeprotokoll (Vertretung), Fundorte von Zugängen | **Keine Passwörter**, `lib/secrets.js` warnt |
| Heads-up (`/heads-up`) · `heads_up` | Notizen fürs Dashboard, optional mit Ablaufdatum, erledigbar | — |
| Zeitleiste (`/zeitleiste`), Suche (`/suche`), Hilfe (`/hilfe`, `/hilfe/handbuch`) | Meilensteine × Monate plus Ereignisse; FTS5-Volltextsuche; Benutzerhandbuch | Siehe M6-Entscheidungen |
| Projekte (`/projekte`) · Registry `project_registry` in `app.db` | Projekte anlegen, wechseln, archivieren, exportieren und importieren (`*.plprojekt`, `services/transfer.js`) | Eine DB je Projekt, siehe „Datenhaltung“; Import siehe „Export und Import“ |

## Übergreifende Mechanismen
| Mechanismus | Wo | Kurz |
|---|---|---|
| Fachliche IDs | `services/ids.js` | `PRÄFIX-NNN` mit fester Stellenzahl je Präfix (`S`, `L`, `IF`, `M`, `RT`, `BR` zweistellig, sonst dreistellig); Zähler in `id_counters`, nie zurückgesetzt. Sonderfälle: `AP-2.1` (Zähler je Elternpaket), `L-01.1` (Zähler je Lieferant) |
| Verknüpft mit / Erwähnt in | `services/references.js` (REGISTRY), Tabelle `links`, `partials/_refs.njk` | Verknüpfen per Eingabe einer fachlichen ID auf der Detailseite (`POST /verknuepfungen`). „Verknüpft mit“ = ausgehende Links; „Erwähnt in“ = eingehende Links + IDs im Freitext (Spalten `text` der REGISTRY, Wortgrenze). Seiten ohne `_refs.njk`: Projektauftrag, Stakeholder, Review |
| Änderungsverlauf (Anzeige) | `services/auditview.js`, `routes/history.js` (`GET /verlauf/:type/:id`), `partials/_history.njk` + `_history_body.njk`, `views/verlauf.njk` | Aufklappbare Sektion auf jeder Detailseite (Route übergibt `historyRef: { type, id }`); lädt erst beim Öffnen per htmx (`toggle once`), ohne JavaScript eigene Seite. Je Aktion: Zeitpunkt (Ortszeit, Sekunden), Bearbeiter, Herkunft, Einträge „Angelegt/Geändert/Archiviert“ bzw. „Teilnehmer „…“ hinzugefügt“ mit Feld alt → neu. Werte lesbar: Verweise (`S-01 Name`), Datum, ja/nein, Ampel, Typen; lange Texte aufklappbar; Momentaufnahmen nur vermerkt. Mitausgelöste Änderungen an anderen Objekten derselben Aktion werden genannt (ab 10 Objekten zusammengefasst). Altbestand aus `change_log` vor Migration 010 mit Bearbeiter „Unbekannt“. Feld- und Tabellennamen: `FIELDS`, `BY_TABLE`, `TABLE_LABELS` (Test: jede Spalte benannt). Höchstens 300 Einträge je Objekt |
| Ausdrucke | `layout-print.njk`, `res.locals.printedAt`, `auditview.createdBy` | Kopfzeile auf **jeder** gedruckten Seite: Projekt · Dokument · „Gedruckt am TT.MM.JJJJ HH:MM von <Bearbeiter>“ (ohne Namen „Unbekannt …“). Statusbericht: „Verfasser“ (Feld, vorbelegt mit dem Bearbeiter, sonst Projektleitung) und „Gespeichert von … am …“ (Prüfprotokoll, auch auf der Detailseite). Protokoll: „Angelegt von … am …“; „Protokoll“ vorbelegt mit dem Bearbeiter, wenn der Regeltermin niemanden nennt |
| Altbestand Verlauf | Tabelle `change_log` (nur gelesen, `auditview.js`) | Wird seit M8 nicht mehr geschrieben; Einträge vor Migration 010 erscheinen im Verlauf mit „Unbekannt“. Services protokollieren nicht selbst; Information ohne eigene Spalte (z. B. welcher CR eine Änderung an einer eingefrorenen Spezifikation begründet) als Ereignis über `logAuditEvent` |
| Prüfprotokoll | `src/db/audit.js`, Tabelle `audit_log` (Migration 010), `scripts/gen-audit-triggers.js`, `test/audit.test.js` | **Jede** Änderung an Projektdaten per Trigger (Einfügen, Ändern, Löschen): `at` (UTC, ms), `actor`, `instance_id`, `action_id` (eine je Anfrage), `origin` (z. B. `POST /aufgaben/neu`, `Migration`, `npm run seed:demo`), `tbl`/`row_id`, `entity_type`/`entity_id` (Objekt, zu dem die Zeile gehört; Typen wie in REGISTRY, Teile wie Teilnehmer beim Elternobjekt), `changes` = `{"spalte": [alt, neu]}` nur für betroffene Spalten (`updated_at` allein erzeugt keinen Eintrag). Ohne Protokoll: `schema_migrations`, `meta`, `change_log`, `id_counters`, `search_index*`. Unveränderlich (Trigger). Kontext: SQL-Funktionen `audit_actor()` usw. lesen `db.audit` (registriert in `db/index.js`); der Manager teilt ein Objekt für alle Projekte, `userContext` setzt es je Anfrage (`manager.setAuditContext`), `withAudit` für Migrationen und Sonderfälle. Ereignisse ohne Datenänderung (`op = event`, z. B. Import) über `logAuditEvent`. **Folge:** Fremde Werkzeuge (SQLite-CLI, DB Browser) können Projektdaten nicht mehr ändern, die Funktionen fehlen dort |
| Register-Module | `services/register.js` + `routes/crud.js` (`mountRegister`) | Liste, Neu, Detail, Bearbeiten, Status (htmx), Archiv; Module liefern Schema, Anreicherung (Ampel, `hints`), Views |
| Formularfelder: Pflicht, empfohlen, optional | Makro `ui.field` (`required`, `recommended`, `placeholder`, `hint`) | Pflicht = Schema lehnt ab (Sternchen). Empfohlen = Speichern geht, fehlt es, meldet das Modul einen Hinweis; die Markierung kommt aus **derselben Liste** wie der Hinweis (Muster: `projects.RECOMMENDED` → `recommendedFields` → Template, Test vergleicht Markierung und Liste). Platzhalter nur für ein kurzes Beispiel („z. B. …“), die Regel steht im `hint` unter dem Feld. Hilfetexte je Seite nach dem Muster Wozu? · Wie mache ich es gut? · Beispiel (gut/weniger gut, aus dem Demo-Projekt). Test-Helfer `recommendedIn(html)` in `test/helpers.js`. **Falle:** `recommended` nur mit `true` oder gar nicht übergeben; das Makro prüft `=== true`, weil ein undefinierter Wert (Import `with context`) sonst auf die Kontextvariable `recommended` zurückfällt. Stand: umgesetzt in allen Modulen mit Formularen (Projektauftrag bis Glossar). Neue Module bitte nach demselben Muster anlegen: `_help.njk` je Modul, `RECOMMENDED` im Service, `recommended` im formModel, Test mit `recommendedIn`. **Ausnahme Projekttagebuch und Statusberichte:** Gespeicherte Einträge sind unveränderlich, daher nur Hilfetext, Platzhalter und `hint`, keine Markierung „empfohlen“ und keine Feld-Hinweise (Tests prüfen das) |
| Abschnitte abhängig von einem Feld | `public/js/app.js` (`applyShowIf`) | `data-show-if-field="kind" data-show-if-value="woche"` an einem Element blendet es aus, solange das gleichnamige Feld im selben Formular einen anderen Wert hat. Ohne JavaScript bleibt alles sichtbar. Einzelne Felder über `ui.field(…, showIf='kind=lesson')`. Genutzt im Tagebuch (Abschnitt Wochenrückblick; der Server verwirft die Felder bei Tageseinträgen) , bei Lessons Learned (Felder je Art), Abnahmen (Nachbesserung, Neutermin, Begründung je Ergebnis), Entscheidungen (Abschnitt „Überholt“) und Änderungsanträgen („Umgesetzt am“). Außer beim Tagebuch bleiben ausgeblendete Inhalte gespeichert |
| Bearbeiter | `services/appsettings.js`, Tabelle `app_settings` in `app.db`, `middleware/context.js` (`userContext`), `/einstellungen` | Name je Installation (nicht je Projekt) und zufällige Instanz-ID; `req.user` / `res.locals.user` = `{ name, instanceId }`. Leerer Name = Hinweis in der Seitenleiste, keine Sperre. Kennzeichnung, keine Authentifizierung |
| Archiv | Spalte `archived_at` | Soft-Delete; archivierte Objekte in der Archivansicht der Listen (z. B. `?archiv=1`), wiederherstellbar |
| Ampeln, Fristen, Überfälligkeit | `services/status.js` | Rein, „heute“ wird als Parameter übergeben. Die **Routen** ermitteln „heute“ per `todayIso()` (Echtzeit); Routentests mit festem Datum daher über `t.mock.timers.enable({ apis: ['Date'], now })` |
| Suche | Migration `008_search.sql`, `services/search.js` | FTS5-Index per Trigger je REGISTRY-Tabelle |
| Export und Import | `services/transfer.js`, `routes/transfer.js`, `manager.install` | Export = `VACUUM INTO` der Projekt-DB als `*.plprojekt` (+ `meta.exported_at`). Import: Upload roh (`application/octet-stream`, `public/js/app.js`, `form[data-upload]`) → `transfer.stage` prüft (SQLite-Kopf, `integrity_check`, Version ≤ Code, Schema exakt wie `migrate(…, {upTo})`, Projektzeile) und legt `data/import/<token>.plprojekt` ab → Vorschau → `transfer.commit` mit `neu` / `ueberschreiben` (vorher Sicherung) / `kopie` (neue UID). `manager.install` ersetzt atomar (`.import` → Umbenennen, alte Datei als `.previous` bis zum erfolgreichen Öffnen, WAL-Reste gelöscht). **Neue Migrationen brauchen keine Anpassung**, der Schemavergleich erzeugt die Referenz aus den Migrationsdateien |
| Neuer Objekttyp | — | REGISTRY, `nav.js`, Suche (Migration mit Triggern), Prüfprotokoll (`ENTITIES` in `db/audit.js`, Trigger per `node scripts/gen-audit-triggers.js <tabelle>` in dieselbe Migration), `_refs.njk` + `_history.njk` einbinden (`historyRef`), Feldnamen in `auditview.js`, diese Übersicht ergänzen. Neue Spalte → Trigger der Tabelle in der Migration neu anlegen (gleiches Skript) und Feldnamen ergänzen; `test/audit.test.js` und `test/auditview.test.js` melden beides |

## Verzeichnisstruktur
```
projekt-handbuch/        Fachliche Spezifikation (read-only)
src/
  server.js              Einstieg für npm start: Node-Version prüfen, start.js aufrufen, SIGINT/SIGTERM
  start.js               start(config) → { port, url, manager, close }: DB-Manager (Scan), listen auf 127.0.0.1 (Port 0 = frei), close mit Checkpoint
  app.js                 createApp({db, config}) – Middleware, Routen, Fehlerseiten
  config.js              Umgebungsvariablen (PORT, DATA_DIR, BACKUP_DIR, LOG_DIR)
  logger.js              Konsole + Datei mit Zeitstempel
  help.js                Texte der Hilfe-Seite (Bereichsbeschreibungen, Begriffe)
  db/                    index.js (open, PRAGMAs), migrate.js (+ SCHEMA_NEWER), manager.js (Registry + Projekt-DBs), meta.js
  services/              Fachlogik (ids, history, links, references, register, status, search, timeline, …)
  routes/                HTTP-Handler je Modul (crud.js: gemeinsame Register-Routen)
  middleware/            context.js (csrf, projekt-kontext, flash), errors.js (Fehlerseiten)
  lib/                   validate, format, url, secrets, highlight (Suchtreffer), markdown (Handbuch)
  views/                 Nunjucks: layout.njk, partials/, macros/, Modulordner
  nav.js                 Navigationsgruppen
migrations/              app/ (Registry) und project/ (Projektdaten): NNN_*.sql, nur vorwärts
public/                  css/app.css, js/app.js, vendor/htmx.min.js, icons.svg
scripts/                 backup.js (alle Projekte), seed-demo.js (Demo-Projekt), screenshots.js (README-Bilder), desktop.js (Electron ohne ELECTRON_RUN_AS_NODE), make-icon.js
desktop/main.js          Electron-Hülle (M9): Datenordner im Benutzerordner, freier Port, Zugangstoken, Menü, Beenden
build/                   icon.svg + icon.png (Quelle der Installer-Icons); dist/ = Build-Ergebnis (nicht im Git)
test/                    node:test
docs/                    architektur, annahmen, benutzerhandbuch, desktop (Build-Anleitung)
data/                    app.db (Registry, Einstellungen), projects/<uid>/project.db, backups/<uid>/, logs/ (nicht im Git)
```

## Schichten
Route (parsen, zod-validieren, Service aufrufen, rendern/redirect) → Service (Regeln, Transaktionen, Verlauf, IDs) → SQL (`node:sqlite` über die Hülle in `db/index.js`, synchron, Prepared Statements). Templates erhalten fertig berechnete Werte (z. B. `ampel`, `ueberfaellig`).

## Datenhaltung (M7)
```
data/app.db                              Registry: project_registry (uid, name, client, manager, Zeitraum, archived_at, …)
                                         und app_settings (user_name, instance_id; kein Cache, M8)
data/projects/<uid>/project.db           alle Fachdaten eines Projekts (project_id = 1), Tabelle meta (uid, demo)
data/backups/<uid>/project-….db          Sicherungen je Projekt
data/import/<token>.plprojekt            Zwischenablage hochgeladener Importdateien (nach 24 h entfernt)
```
Die Registry ist ein Cache; maßgeblich sind die Projekt-DBs. Ausnahme in `app.db`: `app_settings` (Bearbeitername, Instanz-ID) gehört zur Installation und ist nicht wiederherstellbar; bei Verlust wird der Name neu eingetragen und eine neue Instanz-ID vergeben. Der Scan beim Start (`manager.scan()`) ergänzt, aktualisiert und entfernt Einträge anhand der Ordner. Der Datenordner ist portabel.

## Datenmodell (Übersicht, wächst mit Meilensteinen)
Gilt je Projekt-DB (Migrationslinie `migrations/project/`, zusätzlich `009_meta.sql` mit der Tabelle `meta`).

Gemeinsam: jede Tabelle hat `id` (PK), `project_id` (FK), `created_at`, `updated_at`, `archived_at` (NULL = aktiv). Fachliche ID (`R-001`) steht in `code` (UNIQUE je Projekt).

| Gruppe | Tabellen | M |
|---|---|---|
| Kern | `projects`, `project_criteria`, `project_constraints`, `project_versions`, `id_counters`, `change_log`, `schema_migrations`, `settings` | 1 |
| Planung | `stakeholders`, `stakeholder_contacts`, `expectations`, `work_packages`, `wp_checklist` (Lieferobjekte + Abnahmekriterien, Spalte `kind`), `wp_dependencies`, `raci_columns`, `raci_cells`, `milestones`, `milestone_history` | 2 |
| Steuerung | `tasks`, `raid_items` (type = risk/assumption/issue/dependency), `decisions` (Migration 004) · `change_requests`, `suppliers`, `supplier_checklist`, `deliveries`, `defects`, `interfaces`, `interface_questions` (Migration 005) | 3 |
| Verlauf | `meetings`, `meeting_attendees`, `diary_entries`, `diary_additions`, `acceptances`, `acceptance_items`, `lessons`, `glossary`, `comm_events`, `comm_reports`, `comm_stakeholder` (Migration 006) | 4 |
| Cockpit | `status_overrides`, `status_reports`, `review_runs`, `handover`, `access_notes`, `heads_up` (Migration 007) | 5 |
| Suche | `search_index` (FTS5, virtuell; Trigger je Objekttabelle, Migration 008) | 6 |
| Prüfprotokoll | `audit_log` (Trigger je Tabelle, Migration 010) | 8 |

`links(project_id, from_type, from_id, to_type, to_id)` bildet allgemeine Verknüpfungen ab („Verknüpft mit“); „Erwähnt in“ ergibt sich aus der Umkehrabfrage plus Textverweisen auf IDs (`R-007` im Freitext).

```mermaid
erDiagram
  projects ||--o{ work_packages : hat
  projects ||--o{ milestones : hat
  projects ||--o{ stakeholders : hat
  work_packages ||--o{ raci_cells : "RACI"
  stakeholders ||--o{ raci_cells : "RACI"
  milestones ||--o{ milestone_history : Terminhistorie
  suppliers ||--o{ deliveries : liefert
  deliveries ||--o{ defects : Mängel
  meetings ||--o{ tasks : erzeugt
  meetings ||--o{ decisions : erzeugt
  meetings ||--o{ raid_items : erzeugt
  meetings ||--o{ meeting_attendees : Teilnehmer
  milestones ||--o{ acceptances : Abnahmen
  acceptances ||--o{ acceptance_items : "Kriterien und Mängel"
  diary_entries ||--o{ diary_additions : "Ergänzungen"
  projects ||--o{ change_log : Verlauf
```

## Designentscheidungen
| Entscheidung | Begründung |
|---|---|
| `node:sqlite` (synchron) statt better-sqlite3 | Keine native Zusatzbibliothek (kein Build, keine Prebuilds), FTS5 enthalten. `src/db/index.js` ergänzt `transaction()` (verschachtelt über Savepoints), `pragma()`, Array-Parameter und ignoriert unbenutzte Named-Parameter; Zeilen sind einfache Objekte |
| Express 5 + Nunjucks + htmx | Vorgabe; SSR hält Logik serverseitig, htmx genügt für Inline-Edits |
| Fachliche IDs in `code`, numerischer PK intern | Umbenennung/Verweise stabil, IDs nie wiederverwendet (Zähler in `id_counters`, auch nach Archivierung) |
| Ein `raid_items`-Typ-Tabelle statt vier | Gleiche Felder (Status, Verantwortlicher, Frist, geprüft), einfache Umwandlung Risiko → Issue und gemeinsame Listen |
| Soft-Delete (`archived_at`) | Vorgabe; verhindert ID-Wiederverwendung und verwaiste Verweise |
| Änderungsverlauf generisch (`change_log`, bis M8) | Ein Service für alle Objekte, Feld alt → neu, ohne Benutzer. Abgelöst durch das Prüfprotokoll (M8) |
| Datum als ISO-Text | Sortierbar, Vorgabe; Formatierung nur im Template-Filter `datum` |
| Eigener CSRF (Cookie + Header/Feld) | Keine Sessions nötig; SameSite=Strict, htmx sendet Header via `public/js/app.js` |
| CSP `script-src 'self'`, `style-src 'self'` | Vorgabe „keine Inline-Skripte“; htmx mit `includeIndicatorStyles:false`, `allowEval:false` |
| „Heute“ wird in Services injiziert | Deterministische Tests der Fristenlogik |
| Navigation zeigt nur gebaute Module | Kein Prototyp-Eindruck mit toten Links |

## Teststrategie
`node:test` + `supertest` gegen `createApp` mit einem Manager im Speichermodus (`createClient`, `appForDb`; Migrationen laufen real, je Projekt eine In-Memory-DB). `test/manager.test.js` und `test/portability.test.js` prüfen Registry, Scan, `SCHEMA_NEWER` und das Kopieren des Datenordners auf echten Dateien. Schwerpunkte: reine Fachlogik (Ampeln, Fristen, Risikowert, RACI-Prüfung, IDs, Terminhistorie), Migrationen (vorwärts, idempotent, Constraints), Routen (Anlegen/Bearbeiten/Archivieren inkl. CSRF), Berichtsgenerator, Suche (Typen, Archiv, Projekttrennung, gefährliche Eingaben, Umlaute, Indexpflege), Zeitleiste, Seed (Mindestmengen, `--force`, produktive DB unberührt), Fehlerseiten (404/403/500, htmx), Desktop (`start()` mit freiem Port und Checkpoint, Zugangssperre). Die Electron-Hülle selbst ist nicht automatisch getestet; nach Änderungen an `desktop/main.js` `npm run desktop` und einen Build (`npm run dist`) von Hand prüfen. `npm test` und `npm run lint` müssen grün sein, bevor ein Meilenstein committet wird.

## Anhang: Routen und Entscheidungen je Meilenstein
Chronologisch, neuester Meilenstein zuerst. Hier steht das *Warum*; den aktuellen Stand je Modul zeigt „Module im Überblick“.

### M9-Entscheidungen (Desktop-Anwendung)
Keine neuen Routen. Neue Middleware `accessGuard` (nur bei `config.accessToken`, also nur in der Desktop-Hülle).

| Entscheidung | Begründung |
|---|---|
| Electron statt Tauri oder Browser-Starter | Überall dieselbe Chromium-Engine: Drucken (`<thead>`-Kopfzeile, M8), Download, Upload und `<dialog>` verhalten sich wie bisher getestet. Tauri bräuchte Rust und drei verschiedene Webviews (WebKitGTK unter Linux), ein Browser-Starter hängt an einem installierten Chromium |
| Server im Electron-Hauptprozess, kein Kindprozess | Electron 45 bringt Node 24.22 mit `node:sqlite` (SQLite 3.54, FTS5, eigene Funktionen für das Prüfprotokoll) mit; geprüft. Ein Prozess, kein Port-Handshake, sauberes Beenden |
| `src/start.js` als gemeinsame Startfunktion | Einzige Änderung am Bestand: `npm start` und die Hülle starten identisch; Port 0 wählt einen freien Port; `close()` ist idempotent und schreibt den Checkpoint |
| Zufallstoken je Start als HttpOnly-Cookie `pl_access` | Ohne Login wäre der Server für jedes lokale Programm offen; das Token kennt nur das eigene Fenster. Im Browserbetrieb (`npm start`) bleibt alles wie bisher |
| Datenordner `<userData>/data` (`%APPDATA%\Projektleitung`, `~/Library/Application Support/Projektleitung`, `~/.config/Projektleitung`) | Programmordner ist nicht beschreibbar (Program Files, signierte `.app`, AppImage). `DATA_DIR` überschreibt weiter. Übernahme aus `./data` über Export/Import, kein Automatismus |
| Eine Instanz (`requestSingleInstanceLock`), Beenden beim Schließen des letzten Fensters (auch macOS) | Zwei Prozesse auf demselben Datenordner wären unsicher; ohne Fenster soll kein Server weiterlaufen |
| Fenster mit Sandbox, ohne Node; fremde Adressen im Systembrowser, Berechtigungen abgelehnt. Preload gibt nur `window.plDesktop.print()` frei (IPC nur vom Hauptfenster angenommen) | Die Seite ist eine normale Web-App; Electron-Zugriff nur für die Druckvorschau |
| Druckvorschau über `printToPDF` und Chromiums PDF-Betrachter in eigenem Fenster (`desktop/print.js`); `public/js/app.js` ruft sie statt `window.print()`, wenn `window.plDesktop` existiert | Electrons `print()` zeigt nur den Systemdialog ohne Vorschau, Chromiums Druckvorschau ist in Electron nicht verfügbar. `printToPDF` nutzt denselben Druckweg (Kopfzeile per `<thead>`, M8). Drucken aus der Vorschau druckt die Originalseite, nicht das PDF (zuverlässiger als der Druck aus dem PDF-Betrachter) |
| Fenstertitel mit Version aus `package.json`, nicht `app.getVersion()` | `app.getVersion()` liefert die Electron-Version, wenn Electron mit einem anderen Einstieg gestartet wird (Testskripte) |
| Ordner-Menüeinträge legen den Ordner vorher an | `shell.openPath` meldet einen fehlenden Ordner nur als Rückgabetext; der Sicherungsordner entsteht sonst erst mit der ersten Sicherung |
| Eigenes Kontextmenü (Ausschneiden/Kopieren/Einfügen, Rechtschreibung Deutsch) | Electron hat keines; die App besteht überwiegend aus Formularen |
| electron-builder, Ziele NSIS (pro Benutzer), DMG, AppImage + deb; `npmRebuild: false`; unsigniert | Keine nativen Module; Einzelnutzer, daher vorerst keine Zertifikate. Gebaut wird auf dem jeweiligen System (später GitHub Actions) |
| Zusätzlich portable Windows-Version als ZIP (nicht electron-builder `portable`), Daten in `Projektleitung-Daten` neben `Projektleitung.exe`, Chromium-Cache in `_electron/` darin. Portabel = gepackt unter Windows und kein `Uninstall Projektleitung.exe` daneben | Ohne Installationsrechte nutzbar, samt Daten mitnehmbar. Die Einzeldatei-Variante `portable` entpackt bei jedem Start rund 300 MB in den Temp-Ordner (gemessen 13 s Start); das ZIP startet wie die installierte Version (0,6 s). Das Deinstallationsprogramm des NSIS-Installers als Kennzeichen braucht keine eigene Markierungsdatei, die sonst auch im Installer landen würde. macOS-`.app` und AppImage sind ohnehin portabel |
| Keine automatischen Updates | Bräuchten einen Update-Server (Cloud ausgeschlossen); Update = neuen Installer ausführen, Daten bleiben im Benutzerordner |
| Icon aus dem „layers“-Zeichen der Kopfzeile, per Electron aus SVG gerendert | Kein zusätzliches Grafikpaket; `build/icon.png` eingecheckt, damit Builds nicht vom Rendern abhängen |

### Routen (M8)
`GET/POST /einstellungen` (Bearbeitername; ohne aktives Projekt erreichbar). `GET /verlauf/:type/:id` (Änderungsverlauf eines Objekts; mit `HX-Request` nur der Inhalt der Sektion, sonst eigene Seite; unbekannter Typ oder fehlendes Objekt → 404).

### M8-Entscheidungen
| Entscheidung | Begründung |
|---|---|
| Bearbeitername je Installation in `app.db` (`app_settings`), nicht je Projekt | Der Name beschreibt, wer diese Installation bedient; er wandert nicht mit einer exportierten Projektdatei mit |
| Zufällige Instanz-ID (16 Hexzeichen) per App-Migration 002 | Unterscheidet gleichnamige Bearbeiter auf verschiedenen Rechnern |
| Kein Login, kein Zwang: leerer Name = Hinweis in der Seitenleiste | Einzelnutzer-Werkzeug; der Name ist Kennzeichnung, keine Authentifizierung |
| Einträge speichern den Namen als Text-Schnappschuss (Altbestand „Unbekannt“ bei der Anzeige) | Name bleibt nach Export/Import und späterer Umbenennung korrekt |
| Kopfzeile als `<thead>` einer Rahmentabelle statt `position: fixed` oder `@page`-Randbereichen | Tabellenköpfe wiederholen Chromium und Firefox auf jeder Seite ohne Überlappung (geprüft per PDF aus Edge); `@page`-Inhalte bräuchten Inline-CSS (CSP). Keine Seitenzahlen |
| „Gespeichert von“ aus dem Prüfprotokoll, nicht als Spalte | Unveränderlich und auch nach Import korrekt (Name der anderen Instanz); keine Schemaänderung an den unveränderlichen Statusberichten |
| Verlauf lädt erst beim Aufklappen (htmx), Abfrage über Index `(entity_type, entity_id, id)` | Detailseiten bleiben gleich schnell, egal wie lang der Verlauf ist (Demo: rund 0,05 ms je Abfrage) |
| Mitausgelöste Änderungen anderer Objekte über die Aktions-ID | Z. B. Abnahme setzt Meilensteinstatus, Protokoll legt Aufgaben an: auf der auslösenden Seite sichtbar, ohne Daten doppelt zu speichern |
| Schreibaufrufe in `change_log` entfernt, Tabelle bleibt | Keine Doppelung neben dem Prüfprotokoll; der Altbestand bleibt lesbar (Migrationen nur vorwärts, keine Daten löschen). `transfer.lastChange` zieht zusätzlich `audit_log` heran (ohne Ereignisse), damit Änderungen an Teilen ohne eigenen Zeitstempel zählen. Die `LABELS`-Konstanten der Services bleiben als Feldlisten |
| Prüfprotokoll per Trigger statt Aufrufen im Code | Vollständig, auch für Hilfstabellen und künftige Codepfade; ein vergessener Aufruf ist nicht mehr möglich |
| Nur geänderte Spalten (`json_patch` entfernt unveränderte), beim Anlegen/Löschen alle befüllten | Rund 3–10 MB je Projektjahr statt 20–40 MB bei vollen Zeilen; „alt → neu“ direkt ablesbar. Demo-Projekt: 270 Einträge, rund 165 KB inkl. Index |
| Bearbeiter über eigene SQL-Funktionen statt Kontexttabelle | Trigger dürfen keine TEMP-Tabellen lesen; eine Kontexttabelle wäre selbst eine Änderung und könnte veralten |
| Trigger-SQL erzeugt (`db/audit.js`), in der Migration als fester Text; Test vergleicht mit dem Schema | „Migrationen nie ändern“ bleibt gültig, neue Spalten fallen sofort auf |
| `entity_type`/`entity_id` mit denselben Typen wie `change_log` und REGISTRY | Verlauf je Seite fragt Prüfprotokoll und Altbestand gleich ab |
| Import = Ereignis im Prüfprotokoll (wer, Modus, exportiert am/von/auf Instanz, Sicherung); Export schreibt `exported_by`/`exported_instance` in `meta` | Nachvollziehbar, woher ein Stand kommt; `lastChange` zählt `audit_log` nicht, die Warnung „vorhandener Stand ist neuer“ bleibt richtig |

### Routen (M7)
Export/Import: `GET /projekte/:uid/export` (Download `*.plprojekt`) · `POST /projekte/import` (Rohdaten, Antwort JSON `location` oder `error`) · `GET /projekte/import/:token` (Vorschau, Konfliktwarnung) · `POST /projekte/import/:token/neu|ueberschreiben|kopie|abbrechen`.
`/projekte` (Liste mit Registry-Daten, Fehlerzeile „Nicht lesbar“) · `/projekte/neu` · `POST /projekte` · `POST /projekte/:uid/wechseln|archivieren|wiederherstellen` (`:uid` = 16 Hexzeichen, sonst 404). Cookie `pid` enthält die UID.

### M7-Entscheidungen
| Entscheidung | Begründung |
|---|---|
| Eine Datenbank je Projekt (`data/projects/<uid>/project.db`), `data/app.db` nur als Registry | Backup, Weitergabe, Löschen und Fehlerfolgen je Projekt; physische Trennung statt nur `project_id` |
| `project_id` bleibt, in jeder Projekt-DB `1` | Services, SQL, Trigger und Tests bleiben unverändert (rund 180 Spalten, 229 Aufrufe) |
| Projekt-DB ist die Wahrheit, Registry ein wiederherstellbarer Cache (Scan beim Start, `refresh` nach Änderungen) | Absturz beim Anlegen, verlorene oder kopierte `app.db` kosten keine Daten |
| UID = 16 Hexzeichen, serverseitig erzeugt; Pfade nur über `manager.isUid` | Kein Projektname im Pfad, kein Path-Traversal, Groß-/Kleinschreibung unter Windows/Linux unkritisch |
| Zwei Migrationslinien (`migrations/app`, `migrations/project`); die alten Dateien 001–008 unverändert verschoben | „Nur vorwärts, nie ändern“ gilt je Linie; `009_meta.sql` ist neu |
| Migration beim ersten Öffnen im Prozess; defektes Projekt = Fehlerzeile statt Absturz | Ein beschädigtes Projekt blockiert die anderen nicht |
| `SCHEMA_NEWER`: Daten aus einer neueren Programmversion werden nicht geöffnet oder verändert | Portabilität zwischen Rechnern mit unterschiedlichem Repository-Stand |
| `manager.close()` mit `wal_checkpoint(TRUNCATE)` beim Beenden | `data/` lässt sich kopieren, ohne `-wal`-Dateien zu vergessen |
| Backup je Projekt in `BACKUP_DIR/<uid>/project-….db`, Registry wird nicht gesichert | Sicherungsalter und Hinweise gelten je Projekt; Registry ist wiederherstellbar |
| Demo ist ein normales Projekt (`meta.demo = 1`), `--force` ersetzt nur dieses | Kein eigener Datenordner, keine Umgebungsvariable zum Umschalten |
| Keine projektübergreifenden Funktionen (Suche, Portfolio) | Bewusst nicht gewünscht; die Registry cached deshalb keine Ampeln |
| Export = Projekt-DB mit eigener Endung `.plprojekt`, kein ZIP | Die DB beschreibt sich selbst (UID, Version, Zeitstempel); keine Zusatzbibliothek; ZIP erst bei Dateianhängen sinnvoll |
| Import zweistufig, UID bleibt erhalten; Konflikt → abbrechen / überschreiben (mit Sicherung) / Kopie | Bewusste Entscheidung des Nutzers; Überschreiben ohne Datenverlust rückgängig machbar; kein Merge |
| Schema der Importdatei muss exakt der Referenz aus `migrate(…, {upTo: version})` entsprechen; `trusted_schema = OFF`, `enableDefensive` | Fremde Datei: keine eingeschleusten Trigger/Views, Migration älterer Dateien bleibt möglich |
| Upload roh per `fetch` statt `multipart/form-data` | Keine neue Abhängigkeit (multer/busboy); `express.raw` mit Größengrenze |
| Import schreibt keinen Verlaufseintrag (außer bei Kopie: Namenszusatz) | „Zuletzt geändert“ bliebe sonst der Importzeitpunkt und verfälschte die Warnung „vorhandener Stand ist neuer“ |

### Routen (M6)
`/suche` (`?q`, `?typ`, `?archiv=1`) · `/zeitleiste` (`?typ` mehrfach, `?von`, `?bis`) · `/hilfe` (Einstieg) und `/hilfe/handbuch` (Benutzerhandbuch, aus `docs/benutzerhandbuch.md` gerendert) · Fehlerseiten 404/403/400/413/500. `npm run seed:demo` legt das Demo-Projekt als normales Projekt im Datenordner an (`--force` ersetzt nur das vorhandene Demo-Projekt).

### M6-Entscheidungen
| Entscheidung | Begründung |
|---|---|
| **Suchindex per Trigger** (`008_search.sql`: eine virtuelle FTS5-Tabelle `search_index` mit `project_id`, `type`, `ref_id`, `archived`, `code`, `title`, `body`; je Objekttabelle drei Trigger; einmalige Befüllung in der Migration) statt Hook in `register.js` | Nicht alle Schreibwege laufen über `register.js` (Protokollübernahme, Seed, Statusänderungen); der Index kann nicht am Datenstand vorbeigehen. Die Migration wurde aus der REGISTRY erzeugt; ein Test stellt sicher, dass jede REGISTRY-Tabelle Trigger hat |
| `services/search.js`: Eingabe → Wörter aus Buchstaben/Ziffern → `"wort"*` mit UND (Umlaut-Alternative `ae/oe/ue`); ID-Treffer zuerst über `references.resolveCode`; Treffertexte mit Steuerzeichen markiert, `lib/highlight.js` escaped und erzeugt erst danach `<mark>` (Nunjucks-Filter `mark`) | Kein SQL- oder HTML-Einschleusen; Details in Annahmen 61–63 |
| **Neue Objekttypen:** `references.js` (REGISTRY), `nav.js` und die Suche gemeinsam pflegen; für die Suche eine neue Migration mit Triggern für die neue Tabelle | Ein Typ ohne Trigger wäre nicht auffindbar (der Test `Index: jede REGISTRY-Tabelle …` schlägt dann an) |
| `services/timeline.js`: `collect` liest über Services/Tabellen, `compose` und `milestoneGrid` sind rein mit injiziertem „heute“. Darstellung als serverseitige Tabelle (Meilensteine × Monate) plus Ereignisliste, nur mit CSS-Klassen | Kein Frontend-Build, keine Inline-Styles, zugänglich, Status immer mit Symbol und Text |
| `scripts/seed-demo.js` exportiert `seedDemo(db, {today})` und `createDemoProject(manager)`; Aufbau nur über Services und `parseForm` | IDs, Verlauf, Verknüpfungen und Suchindex entstehen wie im Betrieb; Tests nutzen dieselbe Funktion auf einer In-Memory-Datenbank |
| `middleware/errors.js`: eine Stelle für alle Fehlerseiten; htmx-Fehler als Fragment (`HX-Retarget: #htmx-error`) | Kein doppelter Code in `app.js`; kein Stacktrace im Browser, Fehler-ID verbindet Seite und Protokoll |
| Benutzerhandbuch als Markdown-Datei in `docs/`, zur Laufzeit mit `lib/markdown.js` gerendert (mtime-Cache) | Ein Stand für Datei und Anwendung, keine neue Abhängigkeit; der Renderer escaped zuerst und erlaubt nur sichere Links |

### Routen (M5)
`/` Dashboard (Projektampel mit Trend, Karten, Heads-up, Sicherungshinweis) · `/ampel/:dim` (gesamt, termine, budget, umfang, ressourcen, zulieferer) mit `POST …/ueberschreiben|aufheben` · `/luecken` (`?modul`, `?q`) · `/statusberichte` (`?q`, `?ampel`, `?aktuell=1`, `?archiv=1`, Sortierung), `/statusberichte/neu` (`?basis=ID` = neue Version), `/statusberichte/:id`, `/:id/druck`, `POST /:id/archivieren|wiederherstellen` (kein Bearbeiten) · `/review`, `POST /review/start`, `POST /review/:id/punkt|abschliessen`, `GET /review/:id`; der Abschluss leitet auf `/tagebuch/neu?art=woche&review=ID` · `/einarbeitung` mit `/einarbeitung/uebergabe/neu|:id/bearbeiten|archivieren|wiederherstellen` und `/einarbeitung/zugaenge/…` · `/heads-up` (`?ansicht`, `POST /:id/erledigt|bearbeiten|archivieren|wiederherstellen`). `npm run backup` sichert nach `BACKUP_DIR`.

### M5-Entscheidungen
| Entscheidung | Begründung |
|---|---|
| Eine Migration `007_cockpit.sql` mit allen sechs Tabellen. `status_overrides` nutzt `ended_at` statt `archived_at` (aufgehobene bleiben als Verlauf, je Dimension höchstens eine aktive per Partial-Unique-Index). `status_reports.snapshot` (JSON) friert den Datenstand ein, ein Datenbank-Trigger verbietet jede Änderung außer `archived_at` | Gespeicherte Berichte sind unveränderlich, auch gegen Programmierfehler abgesichert |
| Ampelregeln rein in `status.js` (`termineAmpel`, `budgetAmpel`, `umfangAmpel`, `ressourcenAmpel`, `zuliefererAmpel`, `overallAmpel`, `applyOverride`, `ampelTrend`); `services/cockpit.js` sammelt nur die Signale aus den Modulen | Regeln testbar mit festem „heute“ |
| Trend vergleicht mit dem neueren von: letztem gespeicherten Statusbericht, letzter abgeschlossener Review (Ampel-Snapshot) | Handbuch: Trend gegenüber letzter Woche |
| `services/gaps.js` ruft die `listItems` der Module auf und sammelt deren `hints` (plus veraltete RAID-Prüfung, Lieferungs-Nachfrage, fehlende Wochenrückblicke, fällige Berichte, Review/Backup) | Keine neue Fachlogik, jeder Eintrag verlinkt aufs Objekt |
| Statusbericht `SB-001`: Korrektur = neuer Bericht mit `previous_id` und Version+1; der Datenstand wird beim Speichern serverseitig erzeugt; der Vergleichsstand für „Veränderung seit letztem Bericht“ bleibt bei Korrekturen der des Originals. Druckansicht = eigene Route mit schlankem Layout (`layout-print.njk`) und `@media print` | Nachweisbarkeit, kein Inline-CSS |
| Review-Assistent: ein offener Durchlauf je Projekt; der Abschluss speichert Datum, Ampel-Snapshot und Tagebuch-Entwurf (`review_runs.draft`), das Tagebuchformular wird per `?review=ID` vorbelegt | Entwurf bleibt editierbar; das Tagebuch bleibt append-only |
| Einarbeitung: Übersicht wird zur Laufzeit aus den Modulen zusammengestellt, gespeichert werden nur Übergabeprotokoll (`handover`) und Fundorte (`access_notes`). `lib/secrets.js` warnt bei passwortähnlichen Eingaben (Hinweis, keine Sperre, der Wert wird nie in der Meldung wiederholt) | Keine Passwörter speichern |
| Backup per `VACUUM INTO` (`services/backup.js`, `scripts/backup.js`); das Dashboard liest das Datum aus dem Dateinamen in `BACKUP_DIR` | Konsistent auch bei laufender App |
| `services/reviewlog.js` (nur `lastCompletedOn`) trennt Cockpit/Lücken vom Review-Service | Vermeidet zyklische Abhängigkeit |

### Routen (M4)
`/besprechungen` (Sicht `?sicht=zu-versenden`, Filter Status/Regeltermin) · `/besprechungen/neu|:id|:id/bearbeiten|status|archivieren|wiederherstellen` · `GET|POST /besprechungen/:id/uebernehmen` (Protokoll → Aufgaben, Entscheidungen, RAID) · `/tagebuch` (`?art=tag|woche`, `?q`) · `/tagebuch/neu|:id` · `POST /tagebuch/:id/ergaenzen|archivieren|wiederherstellen` (kein Bearbeiten, kein Löschen) · `/abnahmen` (Filter Ergebnis/Meilenstein, `?gruppe=meilenstein`) · `/abnahmen/neu?meilenstein=ID|:id|:id/bearbeiten|status|archivieren|wiederherstellen` · `POST /abnahmen/:id/pruefung|kriterien|maengel`, `…/maengel/:iid/behoben`, `…/positionen/:iid/entfernen` · `/lessons` (`?art=lesson|retro`, `?gruppe=meilenstein`) mit den Register-Routen · `/kommunikation` → `/kommunikation/termine` (Regeltermine) · `/kommunikation/berichte` (+ `POST …/:id/versendet`) · `/kommunikation/stakeholder` (+ `GET|POST …/:sid`) · `/glossar` (`?q`, `?buchstabe`). Alle Register-Module haben zusätzlich `/neu`, `/:id`, `/:id/bearbeiten`, `/:id/archivieren`, `/:id/wiederherstellen`.

### M4-Entscheidungen
| Entscheidung | Begründung |
|---|---|
| `better-sqlite3` ersetzt durch das in Node enthaltene `node:sqlite`; die Hülle in `src/db/index.js` liefert `transaction()` (verschachtelt über Savepoints), `pragma()`, Array-/Named-Parameter und einfache Zeilenobjekte | Keine native Zusatzbibliothek, Services und Tests blieben unverändert; FTS5 ist enthalten (M6) |
| Eine Migration `006_verlauf.sql` für alle Verlaufstabellen. Zusätzlich zur Planung: `meeting_attendees` (Stakeholder-Teilnehmer je Protokoll, Freitext bleibt am Protokoll) und `diary_additions` (Ergänzungen/Korrekturen zu Tagebucheinträgen) | Teilnehmer aus den Stakeholdern brauchen eine Zuordnungstabelle; „nur ergänzbar“ heißt: Zusätze mit Zeitstempel in eigener Tabelle, der Eintrag selbst wird nie geändert |
| Protokoll → Aufgaben, Entscheidungen, RAID: `meetings.parseProtocolRows` prüft **alle** Zeilen mit den Schemas der Zielmodule (nichts wird geschrieben), `applyProtocolRows` legt alles in einer Transaktion über `tasks.create`, `decisions.create`, `raid.create` an und verknüpft über `references.linkByCode` (Objekt → Protokoll, Verlauf an beiden Seiten) | Alles oder nichts, keine duplizierte Fachlogik. Das Formular nutzt parallele Felder (`t_title[]` …) und ein `<template>`, das `public/js/app.js` per `data-action="add-row"` klont (kein Inline-JS) |
| Tagebuch ohne Änderungsfunktion im Service und ohne Bearbeiten-Route; Archivieren verlangt eine Begründung (`archive_reason`) | Handbuch: „nicht nachträglich umgeschrieben, sondern ergänzt“. Das ist als Regel testbar (Route liefert 404, Service hat kein `update`) |
| Abnahme setzt den Meilensteinstatus ausschließlich über `status.milestoneStatusFor` und `milestones.setStatus` (Verlauf am Meilenstein und an der Abnahme) | Eine zentrale Zuordnung (Annahme 36), keine zweite Statuslogik. Der Meilenstein einer Abnahme steht nach dem Anlegen fest |
| Fällige Berichte, fehlende Wochenrückblicke und die Protokollfrist (`reportDue`, `missingWeekReviews`, `protocolState`) stehen in `services/status.js`, rein und mit injiziertem „heute“ | Eine Stelle, deterministisch testbar; M5 (Cockpit) kann dieselben Regeln nutzen (`comm.dueReports`) |
| Neue Objekttypen in der REGISTRY: `meeting`, `diary_entry`, `acceptance`, `lesson`, `comm_event`, `comm_report`, `glossary_term`; `titleFn(row, db)` für zusammengesetzte Titel; `references.extractRefs` erkennt IDs im Text (Tagebuch-Verweise) | „Verknüpft mit / Erwähnt in“ funktionieren für alle neuen Seiten ohne Sonderfall |
| Kommunikationsplan: drei Ansichten mit je eigenem Router (`mountRegister` braucht pro Router ein `router.param('id')`) | Wiederverwendung des Register-Musters für Regeltermine und Berichte; Stakeholder-Kommunikation ist eine Zeile je Stakeholder (`comm_stakeholder`), Änderungen stehen im Verlauf des Stakeholders |
| Glossar und Lessons ohne Sonderstrukturen (normale Tabellen, Suche als einfache Textsuche über `matchesText`) | Die globale FTS5-Suche (M6) kann sie ohne Umbau aufnehmen |

### Routen (M3)
`/aufgaben` (Sichten per `?sicht=heute|14tage|blockiert|verantwortlich`) · `/raid?typ=risk|assumption|issue|dependency` (`POST /raid/:id/geprueft`, `/raid/:id/umwandeln`) · `/entscheidungen?ansicht=offen|getroffen|ersetzt|alle` · `/aenderungen` (mit Summen) · `/lieferanten` (+ `/lieferanten/checkliste/:iid/umschalten`) · `/lieferungen` (`POST …/:id/nachgefragt`) · `/maengel` · `/schnittstellen` (`POST …/:id/spezifikation`) · `/fragen` · `POST /verknuepfungen`, `/verknuepfungen/:id/entfernen`. Jedes Register-Modul hat zusätzlich `/neu`, `/:id`, `/:id/bearbeiten`, `/:id/status`, `/:id/archivieren`, `/:id/wiederherstellen`. Filter, Sortierung (`sort`, `dir`) und Sicht stehen in der URL.

### M3-Entscheidungen
| Entscheidung | Begründung |
|---|---|
| `services/register.js` (Lesen, Anlegen, Teiländerung mit Verlauf, Archiv) und `routes/crud.js` (Liste, Neu, Detail, Bearbeiten, Status, Archiv) tragen alle Register-Module; Module liefern nur Schema, Anreicherung (Ampel, Hinweise) und Views | Sieben neue Module ohne Copy-and-paste, einheitliches Verhalten (Verlauf, Soft-Delete, htmx-Neurendern) |
| Verknüpfungen zentral in `services/references.js` mit Registry (Typ → Tabelle, URL, Freitextspalten); Eingabe per fachlicher ID (`R-007`, `AP-2.1`, `L-01.1`) | Ein Eingabeweg für alle Typen, neue Typen brauchen nur einen Registry-Eintrag. „Verknüpft mit“ = ausgehende Links, „Erwähnt in“ = eingehende Links + Textverweise auf die ID (Wortgrenze) |
| Eine Tabelle `raid_items` mit `type`, Status je Typ im Service geprüft | Gleiche Felder und Listenlogik, Umwandlung Risiko → Issue ist ein Insert plus Link; `CHECK` erlaubt die Vereinigungsmenge der Status |
| Risikowert, Einstufung, Prüfwarnung, Abhängigkeits-, Lieferungs- und Schnittstellenampel, Nachfrage-Fenster, Toleranzprüfung in `services/status.js` (rein, `today` injiziert) | Eine Stelle, deterministisch testbar |
| Eingefrorene Schnittstellenspezifikation: Änderung nur mit genehmigter CR-ID (harte Prüfung, ergänzt Verknüpfung und Verlauf) | Handbuch: „eingefroren (Änderung nur per CR)“ |
| Lieferant (bei Lieferungen) und Lieferung (bei Mängeln) sind nach dem Anlegen fest zugeordnet | Die Lieferungsnummer `L-01.x` hängt am Lieferanten, IDs bleiben stabil |
| Lieferanten-Ampel = schlechteste Ampel seiner Lieferungen (`deliveryStats`) | Vorbereitung für die Dimension „Zulieferer“ im Dashboard (M5) |
| „… dazu anlegen“ (`?von=typ:id`) legt Aufgaben und Entscheidungen mit Rückverweis an | Vorbereitung für Protokoll → Aufgaben/Entscheidungen (M4) |

### Routen (M2)
`/stakeholder` (Register, Filter/Sortierung in der URL) · `/stakeholder/matrix` · `/stakeholder/erwartungen` · `/stakeholder/neu|:id|:id/bearbeiten|archivieren|wiederherstellen|kontakt|erwartungen` · `/arbeitspakete` (Baum, htmx-Statuswechsel) · `/arbeitspakete/neu|:id|:id/bearbeiten|status|checkliste|abhaengigkeiten|archivieren|wiederherstellen` · `/raci` (Zelle `POST /raci/zelle/:wp/:col`, Spalten) · `/meilensteine` · `/meilensteine/historie` · `/meilensteine/neu|:id|:id/bearbeiten|status|arbeitspakete`.

### M2-Entscheidungen
| Entscheidung | Begründung |
|---|---|
| Verantwortlicher (A) und Ausführende (R) eines Arbeitspakets kommen ausschließlich aus der RACI-Matrix | Eine Quelle der Wahrheit, keine Synchronisation |
| Arbeitspaket-Codes hierarchisch (`AP-2.1`), Zähler je Elternpaket in `id_counters`; Code bleibt beim Umhängen stabil | IDs nie wiederverwendet, Verweise bleiben gültig |
| Aufwand und Fortschritt von Elternpaketen werden aus den Blättern summiert (`wptree.rollup`), Fortschritt nach Plan-Aufwand gewichtet | Keine doppelte Pflege |
| Meilenstein ↔ Arbeitspaket über die allgemeine Tabelle `links` | Vorbereitung für „Verknüpft mit / Erwähnt in“ |
| Checklisten als eine Tabelle `wp_checklist` mit `kind` statt zwei Tabellen | Gleiche Felder, ein Code-Pfad |
| Inline-Statuswechsel rendert per htmx die ganze Liste neu (Filter aus `HX-Current-URL`), Detailseiten laden per `HX-Refresh` neu | Abgeleitete Werte (Ampel, Summen) bleiben konsistent |
| Prüf-/Ampellogik in `services/status.js` (rein, `today` injiziert), RACI-Prüfung in `services/raci.js` | Testbar, zentral |

### Routen (M1)
`GET /` Startseite/Dashboard-Rahmen · `GET/POST /projekt` (Stammdaten anzeigen/bearbeiten) · `POST /projekt/kriterien…`, `/projekt/rahmen…` · `GET/POST /projekte`, `/projekte/neu`, `POST /projekte/:id/wechseln|archivieren|wiederherstellen` · `GET /hilfe` · `GET /health`. Weitere Routen werden je Meilenstein ergänzt.
