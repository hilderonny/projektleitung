// Desktop-Hülle (Electron): startet den Express-Server im selben Prozess und zeigt ihn in einem Fenster.
// Der Server lauscht nur auf 127.0.0.1 und einem freien Port; ein Zufallstoken (Cookie) sperrt
// andere lokale Prozesse aus. Daten liegen im Benutzerordner (DATA_DIR überschreibt).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { app, BrowserWindow, Menu, dialog, shell, session, ipcMain } = require('electron');
const print = require('./print');
// Version aus der eigenen package.json (app.getVersion() hängt davon ab, womit Electron gestartet wurde)
const { version: VERSION } = require('../package.json');

if (app.isPackaged) process.env.NODE_ENV = 'production';

// Portable Windows-Version (ZIP): gepackt unter Windows, aber ohne das Deinstallationsprogramm,
// das der NSIS-Installer neben die .exe legt. Dann Daten im Ordner Projektleitung-Daten neben
// der .exe, Electrons Cache darin unter _electron. Muss vor app.ready und vor dem
// Single-Instance-Lock passieren.
function portableDataDir() {
  if (!app.isPackaged || process.platform !== 'win32') return null;
  const exeDir = path.dirname(process.execPath);
  if (fs.existsSync(path.join(exeDir, `Uninstall ${app.getName()}.exe`))) return null;
  return path.join(exeDir, 'Projektleitung-Daten');
}
const PORTABLE_DATA = portableDataDir();
if (PORTABLE_DATA) app.setPath('userData', path.join(PORTABLE_DATA, '_electron'));

const { load } = require('../src/config');
const { createLogger } = require('../src/logger');
const { start } = require('../src/start');
const { backupAll } = require('../src/services/backup');
const { ACCESS_COOKIE } = require('../src/middleware/context');

let win = null;
let server = null; // { url, manager, close }
let config = null;
let closed = false;

function configFor() {
  const dataDir =
    process.env.DATA_DIR || PORTABLE_DATA || path.join(app.getPath('userData'), 'data');
  return {
    ...load({ ...process.env, DATA_DIR: dataDir }),
    port: 0,
    accessToken: crypto.randomBytes(32).toString('hex'),
  };
}

const isLocal = (target) =>
  server && (target === server.url || target.startsWith(server.url + '/'));

function openExternal(target) {
  if (/^(https?:|mailto:)/i.test(target)) shell.openExternal(target);
}

function go(pathname) {
  if (win) win.loadURL(server.url + pathname);
}

// Ordner gibt es erst nach dem ersten Schreiben (z. B. Sicherungen); openPath meldet Fehler nur als Text
async function openFolder(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    /* Fehler meldet openPath */
  }
  const error = await shell.openPath(dir);
  if (error) dialog.showErrorBox('Ordner lässt sich nicht öffnen', `${dir}\n\n${error}`);
}

// Fenstertitel: Seitentitel mit Versionsnummer hinter dem Anwendungsnamen
function windowTitle(pageTitle) {
  const name = `Projektleitung ${VERSION}`;
  if (!pageTitle || pageTitle === 'Projektleitung') return name;
  return pageTitle.endsWith('Projektleitung')
    ? pageTitle.replace(/Projektleitung$/, name)
    : `${pageTitle} · ${name}`;
}

// Drucken: im Vorschaufenster direkt, sonst Vorschau der Seite im Hauptfenster
function printCommand() {
  const focused = BrowserWindow.getFocusedWindow();
  if (focused && print.isPreview(focused)) return print.printSource(focused);
  if (win) return print.openPreview(win, win.webContents);
}

function backupNow() {
  const results = backupAll(server.manager, config.backupDir);
  const failed = results.filter((r) => r.error);
  const lines = results.map((r) => (r.error ? `✗ ${r.name}: ${r.error}` : `✓ ${r.name}`));
  dialog.showMessageBox(win, {
    type: failed.length ? 'warning' : 'info',
    title: 'Sicherung',
    message: results.length
      ? `${results.length - failed.length} von ${results.length} Projekt(en) gesichert.`
      : 'Keine Projekte vorhanden, nichts zu sichern.',
    detail: lines.length ? `${lines.join('\n')}\n\nOrdner: ${config.backupDir}` : undefined,
  });
}

function about() {
  dialog.showMessageBox(win, {
    type: 'info',
    title: 'Über Projektleitung',
    message: `Projektleitung ${VERSION}`,
    detail:
      `Datenordner: ${config.dataDir}\nSicherungen: ${config.backupDir}\nProtokolle: ${config.logDir}\n\n` +
      `Electron ${process.versions.electron} · Node.js ${process.versions.node} · SQLite ${process.versions.sqlite}`,
  });
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const wc = () => win && win.webContents;
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'Datei',
      submenu: [
        { label: 'Startseite', accelerator: 'CmdOrCtrl+Shift+H', click: () => go('/') },
        { label: 'Einstellungen', click: () => go('/einstellungen') },
        { type: 'separator' },
        { label: 'Sicherung aller Projekte erstellen', click: backupNow },
        { label: 'Datenordner öffnen', click: () => openFolder(config.dataDir) },
        { label: 'Sicherungsordner öffnen', click: () => openFolder(config.backupDir) },
        { type: 'separator' },
        { label: 'Drucken …', accelerator: 'CmdOrCtrl+P', click: printCommand },
        // macOS kennt keine Fenstermenüs: Speichern der Vorschau hier anbieten
        ...(isMac
          ? [
              {
                label: 'Vorschau als PDF speichern …',
                accelerator: 'Cmd+S',
                click: () => {
                  const focused = BrowserWindow.getFocusedWindow();
                  if (focused && print.isPreview(focused)) print.savePdf(focused);
                },
              },
            ]
          : []),
        { type: 'separator' },
        isMac ? { role: 'close', label: 'Fenster schließen' } : { role: 'quit', label: 'Beenden' },
      ],
    },
    {
      label: 'Bearbeiten',
      submenu: [
        { role: 'undo', label: 'Rückgängig' },
        { role: 'redo', label: 'Wiederholen' },
        { type: 'separator' },
        { role: 'cut', label: 'Ausschneiden' },
        { role: 'copy', label: 'Kopieren' },
        { role: 'paste', label: 'Einfügen' },
        { role: 'selectAll', label: 'Alles auswählen' },
      ],
    },
    {
      label: 'Ansicht',
      submenu: [
        {
          label: 'Zurück',
          accelerator: isMac ? 'Cmd+[' : 'Alt+Left',
          click: () => wc() && wc().navigationHistory.goBack(),
        },
        {
          label: 'Vorwärts',
          accelerator: isMac ? 'Cmd+]' : 'Alt+Right',
          click: () => wc() && wc().navigationHistory.goForward(),
        },
        { role: 'reload', label: 'Neu laden' },
        { type: 'separator' },
        { role: 'zoomIn', label: 'Vergrößern' },
        { role: 'zoomOut', label: 'Verkleinern' },
        { role: 'resetZoom', label: 'Originalgröße' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Vollbild' },
        { role: 'toggleDevTools', label: 'Entwicklerwerkzeuge' },
      ],
    },
    {
      label: 'Hilfe',
      submenu: [
        { label: 'Benutzerhandbuch', accelerator: 'F1', click: () => go('/hilfe/handbuch') },
        { label: 'Protokollordner öffnen', click: () => openFolder(config.logDir) },
        { type: 'separator' },
        { label: 'Über Projektleitung', click: about },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// Electron hat kein eingebautes Kontextmenü; für Formulare braucht es mindestens Kopieren/Einfügen.
function contextMenu(wc, params) {
  const items = [];
  for (const s of params.dictionarySuggestions || []) {
    items.push({ label: s, click: () => wc.replaceMisspelling(s) });
  }
  if (params.misspelledWord) {
    if (!items.length) items.push({ label: 'Keine Vorschläge', enabled: false });
    items.push({ type: 'separator' });
  }
  const f = params.editFlags;
  if (params.isEditable) {
    items.push(
      { role: 'cut', label: 'Ausschneiden', enabled: f.canCut },
      { role: 'copy', label: 'Kopieren', enabled: f.canCopy },
      { role: 'paste', label: 'Einfügen', enabled: f.canPaste },
      { role: 'selectAll', label: 'Alles auswählen' },
    );
  } else if (params.selectionText) {
    items.push({ role: 'copy', label: 'Kopieren' });
  }
  if (params.linkURL && !isLocal(params.linkURL)) {
    items.push({ label: 'Link im Browser öffnen', click: () => openExternal(params.linkURL) });
  }
  if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
}

async function createWindow() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setSpellCheckerLanguages(['de-DE']);
  await ses.cookies.set({
    url: server.url,
    name: ACCESS_COOKIE,
    value: config.accessToken,
    httpOnly: true,
    sameSite: 'strict',
  });

  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 500,
    show: false,
    title: windowTitle(),
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => (win = null));
  win.on('page-title-updated', (e, title) => {
    e.preventDefault();
    win.setTitle(windowTitle(title));
  });

  const wc = win.webContents;
  // Nur die eigene Anwendung im Fenster; alles andere im Systembrowser
  wc.on('will-navigate', (e, target) => {
    if (!isLocal(target)) {
      e.preventDefault();
      openExternal(target);
    }
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (isLocal(url)) wc.loadURL(url);
    else openExternal(url);
    return { action: 'deny' };
  });
  wc.on('context-menu', (_e, params) => contextMenu(wc, params));
  // Maus-Zurück/-Vorwärts (Windows, Linux)
  win.on('app-command', (_e, cmd) => {
    if (cmd === 'browser-backward') wc.navigationHistory.goBack();
    if (cmd === 'browser-forward') wc.navigationHistory.goForward();
  });

  await win.loadURL(server.url + '/');
}

if (!app.requestSingleInstanceLock()) {
  // Zweite Instanz auf demselben Datenordner wäre unsicher: an die laufende abgeben
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(async () => {
    try {
      config = configFor();
      server = await start(config, { logger: createLogger(config.logDir) });
      buildMenu();
      await createWindow();
    } catch (e) {
      dialog.showErrorBox('Projektleitung konnte nicht starten', e.message || String(e));
      closed = true;
      app.exit(1);
    }
  });

  // Druckknopf der Seite (public/js/app.js über desktop/preload.js): nur vom Hauptfenster
  ipcMain.on('pl:print-preview', (e) => {
    if (win && e.sender === win.webContents) print.openPreview(win, win.webContents);
  });

  app.on('window-all-closed', () => app.quit());

  // Vor dem Beenden Server schließen und Checkpoint schreiben (Datenordner bleibt kopierbar)
  app.on('will-quit', (e) => {
    if (closed || !server) return;
    e.preventDefault();
    server.close().finally(() => {
      closed = true;
      app.quit();
    });
  });
}
