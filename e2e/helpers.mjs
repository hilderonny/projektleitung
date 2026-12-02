// Hilfen für Ende-zu-Ende-Tests: statischer Server + Chromium (Playwright ist vorinstalliert).
import { createRequire } from 'node:module';
import { serve } from '../scripts/serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

export async function startApp() {
  const server = await serve(0);
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ serviceWorkers: 'block', locale: 'de-DE' });
  const errors = [];
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(base);
  return {
    page,
    base,
    errors,
    async close() {
      await browser.close();
      server.close();
    },
  };
}

// Neues Projekt über die Oberfläche anlegen
export async function createProject(page, name = 'E2E-Projekt') {
  await page.goto(page.url().split('#')[0] + '#/projekte/neu?start=neu');
  await page.fill('#f-name', name);
  await page.click('button:has-text("Projekt anlegen")');
  await page.waitForSelector(`.topbar summary:has-text("${name}")`);
}
