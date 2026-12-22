import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** ملفات ثابتة بتتنسخ من public/ ومش جزء من الـbundle. */
const STATIC_FILES = [
    './',
    './index.html',
    './manifest.webmanifest',
    './icon-192.png',
    './icon-512.png',
    './icon-maskable-512.png',
    './apple-touch-icon.png',
];

/**
 * بيكتب sw.js بعد البناء، وبيحط فيه قائمة كل ملفات النسخة دي عشان اللعبة
 * تفتح من غير نت بعد أول فتح.
 */
function offlinePlugin(): Plugin {
    return {
        name: 'mwz-offline',
        apply: 'build',
        generateBundle(_options, bundle) {
            const built = Object.keys(bundle).map((file) => './' + file);
            const precache = Array.from(new Set([...STATIC_FILES, ...built]));
            const lines = [
                "'use strict';",
                "var CACHE = 'mwz-__V__';",
                'var ASSETS = ' + JSON.stringify(precache, null, 2) + ';',
                '',
                '// الملفات اللي بتخص اللعبة بس — أي مسار تاني على نفس الموقع مش بنلمسه.',
                'var SHELL = {};',
                'ASSETS.forEach(function (item) {',
                '    try { SHELL[new URL(item, self.location.href).pathname] = true; } catch (error) { /* تجاهل */ }',
                '});',
                '',
                "self.addEventListener('install', function (event) {",
                '    event.waitUntil(caches.open(CACHE).then(function (cache) {',
                '        return Promise.all(ASSETS.map(function (url) {',
                "            return cache.add(new Request(url, { cache: 'reload' })).catch(function () { return undefined; });",
                '        }));',
                '    }).then(function () { return self.skipWaiting(); }));',
                '});',
                '',
                "self.addEventListener('activate', function (event) {",
                '    event.waitUntil(caches.keys().then(function (keys) {',
                '        var old = keys.filter(function (key) { return key !== CACHE && key.indexOf(\'mwz-\') === 0; });',
                '        return Promise.all(old.map(function (key) { return caches.delete(key); })).then(function () { return old.length; });',
                '    }).then(function (removed) {',
                '        return self.clients.claim().then(function () {',
                '            if (!removed) return undefined;',
                "            return self.clients.matchAll({ type: 'window' }).then(function (list) {",
                '                list.forEach(function (client) {',
                '                    try { client.navigate(client.url); } catch (error) { /* تجاهل */ }',
                '                });',
                '            });',
                '        });',
                '    }));',
                '});',
                '',
                "self.addEventListener('fetch', function (event) {",
                '    var request = event.request;',
                "    if (request.method !== 'GET') return;",
                '    var url = new URL(request.url);',
                '    if (url.origin !== self.location.origin) return;',
                '    if (!SHELL[url.pathname]) return;',
                '    event.respondWith(caches.open(CACHE).then(function (cache) {',
                '        return cache.match(request, { ignoreSearch: true }).then(function (hit) {',
                '            if (hit) return hit;',
                '            return fetch(request).then(function (response) {',
                "                if (response && response.ok && response.type === 'basic') {",
                '                    cache.put(request, response.clone()).catch(function () { return undefined; });',
                '                }',
                '                return response;',
                '            }).catch(function (error) {',
                "                if (request.mode === 'navigate') {",
                "                    return cache.match('./index.html').then(function (fallback) { return fallback || Promise.reject(error); });",
                '                }',
                '                return Promise.reject(error);',
                '            });',
                '        });',
                '    }));',
                '});',
                '',
            ];
            // رقم النسخة بيتحسب من محتوى الـservice worker نفسه + قائمة الملفات،
            // فأي تعديل في أي منهم بيعمل كاش جديد عند اللاعبين.
            const version = createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 10);
            const source = lines.join('\n').replace('__V__', version);
            this.emitFile({ type: 'asset', fileName: 'sw.js', source });
        },
    };
}

export default defineConfig({
    plugins: [react(), offlinePlugin()],
    base: './',
});
