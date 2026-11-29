// npm run desktop:icon: build/icon.svg → build/icon.png (1024×1024, Quelle für alle Plattform-Icons).
// Läuft in Electron (Offscreen-Rendering), damit kein zusätzliches Grafikpaket nötig ist.
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const dir = path.join(__dirname, '..', 'build');
const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
const html =
  '<!doctype html><html><head><style>html,body{margin:0;background:transparent;overflow:hidden}img{display:block}</style></head><body>' +
  `<img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="1024" height="1024">` +
  '</body></html>';

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    useContentSize: true,
    webPreferences: { offscreen: true },
  });
  win.webContents.setZoomFactor(1);
  await win.loadURL(`data:text/html;base64,${Buffer.from(html).toString('base64')}`);
  await new Promise((r) => setTimeout(r, 300));
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
  const png = image.resize({ width: 1024, height: 1024 }).toPNG();
  fs.writeFileSync(path.join(dir, 'icon.png'), png);
  console.log(`build/icon.png geschrieben (${Math.round(png.length / 1024)} KB)`);
  app.quit();
});
