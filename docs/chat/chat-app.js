/* شات العيلة — واجهة الشات. كل الإعدادات في config.js */
(function () {
  'use strict';

  var CFG = (window.CHAT_CONFIG || {});
  var FB = CFG.firebase || {};
  var configured = !!(FB.databaseURL && FB.projectId);

  var params = new URLSearchParams(location.search);
  var ROOM = (params.get('room') || CFG.roomId || 'demo-room').trim();
  var UID = localStorage.getItem('chat_uid');
  if (!UID) { UID = 'u' + Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('chat_uid', UID); }
  var NAME = localStorage.getItem('chat_name') || '';

  var CACHE_KEY = 'chat_cache_' + ROOM;
  var messages = {};        // id -> message
  var typingUsers = {};     // uid -> {name, ts}
  var db = null, msgRef = null, typingRef = null, connected = false;
  var restMode = false, restBase = '', restTimer = null, restSig = '';
  var lastNotifyTs = Number(localStorage.getItem('chat_lastseen_' + ROOM) || 0);

  var $ = function (id) { return document.getElementById(id); };
  var elSetup = $('setup'), elName = $('nameScreen'), elChat = $('chat');
  var elMsgs = $('messages'), elInput = $('input'), elTyping = $('typing'), elTypingText = $('typingText');
  var elBanner = $('banner'), elStatus = $('statusLine'), elToast = $('toast');

  /* ---------- helpers ---------- */
  function show(el) { el.classList.remove('hidden'); }
  function hide(el) { el.classList.add('hidden'); }
  function toast(t) {
    elToast.textContent = t; show(elToast);
    clearTimeout(toast._t); toast._t = setTimeout(function () { hide(elToast); }, 2600);
  }
  function fmtTime(ts) {
    try { return new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit' }).format(new Date(ts)); }
    catch (e) { return ''; }
  }
  function fmtDay(ts) {
    var d = new Date(ts), now = new Date();
    var same = function (a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); };
    if (same(d, now)) return 'النهارده';
    var y = new Date(now.getTime() - 86400000);
    if (same(d, y)) return 'امبارح';
    try { return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' }).format(d); } catch (e) { return ''; }
  }
  function esc(s) { return String(s == null ? '' : s); }

  /* ---------- local cache ---------- */
  function saveCache() {
    try {
      var arr = Object.keys(messages).map(function (k) { return messages[k]; })
        .sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); }).slice(-200);
      localStorage.setItem(CACHE_KEY, JSON.stringify(arr));
    } catch (e) { /* المساحة امتلت — مش مشكلة */ }
  }
  function loadCache() {
    try {
      var arr = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
      arr.forEach(function (m) { if (m && m.id) messages[m.id] = m; });
    } catch (e) {}
  }

  /* ---------- render ---------- */
  function sorted() {
    return Object.keys(messages).map(function (k) { return messages[k]; })
      .sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
  }
  function render() {
    var list = sorted(), atBottom = nearBottom();
    elMsgs.innerHTML = '';
    if (!list.length) {
      var e = document.createElement('div');
      e.className = 'empty';
      e.textContent = 'لسه مفيش رسايل. اكتب أول رسالة وأهللك هيوصلهم.';
      elMsgs.appendChild(e);
    }
    var lastDay = '';
    list.forEach(function (m) {
      var day = fmtDay(m.ts || Date.now());
      if (day !== lastDay) {
        lastDay = day;
        var sep = document.createElement('div');
        sep.className = 'daysep'; sep.textContent = day;
        elMsgs.appendChild(sep);
      }
      var b = document.createElement('div');
      b.className = 'bubble' + (m.uid === UID ? ' mine' : '');
      if (m.uid !== UID) {
        var n = document.createElement('div');
        n.className = 'name'; n.textContent = esc(m.name) || 'بدون اسم';
        b.appendChild(n);
      }
      if (m.img) {
        var im = document.createElement('img');
        im.src = m.img; im.alt = 'صورة'; im.loading = 'lazy';
        b.appendChild(im);
      }
      if (m.text) {
        var t = document.createElement('div');
        t.className = 'text'; t.textContent = m.text;
        b.appendChild(t);
      }
      var meta = document.createElement('div');
      meta.className = 'meta'; meta.textContent = fmtTime(m.ts || Date.now());
      b.appendChild(meta);
      elMsgs.appendChild(b);
    });
    if (atBottom) elMsgs.scrollTop = elMsgs.scrollHeight;
  }
  function nearBottom() {
    return elMsgs.scrollHeight - elMsgs.scrollTop - elMsgs.clientHeight < 120;
  }
  function scrollDown() { elMsgs.scrollTop = elMsgs.scrollHeight; }

  /* ---------- sending ---------- */
  function addLocal(msg) {
    messages[msg.id] = msg; saveCache(); render();
  }
  function send(text, img) {
    var msg = { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), uid: UID, name: NAME, text: text || '', ts: Date.now() };
    if (img) msg.img = img;
    if (restMode) { msg.ts = Date.now(); restPush(msg); scrollDown(); return; }
    if (!db) { addLocal(msg); scrollDown(); return; }   // وضع التجربة: على الجهاز بس
    msg.ts = firebase.database.ServerValue.TIMESTAMP;
    msgRef.push(msg).catch(function (err) {
      banner('مش قادر يبعت الرسالة. اتأكد من الإنترنت أو من إعدادات Firebase.', true);
      console.error(err);
    });
    stopTyping();
  }

  function banner(text, isErr) {
    elBanner.textContent = text;
    elBanner.className = 'banner' + (isErr ? ' err' : '');
  }

  /* ---------- typing ---------- */
  var typingTimer = null, lastTypingSent = 0;
  function onType() {
    if (restMode) {
      var now0 = Date.now();
      if (now0 - lastTypingSent > 1800) {
        lastTypingSent = now0;
        fetch(restBase + '/typing/' + encodeURIComponent(UID) + '.json', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: NAME, ts: now0 })
        }).catch(function () {});
      }
      clearTimeout(typingTimer);
      typingTimer = setTimeout(stopTyping, 3000);
      return;
    }
    if (!typingRef) return;
    var now = Date.now();
    if (now - lastTypingSent > 1800) {
      lastTypingSent = now;
      typingRef.child(UID).set({ name: NAME, ts: now });
    }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(stopTyping, 3000);
  }
  function stopTyping() {
    clearTimeout(typingTimer);
    if (restMode) { fetch(restBase + '/typing/' + encodeURIComponent(UID) + '.json', { method: 'DELETE' }).catch(function () {}); return; }
    if (typingRef) typingRef.child(UID).remove();
  }
  function renderTyping() {
    var now = Date.now(), names = [];
    Object.keys(typingUsers).forEach(function (uid) {
      var t = typingUsers[uid];
      if (uid !== UID && t && now - (t.ts || 0) < 7000) names.push(t.name || 'حد');
    });
    if (names.length) {
      elTypingText.textContent = names.length === 1 ? names[0] + ' بيكتب…' : names.join('، ') + ' بيكتبوا…';
      show(elTyping);
    } else hide(elTyping);
  }
  setInterval(renderTyping, 2500);

  /* ---------- notifications ---------- */
  function notify(msg) {
    if (!msg || msg.uid === UID) return;
    if (!document.hidden) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      var body = msg.text ? msg.text.slice(0, 120) : 'بعتهالك صورة';
      new Notification((msg.name || 'رسالة جديدة'), { body: body, icon: 'chat-icon-192.png', tag: 'chat-' + ROOM });
    } catch (e) {}
  }
  function askNotify() {
    if (!('Notification' in window)) { toast('المتصفح ده مش بيدعم الإشعارات'); return; }
    Notification.requestPermission().then(function (p) {
      if (p === 'granted') { toast('الإشعارات اتشغلت'); setupPush(); }
      else toast('الإشعارات متقفلة — تقدر تشغلها من إعدادات المتصفح');
    });
  }
  function setupPush() {
    if (!db || !FB.vapidKey || !('serviceWorker' in navigator) || !window.firebase.messaging) return;
    navigator.serviceWorker.register('chat-fcm-sw.js').then(function (reg) {
      return firebase.messaging().getToken({ vapidKey: FB.vapidKey, serviceWorkerRegistration: reg });
    }).then(function (token) {
      if (token) db.ref('rooms/' + ROOM + '/tokens/' + UID).set({ name: NAME, token: token, ts: Date.now() });
    }).catch(function (e) { console.warn('push', e); });
  }

  /* ---------- firebase ---------- */
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }
  function startFirebase() {
    var base = 'https://www.gstatic.com/firebasejs/10.12.2/';
    return loadScript(base + 'firebase-app-compat.js')
      .then(function () { return loadScript(base + 'firebase-database-compat.js'); })
      .then(function () { return loadScript(base + 'firebase-messaging-compat.js').catch(function () {}); })
      .then(function () {
        try {
          firebase.initializeApp(FB);
          db = firebase.database();
        } catch (e) {
          console.warn('SDK init failed, using REST', e);
          startRest();
          return;
        }
        msgRef = db.ref('rooms/' + ROOM + '/messages');
        typingRef = db.ref('rooms/' + ROOM + '/typing');

        var onErr = function (err) {
          console.warn('rtdb error', err && err.code);
          if (!restMode) startRest();
        };
        db.ref('.info/connected').on('value', function (s) {
          connected = !!s.val();
          elStatus.textContent = connected ? 'متوصل • الرسايل بتوصل في نفس اللحظة' : 'بيحاول يتوصل…';
          if (connected) { banner(''); hide(elBanner); }
        });

        msgRef.limitToLast(200).on('child_added', function (snap) {
          var m = snap.val() || {};
          m.id = snap.key;
          if (typeof m.ts !== 'number') m.ts = Date.now();
          messages[m.id] = m;
          saveCache();
          if (m.uid !== UID) notify(m);
          if (nearBottom() || m.uid === UID) { render(); scrollDown(); } else render();
          if (m.ts > lastNotifyTs) { lastNotifyTs = m.ts; localStorage.setItem('chat_lastseen_' + ROOM, String(lastNotifyTs)); }
        }, onErr);
        msgRef.limitToLast(200).on('child_changed', function (snap) {
          var m = snap.val() || {}; m.id = snap.key; messages[m.id] = m; saveCache(); render();
        });

        typingRef.on('value', function (snap) {
          typingUsers = snap.val() || {};
          renderTyping();
        }, onErr);

        if (Notification.permission === 'granted') setupPush();
      })
      .catch(function (err) {
        console.warn('firebase sdk unavailable', err);
        startRest();
      });
  }


  /* ---------- نسخة REST (لو SDK محتاج apiKey) ---------- */
  function startRest() {
    restMode = true;
    restBase = FB.databaseURL.replace(/\/+$/, '') + '/rooms/' + encodeURIComponent(ROOM);
    elStatus.textContent = 'متوصل • الرسايل بتوصل';
    hide(elBanner);
    restPoll();
    clearInterval(restTimer);
    restTimer = setInterval(restPoll, 3000);
  }
  function restPush(msg) {
    var body = { uid: msg.uid, name: msg.name, text: msg.text || '', ts: Date.now() };
    if (msg.img) body.img = msg.img;
    fetch(restBase + '/messages.json', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); restPoll(); })
      .catch(function () { banner('مش قادر يبعت الرسالة. اتأكد من النت أو من إعدادات Firebase.', true); });
  }
  function restPoll() {
    fetch(restBase + '/messages.json?orderBy=%22%24key%22&limitToLast=200')
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (data) {
        var n = 0, last = 0;
        if (data && typeof data === 'object') {
          Object.keys(data).forEach(function (k) {
            var m = data[k] || {}; if (!m || typeof m !== 'object') return;
            m.id = k; if (typeof m.ts !== 'number') m.ts = Date.now();
            if (!messages[k]) n++;
            messages[k] = m; if (m.ts > last) last = m.ts;
          });
        }
        var sig = Object.keys(messages).length + ':' + last;
        if (n || sig !== restSig) { restSig = sig; saveCache(); render(); }
        if (last > lastNotifyTs) { lastNotifyTs = last; localStorage.setItem('chat_lastseen_' + ROOM, String(lastNotifyTs)); }
      })
      .catch(function (e) {
        elStatus.textContent = 'بيحاول يتوصل…';
        if (String(e && e.message).indexOf('401') > -1 || String(e && e.message).indexOf('403') > -1) {
          banner('السيرفر رافض الرسايل — محتاجين نفعّل الصلاحيات في Firebase.', true);
        }
      });
    fetch(restBase + '/typing.json').then(function (r) { return r.json(); })
      .then(function (t) { typingUsers = (t && typeof t === 'object') ? t : {}; renderTyping(); })
      .catch(function () {});
  }

  /* ---------- images ---------- */
  function loadImage(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file);
      var im = new Image();
      im.onload = function () { res({ img: im, url: url }); };
      im.onerror = rej;
      im.src = url;
    });
  }
  function compress(file) {
    return loadImage(file).then(function (o) {
      var w = o.img.width, h = o.img.height, max = 1100, q = 0.62, data = '';
      for (var i = 0; i < 7; i++) {
        var scale = Math.min(1, max / Math.max(w, h));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * scale));
        c.height = Math.max(1, Math.round(h * scale));
        c.getContext('2d').drawImage(o.img, 0, 0, c.width, c.height);
        data = c.toDataURL('image/jpeg', q);
        if (data.length < 190000) break;
        max = Math.round(max * 0.78); q = Math.max(0.34, q - 0.07);
      }
      URL.revokeObjectURL(o.url);
      return data;
    });
  }

  /* ---------- boot ---------- */
  function boot() {
    loadCache();
    if (!configured && !params.get('demo')) { show(elSetup); hide(elName); hide(elChat); return; }
    if (!NAME) { show(elName); hide(elSetup); hide(elChat); $('nameInput').focus(); return; }
    openChat();
  }
  function openChat() {
    hide(elSetup); hide(elName); show(elChat);
    $('roomTitle').textContent = CFG.appName || 'شات العيلة';
    elStatus.textContent = configured ? 'بيحاول يتوصل…' : 'وضع تجربة — الرسايل على الجهاز بس';
    if (!configured) banner('نسخة تجريبية: الباك إند لسه مش متوصل، فالرسايل بتتحفظ على الجهاز ده بس.');
    render(); scrollDown();
    if (configured) startFirebase();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('chat-sw.js').catch(function () {});
  }

  /* ---------- events ---------- */
  $('tryBtn').addEventListener('click', function () { location.search = '?demo=1'; });
  $('nameBtn').addEventListener('click', function () {
    var v = $('nameInput').value.trim();
    if (v.length < 2) { toast('اكتب اسمك (حرفين على الأقل)'); return; }
    NAME = v; localStorage.setItem('chat_name', NAME); openChat();
  });
  $('nameInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('nameBtn').click(); });

  $('composer').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = elInput.value.trim();
    if (!v) return;
    elInput.value = ''; elInput.style.height = 'auto';
    send(v, null); scrollDown();
  });
  elInput.addEventListener('input', function () {
    elInput.style.height = 'auto';
    elInput.style.height = Math.min(130, elInput.scrollHeight) + 'px';
    onType();
  });
  elInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 700) { e.preventDefault(); $('composer').requestSubmit(); }
  });

  $('imgBtn').addEventListener('click', function () { $('imgInput').click(); });
  $('imgInput').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    toast('بيجهّز الصورة…');
    compress(f).then(function (data) { send('', data); scrollDown(); }).catch(function () { toast('مش قادر يقرا الصورة دي'); });
    this.value = '';
  });

  $('bellBtn').addEventListener('click', askNotify);
  $('inviteBtn').addEventListener('click', function () {
    var link = location.origin + location.pathname + '?room=' + encodeURIComponent(ROOM);
    var done = function () { toast('اللينك اتنسخ — ابعته لأهللك'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, function () { prompt('انسخ اللينك:', link); });
    else prompt('انسخ اللينك:', link);
  });

  window.addEventListener('focus', function () { elMsgs.scrollTop = elMsgs.scrollHeight; });

  boot();
})();
