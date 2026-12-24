/* LAST BAR service worker: keeps every screen, guide and tool on the phone.
   Change V whenever a file here changes, so phones pick up the new version. Unchanged files are not downloaded again,
   and saved maps, articles, pins and the plan live elsewhere, so an update never touches them. */
var V = 'lastbar-28', FILES = ['/', '/app.css', '/guides.js', '/packs.js', '/tripdata.js', '/suncalc.js', '/tiles.js', '/map.js', '/app.js', '/share-row.js', '/manifest.webmanifest', '/font.woff2', '/icon-192.png', '/icon-512.png', '/icon.svg', '/qr.svg'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(V).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'no-cache' }); })); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n.indexOf('lastbar-') === 0 && n !== V; }).map(function (n) { return caches.delete(n); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.match(e.request.mode === 'navigate' ? '/' : e.request, { ignoreSearch: true }).then(function (r) { return r || fetch(e.request); }));
});
