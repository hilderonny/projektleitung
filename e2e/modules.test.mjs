/* global location -- läuft im Browser (page.evaluate) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, createProject } from './helpers.mjs';

const go = async (page, hash) => {
  await page.evaluate((h) => (location.hash = h), hash);
  await page.waitForTimeout(250);
};

test('Demo-Projekt: alle Seiten der Navigation laden ohne Fehler', async () => {
  const app = await startApp();
  const { page } = app;
  try {
    await page.click('button.choice-card:has-text("ausprobieren")');
    await page.waitForSelector('.topbar summary:has-text("Einführung Auftragsverwaltung")');
    const links = await page.$$eval('nav a[href^="#/"]', (as) => [
      ...new Set(as.map((a) => a.getAttribute('href'))),
    ]);
    assert.ok(links.length > 20, `zu wenige Navigationseinträge: ${links.length}`);
    for (const href of [
      ...links,
      '#/raid/1',
      '#/meilensteine/1',
      '#/besprechungen/1',
      '#/statusberichte/1',
      '#/hilfe/handbuch',
      '#/suche?q=erp',
    ]) {
      await go(page, href);
      const h1 = (await page.textContent('h1'))?.trim();
      assert.ok(h1 && !/nicht gefunden/i.test(h1), `${href}: ${h1}`);
    }
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('Aufgabe anlegen, Status ändern, suchen, archivieren', async () => {
  const app = await startApp();
  const { page } = app;
  try {
    await createProject(page, 'Ablauf');
    await go(page, '#/aufgaben/neu');
    await page.fill('#f-title', 'Testzugang anfordern');
    await page.click('button:has-text("Speichern")');
    await page.waitForSelector('h1:has-text("Testzugang anfordern")');
    await go(page, '#/aufgaben');
    await page.selectOption('select[aria-label="Status von T-001"]', 'erledigt');
    await page.waitForTimeout(200);
    await page.fill('#global-search', 'testzug');
    await page.press('#global-search', 'Enter');
    await page.waitForSelector('.search-hits mark:has-text("Testzugang")');
    await go(page, '#/aufgaben/1');
    await page.click('button:has-text("Archivieren")');
    await page.click('dialog button:has-text("Archivieren")');
    await page.waitForURL(/#\/aufgaben$/);
    await go(page, '#/suche?q=testzug');
    await page.waitForSelector('.empty h3:has-text("Nichts gefunden")');
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('Export, Löschen und Import als Rundreise', async () => {
  const app = await startApp();
  const { page } = app;
  try {
    await createProject(page, 'Rundreise');
    await go(page, '#/aufgaben/neu');
    await page.fill('#f-title', 'Bleibt erhalten');
    await page.click('button:has-text("Speichern")');
    await page.waitForSelector('h1:has-text("Bleibt erhalten")');
    await go(page, '#/projekte');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("Exportieren")'),
    ]);
    const file = await download.path();
    await page.click('button:has-text("Archivieren")');
    await page.click('dialog button:has-text("Archivieren")');
    await page.click('button:has-text("Endgültig löschen")');
    await page.click('dialog button:has-text("Endgültig löschen")');
    await page.waitForSelector('text=Projekt gelöscht');
    await go(page, '#/projekte/neu');
    await page.waitForSelector('h1:has-text("Willkommen")');
    await page.click('a.choice-card:has-text("importieren")');
    await page.setInputFiles('#f-import-file', file);
    await page.click('button:has-text("Datei prüfen")');
    await page.waitForSelector('text=Rundreise');
    await page.click('button:has-text("Importieren")');
    await page.waitForSelector('.topbar summary:has-text("Rundreise")');
    await go(page, '#/aufgaben/1');
    await page.waitForSelector('h1:has-text("Bleibt erhalten")');
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});
