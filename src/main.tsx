import React from 'react';
import { createRoot } from 'react-dom/client';
import { FileRouter } from './lib/instinct-files';
import { App } from './App';
import './style.css';

/**
 * جوه تطبيق الأندرويد الملفات بتيجي من داخل الحزمة، فمش محتاجين service worker خالص.
 * أي worker قديم اتسجل في نسخة سابقة بيمسح نفسه وكاشه هنا — من غير ما يلمس تقدم اللاعب
 * (التقدم في localStorage، وإحنا مش بنمسه).
 */
const IN_APP = typeof window !== 'undefined' && /appassets\.androidplatform\.net$/i.test(window.location.hostname);
if (IN_APP && 'serviceWorker' in navigator) {
    void navigator.serviceWorker.getRegistrations()
        .then((items) => Promise.all(items.map((item) => item.unregister())))
        .catch(() => undefined);
    if ('caches' in window) {
        void caches.keys()
            .then((keys) => Promise.all(keys.filter((key) => key.indexOf('mwz-') === 0).map((key) => caches.delete(key))))
            .catch(() => undefined);
    }
}

createRoot(document.getElementById('root')!).render(<FileRouter><App /></FileRouter>);
