/* تخزين مؤقت عشان اللعبة تشتغل من غير نت */
const CACHE = "kids-world-v4";
const ASSETS = [
  "./",
  "index.html",
  "brand.js",
  "styles.css",
  "app.js",
  "questions.js",
  "religion.js",
  "religion.css",
  "theme.css",
  "fx.js",
  "icons.js",
  "manifest.webmanifest",
  "img/cover-bg.svg",
  "img/bg-soft.svg",
  "img/hero.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/maskable-512.png",
  "icons/apple-touch-icon.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(ASSETS).catch(function () {});
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE && (k.indexOf('kids-world-') === 0 || k.indexOf('abtal-game-') === 0); }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  const req = event.request;
  if (req.method !== "GET") return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(function () {
        return caches.match("index.html").then(function (r) { return r || caches.match("./"); });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        const copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
        return res;
      }).catch(function () { return caches.match("index.html"); });
    })
  );
});
