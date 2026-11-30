// npm run screenshots: README-Bilder nach docs/screenshots/ erzeugen.
// Läuft in Electron (Offscreen-Rendering): Demo-Projekt in einem temporären Datenordner,
// Server im selben Prozess, dann je Seite ein PNG. ./data wird nie angefasst.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, nativeTheme } = require('electron');

const OUT = path.join(__dirname, '..', 'docs', 'screenshots');
const WIDTH = 1440;
const HEIGHT = 900;

// name, Pfad, Darstellung; follow = Muster für den ersten passenden Link, der dann geöffnet wird
const SHOTS = [
  { name: 'cockpit', path: '/' },
  { name: 'cockpit-dunkel', path: '/', theme: 'dark' },
  { name: 'zeitleiste', path: '/zeitleiste' },
  { name: 'raid', path: '/raid' },
  { name: 'aufgaben', path: '/aufgaben' },
  { name: 'raid-detail', path: '/raid', follow: /^\/raid\/\d+$/ },
  { name: 'review', path: '/review' },
  { name: 'suche', path: '/suche?q=Schnittstelle' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function prepare() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-screens-'));
  process.env.DATA_DIR = dataDir;
  const { load } = require('../src/config');
  const { createManager } = require('../src/db/manager');
  const { setUserName } = require('../src/services/appsettings');
  const { createDemoProject } = require('./seed-demo');
  const { start } = require('../src/start');

  const config = { ...load(), port: 0 };
  const logger = { info() {}, warn() {}, error: console.error };
  const manager = createManager({ ...config, logger });
  manager.scan();
  setUserName(manager.registry, 'Erika Mustermann');
  createDemoProject(manager);
  manager.close();
  const server = await start(config, { logger });
  return { dataDir, server };
}

async function capture(win, url, shot) {
  nativeTheme.themeSource = shot.theme || 'light';
  await win.loadURL(url + shot.path);
  if (shot.follow) {
    const href = await win.webContents.executeJavaScript(
      `[...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'))` +
        `.find((h) => ${shot.follow}.test(h))`,
    );
    if (!href) throw new Error(`Kein Link ${shot.follow} auf ${shot.path}`);
    await win.loadURL(url + href);
  }
  await win.webContents.insertCSS('::-webkit-scrollbar { display: none; }');
  await sleep(400);
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: WIDTH, height: HEIGHT });
  const png = image.resize({ width: WIDTH, height: HEIGHT }).toPNG();
  fs.writeFileSync(path.join(OUT, `${shot.name}.png`), png);
  console.log(`docs/screenshots/${shot.name}.png (${Math.round(png.length / 1024)} KB)`);
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  let ctx;
  try {
    ctx = await prepare();
    fs.mkdirSync(OUT, { recursive: true });
    const win = new BrowserWindow({
      width: WIDTH,
      height: HEIGHT,
      show: false,
      useContentSize: true,
      webPreferences: { offscreen: true },
    });
    win.webContents.setZoomFactor(1);
    for (const shot of SHOTS) await capture(win, ctx.server.url, shot);
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    if (ctx) {
      await ctx.server.close();
      fs.rmSync(ctx.dataDir, { recursive: true, force: true });
    }
    app.quit();
  }
});
