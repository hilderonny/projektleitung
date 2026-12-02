// Erzeugt app/sw.js: Service Worker, der alle Dateien der App vorab zwischenspeichert, damit sie
// offline startet. Die Cache-Version ist ein Hash über alle Dateien – jede Änderung an der App
// erzeugt so einen neuen Service Worker. Nach Änderungen in app/: npm run sw (Test prüft das).
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../app/', import.meta.url));
const OUT = join(ROOT, 'sw.js');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export function buildServiceWorker() {
  const files = walk(ROOT)
    .filter((p) => p !== OUT)
    .map((p) => relative(ROOT, p).split(sep).join('/'))
    .sort();
  const hash = createHash('sha256');
  for (const f of files) hash.update(f).update(readFileSync(join(ROOT, f)));
  const version = hash.digest('hex').slice(0, 12);
  const list = ['./', ...files.map((f) => `./${f}`)];
  return `// Automatisch erzeugt von scripts/gen-sw.mjs – nicht von Hand ändern.
// Hält alle Dateien der App vorrätig (offline nutzbar). Daten liegen in IndexedDB, nicht hier.
const CACHE = 'projektleitung-${version}';
const FILES = ${JSON.stringify(list, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)),
  );
});
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(OUT, buildServiceWorker());
  console.log('app/sw.js geschrieben');
}
