<div align="center">

<img src="app/icons/icon-192.png" alt="" width="96" height="96">

# Projektleitungs-Cockpit

**Ein Werkzeug für Projektleiterinnen und Projektleiter, die noch nicht jeden Kniff kennen.**<br>
Aufgaben, Risiken, Meilensteine, Entscheidungen, Lieferanten und Statusberichte an einem Ort,<br>
mit Ampeln, die erklären, warum sie rot sind, und Hilfetexten, die sagen, was als Nächstes zu tun ist.

### [▶ Jetzt im Browser öffnen: hilderonny.github.io/projektleitung](https://hilderonny.github.io/projektleitung/)

Keine Installation, keine Anmeldung – alle Daten bleiben in Ihrem Browser.

![PWA](https://img.shields.io/badge/PWA-offline%20f%C3%A4hig-5A0FC8)
![Vue](https://img.shields.io/badge/Vue-3%20ohne%20Build-4FC08D?logo=vuedotjs&logoColor=white)
![IndexedDB](https://img.shields.io/badge/Daten-IndexedDB%20im%20Browser-003B57)
![Offline](https://img.shields.io/badge/Cloud-keine-success)
[![Lizenz: 0BSD](https://img.shields.io/badge/Lizenz-0BSD-blue)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/cockpit-dunkel.png">
  <img src="docs/screenshots/cockpit.png" alt="Startseite mit Projektampel: Gesamtstatus und die Dimensionen Termine, Budget, Umfang, Ressourcen und Zulieferer, jeweils mit Begründung" width="900">
</picture>

</div>

## Worum es geht

Die Anwendung begleitet die Leitung eines **Client-Server-Implementierungsprojekts** vom Projektauftrag bis zur Abnahme. Sie ist aus einer Sammlung von Markdown-Vorlagen ([`projekt-handbuch/`](projekt-handbuch/)) entstanden und macht daraus etwas, das mitdenkt: Listen, die überfällige Punkte markieren, Verknüpfungen zwischen allen Objekten und eine Wochenreview, die durch die Pflege des Projekts führt.

Sie ist eine **Progressive Web App**: Sie läuft vollständig im Browser, lässt sich installieren und funktioniert offline. Alle Daten bleiben **in IndexedDB auf dem eigenen Gerät**, ohne Anmeldung, ohne Server, ohne Cloud, ohne E-Mail-Versand. Gesichert und übertragen wird per Export und Import als `*.plprojekt.json`.

## Funktionen

| | |
|---|---|
| 🚦 **Projektampel** | Fünf Dimensionen (Termine, Budget, Umfang, Ressourcen, Zulieferer) mit nachvollziehbaren Regeln, Trend und begründetem manuellen Überschreiben |
| 📋 **Planung** | Projektauftrag, Stakeholder, Arbeitspakete (PSP), RACI-Matrix, Meilensteine mit Verschiebungshistorie |
| 🛡️ **Steuerung** | Aufgaben, RAID-Log mit Risikobewertung, Entscheidungen, Änderungsanträge, Lieferanten mit Lieferungen und Mängeln, Schnittstellen und offene Fragen |
| 📝 **Verlauf** | Besprechungsprotokolle (daraus direkt Aufgaben, Entscheidungen, Risiken), Projekttagebuch, Abnahmen, Lessons Learned, Kommunikationsplan, Glossar |
| 📊 **Berichte** | Versionierte Statusberichte, Wochenreview mit Checkliste, Heads-up-Notizen auf der Startseite, Einarbeitung und Übergabe für Vertretungen |
| 🔍 **Überblick** | Globale Suche, Zeitleiste über alle Ereignisse, „Lücken & Hinweise“ zu fehlenden Angaben |
| 🔗 **Nachvollziehbarkeit** | Prüfprotokoll jeder Änderung mit Bearbeiter, Verlauf auf jeder Detailseite, Verknüpfungen in beide Richtungen |
| 🖨️ **Ausdrucke** | Druckansichten für Statusberichte, Protokolle, Startseite und Einarbeitung |
| 💾 **Ihre Daten** | Bleiben im Browser; Export/Import je Projekt als JSON, Erinnerung an den Export, Demo-Projekt zum Ausprobieren, helles und dunkles Design |

## Einblicke

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/raid.png" alt="RAID-Log mit Risiken, Risikowert und Eskalationshinweis"><br><sub><b>RAID-Log</b>: Risiken mit Wert aus Wahrscheinlichkeit × Auswirkung, Hinweis auf Eskalation</sub></td>
    <td width="50%"><img src="docs/screenshots/raid-detail.png" alt="Detailseite eines Risikos mit Stand, Maßnahme und Verknüpfungen"><br><sub><b>Detailseite</b>: Stand, Maßnahme, Verknüpfungen und Erwähnungen in anderen Objekten</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/zeitleiste.png" alt="Zeitleiste mit Meilensteinen nach Monaten"><br><sub><b>Zeitleiste</b>: Meilensteine nach Monaten, Verschiebungen, Abnahmen und Entscheidungen</sub></td>
    <td><img src="docs/screenshots/review.png" alt="Wochenreview mit Checkliste und aktuellen Zahlen"><br><sub><b>Wochenreview</b>: geführte Checkliste mit den aktuellen Zahlen je Punkt</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/aufgaben.png" alt="Aufgabenliste mit Fälligkeiten und Status"><br><sub><b>Aufgaben</b>: Fälligkeiten, Überfälliges auf einen Blick, Status direkt in der Liste ändern</sub></td>
    <td><img src="docs/screenshots/suche.png" alt="Suchergebnisse mit hervorgehobenen Treffern"><br><sub><b>Suche</b>: über alle Bereiche, auch nach IDs wie <code>R-001</code> oder <code>AP-4.2</code></sub></td>
  </tr>
</table>

Status steht nie nur in Farbe, sondern immer als Symbol und Text. Die Oberfläche ist vollständig deutsch.

## Nutzung

Die Anwendung wird über **GitHub Pages** veröffentlicht (Workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml), Branch `main`, Ordner `app/`). Adresse öffnen, beim ersten Start ein Projekt anlegen, eine Projektdatei importieren oder **Erst einmal ausprobieren** wählen (Demo-Projekt). Über das Installationssymbol des Browsers lässt sie sich als App installieren.

Die Bedienung erklärt das **[Benutzerhandbuch](app/benutzerhandbuch.md)** (auch in der Anwendung unter „Hilfe“).

**Wichtig:** Die Daten liegen nur in diesem Browser. Exportieren Sie Ihre Projekte regelmäßig (die Anwendung erinnert nach 7 Tagen); wer die Browserdaten löscht, löscht auch die Projekte.

## Weiterentwicklung

Kein Build-Schritt: Die Dateien unter `app/` werden so ausgeliefert, wie sie im Repository liegen. Vue 3, Vue Router und Dexie liegen in `app/vendor/`; Komponenten sind ES-Module mit Template-Strings.

### Befehle

```
npm install
npm start            # Entwicklungsserver: http://127.0.0.1:8080 (statisch, app/)
npm test             # Logik-Tests (node:test + fake-indexeddb)
npm run test:e2e     # Oberfläche in Chromium (Playwright)
npm run lint         # ESLint + Prettier-Prüfung
npm run format       # Prettier anwenden
npm run sw           # app/sw.js neu erzeugen (nach jeder Änderung in app/)
npm run icons        # PNG-Icons aus app/icons/icon.svg
npm run check        # format, sw, lint, test
```

### Verzeichnisstruktur

```
app/                  veröffentlichte PWA
  index.html, manifest.webmanifest, sw.js, benutzerhandbuch.md, css/, icons/, vendor/
  js/core/            schema, storage (Dexie), store (Aktionen, Prüfprotokoll), transfer (Export/Import)
  js/logic/           Fachlogik je Modul, ohne Vue/DOM (Ampeln in status.mjs, Suche, Zeitleiste, Demo …)
  js/lib/             Helfer (Datum/Zahlen, Validierung, Markdown, Geheimnis-Warnung)
  js/ui/              gemeinsame Komponenten
  js/views/           Seiten je Modul
docs/                 architektur.md, annahmen.md, screenshots/
scripts/              serve.mjs, gen-sw.mjs, make-icons.mjs
test/, e2e/           Tests
projekt-handbuch/     fachliche Spezifikation (Vorlagen, nicht verändern)
```

Architektur, Datenmodell und Regeln je Modul: [`docs/architektur.md`](docs/architektur.md). Getroffene Annahmen: [`docs/annahmen.md`](docs/annahmen.md).

## Datenschutz und Sicherheit

- Keine Daten verlassen den Browser; es gibt keinen Server und keine externen Skripte (keine CDNs).
- **Keine Passwörter speichern:** Die Anwendung kennt nur Fundorte von Zugängen und warnt bei passwortähnlichen Eingaben.
- Exportdateien sind nicht verschlüsselt; behandeln Sie sie wie die Projektdaten selbst.
- Keine Anmeldung, kein Mehrbenutzerbetrieb. Wer Zugriff auf Browser und Gerät hat, hat Zugriff auf die Daten.

## Lizenz

[0BSD](LICENSE) (Zero-Clause BSD): Sie dürfen den Code ohne Bedingungen nutzen, ändern und weitergeben, auch kommerziell und ohne Namensnennung. Die Software wird ohne Gewährleistung bereitgestellt.
