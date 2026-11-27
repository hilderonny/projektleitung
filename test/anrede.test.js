// Die Oberfläche spricht Nutzer mit „Sie“ an. Prüft Templates, Hilfetexte, Meldungen und Handbuch
// auf Du-Pronomen (Imperative lassen sich nicht zuverlässig erkennen, deshalb nur Pronomen).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const DU =
  /(?<![\p{L}./])(du|Du|dich|Dich|dir(?=\s+[\p{L}„])|Dir|dein|Dein|deine[nmrs]?|Deine[nmrs]?)(?!\p{L})/u;

function files(dir, ext) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return files(p, ext);
    return ext.test(e.name) ? [p] : [];
  });
}

test('Anrede: keine Du-Form in Oberfläche und Handbuch', () => {
  const targets = [
    ...files(path.join(root, 'src'), /\.(njk|js)$/),
    path.join(root, 'docs/benutzerhandbuch.md'),
    path.join(root, 'README.md'),
  ];
  const found = [];
  for (const f of targets) {
    fs.readFileSync(f, 'utf8')
      .split(/\r?\n/)
      .forEach((line, i) => {
        const m = line.match(DU);
        if (m) found.push(`${path.relative(root, f)}:${i + 1}: „${m[0]}“`);
      });
  }
  assert.deepEqual(found, [], 'Du-Form gefunden – bitte „Sie“ verwenden');
});
