# Projekthandbuch: [Projektname]

> Client-Server-Implementierung – zentrale Projektdokumentation.
> **Neu im Projekt oder Vertretung?** Starte mit [VERTRETUNG.md](VERTRETUNG.md), dann [STATUS.md](STATUS.md).

| | |
|---|---|
| Projektleitung | [Name] |
| Vertretung | [Name] |
| Auftraggeber | [Name] |
| Projektzeitraum | [TT.MM.JJJJ] – [TT.MM.JJJJ] |
| Handbuch zuletzt gepflegt | [JJJJ-MM-TT] |

---

## 1. Aufbau

```
projekt-handbuch/
├── README.md                    <- diese Datei (Orientierung & Spielregeln)
├── STATUS.md                    <- Projektstand auf einer Seite (wöchentlich aktualisieren)
├── VERTRETUNG.md                <- Einarbeitung & Übergabe für die Vertretung
│
├── grundlagen/                  <- ändert sich selten, Änderungen bewusst und nachvollziehbar
│   ├── 01-projektauftrag.md
│   ├── 02-stakeholder.md
│   ├── 03-raci.md
│   ├── 04-arbeitspakete.md
│   ├── 05-meilensteine.md
│   └── 06-kommunikationsplan.md
│
├── steuerung/                   <- lebende Listen, laufend gepflegt
│   ├── raid-log.md              (Risiken, Annahmen, Issues, Abhängigkeiten)
│   ├── entscheidungslog.md
│   ├── aenderungsliste.md
│   ├── lieferanten.md
│   ├── schnittstellen.md
│   └── glossar.md
│
├── verlauf/                     <- Chronik des Projekts (nur ergänzen, nicht umschreiben)
│   ├── projekttagebuch.md
│   ├── lessons-learned.md
│   ├── statusberichte/
│   ├── besprechungen/
│   └── abnahmen/
│
└── vorlagen/                    <- Kopiervorlagen für Berichte, Protokolle, Anträge
    ├── statusbericht.md
    ├── besprechungsprotokoll.md
    ├── abnahmeprotokoll.md
    └── aenderungsantrag.md
```

**Faustregel:** *Grundlagen* sagen, was geplant ist. *Steuerung* sagt, was gerade offen ist. *Verlauf* sagt, was passiert ist. *STATUS* fasst alles auf einer Seite zusammen.

---

## 2. Spielregeln

### 2.1 Kopfzeile in jedem Dokument
Jedes Dokument beginnt mit Eigentümer, Stand und Version, damit man sofort sieht, ob es aktuell ist.

```
> Verantwortlich: [Name] · Stand: JJJJ-MM-TT · Version: x.y
```

### 2.2 Eindeutige IDs
Mit IDs kann man in Protokollen, Mails und Tickets präzise verweisen.

| Präfix | Bedeutung | Beispiel |
|---|---|---|
| `S-` | Stakeholder | S-03 |
| `AP-` | Arbeitspaket | AP-2.1 |
| `M-` | Meilenstein | M-04 |
| `R-` | Risiko | R-007 |
| `A-` | Annahme | A-002 |
| `I-` | Issue (eingetretenes Problem) | I-012 |
| `D-` | Abhängigkeit (Dependency) | D-005 |
| `E-` | Entscheidung | E-021 |
| `CR-` | Änderungsantrag (Change Request) | CR-003 |
| `L-` | Lieferant | L-02 |
| `IF-` | Schnittstelle (Interface) | IF-04 |

IDs werden **nie wiederverwendet**. Erledigte Einträge bleiben stehen (Status „erledigt“ bzw. „geschlossen“) oder wandern ins Archiv am Dateiende.

### 2.3 Einheitliche Statuswerte

| Verwendung | Werte |
|---|---|
| Ampel | 🟢 im Plan · 🟡 Gefahr, Gegenmaßnahme läuft · 🔴 Plan verfehlt, Entscheidung nötig |
| Arbeitspakete/Aufgaben | `offen` · `in Arbeit` · `blockiert` · `in Abnahme` · `erledigt` · `abgebrochen` |
| Risiken | `offen` · `beobachtet` · `eingetreten` (wird zum Issue) · `geschlossen` |
| Entscheidungen | `vorgeschlagen` · `beschlossen` · `verworfen` · `überholt` |
| Änderungsanträge | `beantragt` · `bewertet` · `genehmigt` · `abgelehnt` · `umgesetzt` |

### 2.4 Format
- Datumsformat überall **ISO: `JJJJ-MM-TT`** (sortierbar, eindeutig).
- Neue Einträge in Logs: **neueste oben** (Projekttagebuch) bzw. **fortlaufende ID unten** (Listen).
- Pro Aufgabe immer: **ein Verantwortlicher, ein Datum, ein Ergebnis.**
- **Keine Passwörter, Zugangsdaten oder personenbezogene Daten** ins Repository. Nur Verweise („liegt im Passwortmanager unter …“).

### 2.5 Git-Konventionen (falls Git genutzt wird)
- Hauptzweig `main` ist die gültige Wahrheit. Kleine Änderungen direkt, größere (Projektauftrag, Meilensteine, Budget) per Pull Request mit Review durch Auftraggeber oder Vertretung.
- Commit-Nachrichten nach dem Muster: `steuerung: R-007 Eintrittswahrscheinlichkeit auf hoch gesetzt`.
- Pro Meilenstein ein Tag, z. B. `M-03-abgenommen`, damit der Stand jederzeit rekonstruierbar ist.
- Die Git-Historie ist zugleich das Änderungsprotokoll der Dokumente.

### 2.6 Hinweis zu DokuWiki
DokuWiki versteht Markdown nicht nativ. Du brauchst ein Markdown-Plugin (z. B. *Markdowku* oder *Markdown*) oder konvertierst mit `pandoc -f markdown -t dokuwiki`. Die Vorlagen nutzen bewusst nur Standardelemente (Überschriften, Tabellen, Listen, Checkboxen), die sich gut konvertieren lassen.

---

## 3. Pflegeroutine

| Wann | Was | Dauer |
|---|---|---|
| **Täglich** | `steuerung/raid-log.md` und offene Aufgaben überfliegen; Notizen ins `verlauf/projekttagebuch.md` | 10–15 Min. |
| **Nach jedem Termin** | Protokoll aus `vorlagen/` ablegen unter `verlauf/besprechungen/`, Entscheidungen in `entscheidungslog.md` übernehmen | 15 Min. |
| **Wöchentlich (fester Termin)** | Review-Checkliste unten abarbeiten, `STATUS.md` aktualisieren | 45–60 Min. |
| **Alle 2–4 Wochen** | Statusbericht aus Vorlage erstellen, an Stakeholder gemäß Kommunikationsplan senden | 30 Min. |
| **Je Meilenstein** | Abnahmeprotokoll, Lessons Learned ergänzen, Git-Tag setzen | 1 Std. |
| **Monatlich** | Stakeholder-Liste und RACI auf Aktualität prüfen; `VERTRETUNG.md` durchsehen | 30 Min. |

### Wöchentliche Review-Checkliste

- [ ] Alle Aufgaben mit Fälligkeit in den nächsten 14 Tagen geprüft; Verantwortliche kontaktiert
- [ ] Zulieferer-Status abgefragt (`steuerung/lieferanten.md`)
- [ ] RAID-Log: neue Risiken erfasst, Bewertungen angepasst, Maßnahmen nachverfolgt
- [ ] Überfällige Punkte eskaliert oder neu terminiert (mit Begründung im Tagebuch)
- [ ] Offene Entscheidungen: Wer entscheidet bis wann?
- [ ] Änderungsliste: Gibt es unbewertete Änderungswünsche?
- [ ] Meilensteine: Termine noch haltbar? Ampel aktualisiert?
- [ ] `STATUS.md` aktualisiert (Datum oben!)
- [ ] Wöchentliche Zusammenfassung im Projekttagebuch eingetragen
- [ ] Änderungen committed und gepusht

---

## 4. Wie halte ich das schlank?

- Nutze zunächst nur, was du brauchst. Leere Dokumente sind besser als überfrachtete, aber nie ungepflegte.
- Ein Dokument, das niemand liest und niemand pflegt, wird gelöscht oder archiviert.
- Detailtiefe richtet sich nach dem Risiko: Je kritischer oder teurer ein Thema, desto genauer die Dokumentation.
