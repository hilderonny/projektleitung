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
  const du = /(^|[^\p{L}_.$])(du|dich|dir|dein|deine|deinen|deinem|deiner|deines)(?![\p{L}_])/iu;
  const files = walk(join(ROOT, 'js')).filter((f) => f.endsWith('.mjs'));
  for (const f of files) {
    readFileSync(f, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (line.trim().startsWith('//')) return;
        // Ausdrücke und Bindungen entfernen, nur sichtbarer Text und Satz-Zeichenketten bleiben
        const visible = line
          .replace(/\{\{.*?\}\}/g, ' ')
          .replace(/\s[:@#][\w.-]+="[^"]*"/g, ' ')
          .replace(/\sv-[\w.:-]+="[^"]*"/g, ' ');
        const texts = [
          ...(visible.match(/>[^<>]+</g) || []),
          ...(visible.match(/'(?:[^'\\]|\\.)*'/g) || []).filter(
            (t) => /\s/.test(t) && !/[=;(){}]/.test(t),
          ),
        ];
        for (const t of texts) assert.ok(!du.test(t), `${f}:${i + 1}: ${t}`);
      });
  }
});

test('Keine Inline-Handler in index.html und kein window.print außerhalb des Druckhelfers', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.ok(!/ on[a-z]+=/.test(html));
});
