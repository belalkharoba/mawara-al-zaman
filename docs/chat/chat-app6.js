/* شات العيلة — شاتات فردية. كل الإعدادات في config.js */
(function () {
  'use strict';

  var CFG = (window.CHAT_CONFIG || {});
  var FB = CFG.firebase || {};
  var configured = !!(FB.databaseURL && FB.projectId);
  var params = new URLSearchParams(location.search);
  var $ = function (id) { return document.getElementById(id); };

  var code = params.get('k') || localStorage.getItem('chat_code') || '';
  var family = '';                       // مسار العيلة (هاش الكود)
  var myPid = localStorage.getItem('chat_pid') || '';
  var myName = localStorage.getItem('chat_name') || '';

  var db = null, base = '', peopleRef = null, threadRef = null;
  var people = {}, peer = null, pair = '', msgRef = null, typingRef = null;
  var messages = {}, typingUsers = {};
  var restMode = false, restTimer = null, restSig = '';
  var typingTimer = null, lastTypingSent = 0;

  var elSetup = $('setup'), elCode = $('codeScreen'), elName = $('nameScreen'),
      elPeople = $('peopleScreen'), elChat = $('chat');
  var elList = $('peopleList'), elMsgs = $('messages'), elInput = $('input'),
      elTyping = $('typing'), elTypingText = $('typingText'), elBanner = $('banner'),
      elPStatus = $('statusLine'), elToast = $('toast'), elPeer = $('peerName'),
      elMeLine = $('meLine'), elPBanner = $('peopleBanner');

  function show(el) { el.classList.remove('hidden'); }
  function hide(el) { el.classList.add('hidden'); }
  function toast(t) { elToast.textContent = t; show(elToast); clearTimeout(toast._t); toast._t = setTimeout(function () { hide(elToast); }, 2600); }
  function norm(s) { return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function rand(n) { var s = ''; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); }
  function fmtTime(ts) { try { return new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit' }).format(new Date(ts)); } catch (e) { return ''; } }
  function fmtDay(ts) {
    var d = new Date(ts), now = new Date();
    var same = function (a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); };
    if (same(d, now)) return 'النهارده';
    if (same(d, new Date(now.getTime() - 86400000))) return 'امبارح';
    try { return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' }).format(d); } catch (e) { return ''; }
  }
  function initial(n) { n = String(n || '؟').trim(); return n ? n[0] : '؟'; }

  function sha256Hex(s) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    });
  }
  function pairKey(a, b) {
    return sha256Hex('pair|' + [a, b].sort().join('|')).then(function (h) { return h.slice(0, 32); });
  }

  /* ---------- كاش محلي ---------- */
  function cacheKey() { return 'chat_msgs_' + family.slice(0, 12) + '_' + pair; }
  function saveCache() {
    try {
      var arr = Object.keys(messages).map(function (k) { return messages[k]; })
        .sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); }).slice(-200);
      localStorage.setItem(cacheKey(), JSON.stringify(arr));
    } catch (e) {}
  }
  function loadCache() {
    try {
      JSON.parse(localStorage.getItem(cacheKey()) || '[]').forEach(function (m) { if (m && m.id) messages[m.id] = m; });
    } catch (e) {}
  }

  /* ---------- عرض الرسايل ---------- */
  function sorted() { return Object.keys(messages).map(function (k) { return messages[k]; }).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); }); }
  function nearBottom() { return elMsgs.scrollHeight - elMsgs.scrollTop - elMsgs.clientHeight < 120; }
  function scrollDown() { elMsgs.scrollTop = elMsgs.scrollHeight; }

  function render() {
    var atBottom = nearBottom(), lastDay = '';
    elMsgs.innerHTML = '';
    var list = sorted();
    if (!list.length) {
      var e = document.createElement('div');
      e.className = 'empty';
      e.textContent = 'لسه مفيش رسايل بينكم. اكتب أول رسالة.';
      elMsgs.appendChild(e);
    }
    list.forEach(function (m) {
      var day = fmtDay(m.ts || Date.now());
      if (day !== lastDay) {
        lastDay = day;
        var sep = document.createElement('div'); sep.className = 'daysep'; sep.textContent = day;
        elMsgs.appendChild(sep);
      }
      var b = document.createElement('div');
      b.className = 'bubble' + (m.from === myPid ? ' mine' : '');
      if (m.img) { var im = document.createElement('img'); im.src = m.img; im.alt = 'صورة'; im.loading = 'lazy'; b.appendChild(im); }
      if (m.text) { var t = document.createElement('div'); t.className = 'text'; t.textContent = m.text; b.appendChild(t); }
      var meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = fmtTime(m.ts || Date.now());
      b.appendChild(meta);
      elMsgs.appendChild(b);
    });
    if (atBottom) scrollDown();
  }

  /* ---------- الإرسال ---------- */
  function send(text, img) {
    var msg = { id: 'm' + Date.now().toString(36) + rand(4), from: myPid, to: peer, text: text || '', ts: Date.now() };
    if (img) msg.img = img;
    if (restMode) { restPush(msg); scrollDown(); return; }
    if (!threadRef) { messages[msg.id] = msg; saveCache(); render(); scrollDown(); return; }
    var out = { from: myPid, to: peer, text: msg.text, ts: firebase.database.ServerValue.TIMESTAMP };
    if (img) out.img = img;
    threadRef.child('messages').push(out).catch(function (err) {
      elBanner.textContent = 'مش قادر يبعت الرسالة. اتأكد من النت.';
      elBanner.className = 'banner err'; show(elBanner);
      console.error(err);
    });
    stopTyping();
  }

  /* ---------- بيكتب ---------- */
  function onType() {
    if (!typingRef && !restMode) return;
    var now = Date.now();
    if (now - lastTypingSent > 1800) {
      lastTypingSent = now;
      var payload = { name: myName, ts: now };
      if (restMode) fetch(restBase() + '/typing/' + myPid + '.json', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).catch(function () {});
      else typingRef.child(myPid).set(payload).catch(function () {});
    }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(stopTyping, 3000);
  }
  function stopTyping() {
    clearTimeout(typingTimer);
    if (restMode) { fetch(restBase() + '/typing/' + myPid + '.json', { method: 'DELETE' }).catch(function () {}); return; }
    if (typingRef) typingRef.child(myPid).remove().catch(function () {});
  }
  function renderTyping() {
    var now = Date.now(), names = [];
    Object.keys(typingUsers).forEach(function (pid) {
      var t = typingUsers[pid];
      if (pid !== myPid && t && now - (t.ts || 0) < 7000) names.push(t.name || 'حد');
    });
    if (names.length) { elTypingText.textContent = names.length === 1 ? names[0] + ' بيكتب…' : names.join('، ') + ' بيكتبوا…'; show(elTyping); }
    else hide(elTyping);
  }
  setInterval(renderTyping, 2500);

  /* ---------- إشعارات ---------- */
  function notify(m) {
    if (!m || m.from === myPid || !document.hidden) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    var who = (people[m.from] && people[m.from].name) || 'رسالة جديدة';
    try { new Notification(who, { body: m.text ? m.text.slice(0, 120) : 'بعتهالك صورة', icon: 'chat-icon-192.png', tag: 'chat-' + pair }); } catch (e) {}
  }
  function askNotify() {
    if (!('Notification' in window)) { toast('المتصفح ده مش بيدعم الإشعارات'); return; }
    Notification.requestPermission().then(function (p) {
      toast(p === 'granted' ? 'الإشعارات اتشغلت' : 'الإشعارات متقفلة من إعدادات المتصفح');
    });
  }

  /* ---------- Firebase ---------- */
  function restBase() { return FB.databaseURL.replace(/\/+$/, '') + '/rooms/' + family + '/dm/' + pair; }
  function startFirebase() {
    if (db || restMode) return Promise.resolve();
    var sdk = 'https://www.gstatic.com/firebasejs/10.12.2/';
    function load(src) {
      return new Promise(function (res, rej) {
        var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s);
      });
    }
    return load(sdk + 'firebase-app-compat.js')
      .then(function () { return load(sdk + 'firebase-database-compat.js'); })
      .then(function () {
        firebase.initializeApp(FB);
        db = firebase.database();
        base = 'rooms/' + family;
      })
      .catch(function (e) { console.warn('SDK غير متاح — نسخة REST', e); startRest(); });
  }

  function startRest() {
    restMode = true;
    clearInterval(restTimer);
    restTimer = setInterval(restPoll, 3000);
    restPoll();
  }
  function restPoll() {
    fetch(FB.databaseURL.replace(/\/+$/, '') + '/rooms/' + family + '/people.json')
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && typeof d === 'object') { people = d; renderPeople(); } })
      .catch(function () {});
    if (!pair) return;
    fetch(restBase() + '/messages.json?orderBy=%22%24key%22&limitToLast=200')
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || typeof d !== 'object') return;
        var last = 0;
        Object.keys(d).forEach(function (k) { var m = d[k] || {}; m.id = k; if (typeof m.ts !== 'number') m.ts = Date.now(); messages[k] = m; if (m.ts > last) last = m.ts; });
        var sig = Object.keys(messages).length + ':' + last;
        if (sig !== restSig) { restSig = sig; saveCache(); render(); }
      }).catch(function () {});
    fetch(restBase() + '/typing.json').then(function (r) { return r.json(); })
      .then(function (t) { typingUsers = (t && typeof t === 'object') ? t : {}; renderTyping(); }).catch(function () {});
  }
  function restPush(msg) {
    fetch(restBase() + '/messages.json', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: msg.from, to: msg.to, text: msg.text, ts: Date.now() })
    }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); restPoll(); })
      .catch(function () { elBanner.textContent = 'مش قادر يبعت الرسالة.'; elBanner.className = 'banner err'; show(elBanner); });
  }

  /* ---------- قايمة الناس ---------- */
  function renderPeople() {
    var rows = Object.keys(people).filter(function (pid) { return pid !== myPid; })
      .map(function (pid) { var p = people[pid] || {}; return { pid: pid, name: p.name || 'بدون اسم', real: !!p.real }; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
    elList.innerHTML = '';
    if (!rows.length) {
      var e = document.createElement('div'); e.className = 'empty';
      e.textContent = 'لسه مفيش حد غيرك. اكتب اسم حد فوق واضغط «إضافة»، أو ابعت اللينك لحد يسجل بنفسه.';
      elList.appendChild(e);
      return;
    }
    rows.forEach(function (r) {
      var b = document.createElement('button');
      b.className = 'person'; b.type = 'button';
      var av = document.createElement('div'); av.className = 'avatar'; av.textContent = initial(r.name);
      var nm = document.createElement('div'); nm.className = 'pname'; nm.textContent = r.name;
      b.appendChild(av); b.appendChild(nm);
      if (!r.real) { var bg = document.createElement('div'); bg.className = 'pbadge'; bg.textContent = 'لسه مسجلش'; b.appendChild(bg); }
      b.addEventListener('click', function () { openChat(r.pid); });
      elList.appendChild(b);
    });
  }
  function listenPeople() {
    if (restMode) return;
    peopleRef = db.ref(base + '/people');
    peopleRef.on('value', function (snap) { people = snap.val() || {}; renderPeople(); }, function () {});
  }

  /* ---------- محادثة ---------- */
  function openChat(pid) {
    peer = pid; pair = '';
    messages = {}; typingUsers = {};
    elPeer.textContent = (people[pid] && people[pid].name) || 'محادثة';
    hide(elPeople); show(elChat);
    elMsgs.innerHTML = ''; hide(elBanner); hide(elTyping);
    pairKey(myPid, pid).then(function (k) {
      pair = k;
      loadCache(); render(); scrollDown();
      if (restMode) { restPoll(); return; }
      threadRef = db.ref(base + '/dm/' + pair);
      msgRef = threadRef.child('messages').limitToLast(200);
      msgRef.on('child_added', function (snap) {
        var m = snap.val() || {}; m.id = snap.key;
        if (typeof m.ts !== 'number') m.ts = Date.now();
        messages[m.id] = m; saveCache(); notify(m); render();
      }, function () {});
      typingRef = db.ref(base + '/dm/' + pair + '/typing');
      typingRef.on('value', function (snap) { typingUsers = snap.val() || {}; renderTyping(); }, function () {});
      elPStatus.textContent = 'متوصل';
    });
  }
  function closeChat() {
    if (msgRef) { msgRef.off(); msgRef = null; }
    threadRef = null;
    if (typingRef) { typingRef.off(); typingRef = null; }
    pair = ''; peer = null; messages = {}; typingUsers = {};
    hide(elChat); show(elPeople);
  }

  /* ---------- صور ---------- */
  function compress(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.width, h = img.height, max = 1100, q = 0.62, data = '';
        for (var i = 0; i < 7; i++) {
          var sc = Math.min(1, max / Math.max(w, h));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          data = c.toDataURL('image/jpeg', q);
          if (data.length < 190000) break;
          max = Math.round(max * 0.78); q = Math.max(0.34, q - 0.07);
        }
        URL.revokeObjectURL(url); res(data);
      };
      img.onerror = rej; img.src = url;
    });
  }

  /* ---------- تسجيل ---------- */
  function startPeople() {
    show(elPeople); hide(elChat); hide(elCode); hide(elName); hide(elSetup);
    elMeLine.textContent = 'إنت: ' + myName;
    startFirebase().then(function () { listenPeople(); if (restMode) restPoll(); });
  }

  function register(name) {
    var n = String(name || '').replace(/\s+/g, ' ').trim();
    if (n.length < 2) { toast('اكتب اسم (حرفين على الأقل)'); return; }
    myName = n; localStorage.setItem('chat_name', myName);
    startFirebase().then(function () {
      var ref = db ? db.ref(base + '/people') : null;
      var done = function (pid) { myPid = pid; localStorage.setItem('chat_pid', pid); startPeople(); };
      if (!ref) { if (!myPid) done('p' + rand(10)); else startPeople(); return; }
      ref.once('value').then(function (snap) {
        var all = snap.val() || {}, found = '';
        Object.keys(all).forEach(function (pid) {
          var p = all[pid] || {};
          if (!found && !p.real && norm(p.name) === norm(myName)) found = pid;
        });
        var pid = myPid || found || ('p' + rand(10));
        ref.child(pid).set({ name: myName, ts: Date.now(), real: true }).then(function () { done(pid); });
      }).catch(function () { done(myPid || ('p' + rand(10))); });
    });
  }

  /* ---------- تشغيل ---------- */
  function boot() {
    if (!configured) { show(elSetup); return; }
    if (!code) { show(elCode); $('codeInput').focus(); return; }
    sha256Hex('kharoba-chat|' + norm(code)).then(function (h) {
      family = h;
      if (!myPid || !myName) { show(elName); $('nameInput').focus(); return; }
      startPeople();
    });
  }

  /* ---------- أحداث ---------- */
  $('tryBtn').addEventListener('click', function () { location.search = '?demo=1'; });
  $('codeBtn').addEventListener('click', function () {
    var v = $('codeInput').value.trim();
    if (v.length < 3) { toast('اكتب الكود اللي وصلك'); return; }
    localStorage.setItem('chat_code', v);
    code = v; boot();
  });
  $('codeInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('codeBtn').click(); });
  $('nameBtn').addEventListener('click', function () { register($('nameInput').value); });
  $('nameInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('nameBtn').click(); });

  $('addPersonBtn').addEventListener('click', function () {
    var v = $('newPersonName').value.replace(/\s+/g, ' ').trim();
    if (v.length < 2) { toast('اكتب اسم (حرفين على الأقل)'); return; }
    $('newPersonName').value = '';
    if (!db) { toast('محتاج نت عشان تضيف اسم'); return; }
    db.ref(base + '/people/p' + rand(10)).set({ name: v, ts: Date.now(), real: false })
      .then(function () { toast('الاسم اتضاف — ابعت اللينك للي عايزه'); })
      .catch(function () { toast('مش قادر يضيف الاسم'); });
  });

  $('editNameBtn').addEventListener('click', function () {
    var v = prompt('اسمك الجديد:', myName);
    if (!v) return;
    v = v.replace(/\s+/g, ' ').trim();
    if (v.length < 2) { toast('اكتب اسم (حرفين على الأقل)'); return; }
    myName = v; localStorage.setItem('chat_name', v);
    elMeLine.textContent = 'إنت: ' + myName;
    if (db) db.ref(base + '/people/' + myPid).update({ name: v }).catch(function () {});
  });

  $('backBtn').addEventListener('click', closeChat);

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
    compress(f).then(function (d) { send('', d); scrollDown(); }).catch(function () { toast('مش قادر يقرا الصورة دي'); });
    this.value = '';
  });
  $('bellBtn').addEventListener('click', askNotify);

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('chat-sw.js').catch(function () {});

  boot();
})();
