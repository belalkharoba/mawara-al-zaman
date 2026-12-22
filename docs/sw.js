'use strict';
var CACHE = 'mwz-dbd311d4ba';
var ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./apple-touch-icon.png",
  "./assets/giza-K6ug0usH.jpg",
  "./assets/theme-5W7XS_7G.mp3",
  "./assets/index-DemQ8bPq.css",
  "./assets/index-DA6BP8jR.js"
];

// الملفات اللي بتخص اللعبة بس — أي مسار تاني على نفس الموقع مش بنلمسه.
var SHELL = {};
ASSETS.forEach(function (item) {
    try { SHELL[new URL(item, self.location.href).pathname] = true; } catch (error) { /* تجاهل */ }
});

self.addEventListener('install', function (event) {
    event.waitUntil(caches.open(CACHE).then(function (cache) {
        return Promise.all(ASSETS.map(function (url) {
            return cache.add(new Request(url, { cache: 'reload' })).catch(function () { return undefined; });
        }));
    }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
    event.waitUntil(caches.keys().then(function (keys) {
        return Promise.all(keys.filter(function (key) { return key !== CACHE && key.indexOf('mwz-') === 0; }).map(function (key) { return caches.delete(key); }));
    }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (event) {
    var request = event.request;
    if (request.method !== 'GET') return;
    var url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (!SHELL[url.pathname]) return;
    event.respondWith(caches.open(CACHE).then(function (cache) {
        return cache.match(request, { ignoreSearch: true }).then(function (hit) {
            if (hit) return hit;
            return fetch(request).then(function (response) {
                if (response && response.ok && response.type === 'basic') {
                    cache.put(request, response.clone()).catch(function () { return undefined; });
                }
                return response;
            }).catch(function (error) {
                if (request.mode === 'navigate') {
                    return cache.match('./index.html').then(function (fallback) { return fallback || Promise.reject(error); });
                }
                return Promise.reject(error);
            });
        });
    }));
});
