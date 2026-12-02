import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, createProject } from './helpers.mjs';

test('Erster Start, Projekt anlegen, Bearbeitername, Export', async () => {
  const app = await startApp();
  const { page } = app;
  try {
    await page.waitForSelector('h1:has-text("Willkommen")');
    await createProject(page, 'Mein Projekt');
    await page.click('a:has-text("Bearbeitername festlegen")');
    await page.fill('#f-user_name', 'Erika Muster');
    await page.click('button:has-text("Speichern")');
    await page.waitForSelector('text=Bearbeiter: Erika Muster');
    await page.goto(app.base + '#/projekte');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("Exportieren")'),
    ]);
    assert.match(download.suggestedFilename(), /^Mein-Projekt-\d{4}-\d{2}-\d{2}\.plprojekt\.json$/);
    // Daten bleiben nach dem Neuladen erhalten
    await page.reload();
    await page.waitForSelector('.topbar summary:has-text("Mein Projekt")');
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});
