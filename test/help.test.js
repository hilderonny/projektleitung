const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient } = require('./helpers');
const { renderMarkdown } = require('../src/lib/markdown');
const stakeholders = require('../src/services/stakeholders');
const { parseForm } = require('../src/lib/validate');

test('Markdown: Überschriften, Listen, Tabellen, Code; Roh-HTML wird escaped', () => {
  const { html, toc } = renderMarkdown(
    [
      '# Titel',
      '## Abschnitt Ä',
      'Text mit **fett**, *kursiv*, `code <b>` und [Link](/suche).',
      '',
      '- eins',
      '  - unter',
      '- zwei',
      '',
      '1. a',
      '2. b',
      '',
      '| A | B |',
      '|---|---|',
      '| 1 | 2 |',
      '',
      '```',
      '<script>alert(1)</script>',
      '```',
      '<img src=x onerror=alert(1)>',
      '[böse](javascript:alert(1)) [extern](http://x.example) [ok](https://x.example)',
    ].join('\n'),
  );
  assert.match(html, /<h1 id="titel">Titel<\/h1>/);
  assert.match(html, /<h2 id="abschnitt-ae">/);
  assert.deepEqual(toc, [{ level: 2, id: 'abschnitt-ae', text: 'Abschnitt Ä' }]);
  assert.match(html, /<strong>fett<\/strong>/);
  assert.match(html, /<em>kursiv<\/em>/);
  assert.match(html, /<code>code &lt;b&gt;<\/code>/);
  assert.match(html, /<a href="\/suche">Link<\/a>/);
  assert.match(html, /<li>eins<ul><li>unter<\/li><\/ul><\/li>/);
  assert.match(html, /<ol><li>a<\/li><li>b<\/li><\/ol>/);
  assert.match(html, /<th>A<\/th>/);
  assert.match(html, /<td>2<\/td>/);
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(!html.includes('href="http://'));
  assert.match(html, /href="https:\/\/x.example"/);
});

test('Hilfe: Einstiegsseite und Benutzerhandbuch werden angezeigt', async () => {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  const help = await c.get('/hilfe');
  assert.equal(help.status, 200);
  assert.match(help.text, /Benutzerhandbuch öffnen/);
  assert.match(help.text, /Alle Bereiche im Überblick/);
  assert.match(help.text, /href="\/zeitleiste"/);
  const manual = await c.get('/hilfe/handbuch');
  assert.equal(manual.status, 200);
  assert.match(manual.text, /id="einstieg-in-10-minuten"/);
  assert.match(manual.text, /id="haeufige-fragen"/);
  assert.match(manual.text, /Inhaltsverzeichnis/);
});

test('Hilfe ist auch ohne Projekt erreichbar', async () => {
  const c = await createClient();
  assert.equal((await c.get('/hilfe')).status, 200);
  assert.equal((await c.get('/hilfe/handbuch')).status, 200);
});

test('Jeder Menüpunkt ist im Handbuch erwähnt (Handbuch bleibt vollständig)', async () => {
  const fs = require('node:fs');
  const { buildNav } = require('../src/nav');
  const md = fs.readFileSync(
    require('node:path').join(__dirname, '..', 'docs', 'benutzerhandbuch.md'),
    'utf8',
  );
  for (const g of buildNav('/')) {
    for (const item of g.items) {
      assert.ok(
        md.includes(item.label.replace('RACI-Matrix', 'RACI')),
        `Handbuch erwähnt „${item.label}“ nicht`,
      );
    }
  }
});

test('Stakeholder: E-Mail-Adressen mit dem Buchstaben s sind gültig, ungültige nicht', () => {
  const ok = (email) => !parseForm(stakeholders.stakeholderSchema, { name: 'X', email }).errors;
  assert.ok(ok('hans@firma.de'));
  assert.ok(ok('s.lorenz@beispiel.example'));
  assert.ok(ok(''));
  assert.ok(!ok('keine adresse'));
  assert.ok(!ok('a@b'));
  assert.ok(!ok('a b@c.de'));
});
