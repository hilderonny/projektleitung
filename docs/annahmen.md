# Annahmen

| # | Annahme | Begründung / Folge |
|---|---|---|
| 1 | Auftrag lautet: nach dem Plan direkt mit M1 fortfahren (letzter Satz des Auftrags hat Vorrang vor „warte auf Go“). | Plan steht in `docs/architektur.md`; Korrekturen jederzeit möglich. |
| 2 | Die Nutzerin/der Nutzer startet mit leerer Datenbank; beim ersten Aufruf wird ein Projekt angelegt. | „Produktive DB bleibt leer“. |
| 3 | Standard-Port 3000, Bindung nur an `127.0.0.1`, nicht konfigurierbar auf andere Hosts. | Sicherheit. |
| 4 | Aktives Projekt wird per Cookie gemerkt (`pid`). | Einfachster Projektumschalter ohne Sessions. |
| 5 | Projektumschalter zeigt nur nicht archivierte Projekte; archivierte sind unter „Projekte“ wiederherstellbar. | Soft-Delete. |
| 6 | Währung EUR, Aufwand in Personentagen (PT), Zahlen im deutschen Format (1.234,50). | Handbuch nutzt € und PT. |
| 7 | Scope „enthalten/nicht enthalten“ und Rahmenbedingungen werden als zeilenweise Listen bzw. Tabellen gepflegt, nicht als Freitext-Markdown. | Strukturierte Daten, einfache Anzeige. |
| 8 | Versionshistorie des Projektauftrags: neue Version wird bewusst per Aktion „Neue Version festhalten“ erzeugt (Version, Datum, Änderung, genehmigt durch). Normale Feldänderungen landen zusätzlich im Änderungsverlauf. | Handbuch: Änderungen „bewusst und nachvollziehbar“. |
| 9 | Toleranzen (Termin ± x Tage, Budget ± x %) sind Zahlen am Projekt und werden später für Ampeln/Hinweise genutzt. | M5. |
| 10 | Heller/dunkler Modus: Voreinstellung nach System, manuelle Wahl in `localStorage` (nur Komfort). | Vorgabe. |
| 11 | Entwicklung und Test unter Windows und Node 24; keine Plattformspezifika im Code. | Umgebung. |
| 12 | Matrix: Einfluss „hoch“ nur bei H, Interesse „hoch“ bei H oder M. | So ordnet das Handbuch seine Beispiele (S-02, S-04) ein. |
| 13 | Standard-Kontaktintervall je Matrixfeld: Eng steuern 14, Zufriedenstellen 30, Einbeziehen 30, Beobachten 60 Tage; je Stakeholder überschreibbar. Ein geplanter künftiger Kontakt gilt als „in Ordnung“. | Handbuch nennt keinen Zeitraum. |
| 14 | Erwartungs-Status: offen, in Klärung, erfüllt, abgelehnt. | Handbuch lässt den Status leer. |
| 15 | Meilenstein-Status: offen, in Arbeit, in Abnahme, abgenommen, abgebrochen (Abnahme setzt ihn in M4). | Handbuch nennt nur „offen“. |
| 16 | Meilenstein-Ampel: überfällig = rot; Verzug bis Toleranz (Projektauftrag, sonst 5 Tage) = gelb, darüber rot; abgenommen = grün. Manuelle Überschreibung nur mit Begründung. | Vorgabe „berechnet, überschreibbar“. |
| 17 | Arbeitspaket-Ampel: Endtermin überschritten = rot; blockiert = gelb; Ist+Rest über Plan = gelb, über Budgettoleranz (Standard 10 %) = rot; Startdatum erreicht aber „offen“ = gelb. | Einfache, nachvollziehbare Regeln. |
| 18 | Terminverschiebung (Plan/Prognose eines bereits gesetzten Termins) erfordert eine Begründung; die Erstvergabe nicht. Das ist die einzige harte Pflicht in M2. | Handbuch: „jede Verschiebung begründen“. |
| 19 | RACI-Prüfung gilt für alle aktiven Arbeitspakete inkl. Eltern. „Viel“-Hinweis ab 8 Zeilen mit A oder R je Spalte. Die Regeln „Sicherheit mind. C“ und „Lieferant nur R bei Vertrag“ bleiben menschliche Prüfung (Hilfetext). Die Tabelle „Entscheidungsrechte“ des Handbuchs ist nicht umgesetzt. | Nicht automatisch prüfbar. |
| 20 | Abhängigkeiten nur zwischen Arbeitspaketen (zirkuläre werden abgelehnt); Verweise auf Schnittstellen (IF-xx) kommen mit M3. | Schnittstellen existieren erst in M3. |
