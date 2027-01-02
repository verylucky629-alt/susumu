var CACHE = 'susumu-v31';
var ASSETS = [
  './',
  './index.html',
  './config.js?v=31',
  './style.css?v=31',
  './app.js?v=31',
  './auth-calendar.js?v=31',
  './tabs.js?v=31',
  './speech.js?v=31',
  './chat.js?v=31',
  './health.js?v=31',
  './conflict.js?v=31',
  './manifest.webmanifest',
  './icons/turtle.svg?v=31',
  './icons/turtle.png?v=31',
  './icons/turtle-128.png?v=31',
  './icons/apple-touch-icon.png?v=31',
  './icons/apple-touch-icon-167.png?v=31',
  './icons/apple-touch-icon-152.png?v=31',
  './icons/apple-touch-icon-120.png?v=31',
  './icons/icon-180.png?v=31',
  './icons/icon-192.png?v=31',
  './icons/icon-512.png?v=31',
  './icons/icon-maskable-512.png?v=31',
  './icons/icon-1024.png?v=31',
  './apps-script/Code.gs',
  './privacy.html'
];

self.addEventListener('install', function (e) {
  /* 새 버전은 바로 켜지지 않고 기다려요. 앱 화면의 '새 버전 적용하기' 배너를 누르면 그때 켜져요. */
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); })
  );
});

self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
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

  /* 버전 확인 파일은 항상 네트워크에서 새로 읽어요. 캐시에 남기지 않아요. */
  if (/\/version\.json$/.test(url.pathname)) return;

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

/* 안드로이드·갤럭시에서 알림을 누르면 이미 열려 있는 스스무 창으로 가요. 없으면 새로 열어요. */
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].focus) return list[i].focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('./');
    })
  );
});
