const CACHE_NAME = 'prepiking-citas-offline-v1';

const PRECACHE_ASSETS = [
  '/prepiking/PRINCIPAL/citas.html',
  '/prepiking/CSS/style.css',
  '/prepiking/vendor/xlsx.full.min.js',
  '/prepiking/js/core/loaders.js',
  '/JS/shared/repcitasdet_parser.js',
  '/JS/shared/firebase_sync.js',
  '/JS/shared/team_tasks.js',
  '/JS/shared/idea_gaeseon.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        PRECACHE_ASSETS.map((url) =>
          fetch(new Request(url, { cache: 'reload' }))
            .then((res) => (res && res.ok ? cache.put(url, res) : null))
            .catch(() => cache.add(url).catch(() => null))
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first with clean cache fallback (bypasses Cache-Control: no-store offline)
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request, { ignoreSearch: true });
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          return caches.match('/prepiking/PRINCIPAL/citas.html');
        }
        return new Response('Sin conexión', { status: 503, statusText: 'Offline' });
      })
  );
});
