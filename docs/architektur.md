# Architektur

Projektleitungs-Cockpit als **Client-Server-Anwendung** für mehrere Benutzer: Node.js-Server (nur eingebaute Module, SQLite) auf einem internen Rechner hinter einem Reverse Proxy, Oberfläche im Browser. Die Fachlogik läuft im Browser; der Server speichert, prüft und verwaltet Benutzer. (Bis 2026-12-15 PWA mit IndexedDB auf GitHub Pages.) Fachliche Grundlage: `projekt-handbuch/` (nie verändern). Bedienung: `app/benutzerhandbuch.md` (in der App unter Hilfe → Benutzerhandbuch). Annahmen: `docs/annahmen.md`.

## Überblick

```
server/                   Node.js-Server, nur eingebaute Module (node:http, node:sqlite, node:crypto)
  server.mjs              HTTP, Routen unter api/, Auslieferung von app/, Kommandozeile (reset-password)
  projects.mjs            Projekte laden/speichern, Revision und Konflikt, Prüfungen, Bearbeiter, Import
  auth.mjs                Benutzer, Rollen, Passwort-Hash (scrypt), Sitzungen (Cookie)
  database.mjs            SQLite-Schema, Transaktionen
app/                      Browser-Oberfläche, vom Server ausgeliefert (kein Build)
  index.html              lädt Vue, Vue Router, CSS, js/main.mjs
  benutzerhandbuch.md     Handbuch, zur Laufzeit gerendert
  vendor/                 vue.global.prod.js, vue-router.global.prod.js
  js/core/                Datenkern: schema (auch vom Server genutzt), backend (API), store, transfer
  js/lib/                 reine Helfer: Datum/Zahlen, Validierung, Markdown, Geheimnis-Warnung …
  js/logic/               Fachlogik je Modul (ohne Vue/DOM, in Node testbar)
  js/ui/                  gemeinsame Komponenten (Badges, Felder, Formular-Rahmen, Verlauf, Druck)
  js/views/               Seiten je Modul, exportieren `routes` (dazu login, account)
  js/help/                Hilfetexte (Seitenhilfen, Hilfe-Übersicht)
  js/main.mjs, shell.mjs, nav.mjs, modules.mjs, context.mjs, forms.mjs
scripts/                  make-icons
test/                     node:test (Logik, Store, Server-Module auf SQLite im Speicher, Export/Import, App-Dateien)
e2e/                      Playwright (Oberfläche in Chromium gegen den echten Server)
.github/workflows/ci.yml  lint + test bei jedem Push
```

## Schichten

| Schicht | Aufgabe | Regeln |
|---|---|---|
| `views/*.mjs` | Vue-Komponenten (Options-API, Templates als `/*html*/`-Strings), Routen | Keine Fachlogik; lesen über Logikmodule bzw. `store.all/active/get/where`, schreiben nur über Logikfunktionen |
| `logic/*.mjs` | Fachregeln, Listen, Hinweise, Ampeln, Anlegen/Ändern | Synchron, ohne Vue/DOM; „heute“ als Parameter (`store.today()` in den Views); Schreiben nur in `store.action(herkunft, fn)` |
| `core/store.mjs` | Projekt im Speicher (Vue-`reactive`), Aktionen, Rückrollen, Persistenz, Prüfprotokoll, IDs, Konflikte | Einziger Nutzer des Backends für Projektdaten |
| `core/backend.mjs` | HTTP-Zugriff auf `api/` (relativ) | Fehler mit deutscher Meldung und `status`; 401 → neu laden (Anmeldung) |
| `server/projects.mjs` | Speichern der Änderungssätze, Revision, Prüfungen, Prüfprotokoll-Bearbeiter | Keine Fachlogik; synchron auf SQLite |
| `server/auth.mjs` | Benutzer, Rollen, Sitzungen | Hashes verlassen den Server nie |

Reaktivität: `context.mjs` erzeugt den Store mit `Vue.reactive`; abgeleitete Ansichten hängen an `store.state.revision` (zählt jede Aktion). Änderungen anderer Benutzer (und anderer Tabs): `context.startSync` ruft alle 15 s (und beim Sichtbarwerden des Tabs) `store.refresh()`; ist die Revision des geöffneten Projekts auf dem Server höher, wird es neu geladen und ein Hinweis gezeigt.

## Datenhaltung

SQLite-Datei auf dem Server (`PL_DB`, Standard `data/projektleitung.db`):

| Tabelle | Schlüssel | Inhalt |
|---|---|---|
| `project` | `uid` | `revision` (zählt jede gespeicherte Aktion), `data` = Metadaten als JSON: `counters` (ID-Zähler), `seq` (numerische IDs je Tabelle), `schema`, `demo`, `created_at`, `updated_at`, `updated_by`, `last_export_at`, gespiegelte Kopfdaten (Name, Auftraggeber, PL, Zeitraum, archiviert; der Server spiegelt sie selbst aus der Projektzeile) |
| `row` | `(p, t, id)` | alle Fachzeilen: `p` = Projekt-UID, `t` = Tabelle, `id` = numerische ID, `data` = Zeile als JSON |
| `audit` | `seq` (fortlaufend), Indizes `(p, entity_type, entity_id)`, `(p, action_id)` | Prüfprotokoll, nur hinzufügen |
| `user` | `id`, `name` eindeutig | Benutzername, Anzeigename, Rolle (`admin`/`author`), scrypt-Hash |
| `session` | `token` | Sitzungen (30 Tage) |

Ein geöffnetes Projekt liegt **vollständig im Browser-Speicher** (`store.state.project.tables`), Lesen ist synchron. `store.action(origin, fn)` sammelt alle Änderungen; wirft `fn`, rollt der Store Zeilen, Zähler und Sequenzen zurück. Danach schickt er **einen** Änderungssatz an den Server (asynchron in einer Warteschlange, `store.flush()` wartet): `{ base, puts, dels, audit, meta: { counters, seq, updated_at } }`. Der Server schreibt ihn in **einer** SQLite-Transaktion. Verschachtelte Aktionen laufen in der äußeren mit.

**Konflikte (nur melden):** `base` ist die Revision, auf der die Aktion beruht. Weicht sie von der gespeicherten ab, antwortet der Server 409 („… inzwischen von <Name> geändert …“). Der Store erhöht dann seine Epoche (noch wartende Änderungssätze verfallen), lädt das Projekt neu und setzt `state.conflict`; die Oberfläche zeigt „Änderung nicht gespeichert“. Andere Fehler (Server nicht erreichbar) → `state.saveError`, ebenfalls neu laden. Kein Zusammenführen.

**Prüfungen auf dem Server:** bekannte Tabellen, Zeilen mit numerischer ID, gültige Feldnamen, Zähler als nichtnegative ganze Zahlen, `IMMUTABLE` (unveränderliche Tabellen nur in erlaubten Feldern ändern, nie löschen). Fachregeln prüft der Server nicht.

Tabellen eines Projekts: `ENTITIES` in `core/schema.mjs` (mit Zuordnung jeder Tabelle zum Objekt für das Prüfprotokoll). Datenformat-Version `SCHEMA_VERSION`; ändert sich die Struktur, Version erhöhen und Migration in `MIGRATIONS` ergänzen (läuft beim Öffnen – der Browser migriert und schreibt per `migrate` zurück – und beim Import).

## Server-API

Alle Pfade relativ unter `api/` (der Server findet `/api/` auch hinter einem Unterpfad). Alles außer `login`/`logout` braucht eine Sitzung (HttpOnly-Cookie `pl_session`, `SameSite=Strict`, mit `PL_COOKIE_SECURE=1` zusätzlich `Secure`). Schreibende Anfragen (auch `DELETE`) müssen `Content-Type: application/json` tragen (CSRF-Schutz). Fehler: `{ error: '<deutsche Meldung>' }` mit 400/401/403/404/409/413/415.

| Route | Zweck |
|---|---|
| `POST login`, `POST logout`, `GET me`, `POST password` | Sitzung, eigenes Passwort (beendet andere Sitzungen) |
| `GET/POST users`, `DELETE users/:id` | Benutzerverwaltung (nur `admin`; letzter Administrator bleibt) |
| `GET projects`, `POST projects` | Projektliste (Metadaten mit Revision), leeres Projekt anlegen |
| `GET/PUT/DELETE projects/:uid` | Projekt laden, vollständig ersetzen (Import, Revision + 1), löschen |
| `POST projects/:uid/commit` | Änderungssatz einer Aktion (409 bei veralteter Revision) |
| `POST projects/:uid/meta` | Zeitpunkt des letzten Exports (keine neue Revision) |
| `POST projects/:uid/migrate` | Tabellen nach Schema-Migration ersetzen |
| `GET projects/:uid/audit[?type=&id=\|?action=]` | Prüfprotokoll (älteste zuerst, mit `seq`) |

## Module im Überblick
Je Objekttyp. „Stakeholder-Feld“ = Auswahl aus den Stakeholdern (ID), sonst Freitext. Felder `id`, `code`, `created_at`, `updated_at`, `archived_at` sind weggelassen.

### Planung
| Modul (Route) · Tabelle · ID | Inhalt / wichtige Felder | Beziehungen | Regeln und Grenzen |
|---|---|---|---|
| Projektauftrag (`/projekt`) · `projects` · keine ID | Name, Auftraggeber, PL, Vertretung, Zeitraum, Budget gesamt/extern, interner Aufwand (PT), Freigabe (Datum, durch), Hintergrund, Hauptziel, Scope in/out, Toleranzen (Tage, Budget-%), Dokumentversion; dazu `project_criteria` (Erfolgskriterien: Kriterium, Messgröße, Zielwert, Methode), `project_constraints` (Rahmenbedingungen je Bereich), `project_versions` (Versionshistorie) | eine Zeile je Projekt (`id` = 1); Name, Auftraggeber, PL, Zeitraum und Archiv werden in die Projektliste gespiegelt | Keine Detailseite in der REGISTRY, also keine Verknüpfungen. Empfohlene Felder in `projects.RECOMMENDED` (plus Kriterien/Rahmenbedingungen); `projects.hints` speist „Lücken & Hinweise“ (Modul `projekt`) und den Kasten „Noch offen“ |
| Stakeholder (`/stakeholder`, `/matrix`, `/erwartungen`) · `stakeholders` · `S-01` | Name, Funktion/Bereich, Rolle, Telefon, E-Mail, Einfluss und Interesse (H/M/N), Haltung (+/0/−), Erwartung, Befürchtung, Strategie, Kontaktverantwortlicher (Text), Kontaktrhythmus (Tage), letzter/nächster Kontakt, Kontaktnotiz; Kontaktprotokoll `stakeholder_contacts`, Erwartungen `expectations` (offen/in Klärung/erfüllt/abgelehnt) | Wird als Stakeholder-Feld genutzt von: Aufgaben, RAID, Entscheidungen (Entscheider), Änderungen (Entscheider), Meilensteinen (verantwortlich, Abnahme durch), Lieferanten (intern verantwortlich), Schnittstellen, Berichten (Absender), Abnahme-Mängeln, Besprechungsteilnehmern, RACI-Spalten, Kommunikation je Stakeholder (`comm_stakeholder`) | Detailseite hat eigenen Änderungsverlauf, aber **kein „Verknüpft mit / Erwähnt in“** (Verknüpfungen nur von der Gegenseite sichtbar). Kein Feld für Firma/Organisation (→ Funktion/Bereich). Kontaktrhythmus erzeugt Fälligkeiten im Cockpit. Empfohlene Felder in `stakeholders.RECOMMENDED`; `stakeholders.hints` (plus „skeptisch ohne Befürchtung“) speist „Lücken & Hinweise“ und den Kasten „Noch offen“ |
| Arbeitspakete (`/arbeitspakete`) · `work_packages` · `AP-1`, `AP-2.1` | Titel, Start/Ende, Aufwand Plan/Ist/Rest, Status (offen, in Arbeit, blockiert, in Abnahme, erledigt, abgebrochen), Fortschritt %, Ziel, Eingangsvoraussetzungen, offene Punkte, Risiken, Ampel-Überschreibung mit Begründung; Checkliste `wp_checklist` (Lieferobjekte und Abnahmekriterien), Abhängigkeiten `wp_dependencies` | Baum über `parent_id`; R/A nur aus der RACI-Matrix; Meilensteine über `links` | Code hierarchisch, bleibt beim Umhängen stabil. Elternpakete summieren Aufwand/Fortschritt aus den Blättern (`wptree.rollup`). Empfohlene Felder in `workpackages.RECOMMENDED` (nur Blätter); `hintsFor` ergänzt „kein A in der RACI-Matrix“ und Überschneidung mit Vorgängern |
| RACI-Matrix (`/raci`) · `raci_columns`, `raci_cells` · keine ID | Zeilen = Arbeitspakete, Spalten = Stakeholder oder freie Rolle, Werte R, A, A/R, C, I | Arbeitspaket × Spalte | Prüfung je Zeile in `logic/raci.mjs`: genau ein A, mindestens ein R |
| Meilensteine (`/meilensteine`, `/historie`) · `milestones` · `M-01` | Titel, Plan- und Prognosetermin, Status (offen, in Arbeit, in Abnahme, abgenommen, abgebrochen), verantwortlich, Abnahme durch, Abnahmekriterien, Notizen, Ampel-Überschreibung; Terminhistorie `milestone_history` (jede Verschiebung mit Begründung, genehmigt durch) | Arbeitspakete (Voraussetzungen) über `links`; Abnahmen, Retros | Status „abgenommen“ usw. setzt die Abnahme über `status.milestoneStatusFor` + `milestones.setStatus`. Empfohlene Felder in `milestones.RECOMMENDED` (Zielanzahl 5–10: `RECOMMENDED_COUNT`); `milestones.hints` nur für offene Meilensteine |

### Steuerung
| Modul (Route) · Tabelle · ID | Inhalt / wichtige Felder | Beziehungen | Regeln und Grenzen |
|---|---|---|---|
| Aufgaben (`/aufgaben`, Sichten heute/14 Tage/blockiert/verantwortlich) · `tasks` · `T-001` | Titel, Ergebnis, verantwortlich, Frist, Status (wie Arbeitspakete), Notizen | „… dazu anlegen“ (`?von=typ:id`) mit Rückverweis; aus Protokollen | Überfälligkeit in `logic/status.mjs`. Empfohlene Felder in `tasks.RECOMMENDED`; `tasks.hintsFor` (plus „blockiert ohne Notiz“) nur für offene Aufgaben |
| RAID-Log (`/raid?typ=…`) · `raid_items` · `R-001`, `A-001`, `I-001`, `D-001` | Eine Tabelle für Risiko/Annahme/Issue/Abhängigkeit (`type`): Titel, Notizen, Kategorie, Wahrscheinlichkeit und Auswirkung (1–4), Maßnahme, verantwortlich, Frist, Zusagedatum, Status je Typ, zuletzt geprüft, Grundlage, Folge, Priorität, Eskalation, Richtung, Kontakt (Text), Ergebnis, Ampel-Überschreibung | Risiko → Issue umwandeln (`origin_id` + Link) | Risikowert und Prüfwarnung in `logic/status.mjs`; erlaubte Status je Typ prüft der Service. Empfohlene Felder **je Typ** in `raid.RECOMMENDED[type]` (W und A teilen sich einen Hinweis); `raid.hintsFor` nur für offene Einträge |
| Entscheidungen (`/entscheidungen`) · `decisions` · `E-001` | Titel, Kontext, Optionen, Empfehlung, Entscheider, Frist, Folge bei Verzug, Status (vorgeschlagen, beschlossen, verworfen, überholt), Datum, Entscheidung, Begründung, verworfene Optionen, Beteiligte, Quelle, Auswirkung | `superseded_by_id` (ersetzt durch) | Empfohlene Felder **je Status** in `decisions.RECOMMENDED[status]`; das Formular markiert die Felder des Status, mit dem es geöffnet wird |
| Änderungen (`/aenderungen`) · `change_requests` · `CR-001` | Titel, Beschreibung, Grund, Antragsteller (Text), Priorität, gewünscht bis, Aufwand intern/extern (PT), Kosten, Terminverschiebung (Tage), Qualität, neue Risiken, Angehörte, Optionen, Entscheider, Status (beantragt, bewertet, genehmigt, abgelehnt, zurückgestellt, umgesetzt), Entscheidungsgrund, Auflagen, umgesetzt am | genehmigter CR schaltet eingefrorene Schnittstellen frei | Summen; Toleranzprüfung (`status.changeTolerance`) und Hinweis bei lange unbewerteten Anträgen. Empfohlene Felder je Status über `changes.recommendedFor(status)` (Antragsfelder immer, dazu Bewertung bzw. Entscheidung) |
| Lieferanten (`/lieferanten`) · `suppliers` · `L-01` | Firma, Leistung, Vertrag/Bestellung, Volumen, Laufzeit, **ein** Ansprechpartner (Name + Kontakt, Text), intern verantwortlich (Stakeholder), Eskalationskontakt (Text), Jour-fixe-Rhythmus, Kanal, Notizen zur Zusammenarbeit; Checkliste `supplier_checklist` (Vorlage aus dem Handbuch) | Lieferungen; Personen beim Lieferanten als Stakeholder anlegen und per „Verknüpft mit“ (`S-…`) zuordnen | Ampel = schlechteste Ampel der Lieferungen (Dimension „Zulieferer“). Empfohlene Felder in `suppliers.RECOMMENDED`; dazu Hinweise zu Regeltermin, Vertragsende, Checkliste |
| Lieferungen (`/lieferungen`) · `deliveries` · `L-01.1` | Titel, Fälligkeit, Zusage, zuletzt nachgefragt, Status (bestellt, in Arbeit, geliefert, in Prüfung, abgenommen, verspätet, Mangel), Abnahmekriterien, Notizen, Ampel-Überschreibung | gehört fest zu einem Lieferanten (Code hängt an ihm) | Nachfrage-Fenster in `logic/status.mjs`. Empfohlene Felder in `deliveries.DELIVERY_RECOMMENDED` (Fälligkeit nur bis zur Lieferung) |
| Mängel (`/maengel`) · `defects` · `MG-001` | Titel, gemeldet am, Nachbesserung bis, Status (offen, in Nachbesserung, behoben), Notizen | gehört fest zu einer Lieferung | Empfohlen: `deliveries.DEFECT_RECOMMENDED` (Frist) |
| Schnittstellen (`/schnittstellen`) · `interfaces` · `IF-01` | Name, Art, Anbieter, Konsument, Spezifikation (Link, Version, Status Entwurf/abgestimmt/eingefroren), Umsetzung (offen … getestet), testbar ab, verantwortlich, Zweck, Protokoll, Authentifizierung, Last, Fehlerverhalten, Testumgebung, Sicherheit, Datenschutz, Ansprechpartner (Text), Änderungsprozess, abgestimmt am/durch | Fragen | Eingefrorene Spezifikation nur mit genehmigter CR-ID änderbar. Empfohlene Felder über `interfaces.recommendedFor(spec_status)` (ab „abgestimmt“ plus Link und Abstimmungsdatum) |
| Schnittstellenfragen (`/fragen`) · `interface_questions` · `Q-001` | Frage, Adressat (Text), Frist, Status (offen, beantwortet), Antwort | optional einer Schnittstelle zugeordnet | Empfohlen je Status: `interfaces.Q_RECOMMENDED` |

### Verlauf
| Modul (Route) · Tabelle · ID | Inhalt / wichtige Felder | Beziehungen | Regeln und Grenzen |
|---|---|---|---|
| Besprechungen (`/besprechungen`) · `meetings` · `BP-001` | Titel, Datum, Uhrzeit, Ort, Leitung, Protokoll, Teilnehmer (Stakeholder über `meeting_attendees`, entschuldigt-Flag, plus Freitext), Verteiler, nächster Termin, Agenda, Ergebnisse, offene Punkte, Status (Entwurf, versendet, genehmigt), versendet am | Regeltermin (`event_id`); erzeugt Aufgaben/Entscheidungen/RAID | Übernahme nur über `meetings.createFromProtocol` (eine Store-Aktion, alles oder nichts); Protokollfrist in `logic/status.mjs`. Empfohlene Felder in `meetings.RECOMMENDED` (Leitung, Verteiler, Ergebnisse; Ergebnisse erst ab dem Besprechungstag), Teilnehmer als eigener Hinweis. Übernahme-Tabelle für Aufgaben: Titel, erwartetes Ergebnis, Verantwortlicher, Frist. Anlegen aus einem Regeltermin belegt Titel, Leitung, Protokoll, Teilnehmer und Agenda (aus „Ziel / Agenda“) vor. Kein Versand. Druckansicht `/besprechungen/:id/druck` (`meetings.printModel`, `ui/print.mjs`): vor der Besprechung ohne Ergebnisse als Einladung mit Agenda, danach als Protokoll nach der Handbuch-Vorlage mit entstandenen Objekten und Einwandfrist; Teilnehmer ohne interne Kennung |
| Projekttagebuch (`/tagebuch`) · `diary_entries` · `TB-001` | Art Tag/Woche, Datum, Text; beim Wochenrückblick Ampel, Erreicht, Verfehlt, neue Risiken, Entscheidungen, nächste Woche, Stimmung; Ergänzungen/Korrekturen `diary_additions` | IDs im Text werden als Verweise erkannt | **Kein Bearbeiten**, nur ergänzen; Archivieren mit Begründung. Fehlende Wochenrückblicke: `status.missingWeekReviews` (laufende Woche ab Freitag fällig) |
| Statusberichte (`/statusberichte`) · `status_reports` · `SB-001` | Titel, Datum, Zeitraum, Version, Autor, Empfänger, Zusammenfassung, Erreicht, Geplant, Sonstiges, Kommentare, eingefrorener Datenstand (`snapshot`), versendet am | `previous_id` (Vorversion), Bericht des Kommunikationsplans | Unveränderlich (`IMMUTABLE` in `core/schema.mjs`, der Store lehnt Änderungen ab); Korrektur = neue Version; Druckansicht |
| Abnahmen (`/abnahmen`) · `acceptances` · `AB-001` | Meilenstein, Datum, Auftragnehmer, Abnehmer, Teilnehmer, Grundlage, Ergebnis (offen, abgenommen, mit Mängeln, nicht abgenommen), Vorbehalt bis, Ablehnungsgrund, neuer Termin, Notizen; Positionen `acceptance_items` (Kriterien mit Ergebnis/Nachweis, Mängel mit Schwere, Frist, verantwortlich, behoben) | gehört fest zu einem Meilenstein | Ergebnis setzt den Meilensteinstatus. Empfohlene Felder je Ergebnis über `acceptances.recommendedFor(result)`; Kriterien, Mängel und Retro bleiben eigene Hinweise |
| Lessons Learned (`/lessons`) · `lessons` · `LL-001` | Art Lesson/Retro, Datum, Meilenstein, Kategorie, Titel, Was geschah, gut, schlecht, Ursache, gelernt, Empfehlung, nächste Schritte, Bereiche | optional Meilenstein | Empfohlene Felder je Art in `lessons.RECOMMENDED[kind]`; „weder gut noch schlecht“ (Retro) und „schlecht ohne Ursache“ (Erkenntnis) als eigene Hinweise |
| Kommunikationsplan (`/kommunikation/termine`, `/berichte`, `/stakeholder`) · `comm_events` `RT-01`, `comm_reports` `BR-01`, `comm_stakeholder` | Regeltermine (Rhythmus, Dauer, Teilnehmer, Zweck, Leitung, Protokoll, Ablage); Berichte (Empfänger, Rhythmus/Abstand in Tagen, Format, Absender, Vorlage, zuletzt versendet); je Stakeholder Informationsbedarf, Kanal, Rhythmus, verantwortlich | Besprechungen am Regeltermin; Statusberichte am Bericht | Fälligkeit `status.reportDue`. Empfohlene Felder in `comm.RECOMMENDED.event / .report / .stakeholder` |
| Glossar (`/glossar`) · `glossary` · `G-001` | Begriff, Definition, Bemerkung | — | Empfohlen: `glossary.RECOMMENDED` (Bedeutung); doppelte Begriffe als eigener Hinweis |

### Überblick und Cockpit
| Modul (Route) · Tabelle | Inhalt | Regeln und Grenzen |
|---|---|---|
| Dashboard (`/`, `/ampel/:dim`) · `status_overrides` | Projektampel mit Trend, Dimensionen Termine, Budget, Umfang, Ressourcen, Zulieferer, Gesamt; Überschreibung je Dimension mit Pflichtbegründung | Regeln in `logic/status.mjs`, Signale aus `logic/cockpit.mjs`; aufgehobene Überschreibungen bleiben als Verlauf |
| Lücken & Hinweise (`/luecken`) | Sammelt die `hints` aller Module (`logic/gaps.mjs`) plus veraltete RAID-Prüfung, Nachfragen, fehlende Wochenrückblicke, fällige Berichte, Review/Export | Keine eigene Fachlogik |
| Wochenreview (`/review`) · `review_runs` | Checkliste je Durchlauf, Ampel-Snapshot, Tagebuch-Entwurf | Ein offener Durchlauf je Projekt |
| Einarbeitung (`/einarbeitung`) · `handover`, `access_notes` | Übersicht aus den Modulen, Übergabeprotokoll (Vertretung), Fundorte von Zugängen | **Keine Passwörter**, `lib/secrets.mjs` warnt |
| Heads-up (`/heads-up`) · `heads_up` | Notizen fürs Dashboard, optional mit Ablaufdatum, erledigbar | — |
| Zeitleiste (`/zeitleiste`), Suche (`/suche`), Hilfe (`/hilfe`, `/hilfe/handbuch`) | Meilensteine × Monate plus Ereignisse; Suche im Speicher (`logic/search.mjs`); Benutzerhandbuch aus `app/benutzerhandbuch.md` (`lib/markdown.mjs`) | Treffer als Textteile, nie rohes HTML |
| Projekte (`/projekte`) · Server-Tabelle `project` | Projekte anlegen, wechseln, archivieren, löschen, exportieren und importieren (`*.plprojekt.json`, `core/transfer.mjs`), Demo-Projekt (`logic/demo.mjs`) | Siehe „Datenhaltung“ und „Export und Import“ |

## Übergreifende Mechanismen
| Mechanismus | Wo | Kurz |
|---|---|---|
| Fachliche IDs | `store.nextNumber(präfix)`, `logic/register.mjs` (`formatCode`, `nextCode`) | `PRÄFIX-NNN` mit fester Stellenzahl je Präfix (`S`, `L`, `IF`, `M`, `RT`, `BR` zweistellig, sonst dreistellig); Zähler in den Projekt-Metadaten, nie zurückgesetzt, beim Rückrollen wiederhergestellt. Sonderfälle: `AP-2.1` (Zähler je Elternpaket), `L-01.1` (Zähler je Lieferant) |
| Register-Module | `logic/register.mjs` (`createRegister`), `ui/registerform.mjs` (`registerForm`), `ui/register.mjs` | Gemeinsame Bausteine für Liste, Formular, Detail, Status, Archiv; Formulardefinitionen in `forms.mjs` |
| Verknüpft mit / Erwähnt in | `logic/references.mjs` (REGISTRY), Tabelle `links`, Komponente `RefsPanel` | Verknüpfen per Eingabe einer fachlichen ID. „Verknüpft mit“ = ausgehende Links; „Erwähnt in“ = eingehende Links + IDs im Freitext (Spalten `text` der REGISTRY). „… dazu anlegen“ über `?von=typ:id` |
| Prüfprotokoll | `core/store.mjs` (zentral), `ENTITIES`, `server/projects.mjs` | Jede Änderung: `at`, `actor` (Anzeigename des angemeldeten Benutzers, vom Server gesetzt; beim Demo-Projekt „Demo-Daten“), `instance_id` (Benutzername, vom Server gesetzt), `action_id` (eine je Aktion), `origin` (Herkunft der Aktion), `tbl`/`row_id`, `entity_type`/`entity_id`, `op` (insert/update/delete/event), `changes` `{feld: [alt, neu]}` nur für geänderte Felder (`updated_at` allein erzeugt keinen Eintrag). Ereignisse ohne eigene Spalte über `store.event(type, id, { Ereignis: … })`. Module schreiben **nie** selbst einen Verlauf. Wandert beim Export mit |
| Änderungsverlauf (Anzeige) | `logic/auditview.mjs`, Komponente `HistoryPanel` | Aufklappbar auf jeder Detailseite, lädt erst beim Öffnen. Je Aktion: Zeitpunkt, Bearbeiter, Herkunft, Einträge mit Feld alt → neu; Werte lesbar (Verweise, Datum, ja/nein, Ampel); mitgeänderte Objekte derselben Aktion werden genannt. Feld- und Tabellennamen in `FIELDS`, `BY_TABLE`, `TABLE_LABELS` |
| Ausdrucke | `ui/print.mjs` (`PrintPage`), CSS `@media print` | Kopfzeile „Gedruckt am … von <angemeldeter Benutzer>“; Druck über den Browserdialog |
| Formularfelder: Pflicht, empfohlen, optional | `UiField` (`required`, `recommended`, `hint`, `placeholder`), `RECOMMENDED` je Logikmodul | Pflicht = Validierung lehnt ab. Empfohlen = Speichern geht; fehlt es, meldet das Modul einen Hinweis („Lücken & Hinweise“). Markierung und Hinweis kommen aus derselben Liste. Ausnahme Tagebuch und Statusberichte (unveränderlich): keine Markierung „empfohlen“ |
| Abschnitte abhängig von einem Feld | `FormCards` (`showIf` je Gruppe/Feld) | z. B. Wochenrückblick im Tagebuch, Felder je Art bei Lessons, je Ergebnis bei Abnahmen |
| Validierung | `lib/validate.mjs` (`parseForm`, Validatoren) | Formularwerte sind Strings; Zahlen deutsch; Datum ISO |
| Anmeldung und Benutzer | `server/auth.mjs`, `views/login.mjs`, `views/account.mjs` (`/konto`) | Ohne Sitzung zeigt `main.mjs` die Anmeldung; `/konto`: eigenes Passwort, Abmelden, für `admin` Benutzer anlegen/ändern/löschen. `store.state.user` = `{ id, login, name (Anzeigename), role }`. Erster Start legt `admin` an (`PL_ADMIN_PASSWORD` oder zufällig im Log) |
| Archiv | Spalte `archived_at` | Soft-Delete, wiederherstellbar; endgültiges Löschen nur für ganze Projekte und nur mit Bestätigung (`confirmAction`) |
| Ampeln, Fristen, Überfälligkeit | `logic/status.mjs` | Rein, „heute“ als Parameter |
| Geheimnis-Warnung | `lib/secrets.mjs` | Warnt (ohne Sperre) bei Eingaben, die wie Passwort/Token/Schlüssel aussehen. Die App speichert nur Fundorte |
| Export und Import | `core/transfer.mjs` | Export: JSON `{ format: 'projektleitung', format_version, schema, uid, exported_at/by/instance (Benutzername), meta (Zähler, Sequenzen, Demo, Anlagedatum), tables, audit }`, Datei `*.plprojekt.json`; setzt `last_export_at` (Grundlage der Export-Erinnerung). Import: `parseImport` prüft streng (Format, Version ≤ Code, alle Tabellen bekannt, Zeilen mit numerischer ID, Projektzeile) und migriert ältere Stände; Vorschau; `commitImport` mit `neu` / `ueberschreiben` / `kopie` (neue UID, Name „(Kopie)“) → `PUT projects/:uid` (eine Transaktion, das Protokoll der Datei bleibt unverändert); Ereignis „Projekt importiert“ im Prüfprotokoll. Kein Merge. Dateien der früheren PWA sind kompatibel |
| Abgleich | `context.mjs` (`startSync`), `store.refresh()` | Alle 15 s und beim Sichtbarwerden: Projektliste laden, geöffnetes Projekt bei höherer Revision neu laden, Hinweis „… von <Name> geändert“. 401 → Seite neu laden (Anmeldung) |
| Neuer Objekttyp | — | `ENTITIES` (schema.mjs), REGISTRY (references.mjs, auch für die Suche), Feldnamen in `auditview.mjs`, Navigation (`nav.mjs`), Routen in `modules.mjs`, `readyPaths.add` in der View, ggf. Formular in `forms.mjs`, Hinweise in `gaps.mjs`, Demo-Daten, diese Übersicht |

## Designentscheidungen
| Entscheidung | Begründung |
|---|---|
| Client-Server, Fachlogik bleibt im Browser (2026-12-15) | Mehrere Benutzer, Daten zentral. Der Store mit synchroner Logik und Rückrollen bleibt unverändert; nur seine Persistenz wechselt von IndexedDB zur API. Die Logik auf den Server zu verlegen hätte große Teile neu gebaut |
| Server nur mit eingebauten Node-Modulen | Keine Abhängigkeiten im Betrieb, einfache Installation (wie itplan) |
| Revision je Projekt, Konflikt nur melden | Aktionen ändern mehrere Tabellen und ID-Zähler; eine Revision je Projekt hält sie konsistent. Kein Zusammenführen, die Person wiederholt |
| Abfrage statt Server-Push | Alle 15 s `GET projects`; funktioniert hinter jedem Reverse Proxy ohne Sonderkonfiguration |
| Vue 3 Global-Build mit Template-Compiler, kein Build-Schritt | Dateien werden so veröffentlicht, wie sie im Repository liegen; Komponenten als ES-Module mit Template-Strings |
| Hash-Router, nur relative Pfade | Läuft ohne Rewrites, auch unter einem Unterpfad hinter dem Reverse Proxy |
| Ganzes Projekt im Speicher, synchrone Logik | Projekte sind klein (Tausende Zeilen); einfache, testbare Fachlogik ohne `await`; Rückrollen trivial |
| Eine SQLite-Tabelle `row` (Zeilen als JSON) für alle Fachtabellen | Schema-Änderungen ohne DDL; Export/Import 1:1 |
| Prüfprotokoll zentral im Store | Kein Modul kann es vergessen oder verfälschen |
| Datensicherung = SQLite-Datei (Administration) | Export zusätzlich für Archivierung/Übergabe; die Erinnerung nach 7 Tagen besteht noch |
| Fachliche IDs in `code`, numerische `id` intern | Verweise stabil, IDs nie wiederverwendet |
| Eine Tabelle `raid_items` statt vier | Gleiche Felder, einfache Umwandlung Risiko → Issue, gemeinsame Listen |
| Datum als ISO-Text | Sortierbar; Anzeige `TT.MM.JJJJ` über `$date` |
| Status nie nur per Farbe | Barrierefreiheit: Symbol + Text (`ui-badge`, `ui-status`, `ui-ampel`) |
| Keine Inline-Handler im HTML, keine CDNs | Sicherheit, keine Verbindungen nach außen; Test prüft Inline-Handler |

## Teststrategie
- `npm test`: `node:test`. `test/helpers.mjs` erzeugt Stores mit `LocalBackend`, das die Server-Module direkt auf SQLite im Speicher aufruft (ohne HTTP; mehrere Stores auf derselben Datenbank = mehrere Benutzer). Store (Aktionen, Rückrollen, Zähler, Prüfprotokoll, Unveränderlichkeit, Mehrfachöffnen), Server (`test/server.test.mjs`: Konflikt, Nachladen, Bearbeiter aus der Anmeldung, Prüfungen, HTTP mit Anmeldung/Rollen/CSRF, Store über die echte API), Export/Import (Rundreise, strenge Prüfung, Modi, Migration), Fachlogik je Modul, Ampel- und Fristenregeln (`status`), Demo-Projekt, App-Dateien (nur relative Pfade, keine Du-Anrede, keine Inline-Handler). Hilfen: `createStore`, `createProjectStore`, `auditOf`.
- `npm run test:e2e`: Playwright gegen den echten Server (`startServer` mit SQLite im Speicher, Anmeldung als `admin`): Anmeldung, Benutzer anlegen, zweite Person, Konflikt zweier Tabs, Kernabläufe der Module, Export/Import über die Oberfläche, keine Konsolenfehler.
- Vor jedem Commit `npm run check` (format, lint, test).
