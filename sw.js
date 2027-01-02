var CACHE = 'susumu-v26';
var ASSETS = [
  './',
  './index.html',
  './style.css?v=26',
  './app.js?v=26',
  './tabs.js?v=26',
  './speech.js?v=26',
  './chat.js?v=26',
  './health.js?v=26',
  './conflict.js?v=26',
  './manifest.webmanifest',
  './icons/turtle.svg?v=26',
  './icons/turtle.png?v=26',
  './icons/turtle-128.png?v=26',
  './icons/apple-touch-icon.png?v=26',
  './icons/apple-touch-icon-167.png?v=26',
  './icons/apple-touch-icon-152.png?v=26',
  './icons/apple-touch-icon-120.png?v=26',
  './icons/icon-180.png?v=26',
  './icons/icon-192.png?v=26',
  './icons/icon-512.png?v=26',
  './icons/icon-maskable-512.png?v=26',
  './icons/icon-1024.png?v=26',
  './apps-script/Code.gs',
  './privacy.html'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) {
        return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req, { cache: 'no-store' }).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
        return res;
      }).catch(function () { return caches.match('./index.html'); })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
        return res;
      });
    })
  );
});
