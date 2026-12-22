var CACHE = 'focus-league-v18';
var ASSETS = ['/', '/leaderboard', '/stats', '/about', '/styles.css', '/js/common.js', '/fonts/inter-var.woff2', '/fonts/jetbrains-mono-var.woff2', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll(ASSETS);
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function offlineResponse() {
  return new Response('', { status: 504, statusText: 'Offline' });
}

self.addEventListener('fetch', function (event) {
  var url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.pathname.indexOf('/api/') === 0) return;
  event.respondWith(
    fetch(event.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
      return res;
    }).catch(function () {
      /* Offline. Always hand back a real Response: a promise that resolves to
         undefined is a network error for the page. A page load with nothing
         cached for that exact URL opens the cached shell instead of failing. */
      return caches.match(event.request).then(function (hit) {
        if (hit) return hit;
        if (event.request.mode === 'navigate') {
          return caches.match('/').then(function (shell) {
            return shell || offlineResponse();
          });
        }
        return offlineResponse();
      });
    })
  );
});
