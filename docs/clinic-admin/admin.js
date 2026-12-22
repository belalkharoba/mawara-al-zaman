/* =========================================================================
   لوحة تحكم العيادة — صفحة واحدة بتعدّل بيانات العيادة على جيت هاب.
   المفتاح بيتخزن مشفّر في config.json، وبيتفك بالرقم السري في المتصفح بس.
   ========================================================================= */
(function () {
  'use strict';

  var CFG = {
    owner: 'belalkharoba',
    repo: 'mawara-al-zaman',
    branch: 'main',
    dataPath: 'docs/z8t4nq2w6r/data.js',
    photoDir: 'docs/z8t4nq2w6r/photos/',
    configPath: 'docs/clinic-admin/config.json',
    configUrl: 'https://belalkharoba.github.io/mawara-al-zaman/clinic-admin/config.json',
    siteUrl: 'https://belalkharoba.github.io/mawara-al-zaman/z8t4nq2w6r/',
    api: 'https://api.github.com'
  };

  var MOCK = /[?&]mock=1/.test(location.search);
  /* تاب الحجوزات مقفول لحد ما فايربيز يتربط */
  var FEATURES = { bookings: false };
  var DAYS = [
    { d: 6, label: 'السبت' }, { d: 0, label: 'الأحد' }, { d: 1, label: 'الاثنين' },
    { d: 2, label: 'الثلاثاء' }, { d: 3, label: 'الأربعاء' }, { d: 4, label: 'الخميس' },
    { d: 5, label: 'الجمعة' }
  ];

  var S = {
    token: null,
    data: null,
    hoursDraft: null,
    photos: [],
    removed: [],
    hero: 0,
    dirty: false
  };

  /* ------------------------------ helpers ------------------------------ */
  function $(s, r) { return (r || document).querySelector(s); }
  function show(id) {
    ['screen-loading', 'screen-setup', 'screen-lock', 'screen-editor'].forEach(function (x) {
      var el = document.getElementById(x);
      if (el) el.hidden = (x !== id);
    });
  }
  function msg(el, text, kind) {
    el.hidden = !text;
    el.className = 'msg' + (kind ? ' msg--' + kind : '');
    el.textContent = text || '';
  }
  function bytesToB64(u8) {
    var s = '';
    for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return btoa(s);
  }
  function strToB64(str) { return bytesToB64(new TextEncoder().encode(str)); }
  function b64ToBytes(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /* ------------------------------ crypto ------------------------------- */
  var ITER = 600000;
  function rand(n) { return crypto.getRandomValues(new Uint8Array(n)); }

  async function deriveKey(pin, salt) {
    var base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: ITER, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function encryptToken(token, pin) {
    var salt = rand(16), iv = rand(12);
    var key = await deriveKey(pin, salt);
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(token));
    return {
      v: 1, iter: ITER,
      salt: bytesToB64(salt), iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct))
    };
  }
  async function decryptToken(blob, pin) {
    var key = await deriveKey(pin, b64ToBytes(blob.salt));
    var pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(blob.iv) }, key, b64ToBytes(blob.ct));
    return new TextDecoder().decode(pt);
  }

  /* ------------------------------ github ------------------------------- */
  function ghHeaders(token, json) {
    var h = { 'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json' };
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }
  async function ghGet(path, token) {
    var r = await fetch(CFG.api + path, { headers: ghHeaders(token) });
    var body = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(body.message || ('HTTP ' + r.status));
    return body;
  }
  async function ghPost(path, token, payload, method) {
    var r = await fetch(CFG.api + path, {
      method: method || 'POST',
      headers: ghHeaders(token, true),
      body: JSON.stringify(payload)
    });
    var body = await r.json().catch(function () { return {}; });
    if (!r.ok) {
      var e = new Error(body.message || ('HTTP ' + r.status));
      e.status = r.status;
      throw e;
    }
    return body;
  }

  /* يكتب ملفات/يمسح ملفات في كوميت واحد — وبعيد المحاولة لو الفرع اتحرك */
  async function commit(files, deletions, message, token) {
    try {
      return await commitOnce(files, deletions, message, token);
    } catch (e) {
      if (e.status === 422 || e.status === 409) {
        await new Promise(function (r) { setTimeout(r, 800); });
        return await commitOnce(files, deletions, message, token);
      }
      throw e;
    }
  }

  async function commitOnce(files, deletions, message, token) {
    var base = '/repos/' + CFG.owner + '/' + CFG.repo;
    var ref = await ghGet(base + '/git/ref/heads/' + CFG.branch, token);
    var parent = ref.object.sha;
    var parentCommit = await ghGet(base + '/git/commits/' + parent, token);

    var tree = [];
    for (var i = 0; i < files.length; i++) {
      var blob = await ghPost(base + '/git/blobs', token,
        { content: files[i].base64, encoding: 'base64' });
      tree.push({ path: files[i].path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    (deletions || []).forEach(function (p) {
      tree.push({ path: p, mode: '100644', type: 'blob', sha: null });
    });

    var t = await ghPost(base + '/git/trees', token, { base_tree: parentCommit.tree.sha, tree: tree });
    var c = await ghPost(base + '/git/commits', token, { message: message, tree: t.sha, parents: [parent] });
    return await ghPost(base + '/git/refs/heads/' + CFG.branch, token, { sha: c.sha, force: false }, 'PATCH');
  }

  /* ------------------------------ data --------------------------------- */
  function parseDataJs(text) {
    var fn = new Function('window', text + '\n;return window.CLINIC;');
    return fn({});
  }
  function serialize(d) {
    var stamp = new Date().toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });
    return '/* بيانات العيادة — بتتحدّث من لوحة تحكم الدكتور.\n' +
      '   آخر تعديل: ' + stamp + ' */\n' +
      'window.CLINIC = ' + JSON.stringify(d, null, 2) + ';\n';
  }
  function normPhone(raw) {
    var d = String(raw || '').replace(/\D/g, '');
    if (d.indexOf('0020') === 0) d = d.slice(4);
    else if (d.indexOf('20') === 0 && d.length >= 12) d = d.slice(2);
    if (d.charAt(0) !== '0') d = '0' + d;
    return d;
  }
  function phoneParts(local) {
    var rest = local.slice(1);
    return { display: local, dial: '+20' + rest, wa: '20' + rest };
  }

  /* ------------------------------ config ------------------------------- */
  async function loadConfig() {
    if (MOCK) {
      var raw = localStorage.getItem('clinic_admin_cfg');
      return raw ? JSON.parse(raw) : null;
    }
    var r = await fetch(CFG.configUrl + '?v=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return null;
    return r.json();
  }

  async function loadData() {
    if (MOCK) {
      var m = localStorage.getItem('clinic_admin_data');
      if (m) return JSON.parse(m);
    }
    var r = await fetch(CFG.siteUrl + 'data.js?v=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('مش قادر أجيب بيانات العيادة (HTTP ' + r.status + ')');
    return parseDataJs(await r.text());
  }

  /* ------------------------------ setup -------------------------------- */
  async function doSetup() {
    var btn = $('#setup-go');
    var out = $('#setup-msg');
    var token = $('#setup-token').value.trim();
    var pin = $('#setup-pin').value.trim();
    var pin2 = $('#setup-pin2').value.trim();

    if (token.length < 20) return msg(out, 'المفتاح شكله ناقص.', 'err');
    if (!/^\d{6,8}$/.test(pin)) return msg(out, 'الرقم السري ٦ أرقام على الأقل.', 'err');
    if (pin !== pin2) return msg(out, 'الرقمين مش زي بعض.', 'err');

    btn.disabled = true;
    msg(out, 'بنتأكد من المفتاح…', 'info');
    try {
      if (!MOCK) {
        var me = await ghGet('/user', token);
        if (!me.login) throw new Error('المفتاح مش شغّال');
      }

      var blob = await encryptToken(token, pin);
      var body = JSON.stringify(blob, null, 2);
      if (MOCK) {
        localStorage.setItem('clinic_admin_cfg', body);
      } else {
        msg(out, 'بنحفظ الإعداد…', 'info');
        await commit([{ path: CFG.configPath, base64: strToB64(body) }], [],
          'لوحة التحكم: تمهيد', token);
      }
      S.token = token;
      msg(out, 'تمام ✓', 'ok');
      await openEditor();
    } catch (e) {
      msg(out, 'مشكلة: ' + e.message, 'err');
    } finally {
      btn.disabled = false;
    }
  }

  /* ------------------------------ unlock ------------------------------- */
  async function doUnlock() {
    var btn = $('#lock-go');
    var out = $('#lock-msg');
    var pin = $('#lock-pin').value.trim();
    if (!pin) return msg(out, 'اكتب الرقم السري.', 'err');

    btn.disabled = true;
    msg(out, 'بنتأكد…', 'info');
    try {
      var cfg = await loadConfig();
      var token = await decryptToken(cfg, pin);
      if (!MOCK) {
        var me = await ghGet('/user', token);
        if (!me.login) throw new Error('المفتاح مش شغّال');
      }
      S.token = token;
      $('#lock-pin').value = '';
      await openEditor();
    } catch (e) {
      await new Promise(function (r) { setTimeout(r, 400); });
      msg(out, 'الرقم السري غلط.', 'err');
    } finally {
      btn.disabled = false;
    }
  }

  /* ------------------------------ editor ------------------------------- */
  async function openEditor() {
    show('screen-loading');
    try {
      if (!S.data) S.data = await loadData();
    } catch (e) {
      show('screen-lock');
      msg($('#lock-msg'), e.message, 'err');
      return;
    }
    S.hoursDraft = S.data.hours ? JSON.parse(JSON.stringify(S.data.hours)) : null;
    S.photos = (S.data.photos || []).map(function (p) {
      return { src: p.src, alt: p.alt || '', w: p.w, h: p.h, url: photoUrl(p.src) };
    });
    S.removed = [];
    S.hero = typeof S.data.heroPhoto === 'number' ? S.data.heroPhoto : 0;

    $('#who').textContent = S.data.doctorName + ' — ' + (S.data.phoneDisplay || '');
    $('#phone').value = S.data.phoneDisplay || '';
    $('#name').value = S.data.doctorName || '';
    $('#addr1').value = S.data.addressLine1 || '';
    $('#addr2').value = S.data.addressLine2 || '';
    $('#meta').textContent = 'آخر تعديل: ' + (S.data.updatedAt
      ? new Date(S.data.updatedAt).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })
      : 'لسه');
    renderHours();
    renderPhotos();
    updatePhonePreview();
    setDirty(false);
    show('screen-editor');
  }

  function photoUrl(src) {
    if (!src) return '';
    if (/^(https?:|blob:|data:)/.test(src)) return src;
    return CFG.siteUrl + String(src).replace(/^\.?\//, '');
  }

  function setDirty(v) {
    S.dirty = v;
    $('#save').disabled = !v;
    $('#save').textContent = v ? 'حفظ ونشر' : 'مفيش تعديل';
  }

  /* ------------------------------ hours -------------------------------- */
  function renderHours() {
    var list = $('#hours-list');
    var add = $('#hours-add');

    if (!S.hoursDraft) {
      list.innerHTML = '<div class="card"><p class="muted">المواعيد لسه مش مكتوبة. الموقع بيقول للمريضات «المواعيد على واتساب».</p></div>';
      add.hidden = false;
      return;
    }
    add.hidden = true;

    list.innerHTML = S.hoursDraft.map(function (h) {
      var day = DAYS.filter(function (x) { return x.d === h.day; })[0] || { label: h.label };
      var open = h.periods && h.periods.length > 0;
      var periods = open ? h.periods : [['', '']];
      return '<div class="day' + (open ? ' is-open' : '') + '" data-day="' + h.day + '">' +
        '<div class="day__top">' +
          '<span class="day__name">' + day.label + '</span>' +
          '<label class="sw"><input type="checkbox" data-open="' + h.day + '"' + (open ? ' checked' : '') + '><span></span></label>' +
        '</div>' +
        '<div class="day__body">' +
          periods.map(function (p, i) {
            return '<div class="period">' +
              '<input type="time" data-from="' + h.day + '" data-i="' + i + '" value="' + (p[0] || '') + '">' +
              '<span class="dash">—</span>' +
              '<input type="time" data-to="' + h.day + '" data-i="' + i + '" value="' + (p[1] || '') + '">' +
              (periods.length > 1 ? '<button class="del" type="button" data-delperiod="' + h.day + '" data-i="' + i + '">×</button>' : '') +
            '</div>';
          }).join('') +
          '<button class="day__add" type="button" data-addperiod="' + h.day + '">+ فترة تانية</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function dayEntry(dayNum) {
    var hit = S.hoursDraft.filter(function (h) { return h.day === dayNum; })[0];
    if (!hit) {
      hit = { day: dayNum, label: (DAYS.filter(function (x) { return x.d === dayNum; })[0] || {}).label || '', periods: [] };
      S.hoursDraft.push(hit);
    }
    return hit;
  }

  function bindHours() {
    var list = $('#hours-list');

    list.addEventListener('change', function (e) {
      var t = e.target;
      if (t.matches('[data-open]')) {
        var day = Number(t.getAttribute('data-open'));
        var h = dayEntry(day);
        if (t.checked) {
          h.periods = [['16:00', '21:00']];
          t.closest('.day').classList.add('is-open');
        } else {
          h.periods = [];
          t.closest('.day').classList.remove('is-open');
        }
        renderHours();
        setDirty(true);
      }
      if (t.matches('[data-from],[data-to]')) {
        var d = Number(t.getAttribute('data-from') || t.getAttribute('data-to'));
        var i = Number(t.getAttribute('data-i'));
        var entry = dayEntry(d);
        entry.periods[i] = entry.periods[i] || ['', ''];
        entry.periods[i][t.hasAttribute('data-from') ? 0 : 1] = t.value;
        setDirty(true);
      }
    });

    list.addEventListener('click', function (e) {
      var add = e.target.closest('[data-addperiod]');
      if (add) {
        var h = dayEntry(Number(add.getAttribute('data-addperiod')));
        h.periods.push(['', '']);
        renderHours();
        setDirty(true);
      }
      var del = e.target.closest('[data-delperiod]');
      if (del) {
        var hd = dayEntry(Number(del.getAttribute('data-delperiod')));
        hd.periods.splice(Number(del.getAttribute('data-i')), 1);
        renderHours();
        setDirty(true);
      }
    });

    $('#hours-add').addEventListener('click', function () {
      S.hoursDraft = DAYS.map(function (x) { return { day: x.d, label: x.label, periods: [] }; });
      renderHours();
      setDirty(true);
    });
  }

  /* ------------------------------ photos ------------------------------- */
  function renderPhotos() {
    var grid = $('#photo-grid');
    if (!S.photos.length) {
      grid.innerHTML = '<p class="muted" style="grid-column:1/-1">مفيش صور. ضيف صور العيادة.</p>';
      return;
    }
    grid.innerHTML = S.photos.map(function (p, i) {
      return '<div class="ph' + (i === S.hero ? ' is-hero' : '') + '" data-i="' + i + '">' +
        (i === S.hero ? '<span class="ph__tag">الرئيسية</span>' : '') +
        '<img src="' + p.url + '" alt="">' +
        '<div class="ph__body">' +
          '<input type="text" data-alt="' + i + '" value="' + (p.alt || '').replace(/"/g, '&quot;') + '" placeholder="وصف الصورة">' +
          '<div class="ph__acts">' +
            (i === S.hero ? '' : '<button type="button" class="hero" data-hero="' + i + '">خليها الرئيسية</button>') +
            '<button type="button" class="del" data-del="' + i + '">امسح</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  async function resizeImage(file, maxW, q) {
    var bmp = await createImageBitmap(file);
    var scale = Math.min(1, maxW / bmp.width);
    var w = Math.max(1, Math.round(bmp.width * scale));
    var h = Math.max(1, Math.round(bmp.height * scale));
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    var blob = await new Promise(function (res) { c.toBlob(res, 'image/jpeg', q); });
    return { blob: blob, w: w, h: h };
  }

  function bindPhotos() {
    var grid = $('#photo-grid');

    grid.addEventListener('input', function (e) {
      var alt = e.target.closest('[data-alt]');
      if (alt) {
        S.photos[Number(alt.getAttribute('data-alt'))].alt = alt.value;
        setDirty(true);
      }
    });

    grid.addEventListener('click', function (e) {
      var hero = e.target.closest('[data-hero]');
      if (hero) {
        S.hero = Number(hero.getAttribute('data-hero'));
        renderPhotos();
        setDirty(true);
      }
      var del = e.target.closest('[data-del]');
      if (del) {
        var i = Number(del.getAttribute('data-del'));
        var gone = S.photos.splice(i, 1)[0];
        if (gone && gone.src && gone.src.indexOf('./photos/') === 0) S.removed.push(gone.src);
        if (S.hero >= S.photos.length) S.hero = 0;
        else if (i < S.hero) S.hero--;
        renderPhotos();
        setDirty(true);
      }
    });

    $('#photo-add').addEventListener('click', function () { $('#photo-input').click(); });

    $('#photo-input').addEventListener('change', async function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      if (!files.length) return;
      var out = $('#save-msg');
      msg(out, 'بنجهّز الصور…', 'info');
      for (var i = 0; i < files.length; i++) {
        try {
          var r = await resizeImage(files[i], 1080, 0.82);
          S.photos.push({ blob: r.blob, url: URL.createObjectURL(r.blob), alt: '', w: r.w, h: r.h });
        } catch (err) {
          msg(out, 'صورة مش مقروءة: ' + files[i].name, 'err');
        }
      }
      e.target.value = '';
      if (!S.photos.length) S.hero = 0;
      renderPhotos();
      setDirty(true);
      msg(out, '', null);
    });
  }

  /* ------------------------------ phone -------------------------------- */
  function updatePhonePreview() {
    var local = normPhone($('#phone').value);
    var p = phoneParts(local);
    var ok = /^01[0-9]{9}$/.test(local);
    $('#phone-preview').textContent = ok
      ? 'واتساب: ' + p.wa + ' · اتصال: ' + p.dial
      : 'الرقم لازم يبقى ١١ رقم ويبدأ بـ 01';
    $('#phone-preview').style.color = ok ? '' : '#B3261E';
  }

  /* ------------------------------ save --------------------------------- */
  function collect() {
    var d = JSON.parse(JSON.stringify(S.data));
    d.phoneDisplay = normPhone($('#phone').value);
    var p = phoneParts(d.phoneDisplay);
    d.phoneDial = p.dial;
    d.phoneWhatsApp = p.wa;
    d.doctorName = $('#name').value.trim() || d.doctorName;
    d.addressLine1 = $('#addr1').value.trim();
    d.addressLine2 = $('#addr2').value.trim();

    if (S.hoursDraft) {
      var hours = S.hoursDraft
        .map(function (h) {
          return {
            day: h.day,
            label: (DAYS.filter(function (x) { return x.d === h.day; })[0] || h).label,
            periods: (h.periods || []).filter(function (x) { return x[0] && x[1]; })
          };
        })
        .filter(function (h) { return h.periods.length; })
        .sort(function (a, b) { return a.day - b.day; });
      d.hours = hours.length ? hours : null;
    }
    d.updatedAt = new Date().toISOString();
    return d;
  }

  async function doSave() {
    var btn = $('#save');
    var out = $('#save-msg');

    var local = normPhone($('#phone').value);
    if (!/^01[0-9]{9}$/.test(local)) {
      return msg(out, 'رقم الحجز مش صح — ١١ رقم ويبدأ بـ 01.', 'err');
    }
    if (S.hoursDraft) {
      var bad = false;
      S.hoursDraft.forEach(function (h) {
        (h.periods || []).forEach(function (p) {
          if ((p[0] && !p[1]) || (!p[0] && p[1])) bad = true;
        });
      });
      if (bad) return msg(out, 'فيه يوم فيه وقت ناقص — كمّل «من/لحد» أو اقفل اليوم.', 'err');
    }

    btn.disabled = true;
    msg(out, 'بنحفظ…', 'info');

    try {
      var d = collect();
      var files = [];
      var photosOut = [];
      var used = [];
      var stamp = Date.now();

      for (var i = 0; i < S.photos.length; i++) {
        var ph = S.photos[i];
        if (ph.blob) {
          var name = 'clinic-' + stamp + '-' + (i + 1) + '.jpg';
          var buf = new Uint8Array(await ph.blob.arrayBuffer());
          files.push({ path: CFG.photoDir + name, base64: bytesToB64(buf) });
          photosOut.push({ src: './photos/' + name, alt: ph.alt || 'صورة العيادة', w: ph.w, h: ph.h });
        } else {
          photosOut.push({ src: ph.src, alt: ph.alt || 'صورة العيادة', w: ph.w, h: ph.h });
          used.push(ph.src);
        }
      }
      d.photos = photosOut;
      d.heroPhoto = Math.min(S.hero, Math.max(0, photosOut.length - 1));

      var deletions = S.removed.filter(function (src) { return used.indexOf(src) === -1; })
        .map(function (src) { return 'docs/z8t4nq2w6r/' + src.replace(/^\.\//, ''); });

      var js = serialize(d);
      files.push({ path: CFG.dataPath, base64: strToB64(js) });

      if (MOCK) {
        localStorage.setItem('clinic_admin_data', JSON.stringify(d));
        localStorage.setItem('clinic_admin_lastjs', js);
        await new Promise(function (r) { setTimeout(r, 400); });
        msg(out, 'تمام (تجريبي) — البيانات اتكتبت.', 'ok');
      } else {
        await commit(files, deletions, 'العيادة: تحديث من لوحة التحكم', S.token);
        msg(out, 'تمام ✓ اتحفظ. التعديل بيظهر على الموقع في خلال دقيقة، وجوه التطبيق بعد التحديث الجاي.', 'ok');
      }

      S.data = d;
      S.removed = [];
      S.photos = photosOut.map(function (p) { return { src: p.src, alt: p.alt, w: p.w, h: p.h, url: photoUrl(p.src) }; });
      renderPhotos();
      setDirty(false);
    } catch (e) {
      msg(out, 'مشكلة في الحفظ: ' + e.message, 'err');
    } finally {
      btn.disabled = !S.dirty;
    }
  }

  /* ------------------------------ bookings ----------------------------- */
  /* في النسخة الحقيقية: بتتقرا من Firestore بعد دخول جوجل.
     هنا بيانات تجريبية عشان الشكل. */
  var SAMPLE = (function () {
    var d0 = new Date(); var d1 = new Date(Date.now() + 864e5); var d3 = new Date(Date.now() + 3 * 864e5);
    function at(d, h, m) { var x = new Date(d); x.setHours(h, m, 0, 0); return x.toISOString(); }
    return [
      { name: 'منى عبد الرحمن', slot: at(d0, 17, 30) },
      { name: 'هبة مصطفى', slot: at(d0, 18, 15) },
      { name: 'سارة الشريف', slot: at(d0, 20, 0) },
      { name: 'نورهان سامي', slot: at(d1, 16, 30) },
      { name: 'أميرة فتحي', slot: at(d1, 19, 0) },
      { name: 'دعاء إبراهيم', slot: at(d3, 18, 45) }
    ];
  })();

  var bookRange = 'today';

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }
  function fmtWhen(iso) {
    var d = new Date(iso);
    var day = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
    var time = new Intl.DateTimeFormat('ar-EG', { hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
    return day + ' — ' + time;
  }
  function arNum(n) { return new Intl.NumberFormat('ar-EG').format(n); }

  function renderBookings(list) {
    var today = new Date(), tomorrow = new Date(Date.now() + 864e5);
    var week = new Date(Date.now() + 7 * 864e5);
    var count = function (f) { return list.filter(f).length; };

    $('#st-today').textContent = arNum(count(function (b) { return sameDay(new Date(b.slot), today); }));
    $('#st-tomorrow').textContent = arNum(count(function (b) { return sameDay(new Date(b.slot), tomorrow); }));
    $('#st-week').textContent = arNum(count(function (b) {
      var d = new Date(b.slot); return d >= today && d <= week;
    }));

    var rows = list.filter(function (b) {
      var d = new Date(b.slot);
      if (bookRange === 'today') return sameDay(d, today);
      if (bookRange === 'tomorrow') return sameDay(d, tomorrow);
      return true;
    }).sort(function (a, b) { return new Date(a.slot) - new Date(b.slot); });

    $('#book-list').innerHTML = rows.length
      ? rows.map(function (b) {
          return '<div class="bk">' +
            '<div class="bk__top">' +
              '<span class="bk__name">' + b.name.replace(/</g, '&lt;') + '</span>' +
              '<span class="bk__when">' + fmtWhen(b.slot) + '</span>' +
            '</div>' +
          '</div>';
        }).join('')
      : '<div class="bk__empty">مفيش حجوزات لسه.</div>';
  }

  function initBookings() {
    $('#book-chips').addEventListener('click', function (e) {
      var c = e.target.closest('[data-range]');
      if (!c) return;
      bookRange = c.getAttribute('data-range');
      Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (x) {
        x.classList.toggle('is-on', x === c);
      });
      renderBookings(SAMPLE);
    });
    $('#book-signin').addEventListener('click', function () {
      if (MOCK) { $('#book-lock').hidden = true; $('#book-body').hidden = false; renderBookings(SAMPLE); return; }
      alert('الدخول بحساب جوجل هيتفعّل بعد ربط المشروع.');
    });
    if (MOCK) { $('#book-lock').hidden = true; $('#book-body').hidden = false; renderBookings(SAMPLE); }
  }

  /* ------------------------------ wire --------------------------------- */
  function boot() {
    $('#setup-go').addEventListener('click', doSetup);
    $('#lock-go').addEventListener('click', doUnlock);
    $('#lock-pin').addEventListener('keydown', function (e) { if (e.key === 'Enter') doUnlock(); });
    $('#save').addEventListener('click', doSave);
    $('#phone').addEventListener('input', function () { updatePhonePreview(); setDirty(true); });
    ['#name', '#addr1', '#addr2'].forEach(function (sel) {
      $(sel).addEventListener('input', function () { setDirty(true); });
    });
    bindHours();
    bindPhotos();
    if (FEATURES.bookings) initBookings();
    else {
      var bt = document.querySelector('[data-tab="bookings"]'); if (bt) bt.remove();
      var bp = document.querySelector('[data-pane="bookings"]'); if (bp) bp.remove();
    }

    $('#tabs').addEventListener('click', function (e) {
      var t = e.target.closest('[data-tab]');
      if (!t) return;
      var name = t.getAttribute('data-tab');
      Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (x) {
        x.classList.toggle('is-on', x === t);
      });
      Array.prototype.forEach.call(document.querySelectorAll('.pane'), function (p) {
        p.hidden = p.getAttribute('data-pane') !== name;
      });
      document.querySelector('.savebar').hidden = (name === 'bookings');
    });

    $('#logout').addEventListener('click', function () {
      S.token = null; S.data = null; S.dirty = false;
      show('screen-lock');
      msg($('#lock-msg'), '', null);
    });

    $('#changepin').addEventListener('click', async function () {
      var pin = prompt('الرقم السري الجديد (٦–٨ أرقام):');
      if (!pin) return;
      if (!/^\d{6,8}$/.test(pin)) return alert('لازم ٦ أرقام على الأقل.');
      try {
        var blob = await encryptToken(S.token, pin);
        var body = JSON.stringify(blob, null, 2);
        if (MOCK) localStorage.setItem('clinic_admin_cfg', body);
        else await commit([{ path: CFG.configPath, base64: strToB64(body) }], [], 'لوحة التحكم: تغيير الرقم السري', S.token);
        alert('تمام — الرقم السري اتغيّر.');
      } catch (e) {
        alert('مشكلة: ' + e.message);
      }
    });

    (async function () {
      try {
        var cfg = await loadConfig();
        if (!cfg) { show('screen-setup'); return; }
        show('screen-lock');
      } catch (e) {
        show('screen-setup');
      }
    })();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
