// Druckvorschau für die Desktop-Hülle. Electron zeigt bei window.print() nur den Druckdialog des
// Systems ohne Vorschau. Deshalb: Seite per Chromium als PDF setzen (gleicher Druckweg wie im
// Browser, inkl. @media print und wiederholter <thead>-Kopfzeile) und im eingebauten PDF-Betrachter
// zeigen. Von dort drucken (gleiche Seite über den Systemdialog) oder als PDF speichern.
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, Menu, dialog } = require('electron');

const previews = new Map(); // Vorschaufenster → { source, pdf, name }

// Dateiname aus dem Seitentitel („Statusbericht SB-001 · Projektleitung 1.0.0“ → „Statusbericht SB-001“)
function fileNameFor(title) {
  const base = String(title || '')
    .replace(/\s*·\s*Projektleitung.*$/, '')
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, '-')
    .trim()
    .slice(0, 100);
  return (base || 'Projektleitung') + '.pdf';
}

function printSource(pv) {
  const entry = previews.get(pv);
  if (entry && !entry.source.isDestroyed()) entry.source.print();
}

async function savePdf(pv) {
  const entry = previews.get(pv);
  if (!entry) return;
  const { canceled, filePath } = await dialog.showSaveDialog(pv, {
    title: 'Als PDF speichern',
    defaultPath: path.join(app.getPath('documents'), entry.name),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (canceled || !filePath) return;
  try {
    fs.writeFileSync(filePath, entry.pdf);
  } catch (e) {
    dialog.showErrorBox('PDF konnte nicht gespeichert werden', e.message);
  }
}

function previewMenu(pv) {
  return Menu.buildFromTemplate([
    {
      label: 'Vorschau',
      submenu: [
        { label: 'Drucken …', accelerator: 'CmdOrCtrl+P', click: () => printSource(pv) },
        { label: 'Als PDF speichern …', accelerator: 'CmdOrCtrl+S', click: () => savePdf(pv) },
        { type: 'separator' },
        { label: 'Schließen', accelerator: 'Esc', click: () => pv.close() },
      ],
    },
  ]);
}

// Vorschau der Seite in `source` (webContents) öffnen
async function openPreview(parent, source) {
  const title = source.getTitle();
  let pdf;
  try {
    pdf = await source.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    });
  } catch (e) {
    dialog.showErrorBox('Druckvorschau nicht möglich', e.message);
    return;
  }
  const name = fileNameFor(title);
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'pl-vorschau-'));
  const file = path.join(dir, name);
  fs.writeFileSync(file, pdf);

  const pv = new BrowserWindow({
    parent,
    width: 1000,
    height: Math.min(1100, parent.getBounds().height),
    title: `Druckvorschau – ${name.replace(/\.pdf$/, '')}`,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      plugins: true,
    },
  });
  previews.set(pv, { source, pdf, name });
  pv.setMenu(previewMenu(pv));
  pv.on('page-title-updated', (e) => e.preventDefault());
  pv.on('closed', () => {
    previews.delete(pv);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  // Der PDF-Betrachter darf nichts nachladen oder wegnavigieren
  pv.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  pv.webContents.on('will-navigate', (e) => e.preventDefault());
  await pv.loadFile(file);
}

const isPreview = (w) => previews.has(w);

module.exports = { openPreview, printSource, savePdf, isPreview, fileNameFor };
