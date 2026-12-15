// Hilfen für Ende-zu-Ende-Tests: echter Server mit leerer Datenbank im Speicher + Chromium
// (Playwright ist vorinstalliert). startApp meldet sich als admin an.
import { createRequire } from 'node:module';
import { startServer } from '../server/server.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

export const ADMIN_PASSWORD = 'admin-e2e-1';

export async function login(page, name, password) {
  await page.waitForSelector('#f-login_name');
  await page.fill('#f-login_name', name);
  await page.fill('#f-login_password', password);
  await page.click('button:has-text("Anmelden")');
  await page.waitForSelector('.sidebar-user');
}

export async function startApp({ loginAs = true } = {}) {
  const { server } = await startServer({
    port: 0,
    dbPath: ':memory:',
    adminPassword: ADMIN_PASSWORD,
  });
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async () => {
    const context = await browser.newContext({ locale: 'de-DE' });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      // Erwartete Antworten: 401 vor der Anmeldung, 409 im Konflikttest
      if (m.type() === 'error' && !/status of (401|409)/.test(m.text())) errors.push(m.text());
    });
    await page.goto(base);
    return page;
  };
  const page = await newPage();
  if (loginAs) await login(page, 'admin', ADMIN_PASSWORD);
  return {
    page,
    base,
    errors,
    newPage,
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
