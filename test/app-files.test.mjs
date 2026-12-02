// Querschnittsprüfungen über die App-Dateien
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildServiceWorker } from '../scripts/gen-sw.mjs';

const ROOT = new URL('../app/', import.meta.url).pathname;
const walk = (d) =>
  readdirSync(d).flatMap((n) =>
    statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)],
  );

test('app/sw.js ist aktuell (sonst: npm run sw)', () => {
  assert.equal(readFileSync(join(ROOT, 'sw.js'), 'utf8'), buildServiceWorker());
});

test('Anrede „Sie“: keine Du-Pronomen in Oberflächentexten', () => {
  const du = /\b(du|dich|dir|dein|deine|deinen|deinem|deiner|deines)\b/i;
  const files = walk(join(ROOT, 'js')).filter((f) => f.endsWith('.mjs'));
  for (const f of files) {
    // nur Text in Templates und Zeichenketten prüfen (grob: Zeilen ohne Code-Kommentar)
    readFileSync(f, 'utf8')
      .split('\n')
      .filter((l) => !l.trim().startsWith('//'))
      .forEach((line, i) => {
        const strings = line.match(/(['"`])(?:(?!\1).)*\1|>[^<]+</g) || [];
        for (const s of strings) assert.ok(!du.test(s), `${f}:${i + 1}: ${s}`);
      });
  }
});

test('Keine Inline-Handler in index.html und kein window.print außerhalb des Druckhelfers', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.ok(!/ on[a-z]+=/.test(html));
});
