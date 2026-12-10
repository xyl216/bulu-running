/* 步律 BULÜ — offline shell */
const CACHE = 'bulu-shell-v1';
const SCOPE = self.registration.scope;
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/base.css',
  './assets/components.css',
  './assets/vdot.js',
  './assets/track.js',
  './assets/plan.js',
  './assets/app.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/favicon.svg'
].map(function (path) { return new URL(path, SCOPE).toString(); });

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) { return cache.addAll(ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (key) {
          if (key !== CACHE) return caches.delete(key);
          return null;
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

function isCacheable(response) {
  return response && response.status === 200 && response.type !== 'opaque';
}

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(function (response) {
          if (isCacheable(response)) {
            const copy = response.clone();
            caches.open(CACHE).then(function (cache) {
              cache.put(new URL('./index.html', SCOPE).toString(), copy);
            });
          }
          return response;
        })
        .catch(function () {
          return caches.match(new URL('./index.html', SCOPE).toString())
            .then(function (cached) {
              return cached || caches.match(new URL('./', SCOPE).toString());
            });
        })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(function (cached) {
      if (cached) return cached;
      return fetch(request).then(function (response) {
        if (isCacheable(response)) {
          const copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      });
    })
  );
});