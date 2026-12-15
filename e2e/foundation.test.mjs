/* global location -- läuft im Browser (page.evaluate) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, createProject, login } from './helpers.mjs';

const go = async (page, hash) => {
  await page.evaluate((h) => (location.hash = h), hash);
  await page.waitForTimeout(250);
};

test('Anmeldung, Projekt anlegen, Benutzer anlegen, Export, Abmelden', async () => {
  const app = await startApp({ loginAs: false });
  const { page } = app;
  try {
    // Falsches Passwort
    await page.fill('#f-login_name', 'admin');
    await page.fill('#f-login_password', 'falsch');
    await page.click('button:has-text("Anmelden")');
    await page.waitForSelector('text=Benutzername oder Passwort falsch.');
    await login(page, 'admin', 'admin-e2e-1');
    await page.waitForSelector('h1:has-text("Willkommen")');
    await createProject(page, 'Mein Projekt');
    await page.waitForSelector('text=Angemeldet: Administrator');

    // Benutzer anlegen
    await page.click('.sidebar-user');
    await page.click('button:has-text("Benutzer anlegen")');
    await page.fill('#f-u_name', 'erika');
    await page.fill('#f-u_display_name', 'Erika Muster');
    await page.fill('#f-u_password', 'passwort1');
    await page.click('button:has-text("Speichern")');
    await page.waitForSelector('td:has-text("Erika Muster")');

    await page.goto(app.base + '#/projekte');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("Exportieren")'),
    ]);
    assert.match(download.suggestedFilename(), /^Mein-Projekt-\d{4}-\d{2}-\d{2}\.plprojekt\.json$/);
    // Daten bleiben nach dem Neuladen erhalten
    await page.reload();
    await page.waitForSelector('.topbar summary:has-text("Mein Projekt")');

    // Zweite Person sieht das Projekt
    const other = await app.newPage();
    await login(other, 'erika', 'passwort1');
    await other.waitForSelector('text=Angemeldet: Erika Muster');
    await other.goto(app.base + '#/projekte');
    await other.waitForSelector('td:has-text("Mein Projekt"), a:has-text("Mein Projekt")');

    // Abmelden führt zur Anmeldung
    await page.click('button:has-text("Abmelden")');
    await page.waitForSelector('#f-login_name');
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('Gleichzeitiges Speichern: spätere Änderung wird abgelehnt und gemeldet', async () => {
  const app = await startApp();
  const { page } = app;
  try {
    await createProject(page, 'Konflikt');
    const other = await app.newPage();
    await login(other, 'admin', 'admin-e2e-1');
    await other.waitForSelector('.topbar summary:has-text("Konflikt")');

    await go(page, '#/aufgaben/neu');
    await page.fill('#f-title', 'Erste Aufgabe');
    await page.click('button:has-text("Speichern")');
    await page.waitForSelector('h1:has-text("Erste Aufgabe")');

    // Der zweite Tab hat den alten Stand und speichert danach
    await go(other, '#/aufgaben/neu');
    await other.fill('#f-title', 'Zweite Aufgabe');
    await other.click('button:has-text("Speichern")');
    await other.waitForSelector('text=Änderung nicht gespeichert');
    await go(other, '#/aufgaben');
    await other.waitForSelector('text=Erste Aufgabe');
    assert.equal(await other.locator('text=Zweite Aufgabe').count(), 0);
    await other.click('button:has-text("Verstanden")');
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});
