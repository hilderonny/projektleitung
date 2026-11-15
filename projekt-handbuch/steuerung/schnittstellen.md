# Schnittstellenregister

> Verantwortlich: [Architekt / Projektleitung] · Stand: JJJJ-MM-TT
>
> In Client-Server-Projekten liegen die meisten Verzögerungen an Schnittstellen: technisch (Spezifikation, Testbarkeit) und organisatorisch (wer liefert, wer konsumiert). Dieses Register macht sie sichtbar.

## 1. Übersicht

| ID | Name | Typ | Anbieter (liefert) | Konsument (nutzt) | Spezifikation (Link / Version) | Status Spezifikation | Status Umsetzung | Testbar ab | Verantw. | Ampel |
|---|---|---|---|---|---|---|---|---|---|---|
| IF-01 | Client ↔ Server API | REST/gRPC/… | Entwicklung Server | Entwicklung Client | | Entwurf / abgestimmt / eingefroren | offen | JJJJ-MM-TT | | |
| IF-02 | Server ↔ Datenbank | | | | | | | | | |
| IF-03 | Server ↔ Fremdsystem X | | L-01 | Server | | | | | | |
| IF-04 | Server ↔ SSO / Verzeichnisdienst | | IT-Betrieb | Server | | | | | | |

*Status Spezifikation: Entwurf · abgestimmt (beide Seiten haben bestätigt) · eingefroren (Änderung nur per CR)*

## 2. Schnittstellen-Steckbrief

*Für jede wichtige Schnittstelle kopieren.*

### IF-01 [Name]

| | |
|---|---|
| Zweck | |
| Protokoll / Format | z. B. HTTPS/JSON, TLS-Version, Versionierung |
| Authentifizierung / Autorisierung | |
| Datenvolumen / Last | z. B. Anfragen/Sek., Payloadgröße |
| Fehlerverhalten / Timeouts | |
| Testumgebung / Mock | |
| Sicherheitsanforderungen | |
| Datenschutzrelevanz | |
| Ansprechpartner Anbieter / Konsument | |
| Änderungsprozess | Änderungen über [CR-Prozess], Ankündigung mind. [x] Tage vorher |

**Abgestimmt am:** JJJJ-MM-TT · **von:** [Beide Seiten]

## 3. Offene Schnittstellenfragen

| Nr. | Frage | Betroffene IF | An wen | Bis | Status |
|---|---|---|---|---|---|
| | | | | | |
