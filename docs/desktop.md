# Desktop-Anwendung: Bauen und Installieren

Die Anwendung lässt sich als eigenständiges Programm für **Windows, macOS und Linux** bauen. Technisch ist das eine Electron-Hülle (`desktop/main.js`): Sie startet denselben Express-Server im eigenen Prozess und zeigt ihn in einem Fenster. Node.js muss auf dem Zielrechner nicht installiert sein, ein Browser auch nicht.

Gebaut wird **auf dem jeweiligen Betriebssystem selbst**: den Windows-Installer unter Windows, die macOS-App auf einem Mac, die Linux-Pakete unter Linux. Ein späterer Build über GitHub Actions folgt demselben Ablauf.

## Was Sie bekommen

| System | Datei in `dist/` | Installation |
|---|---|---|
| Windows (x64) | `Projektleitung-<Version>-win-x64.exe` | Installer (ohne Administratorrechte, Zielordner wählbar), Startmenü- und Desktop-Verknüpfung |
| Windows (x64), portabel | `Projektleitung-<Version>-win-x64.zip` | Keine Installation: ZIP entpacken und `Projektleitung.exe` starten (auch vom USB-Stick); Daten im selben Ordner, siehe [Portable Version](#portable-version-windows) |
| macOS | `Projektleitung-<Version>-mac-arm64.dmg` (Apple Silicon) bzw. `…-mac-x64.dmg` (Intel) | DMG öffnen, App in „Programme“ ziehen |
| Linux (x64) | `Projektleitung-<Version>-linux-x86_64.AppImage` und `…-linux-amd64.deb` | AppImage ausführbar machen und starten, oder `.deb` installieren |

Größe: etwa 120 MB je Installer, das Windows-ZIP etwa 155 MB (Chromium und Node sind enthalten).

## Voraussetzungen

### Zum Benutzen (Installer, ZIP, DMG, AppImage, deb)

**Keine.** Die Pakete bringen alles mit, was sie brauchen, auch Node.js und die Browser-Engine. Auf dem Rechner, auf dem die Anwendung läuft, müssen weder Git noch Node.js noch ein bestimmter Browser installiert sein. Die Systemanforderungen sind die von Electron 45: Windows 10 oder neuer (64 Bit), macOS 12 oder neuer, ein aktuelles 64-Bit-Linux.

### Zum Bauen (alle Systeme)

Nur der Rechner, auf dem Sie die Pakete erzeugen, braucht:

- **Git** und **Node.js ≥ 22.13** (empfohlen: aktuelle LTS, getestet mit Node 24) mit npm.
- Internetzugang beim ersten Build: electron-builder lädt Electron und die Paketierwerkzeuge herunter und legt sie im Cache ab (Windows `%LOCALAPPDATA%\electron-builder\Cache`, macOS `~/Library/Caches/electron-builder`, Linux `~/.cache/electron-builder`).
- Keine Code-Signatur. Die Pakete sind unsigniert; was das je System bedeutet, steht unten.

## Ablauf (auf jedem System gleich)

```
git clone <Repository> projektleitung
cd projektleitung
npm ci                 # genau die Versionen aus package-lock.json
npm test               # optional, sollte grün sein
npm run desktop        # optional: Desktop-Version aus dem Quellcode starten (ohne Paket)
npm run dist           # Paket für das aktuelle System nach dist/
```

`npm run dist` baut für das System, auf dem es läuft. Ausdrücklich geht auch `npm run dist:win`, `npm run dist:mac` oder `npm run dist:linux`.

**Version:** Der Dateiname enthält `version` aus `package.json`. Erhöhen Sie sie vor einem Build, den Sie installieren wollen (z. B. `npm version minor --no-git-tag-version`), damit sich Installer unterscheiden lassen.

**Icon:** `build/icon.png` (1024 × 1024) ist eingecheckt und dient als Quelle für alle Systeme. Nach einer Änderung an `build/icon.svg` erzeugt `npm run desktop:icon` es neu.

## Windows

Zum Bauen: Node.js (Installer von nodejs.org oder `winget install OpenJS.NodeJS.LTS`), Git.

```
npm ci
npm run dist:win
```

Ergebnis: `dist\Projektleitung-<Version>-win-x64.exe` (Installer) und `dist\Projektleitung-<Version>-win-x64.zip` (portabel). Zum Ausprobieren ohne Installation liegt das entpackte Programm in `dist\win-unpacked\Projektleitung.exe`.

Installation: Installer starten. Da er unsigniert ist, meldet Windows SmartScreen „Der Computer wurde durch Windows geschützt“. Klicken Sie auf **Weitere Informationen → Trotzdem ausführen**. Der Installer fragt nach dem Zielordner und braucht keine Administratorrechte (Standard: `%LOCALAPPDATA%\Programs\Projektleitung`).

Hinweis für das VS-Code-Terminal: Dort ist `ELECTRON_RUN_AS_NODE=1` gesetzt. `npm run desktop` entfernt die Variable selbst. Wenn Sie Electron oder `dist\win-unpacked\Projektleitung.exe` direkt aus diesem Terminal starten, lassen Sie die Variable weg (PowerShell: `Remove-Item Env:ELECTRON_RUN_AS_NODE`).

### Portable Version (Windows)

`Projektleitung-<Version>-win-x64.zip` braucht keine Installation und keine Administratorrechte:

1. ZIP mit Rechtsklick → **Alle extrahieren** entpacken, zum Beispiel auf einen USB-Stick oder nach `D:\Programme`. Die Dateien liegen im ZIP ohne eigenen Oberordner; „Alle extrahieren“ legt einen an. Entpacken Sie nicht in einen Ordner, in dem schon andere Dateien liegen.
2. Im entpackten Ordner `Projektleitung.exe` starten. Für bequemen Zugriff: Rechtsklick → **Verknüpfung erstellen** und die Verknüpfung auf den Desktop ziehen.

Die Daten liegen dann im Ordner **`Projektleitung-Daten`** im selben Ordner wie `Projektleitung.exe` (`app.db`, `projects/`, `backups/`, `logs/`; Electrons Zwischenspeicher in `_electron/`). Den Ordner `%APPDATA%` fasst die portable Version nicht an. Der entpackte Ordner ist damit Ihre komplette Anwendung samt Daten.

So erkennt das Programm, dass es portabel läuft: Neben `Projektleitung.exe` liegt kein `Uninstall Projektleitung.exe`. Das Deinstallationsprogramm legt nur der Installer an.

Hinweise:

- Der erste Start nach dem Entpacken kann einige Sekunden dauern, weil der Virenscanner die neuen Dateien prüft. Danach startet die Anwendung in unter einer Sekunde, so schnell wie die installierte Version.
- Gut geeignet für Rechner ohne Installationsrechte oder um die Anwendung samt Daten mitzunehmen.
- **Aktualisieren:** Neues ZIP in einen neuen Ordner entpacken und den Ordner `Projektleitung-Daten` aus dem alten Ordner hineinverschieben (Anwendung vorher schließen). Entpacken Sie nicht über den alten Ordner: Dateien, die es in der neuen Version nicht mehr gibt, blieben sonst liegen.
- Auf einem USB-Stick: Ziehen Sie den Stick erst ab, wenn das Fenster geschlossen ist. Erst dann sind die Datenbanken sauber abgeschlossen. Ein Netzlaufwerk funktioniert, solange nur eine Person die Anwendung von dort startet (SQLite und Netzlaufwerke vertragen keinen gleichzeitigen Zugriff).
- Installierte und portable Version haben getrennte Daten. Zum Übertragen: Export/Import.

## macOS

Zum Bauen:

```
xcode-select --install          # Kommandozeilenwerkzeuge (bringt auch git mit)
brew install node               # oder Installer von nodejs.org
```

Bauen:

```
npm ci
npm run dist:mac                # für die Architektur des Macs
npm run dist:mac -- --arm64     # nur Apple Silicon
npm run dist:mac -- --x64       # nur Intel
npm run dist:mac -- --universal # eine App für beide (etwa doppelt so groß)
```

Ergebnis: `dist/Projektleitung-<Version>-mac-<arch>.dmg`, außerdem die fertige App unter `dist/mac-arm64/Projektleitung.app` (bzw. `dist/mac/`).

Installation: DMG öffnen und **Projektleitung** in „Programme“ ziehen.

Unsigniert heißt auf dem Mac:

- **Auf demselben Mac gebaut:** startet normal.
- **Von einem anderen Rechner kopiert oder heruntergeladen** (USB-Stick, AirDrop, Download): macOS meldet „kann nicht geöffnet werden, da der Entwickler nicht verifiziert werden kann“ oder „ist beschädigt“. Dann einmalig im Terminal:

  ```
  xattr -dr com.apple.quarantine /Applications/Projektleitung.app
  ```

  Hilft das nicht (Apple Silicon, „beschädigt“), zusätzlich ad hoc signieren:

  ```
  codesign --force --deep --sign - /Applications/Projektleitung.app
  ```

  Alternativ: **Systemeinstellungen → Datenschutz & Sicherheit → Dennoch öffnen**.

Beim Schließen des letzten Fensters beendet sich die App vollständig (anders als bei vielen Mac-Programmen). So ist sichergestellt, dass die Datenbanken sauber abgeschlossen sind.

## Linux

Zum Bauen (Debian/Ubuntu):

```
sudo apt install git curl
# Node.js LTS, z. B. über nvm oder die Pakete von NodeSource
```

Bauen:

```
npm ci
npm run dist:linux
```

Ergebnis: `dist/Projektleitung-<Version>-linux-x86_64.AppImage` und `dist/Projektleitung-<Version>-linux-amd64.deb`. Das entpackte Programm liegt in `dist/linux-unpacked/`.

**Installation als `.deb` (empfohlen für Ubuntu/Debian):**

```
sudo apt install ./dist/Projektleitung-<Version>-linux-amd64.deb
```

Danach steht „Projektleitung“ im Anwendungsmenü (Kategorie Büro).

**AppImage (ohne Installation, jede Distribution):**

```
chmod +x Projektleitung-<Version>-linux-x86_64.AppImage
./Projektleitung-<Version>-linux-x86_64.AppImage
```

Bekannte Stolpersteine beim AppImage:

- „AppImages require FUSE to run“: `sudo apt install libfuse2` (Ubuntu 24.04: `libfuse2t64`).
- Ubuntu 23.10 und neuer: Absturz mit Meldung zur „SUID sandbox“ oder „no usable sandbox“. Ursache ist die AppArmor-Beschränkung für Benutzernamensräume. Verwenden Sie das `.deb`-Paket, oder starten Sie das AppImage mit `--no-sandbox`.

## Erster Start und Datenablage

Die Desktop-Version speichert ihre Daten **im Benutzerordner**, nicht im Programmordner:

| System | Datenordner |
|---|---|
| Windows | `%APPDATA%\Projektleitung\data` |
| Windows, portabel (ZIP) | `Projektleitung-Daten` im Ordner von `Projektleitung.exe` |
| macOS | `~/Library/Application Support/Projektleitung/data` |
| Linux | `~/.config/Projektleitung/data` |

Darin liegt dieselbe Struktur wie beim Start aus dem Quellcode (`app.db`, `projects/`, `backups/`, `logs/`). Die Umgebungsvariable `DATA_DIR` lenkt den Ordner um, wie bei `npm start`. Die genauen Pfade zeigt das Menü **Hilfe → Über Projektleitung**, und **Datei → Datenordner öffnen** öffnet den Ordner im Dateimanager. `npm run desktop` nutzt denselben Ordner wie die installierte App. `npm start` nutzt weiterhin `./data` im Repository.

**Projekte aus der Browser-Version übernehmen:** In der Browser-Version (`npm start`) unter „Projekte“ jedes Projekt **exportieren** (`*.plprojekt`) und in der Desktop-Version **importieren**. Alternativ kopieren Sie bei beendeter Anwendung den ganzen Ordner `data/` an die oben genannte Stelle.

Deinstallieren entfernt die Daten nicht.

## Aktualisieren

Neue Version bauen (Version in `package.json` erhöht) und über die alte installieren: Windows-Installer erneut ausführen, auf dem Mac die App in „Programme“ ersetzen, unter Linux `sudo apt install ./….deb` bzw. das neue AppImage verwenden. Die Daten bleiben unberührt. Projekte werden beim ersten Öffnen automatisch auf das neue Schema gebracht. Eine **ältere** Programmversion öffnet Projekte, die eine neuere bereits umgestellt hat, nicht (Meldung „Nicht lesbar“). Machen Sie daher vor einem Update eine Sicherung (**Datei → Sicherung aller Projekte erstellen**). Automatische Updates gibt es bewusst nicht (keine Cloud).

## Was die Hülle tut (für Fachleute)

- Der Server lauscht nur auf `127.0.0.1` mit einem **freien Port** und verlangt ein **Zufallstoken** (Cookie `pl_access`, bei jedem Start neu). Andere Programme auf dem Rechner bekommen `403`.
- Es läuft **nur eine Instanz**; ein zweiter Start holt das vorhandene Fenster nach vorn.
- Beim Beenden schließt die Hülle Server und Datenbanken (Checkpoint). Der Datenordner ist danach kopierbar.
- Links auf fremde Adressen öffnen im Systembrowser. Berechtigungsanfragen (Kamera, Standort, …) werden abgelehnt. Das Fenster läuft mit Sandbox und ohne Node-Zugriff. Ein Preload (`desktop/preload.js`) gibt der Seite genau eine Funktion: `window.plDesktop.print()`.
- Fenstertitel: Seitentitel und „Projektleitung <Version>“ (Version aus `package.json`).
- Menü: Startseite, Einstellungen, Sicherung, Daten-/Sicherungs-/Protokollordner öffnen (fehlende Ordner werden angelegt), Drucken, Zurück/Vorwärts, Zoom, Benutzerhandbuch (F1). Rechtsklick bietet Ausschneiden/Kopieren/Einfügen und Rechtschreibvorschläge (Deutsch).
- Exporte (`*.plprojekt`) fragen mit dem Speichern-Dialog des Systems nach dem Ziel.
- **Druckvorschau** (`desktop/print.js`): Electron zeigt bei `window.print()` nur den Druckdialog des Systems ohne Vorschau. Die Hülle setzt die Seite deshalb mit `printToPDF` (A4, Hintergründe, `@page`-Angaben der Seite) und zeigt das PDF in Chromiums PDF-Betrachter. „Drucken …“ druckt die Originalseite über den Systemdialog, „Als PDF speichern …“ schreibt das Vorschau-PDF.

## Fehlersuche

| Problem | Lösung |
|---|---|
| Fenster erscheint nicht, keine Meldung | Protokoll `logs/app.log` im Datenordner ansehen; läuft schon eine Instanz (Taskleiste/Dock)? |
| „Projektleitung konnte nicht starten“ | Die Meldung nennt die Ursache (z. B. Datenordner nicht beschreibbar); Details in `logs/app.log` |
| `npm run desktop` startet nur Node, Fehler `Cannot read properties of undefined (reading 'whenReady')` | Electron direkt gestartet, während `ELECTRON_RUN_AS_NODE` gesetzt war; immer `npm run desktop` verwenden |
| Build bricht beim Herunterladen ab | Proxy/Firewall; erneut ausführen (bereits Geladenes liegt im Cache) |
| `npm ci` meldet abweichende Node-Version | Node ≥ 22.13 installieren |
