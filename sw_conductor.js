const CACHE_NAME = 'alfa-conductor-v2';
const CORE_ASSETS = [
  './vista_conductor.html',
  './manifest_conductor.json',
  './js/vehicles.js',
  './js/free_trips_pool.js',
  './js/gps_tracker.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || e.request.url.includes('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, copy)).catch(() => {});
          return res;
        }
        // Si Render devuelve 502/503/500, usar copia en caché
        return caches.match(e.request).then((cached) => cached || res);
      })
      .catch(() => caches.match(e.request))
  );
});
