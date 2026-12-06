// Lets Ledgey open without a connection once it has loaded once.
// It caches the app's own files. It never sees your data, which lives in IndexedDB.
// Change CACHE when you publish a new version so devices pick it up.

const CACHE = 'ledgey-v1.0.4';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'js/app.js',
  'js/ask.js',
  'js/charts.js',
  'js/crypto.js',
  'js/csv.js',
  'js/importer.js',
  'js/model.js',
  'js/pdfreader.js',
  'js/sample.js',
  'js/statement.js',
  'js/store.js',
  'js/util.js',
  'js/views/account.js',
  'js/views/accounts.js',
  'js/views/ask.js',
  'js/views/budgets.js',
  'js/views/categories.js',
  'js/views/import.js',
  'js/views/networth.js',
  'js/views/balances.js',
  'js/ics.js',
  'js/views/overview.js',
  'js/views/parts.js',
  'js/views/settings.js',
  'js/views/transactions.js',
  'js/views/trends.js',
  'vendor/pdfjs/pdf.min.mjs',
  'vendor/pdfjs/pdf.worker.min.mjs',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ledgey-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Serve from the cache, and refresh the cached copy in the background.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      const fresh = fetch(req).then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => hit);
      return hit || fresh;
    }),
  );
});
