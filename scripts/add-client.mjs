#!/usr/bin/env node
/**
 * إدارة نسخ العملاء — ما وراء الزمن
 *
 * كل عميل بياخد نسخة كاملة من البيلد في docs/c/<code>/ بتشتغل لوحدها:
 *   - service worker باسم كاش خاص بيها (mwzc-<code>-...) فمش بتشارك كاش
 *     مع /play/ ولا مع أي عميل تاني.
 *   - ملف config.json جواه {"active": true|false} واللعبة بتقراه قبل ما تشتغل،
 *     فالقفل والفتح تعديل سطر واحد من غير rebuild.
 *
 * الاستخدام:
 *   node scripts/add-client.mjs add <code> "<اسم العميل>" [--force]
 *   node scripts/add-client.mjs lock <code>
 *   node scripts/add-client.mjs unlock <code>
 *   node scripts/add-client.mjs list
 *
 * مثال:
 *   node scripts/add-client.mjs add mathaf-iskandareya "متحف الإسكندرية"
 *   node scripts/add-client.mjs lock mathaf-iskandareya
 */

import { cp, mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'docs', 'play'); // البيلد الأصلي اللي بننسخ منه
const CDIR = path.join(ROOT, 'docs', 'c'); // مجلد كل العملاء
const CLIENTS = path.join(CDIR, 'clients.json'); // فهرس العملاء (تقراه صفحة الجدول)

function die(msg) {
    console.error('✖ ' + msg);
    process.exit(1);
}

function normalizeCode(raw) {
    const code = String(raw || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(code)) {
        die('الكود لازم يكون حروف إنجليزي صغيرة وأرقام وشرطات، من ٣ لـ٤٠ حرف، وميبدأش ولا ينتهي بشرطة.');
    }
    return code;
}

async function readJson(file, fallback) {
    try {
        return JSON.parse(await readFile(file, 'utf8'));
    } catch {
        return fallback;
    }
}

async function readClients() {
    const data = await readJson(CLIENTS, { clients: [] });
    if (!Array.isArray(data.clients)) data.clients = [];
    return data;
}

async function writeClients(data) {
    data.updated = new Date().toISOString().slice(0, 10);
    data.clients.sort((a, b) => a.code.localeCompare(b.code));
    await writeFile(CLIENTS, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function upsertClient(data, code, patch) {
    let entry = data.clients.find((item) => item.code === code);
    if (!entry) {
        entry = { code };
        data.clients.push(entry);
    }
    Object.assign(entry, patch);
    return entry;
}

/** سكربت البوابة: بيقرا config.json قبل ما يشغّل اللعبة. */
function gateScript(moduleSrc) {
    return [
        '<script>',
        '    // بوابة القفل: بنقرا config.json الأول (من غير كاش) وبعدين نشغّل اللعبة.',
        '    (function () {',
        "        var SRC = '" + moduleSrc + "';",
        '        function start() {',
        "            var s = document.createElement('script');",
        "            s.type = 'module';",
        '            s.crossOrigin = \'anonymous\';',
        '            s.src = SRC;',
        '            document.head.appendChild(s);',
        '        }',
        '        function lock() {',
        "            document.title = 'ما وراء الزمن';",
        "            document.body.innerHTML = '<div style=\"min-height:100vh;display:flex;align-items:center;justify-content:center;background:#100d09;color:#e8dcc0;font-family:system-ui,-apple-system,Segoe UI,Tahoma,sans-serif;font-size:20px;text-align:center;padding:24px\">اللعبة غير متاحة حاليًا</div>';",
        '        }',
        "        // ?t= بيمنع كاش الـCDN بتاع GitHub Pages من إنه يرجّع حالة قديمة",
        "        fetch('./config.json?t=' + Date.now(), { cache: 'no-store' })",
        '            .then(function (r) { return r.ok ? r.json() : { active: true }; })',
        '            .then(function (cfg) {',
        '                if (cfg && cfg.active === false) { lock(); return; }',
        '                start();',
        '            })',
        "            .catch(function () { lock(); });",
        '    })();',
        '</script>',
    ].join('\n');
}

/** بيحط البوابة في index.html وبيسيب باقي الصفحة زي ما هي. */
async function patchIndexHtml(file, code) {
    let html = await readFile(file, 'utf8');

    const moduleTag = html.match(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/);
    if (!moduleTag) die('مش لاقي تاج الموديول في ' + file);
    const moduleSrc = moduleTag[1];
    html = html.replace(moduleTag[0], '');

    if (!html.includes('<div id="root"></div>')) die('مش لاقي <div id="root"> في ' + file);
    html = html.replace('<div id="root"></div>', '<div id="root"></div>\n' + gateScript(moduleSrc));

    if (!/<meta name="robots"/.test(html)) {
        html = html.replace(
            '<meta name="theme-color" content="#100d09" />',
            '<meta name="theme-color" content="#100d09" />\n        <meta name="robots" content="noindex" />'
        );
    }
    if (!html.includes('data-client=')) {
        html = html.replace('<html lang="ar" dir="rtl">', '<html lang="ar" dir="rtl" data-client="' + code + '">');
    }

    await writeFile(file, html, 'utf8');
    return moduleSrc;
}

/** بيخلي اسم الكاش وفلتر التنظيف خاصين بالمجلد ده بس. */
async function patchServiceWorker(file, code) {
    let sw = await readFile(file, 'utf8');
    const cacheLine = sw.match(/var CACHE = '([^']+)';/);
    if (!cacheLine) die('مش لاقي CACHE في ' + file);
    const original = cacheLine[1];
    const prefixed = 'mwzc-' + code + '-' + original.replace(/^[a-z]+-/, '');
    sw = sw.replace(cacheLine[0], "var CACHE = '" + prefixed + "';");

    // التنظيف يقفل على كاشات النسخة دي بس — مش كاشات /play/ ولا أي عميل تاني.
    sw = sw.replace(/key\.indexOf\('play-'\) === 0/g, "key.indexOf('mwzc-" + code + "-') === 0");
    if (!sw.includes("key.indexOf('mwzc-" + code + "-') === 0")) {
        die('فلتر تنظيف الكاش في sw.js مش زي المتوقع — راجع الملف قبل النسخ.');
    }

    await writeFile(file, sw, 'utf8');
    return prefixed;
}

async function cmdAdd(code, name, force) {
    if (!existsSync(SRC)) die('مجلد البيلد الأصلي مش موجود: ' + SRC);
    if (!name) die('اكتب اسم العميل.');

    const dir = path.join(CDIR, code);
    const exists = existsSync(dir);
    if (exists && !force) {
        die('العميل ' + code + ' موجود بالفعل. استخدم --force لو عايز تحدّث نسخته من البيلد الحالي.');
    }

    const previous = exists ? await readJson(path.join(dir, 'config.json'), {}) : {};
    if (exists) {
        // بنحتفظ بحالة القفل زي ما هي عند التحديث
        await cp(SRC, dir, { recursive: true, force: true });
    } else {
        await mkdir(CDIR, { recursive: true });
        await cp(SRC, dir, { recursive: true });
    }

    const moduleSrc = await patchIndexHtml(path.join(dir, 'index.html'), code);
    const cacheName = await patchServiceWorker(path.join(dir, 'sw.js'), code);

    const config = {
        code,
        name,
        active: previous.active !== false,
        cache: cacheName,
        build: 'v63',
        updated: new Date().toISOString().slice(0, 10),
    };
    await writeFile(path.join(dir, 'config.json'), JSON.stringify(config, null, 2) + '\n', 'utf8');

    const data = await readClients();
    upsertClient(data, code, { name, active: config.active });
    await writeClients(data);

    console.log((exists ? '↻ اتحدّث' : '✔ اتضاف') + ' العميل: ' + code + ' — ' + name);
    console.log('  الملف: docs/c/' + code + '/');
    console.log('  الكاش: ' + cacheName);
    console.log('  الموديول: ' + moduleSrc);
    console.log('  اللينك: /c/' + code + '/');
}

async function setActive(code, active) {
    const dir = path.join(CDIR, code);
    if (!existsSync(dir)) die('مفيش عميل بالكود: ' + code);
    const file = path.join(dir, 'config.json');
    const config = await readJson(file, null);
    if (!config) die('مفيش config.json في ' + dir);
    config.active = active;
    config.updated = new Date().toISOString().slice(0, 10);
    await writeFile(file, JSON.stringify(config, null, 2) + '\n', 'utf8');

    const data = await readClients();
    upsertClient(data, code, { name: config.name || code, active });
    await writeClients(data);

    console.log((active ? '✔ اتفتح' : '🔒 اتقفل') + ' العميل: ' + code);
    console.log('  اللينك: /c/' + code + '/');
}

async function cmdList() {
    const data = await readClients();
    if (!data.clients.length) {
        console.log('مفيش عملاء لسه.');
        return;
    }
    for (const client of data.clients) {
        const config = await readJson(path.join(CDIR, client.code, 'config.json'), null);
        const active = config ? config.active !== false : null;
        const state = active === null ? '؟' : active ? 'شغال' : 'مقفول';
        console.log(client.code.padEnd(28) + ' | ' + state.padEnd(6) + ' | ' + (client.name || ''));
    }
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'add') {
    const code = normalizeCode(rest[0]);
    const force = rest.includes('--force');
    const name = rest.filter((item) => item !== '--force').slice(1).join(' ').trim();
    await cmdAdd(code, name, force);
} else if (cmd === 'lock' || cmd === 'unlock') {
    await setActive(normalizeCode(rest[0]), cmd === 'unlock');
} else if (cmd === 'list') {
    await cmdList();
} else {
    console.log('الاستخدام:');
    console.log('  node scripts/add-client.mjs add <code> "<اسم العميل>" [--force]');
    console.log('  node scripts/add-client.mjs lock <code>');
    console.log('  node scripts/add-client.mjs unlock <code>');
    console.log('  node scripts/add-client.mjs list');
}
