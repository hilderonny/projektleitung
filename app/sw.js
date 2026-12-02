// Automatisch erzeugt von scripts/gen-sw.mjs – nicht von Hand ändern.
// Hält alle Dateien der App vorrätig (offline nutzbar). Daten liegen in IndexedDB, nicht hier.
const CACHE = 'projektleitung-b0c8190e1763';
const FILES = [
  "./",
  "./benutzerhandbuch.md",
  "./css/app.css",
  "./icons.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon.svg",
  "./index.html",
  "./js/context.mjs",
  "./js/core/schema.mjs",
  "./js/core/storage.mjs",
  "./js/core/store.mjs",
  "./js/core/transfer.mjs",
  "./js/forms.mjs",
  "./js/help/overview.mjs",
  "./js/help/texts.mjs",
  "./js/lib/download.mjs",
  "./js/lib/format.mjs",
  "./js/lib/list.mjs",
  "./js/lib/markdown.mjs",
  "./js/lib/options.mjs",
  "./js/lib/secrets.mjs",
  "./js/lib/validate.mjs",
  "./js/logic/acceptances.mjs",
  "./js/logic/activity.mjs",
  "./js/logic/auditview.mjs",
  "./js/logic/changes.mjs",
  "./js/logic/cockpit.mjs",
  "./js/logic/comm.mjs",
  "./js/logic/decisions.mjs",
  "./js/logic/deliveries.mjs",
  "./js/logic/demo.mjs",
  "./js/logic/diary.mjs",
  "./js/logic/gaps.mjs",
  "./js/logic/glossary.mjs",
  "./js/logic/handover.mjs",
  "./js/logic/headsup.mjs",
  "./js/logic/interfaces.mjs",
  "./js/logic/lessons.mjs",
  "./js/logic/meetings.mjs",
  "./js/logic/milestones.mjs",
  "./js/logic/overrides.mjs",
  "./js/logic/projects.mjs",
  "./js/logic/raci.mjs",
  "./js/logic/raid.mjs",
  "./js/logic/references.mjs",
  "./js/logic/register.mjs",
  "./js/logic/review.mjs",
  "./js/logic/reviewlog.mjs",
  "./js/logic/search.mjs",
  "./js/logic/stakeholders.mjs",
  "./js/logic/status.mjs",
  "./js/logic/statusreports.mjs",
  "./js/logic/suppliers.mjs",
  "./js/logic/tasks.mjs",
  "./js/logic/timeline.mjs",
  "./js/logic/workpackages.mjs",
  "./js/logic/wptree.mjs",
  "./js/main.mjs",
  "./js/modules.mjs",
  "./js/nav.mjs",
  "./js/shell.mjs",
  "./js/theme.js",
  "./js/ui/components.mjs",
  "./js/ui/print.mjs",
  "./js/ui/register.mjs",
  "./js/ui/registerform.mjs",
  "./js/views/acceptances.mjs",
  "./js/views/basic.mjs",
  "./js/views/changes.mjs",
  "./js/views/charter.mjs",
  "./js/views/cockpit.mjs",
  "./js/views/comm.mjs",
  "./js/views/decisions.mjs",
  "./js/views/diary.mjs",
  "./js/views/glossary.mjs",
  "./js/views/handover.mjs",
  "./js/views/headsup.mjs",
  "./js/views/help.mjs",
  "./js/views/interfaces.mjs",
  "./js/views/lessons.mjs",
  "./js/views/meetings.mjs",
  "./js/views/milestones.mjs",
  "./js/views/projects.mjs",
  "./js/views/raci.mjs",
  "./js/views/raid.mjs",
  "./js/views/review.mjs",
  "./js/views/search.mjs",
  "./js/views/settings.mjs",
  "./js/views/stakeholders.mjs",
  "./js/views/statusreports.mjs",
  "./js/views/suppliers.mjs",
  "./js/views/tasks.mjs",
  "./js/views/timeline.mjs",
  "./js/views/workpackages.mjs",
  "./manifest.webmanifest",
  "./vendor/dexie.mjs",
  "./vendor/vue-router.global.prod.js",
  "./vendor/vue.global.prod.js"
];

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
