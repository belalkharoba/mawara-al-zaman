/* service worker: بيخلي التطبيق يفتح بسرعة ولو النت قطع، وبيستقبل الإشعارات */
var VERSION = 'chat-v2';
var SHELL = ['./', './index.html', './chat-styles.css', './chat-app.js', './config.js', './chat.webmanifest', './chat-icon-192.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }).catch(function () {}));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;   // Firebase وملفات جوجل بتجيب من النت على طول
  // بنجيب من النت الأول دايمًا، والكاش بس لما النت يقطع — عشان أي تحديث يوصلك على طول
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) caches.open(VERSION).then(function (c) { c.put(req, res.clone()); });
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        return hit || caches.match('./index.html');
      });
    })
  );
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(function (list) {
    for (var i = 0; i < list.length; i++) if ('focus' in list[i]) return list[i].focus();
    if (self.clients.openWindow) return self.clients.openWindow('./');
  }));
});
