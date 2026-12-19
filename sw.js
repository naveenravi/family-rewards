/* Offline support: cache the app files and serve them without a network. Bump CACHE when files change. */
const CACHE = 'family-rewards-v1.2.0';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  // 3D pictures, saved once so they work offline
  './pics/1f305.webp',
  './pics/1f308.webp',
  './pics/1f319.webp',
  './pics/1f31f.webp',
  './pics/1f333.webp',
  './pics/1f334.webp',
  './pics/1f338.webp',
  './pics/1f33a.webp',
  './pics/1f33b.webp',
  './pics/1f33f.webp',
  './pics/1f34c.webp',
  './pics/1f34e.webp',
  './pics/1f355.webp',
  './pics/1f366.webp',
  './pics/1f36a.webp',
  './pics/1f36d.webp',
  './pics/1f37d.webp',
  './pics/1f380.webp',
  './pics/1f381.webp',
  './pics/1f388.webp',
  './pics/1f389.webp',
  './pics/1f392.webp',
  './pics/1f3a8.webp',
  './pics/1f3aa.webp',
  './pics/1f3ac.webp',
  './pics/1f3ae.webp',
  './pics/1f3b9.webp',
  './pics/1f3c6.webp',
  './pics/1f3ca.webp',
  './pics/1f404.webp',
  './pics/1f411.webp',
  './pics/1f412.webp',
  './pics/1f414.webp',
  './pics/1f415.webp',
  './pics/1f418.webp',
  './pics/1f419.webp',
  './pics/1f41a.webp',
  './pics/1f41d.webp',
  './pics/1f41f.webp',
  './pics/1f420.webp',
  './pics/1f422.webp',
  './pics/1f426.webp',
  './pics/1f427.webp',
  './pics/1f428.webp',
  './pics/1f42c.webp',
  './pics/1f42f.webp',
  './pics/1f430.webp',
  './pics/1f431.webp',
  './pics/1f433.webp',
  './pics/1f435.webp',
  './pics/1f436.webp',
  './pics/1f437.webp',
  './pics/1f438.webp',
  './pics/1f43b.webp',
  './pics/1f43c.webp',
  './pics/1f442.webp',
  './pics/1f455.webp',
  './pics/1f45f.webp',
  './pics/1f47d.webp',
  './pics/1f496.webp',
  './pics/1f49b.webp',
  './pics/1f4a7.webp',
  './pics/1f4d6.webp',
  './pics/1f4da.webp',
  './pics/1f4fa.webp',
  './pics/1f5d1.webp',
  './pics/1f60a.webp',
  './pics/1f634.webp',
  './pics/1f64f.webp',
  './pics/1f680.webp',
  './pics/1f697.webp',
  './pics/1f69c.webp',
  './pics/1f6b2.webp',
  './pics/1f6bf.webp',
  './pics/1f6c1.webp',
  './pics/1f6cf.webp',
  './pics/1f6dd.webp',
  './pics/1f91d.webp',
  './pics/1f95b.webp',
  './pics/1f966.webp',
  './pics/1f980.webp',
  './pics/1f981.webp',
  './pics/1f984.webp',
  './pics/1f98a.webp',
  './pics/1f98b.webp',
  './pics/1f996.webp',
  './pics/1f99c.webp',
  './pics/1f9c1.webp',
  './pics/1f9e9.webp',
  './pics/1f9f8.webp',
  './pics/1f9f9.webp',
  './pics/1f9fa.webp',
  './pics/1f9fc.webp',
  './pics/1f9fd.webp',
  './pics/1fa81.webp',
  './pics/1fa90.webp',
  './pics/1faa5.webp',
  './pics/1fab4.webp',
  './pics/1fae7.webp',
  './pics/23f0.webp',
  './pics/2600.webp',
  './pics/2601.webp',
  './pics/2604.webp',
  './pics/26bd.webp',
  './pics/270f.webp',
  './pics/2728.webp',
  './pics/2b50.webp'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('family-rewards-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Pages and code: try the network first so updates arrive straight away, and fall back to the
// cached copy when offline or slow. Icons and pictures: cache first.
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
  if (url.pathname.includes('/icons/') || url.pathname.includes('/pics/')) {
    event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
    return;
  }
  event.respondWith(networkFirst(req));
});
