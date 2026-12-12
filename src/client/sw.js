const CACHE = 'ttr-usa-v21';
const SHELL = [
  '/',
  '/index.html',
  '/styles.css',
  '/manifest.webmanifest',
  '/assets/favicon.svg',
  '/assets/fonts/inter.woff2',
  '/assets/fonts/fraunces.woff2',
  '/js/app.js',
  '/js/api.js',
  '/js/board-labels.js',
  '/js/board.js',
  '/js/card-art.js',
  '/js/dom.js',
  '/js/fx.js',
  '/js/game-ui.js',
  '/js/icons.js',
  '/js/map-art.js',
  '/js/motion.js',
  '/js/payment.js',
  '/js/route-geometry.js',
  '/js/screens.js',
  '/js/sound.js',
  '/js/storage.js',
  '/js/ticket-layer.js',
  '/engine/data.js',
  '/engine/game.js',
  '/engine/longestPath.js',
  '/engine/random.js',
  '/engine/scoring.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('/index.html', copy));
          return response;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached ?? Response.error())),
  );
});
