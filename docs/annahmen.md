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
