# 06 Kommunikationsplan

> Verantwortlich: [Projektleitung] · Stand: JJJJ-MM-TT · Version: 1.0
>
> Wer erfährt was, wann, von wem und auf welchem Weg?

## 1. Regeltermine

| Termin | Rhythmus | Dauer | Teilnehmer | Ziel / Agenda | Leitung | Protokoll | Ablage |
|---|---|---|---|---|---|---|---|
| Teambesprechung | wöchentlich, Mo | 30 Min. | Kernteam | Status, Blocker, Prioritäten | PL | PL / rotierend | `verlauf/besprechungen/` |
| Lenkungskreis | alle 4 Wochen | 60 Min. | Auftraggeber, Fachbereich, PL | Entscheidungen, Risiken, Budget | Auftraggeber | PL | `verlauf/besprechungen/` |
| Lieferanten-Jour-fixe | alle 2 Wochen | 30 Min. | PL, Lieferant | Lieferstand, Abhängigkeiten | PL | PL | `verlauf/besprechungen/` |
| Technischer Abstimmungstermin | bei Bedarf / wöchentlich | 45 Min. | Architekt, Entwicklung, Betrieb | Schnittstellen, Technikfragen | Architekt | | |
| Meilenstein-Abnahme | je Meilenstein | | | Abnahme | Auftraggeber | PL | `verlauf/abnahmen/` |

## 2. Berichtswesen

| Bericht | Empfänger | Rhythmus | Format | Von | Vorlage |
|---|---|---|---|---|---|
| Statusbericht | Auftraggeber, Lenkungskreis | alle 2–4 Wochen | Mail + PDF/Link | PL | [statusbericht.md](../vorlagen/statusbericht.md) |
| Kurzinfo | Anwender / Fachbereiche | monatlich oder bei Meilensteinen | Mail / Intranet | PL | |
| Technischer Bericht | IT-Betrieb, Security | bei Bedarf | | Architekt | |

## 3. Kommunikation je Stakeholder

*Aus [02-stakeholder.md](02-stakeholder.md) abgeleitet.*

| Stakeholder | Info-Bedarf | Kanal | Rhythmus | Verantwortlich |
|---|---|---|---|---|
| S-01 Auftraggeber | Status, Entscheidungsbedarf, Risiken | persönlich + Bericht | | PL |
| S-02 IT-Betrieb | Technik, Zeitplan Betriebsübernahme | | | |
| S-03 IT-Sicherheit | Sicherheitskonzept, Testtermine | | | |

## 4. Ablage und Kommunikationsregeln

- **Projektpostfach:** [adresse], Lese-/Antwortzeit: [z. B. 1 Arbeitstag]
- **Chat-Kanal:** [Tool, Kanal], für Kurzabstimmungen, **nicht** für Entscheidungen (diese ins Log)
- **Entscheidungen** werden schriftlich bestätigt und im [Entscheidungslog](../steuerung/entscheidungslog.md) festgehalten
- **Protokolle** innerhalb von 24 Std. nach dem Termin versenden (Ergebnisse, Aufgaben mit Verantwortlichen und Datum)
- **Eskalation** gemäß [VERTRETUNG.md](../VERTRETUNG.md#6-eskalationswege)
- **Vertraulichkeit:** [z. B. interne Dokumente nur an benannte Verteiler]
