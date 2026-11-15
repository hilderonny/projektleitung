# 04 Arbeitspakete (Projektstrukturplan)

> Verantwortlich: [Projektleitung] · Stand: JJJJ-MM-TT · Version: 1.0
>
> Zerlegung des Projekts in überschaubare Pakete. Pro Paket: ein Verantwortlicher, ein Ergebnis, ein Termin.

## 1. Strukturübersicht

```
Projekt
├── AP-1 Anforderungen & Architektur
├── AP-2 Infrastruktur (Server, Netzwerk, Sicherheit)
├── AP-3 Server-Komponenten (Backend, Datenbank, Schnittstellen)
├── AP-4 Client-Komponenten
├── AP-5 Integration & Test
├── AP-6 Migration, Rollout & Schulung
├── AP-7 Betriebsübergabe & Dokumentation
└── AP-PM Projektsteuerung
```

## 2. Übersichtstabelle

| ID | Arbeitspaket | Verantwortlich | Start | Ende | Aufwand (PT) | Abhängig von | Status | Fortschritt |
|---|---|---|---|---|---|---|---|---|
| AP-1 | Anforderungen & Architektur | | | | | – | offen | 0 % |
| AP-2 | Infrastruktur | | | | | AP-1 | offen | 0 % |
| AP-3 | Server-Komponenten | | | | | AP-1, AP-2 | offen | 0 % |
| AP-4 | Client-Komponenten | | | | | AP-1, IF-xx | offen | 0 % |
| AP-5 | Integration & Test | | | | | AP-3, AP-4 | offen | 0 % |
| AP-6 | Migration, Rollout & Schulung | | | | | AP-5 | offen | 0 % |
| AP-7 | Betriebsübergabe | | | | | AP-6 | offen | 0 % |
| AP-PM | Projektsteuerung | | | | | – | in Arbeit | – |

## 3. Arbeitspaket-Steckbriefe

*Für jedes Arbeitspaket eine Kopie des Blocks anlegen. Mindestens bei den kritischen Paketen ausfüllen.*

### AP-1 Anforderungen & Architektur

| | |
|---|---|
| Verantwortlich (A) | |
| Ausführende (R) | |
| Zeitraum | JJJJ-MM-TT – JJJJ-MM-TT |
| Aufwand (geplant / Ist / Rest) | PT / PT / PT |
| Status / Ampel | offen / 🟢 |

**Ziel / Ergebnis:**

**Lieferobjekte:**
- [ ] [Anforderungsdokument]
- [ ] [Architekturentwurf inkl. Sicherheitskonzept]
- [ ] [Schnittstellenübersicht (siehe [schnittstellen.md](../steuerung/schnittstellen.md))]

**Abnahmekriterien („fertig, wenn …“):**
- [ ]
- [ ]

**Eingaben / Voraussetzungen:**

**Risiken und Abhängigkeiten:** R-xxx, D-xxx

**Offene Punkte:**

---

### AP-2 Infrastruktur

*(Steckbrief wie oben kopieren und ausfüllen)*

---

### Typische Arbeitspaket-Inhalte Client-Server (Orientierung)

| AP | Beispielhafte Teilaufgaben |
|---|---|
| AP-1 | Anforderungsworkshops, Use Cases, Architekturentscheidungen, Technologieauswahl, Sicherheits-/Datenschutzkonzept, Schnittstellenspezifikation |
| AP-2 | Server bereitstellen, Netzwerk-/Firewall-Freigaben, Zertifikate, Benutzerverwaltung/SSO, Backup, Monitoring, Test-/Staging-/Produktivumgebung |
| AP-3 | API, Geschäftslogik, Datenbank, Authentifizierung/Autorisierung, Logging, Performance |
| AP-4 | Client-Oberfläche, Anbindung API, Offline-/Fehlerverhalten, Installation/Verteilung, Updates |
| AP-5 | Testkonzept, Integrationstests, Lasttests, Penetrationstest, Abnahmetest mit Fachabteilung |
| AP-6 | Datenmigration, Pilotgruppe, Rollout-Wellen, Schulung, Hotline/Support, Rückfallplan |
| AP-7 | Betriebshandbuch, Wartungsplan, Übergabe an IT-Betrieb, Wissenstransfer, Projektabschluss |
