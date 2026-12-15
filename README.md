<div align="center">

<img src="app/icons/icon-192.png" alt="" width="96" height="96">

# Projektleitungs-Cockpit

**Ein Werkzeug für Projektleiterinnen und Projektleiter, die noch nicht jeden Kniff kennen.**<br>
Aufgaben, Risiken, Meilensteine, Entscheidungen, Lieferanten und Statusberichte an einem Ort,<br>
mit Ampeln, die erklären, warum sie rot sind, und Hilfetexten, die sagen, was als Nächstes zu tun ist.

Läuft auf einem eigenen Server im internen Netz – mehrere Benutzer, Daten zentral in SQLite.

![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2022.13%2C%20ohne%20Pakete-339933?logo=nodedotjs&logoColor=white)
![Vue](https://img.shields.io/badge/Vue-3%20ohne%20Build-4FC08D?logo=vuedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/Daten-SQLite%20auf%20dem%20Server-003B57)
![Cloud](https://img.shields.io/badge/Cloud-keine-success)
[![Lizenz: 0BSD](https://img.shields.io/badge/Lizenz-0BSD-blue)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/cockpit-dunkel.png">
  <img src="docs/screenshots/cockpit.png" alt="Startseite mit Projektampel: Gesamtstatus und die Dimensionen Termine, Budget, Umfang, Ressourcen und Zulieferer, jeweils mit Begründung" width="900">
</picture>

</div>

## Worum es geht

Die Anwendung begleitet die Leitung eines **Client-Server-Implementierungsprojekts** vom Projektauftrag bis zur Abnahme. Sie ist aus einer Sammlung von Markdown-Vorlagen ([`projekt-handbuch/`](projekt-handbuch/)) entstanden und macht daraus etwas, das mitdenkt: Listen, die überfällige Punkte markieren, Verknüpfungen zwischen allen Objekten und eine Wochenreview, die durch die Pflege des Projekts führt.

Sie besteht aus einem kleinen **Node.js-Server** (nur eingebaute Module, Datenbank SQLite) und einer Browser-Oberfläche. Mehrere Personen arbeiten mit eigener Anmeldung an denselben Projekten; jede Änderung steht mit Namen im Prüfprotokoll. Speichern zwei Personen gleichzeitig, gilt die erste Änderung, die zweite wird gemeldet und muss wiederholt werden (kein Zusammenführen). Keine Cloud, kein E-Mail-Versand. Projekte lassen sich als `*.plprojekt.json` exportieren und importieren.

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
| 👥 **Mehrere Benutzer** | Anmeldung, Rollen Administrator und Autor, Benutzerverwaltung, Konflikterkennung beim gleichzeitigen Speichern, Änderungen anderer erscheinen automatisch |
| 💾 **Ihre Daten** | Zentral auf dem eigenen Server; Export/Import je Projekt als JSON, Demo-Projekt zum Ausprobieren, helles und dunkles Design |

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

## Installation und Betrieb

Voraussetzung: **Node.js ≥ 22.13** (wegen `node:sqlite`). Der Server braucht keine npm-Pakete.

```
git clone https://github.com/hilderonny/projektleitung.git
cd projektleitung
PL_ADMIN_PASSWORD='ein-sicheres-passwort' node server/server.mjs
```

Beim ersten Start wird der Benutzer `admin` angelegt (ohne `PL_ADMIN_PASSWORD` mit Zufallspasswort, das im Log steht). Danach unter „Konto“ weitere Benutzer anlegen.

| Variable | Bedeutung | Standard |
|---|---|---|
| `PL_PORT` | Port | `8080` |
| `PL_HOST` | Adresse | `127.0.0.1` (nur der Reverse Proxy greift zu) |
| `PL_DB` | SQLite-Datei | `data/projektleitung.db` |
| `PL_ADMIN_PASSWORD` | Passwort von `admin` beim ersten Start | zufällig |
| `PL_COOKIE_SECURE` | `1` = Sitzungs-Cookie nur über HTTPS | aus |

**Passwort zurücksetzen** (z. B. wenn kein Administrator mehr hinein kommt):

```
node server/server.mjs reset-password admin 'neues-passwort'
```

**systemd** (`/etc/systemd/system/projektleitung.service`):

```
[Unit]
Description=Projektleitungs-Cockpit
After=network.target

[Service]
User=projektleitung
WorkingDirectory=/opt/projektleitung
Environment=PL_DB=/var/lib/projektleitung/projektleitung.db
Environment=PL_COOKIE_SECURE=1
ExecStart=/usr/bin/node server/server.mjs
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

**Reverse Proxy** (nginx, auch unter einem Unterpfad; die App nutzt nur relative Pfade):

```
location /projektleitung/ {
    proxy_pass http://127.0.0.1:8080/;
    client_max_body_size 110m;   # Import großer Projektdateien
}
```

Ohne TLS am Proxy `PL_COOKIE_SECURE` weglassen.

**Datensicherung:** die SQLite-Datei sichern, im laufenden Betrieb konsistent mit

```
sqlite3 /var/lib/projektleitung/projektleitung.db ".backup '/sicherung/projektleitung.db'"
```

**Umstieg von der früheren Browser-Version:** dort jedes Projekt exportieren und hier unter „Projekte“ → „Importieren“ einlesen.

Die Bedienung erklärt das **[Benutzerhandbuch](app/benutzerhandbuch.md)** (auch in der Anwendung unter „Hilfe“).

## Weiterentwicklung

Kein Build-Schritt: Die Dateien unter `app/` werden so ausgeliefert, wie sie im Repository liegen. Vue 3 und Vue Router liegen in `app/vendor/`; Komponenten sind ES-Module mit Template-Strings. Die npm-Pakete werden nur für Tests und Linting gebraucht.

### Befehle

```
npm install
npm start            # Server: http://127.0.0.1:8080 (Datenbank data/projektleitung.db)
npm test             # Logik- und Server-Tests (node:test, SQLite im Speicher)
npm run test:e2e     # Oberfläche in Chromium (Playwright)
npm run lint         # ESLint + Prettier-Prüfung
npm run format       # Prettier anwenden
npm run icons        # PNG-Icons aus app/icons/icon.svg
npm run check        # format, lint, test
```

### Verzeichnisstruktur

```
server/               Node.js-Server: server.mjs (HTTP, Routen), projects.mjs (Speichern, Konflikte),
                      auth.mjs (Benutzer, Anmeldung), database.mjs (SQLite)
app/                  Browser-Oberfläche (vom Server ausgeliefert)
  index.html, benutzerhandbuch.md, css/, icons/, vendor/
  js/core/            schema, backend (API-Zugriff), store (Aktionen, Prüfprotokoll), transfer (Export/Import)
  js/logic/           Fachlogik je Modul, ohne Vue/DOM (Ampeln in status.mjs, Suche, Zeitleiste, Demo …)
  js/lib/             Helfer (Datum/Zahlen, Validierung, Markdown, Geheimnis-Warnung)
  js/ui/              gemeinsame Komponenten
  js/views/           Seiten je Modul
docs/                 architektur.md, annahmen.md, screenshots/
scripts/              make-icons.mjs
test/, e2e/           Tests
projekt-handbuch/     fachliche Spezifikation (Vorlagen, nicht verändern)
```

Architektur, Datenmodell und Regeln je Modul: [`docs/architektur.md`](docs/architektur.md). Getroffene Annahmen: [`docs/annahmen.md`](docs/annahmen.md).

## Datenschutz und Sicherheit

- Die Daten liegen nur auf Ihrem Server; es gibt keine externen Skripte (keine CDNs) und keine Verbindungen nach außen.
- Passwörter der Benutzer liegen nur als scrypt-Hash vor; Sitzungen per HttpOnly-Cookie (`SameSite=Strict`), schreibende Anfragen nur als JSON (Schutz vor CSRF).
- Der Server spricht nur HTTP; TLS übernimmt der Reverse Proxy.
- **Keine Passwörter speichern:** Die Anwendung kennt nur Fundorte von Zugängen und warnt bei passwortähnlichen Eingaben.
- Exportdateien sind nicht verschlüsselt; behandeln Sie sie wie die Projektdaten selbst.
- Keine Rechte je Projekt: Alle angemeldeten Personen sehen und bearbeiten alle Projekte.

## Lizenz

[0BSD](LICENSE) (Zero-Clause BSD): Sie dürfen den Code ohne Bedingungen nutzen, ändern und weitergeben, auch kommerziell und ohne Namensnennung. Die Software wird ohne Gewährleistung bereitgestellt.
