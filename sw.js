/* Offline support: cache the app files and serve them without a network. Bump CACHE when files change. */
const CACHE = 'family-rewards-v2.0.0';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './art.js',
  './scenes.js',
  './voices.js',
  './world.js',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  // the lettering, so the app looks right offline
  './fonts/atkinson-hyperlegible-latin-400-normal.woff2',
  './fonts/atkinson-hyperlegible-latin-700-normal.woff2',
  './fonts/atkinson-hyperlegible-latin-ext-400-normal.woff2',
  './fonts/atkinson-hyperlegible-latin-ext-700-normal.woff2',
  './fonts/grandstander-latin-600-normal.woff2',
  './fonts/grandstander-latin-800-normal.woff2',
  './fonts/grandstander-latin-ext-600-normal.woff2',
  './fonts/grandstander-latin-ext-800-normal.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('family-rewards-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Pages and code: try the network first so updates arrive straight away, and fall back to the
// cached copy when offline or slow. Icons and fonts: cache first.
function networkFirst(req, cacheKey) {
  return new Promise((resolve) => {
    let settled = false;
    const fromCache = () => caches.match(cacheKey || req, { ignoreSearch: true });
    const timer = setTimeout(() => { fromCache().then((hit) => { if (hit && !settled) { settled = true; resolve(hit); } }); }, 3000);
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(cacheKey || req, copy)); }
      clearTimeout(timer);
      if (!settled) { settled = true; resolve(res); }
    }).catch(() => {
      clearTimeout(timer);
      fromCache().then((hit) => { if (!settled) { settled = true; resolve(hit || Response.error()); } });
    });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, './index.html'));
    return;
  }
  if (url.pathname.includes('/icons/') || url.pathname.includes('/fonts/')) {
    event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
    return;
  }
  event.respondWith(networkFirst(req));
});
