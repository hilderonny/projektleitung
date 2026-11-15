# 03 RACI-Matrix

> Verantwortlich: [Projektleitung] · Stand: JJJJ-MM-TT · Version: 1.0

## Legende

| Kürzel | Bedeutung | Regel |
|---|---|---|
| **R** | Responsible – führt aus | Mindestens ein R pro Zeile |
| **A** | Accountable – trägt die Verantwortung, entscheidet, nimmt ab | **Genau ein A pro Zeile** |
| **C** | Consulted – wird vorher befragt | Zweiseitige Kommunikation |
| **I** | Informed – wird nachher informiert | Einseitige Kommunikation |

A und R können bei derselben Person liegen (dann „A/R“).

## Matrix

*Spalten durch tatsächliche Personen oder Rollen ersetzen. Zeilen entsprechen den Arbeitspaketen aus [04-arbeitspakete.md](04-arbeitspakete.md).*

| AP | Arbeitspaket | Auftraggeber | Projektleitung | Architekt | Entwicklung Server | Entwicklung Client | IT-Betrieb | IT-Sicherheit | Fachabteilung | Lieferant X |
|---|---|---|---|---|---|---|---|---|---|---|
| AP-1 | Anforderungen & Architektur | A | R | R | C | C | C | C | C | I |
| AP-2 | Infrastruktur | I | A | C | I | I | R | C | I | R |
| AP-3 | Server-Komponenten | I | A | C | R | I | C | C | I | |
| AP-4 | Client-Komponenten | I | A | C | I | R | I | C | C | |
| AP-5 | Integration & Test | I | A | C | R | R | C | C | R | C |
| AP-6 | Rollout & Schulung | I | A | I | C | C | R | I | R | |
| AP-7 | Betriebsübergabe | A | R | C | C | C | R | C | I | |
| PM | Projektsteuerung | A | R | I | I | I | I | I | I | I |

## Prüfregeln

- [ ] Jede Zeile hat genau ein **A**
- [ ] Jede Zeile hat mindestens ein **R**
- [ ] Keine Person hat auffällig viele **A/R** (Überlastung)
- [ ] Lieferanten sind nur dort **R**, wo es vertraglich geregelt ist
- [ ] IT-Sicherheit/Datenschutz sind bei relevanten Zeilen mindestens **C**

## Entscheidungsrechte (ergänzend)

| Entscheidungsart | Entscheider | Konsultiert |
|---|---|---|
| Architekturentscheidung | | |
| Auswahl Technologien/Produkte | | |
| Abnahme Meilenstein | | |
| Freigabe Produktivbetrieb | | |
| Änderung Umfang / Budget / Termin | | |
