const CACHE = 'ttr-v35';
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
  '/js/games.js',
  '/js/icons.js',
  '/js/map-art-europe.js',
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
  '/engine/games/europe-data.js',
  '/engine/games/europe.js',
  '/engine/games/index.js',
  '/engine/games/shared.js',
  '/engine/games/usa.js',
  '/engine/longestPath.js',
  '/engine/random.js',
  '/engine/scoring.js',
  '/engine/stations.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // `cache: 'reload'` salta la cache HTTP: così un aggiornamento dei dati
      // non resta bloccato da una vecchia risposta marcata "immutabile".
      .then((cache) => Promise.all(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })))))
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
