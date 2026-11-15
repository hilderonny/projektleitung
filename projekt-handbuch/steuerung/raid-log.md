# RAID-Log (Risiken, Annahmen, Issues, Abhängigkeiten)

> Verantwortlich: [Projektleitung] · Stand: JJJJ-MM-TT
>
> Zentrale Liste für alles, was den Projekterfolg gefährden kann. **Wöchentlich durchgehen.** Neue Einträge unten anfügen, IDs nie wiederverwenden.

## Bewertungsskala

Risikowert = Eintrittswahrscheinlichkeit (W) × Auswirkung (A)

| Stufe | W: Eintrittswahrscheinlichkeit | A: Auswirkung |
|---|---|---|
| 1 gering | < 20 % | Kaum spürbar, im Team lösbar |
| 2 mittel | 20–50 % | Verzögerung einzelner Pakete, geringe Mehrkosten |
| 3 hoch | 50–80 % | Meilenstein gefährdet, spürbare Mehrkosten |
| 4 sehr hoch | > 80 % | Gesamttermin / Budget / Projektziel gefährdet |

Risikowert: **1–4** niedrig · **5–8** mittel · **9–16** hoch (Eskalation an Auftraggeber prüfen)

---

## 1. Risiken (Risks)

*Etwas, das passieren könnte.*

| ID | Beschreibung (Ursache → Ereignis → Folge) | Kategorie | W | A | Wert | Maßnahme (vorbeugend / Notfall) | Verantw. | Frist | Status | Zuletzt geprüft |
|---|---|---|---|---|---|---|---|---|---|---|
| R-001 | Zulieferer X liefert Schnittstellenspezifikation verspätet → Entwicklung Client verzögert sich → M-05 gefährdet | Zulieferer | 3 | 3 | 9 | Wöchentliche Nachfrage, alternativ Mock-Schnittstelle bauen | | JJJJ-MM-TT | offen | JJJJ-MM-TT |
| R-002 | Firewall-Freigaben dauern länger als geplant → Testumgebung zu spät | Infrastruktur | 2 | 3 | 6 | Antrag früh stellen, Ansprechpartner im Betrieb benennen | | | offen | |
| R-003 | Schlüsselperson [Name] fällt aus → Wissen fehlt | Personal | 2 | 4 | 8 | Wissenstransfer, Doku, Vertretung | | | offen | |

*Kategorien (Vorschlag): Zulieferer · Infrastruktur · Personal · Technik · Sicherheit/Datenschutz · Anforderungen · Budget · Organisation · Akzeptanz*

## 2. Annahmen (Assumptions)

*Etwas, das wir für wahr halten, aber nicht abgesichert haben. Jede Annahme ist ein verstecktes Risiko.*

| ID | Annahme | Grundlage | Prüfung bis | Verantw. | Status | Konsequenz, wenn falsch |
|---|---|---|---|---|---|---|
| A-001 | Testumgebung steht ab JJJJ-MM-TT bereit | Aussage IT-Betrieb | | | ungeprüft | AP-3 verzögert |

*Status: ungeprüft · bestätigt · widerlegt (dann → Risiko oder Issue anlegen)*

## 3. Issues (eingetretene Probleme)

*Etwas, das jetzt ein Problem ist. Kein „könnte“, sondern „ist“.*

| ID | Beschreibung | Entstanden aus | Auswirkung | Priorität | Maßnahme | Verantw. | Frist | Status | Eskalation nötig? |
|---|---|---|---|---|---|---|---|---|---|
| I-001 | | R-xxx | | hoch/mittel/niedrig | | | | offen | |

## 4. Abhängigkeiten (Dependencies)

*Etwas, das wir von jemand anderem brauchen (oder jemand anderes von uns).*

| ID | Abhängigkeit | Von → An | Benötigt bis | Zugesagt bis | Status | Kontaktperson | Ampel |
|---|---|---|---|---|---|---|---|
| D-001 | Netzwerkfreischaltung für Testumgebung | Netzwerkteam → Projekt | JJJJ-MM-TT | | angefragt | | 🟡 |
| D-002 | Lieferung Schnittstellenspezifikation | L-01 → AP-4 | | | | | |

---

## Archiv (geschlossene Einträge)

| ID | Titel | Geschlossen am | Ergebnis |
|---|---|---|---|
| | | JJJJ-MM-TT | |
