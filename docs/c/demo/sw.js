'use strict';
var CACHE = 'mwzc-demo-6-420e6d3c73';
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
  "./assets/1970-2011-CecAeRO9.jpg",
  "./assets/2011-today-BoIilI21.jpg",
  "./assets/abbasid-0_2-4eAC.jpg",
  "./assets/ancient-world-CIup4r41.jpg",
  "./assets/andalus-CnP294Xo.jpg",
  "./assets/arab-conquest-BZfWLwJD.jpg",
  "./assets/arab-world-today-CKF9db3C.jpg",
  "./assets/ayyubid-mamluk-zcPX5LBx.jpg",
  "./assets/fatimid-Ez6xJJCT.jpg",
  "./assets/geography-ChXVnqfP.jpg",
  "./assets/industrial-world-wars-GK27X_qd.jpg",
  "./assets/late-period-CcKebOcU.jpg",
  "./assets/medieval-europe-C6INArma.jpg",
  "./assets/middle-kingdom-BhVar4oQ.jpg",
  "./assets/muhammad-ali-DP3QRjFB.jpg",
  "./assets/new-kingdom-CUV8-Qm5.jpg",
  "./assets/occupation-1919-Dwy0oo8v.jpg",
  "./assets/old-kingdom-CWs1TJ70.jpg",
  "./assets/ottoman-empire-773LtPRO.jpg",
  "./assets/ottoman-DbaRgRGT.jpg",
  "./assets/predynastic-CVbbWYSa.jpg",
  "./assets/ptolemaic-CV2Fsf8o.jpg",
  "./assets/rashidun-CQuZsm0v.jpg",
  "./assets/revolution-1952-DZU-6z2a.jpg",
  "./assets/roman-xQoguDYx.jpg",
  "./assets/science-inventions-CCQl6yNe.jpg",
  "./assets/world-1945-today-D7owtgJ7.jpg",
  "./assets/umayyad-BqZJ545V.jpg",
  "./assets/index-C1r_54rq.css",
  "./assets/index-Ce8ulbW5.js"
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
        return Promise.all(keys.filter(function (key) { return key !== CACHE && key.indexOf('mwzc-demo-') === 0; }).map(function (key) { return caches.delete(key); }));
    }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (event) {
    var request = event.request;
    if (request.method !== 'GET') return;
    var url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (request.mode === 'navigate') {
        event.respondWith(fetch(request, { cache: 'no-store' }).then(function (response) {
            if (response && response.ok) {
                var copy = response.clone();
                caches.open(CACHE).then(function (cache) { cache.put('./index.html', copy).catch(function () { return undefined; }); });
            }
            return response;
        }).catch(function () {
            return caches.match('./index.html').then(function (hit) { return hit || caches.match('./'); });
        }));
        return;
    }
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
