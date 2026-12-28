/* شات العيلة — محادثات فردية بأكواد. كل الإعدادات في config.js */
(function () {
  'use strict';

  var CFG = (window.CHAT_CONFIG || {});
  var FB = CFG.firebase || {};
  var configured = !!(FB.databaseURL && FB.projectId);
  var params = new URLSearchParams(location.search);
  var $ = function (id) { return document.getElementById(id); };

  var code = params.get('k') || localStorage.getItem('chat_code') || '';
  var family = '';
  var myCode = localStorage.getItem('chat_myphone') || '';
  var myName = localStorage.getItem('chat_name') || '';
  var contacts = [];
  try { contacts = JSON.parse(localStorage.getItem('chat_contacts') || '[]') || []; } catch (e) { contacts = []; }

  var db = null, base = '', inboxRef = null, threadRef = null, msgRef = null, typingRef = null;
  var peerCode = '', peerName = '', pair = '', messages = {}, typingUsers = {}, inbox = {};
  var restMode = false, restTimer = null;
  var typingTimer = null, lastTypingSent = 0;

  var elSetup = $('setup'), elCode = $('codeScreen'), elName = $('nameScreen'),
      elHome = $('homeScreen'), elChat = $('chat');
  var elList = $('peopleList'), elNewList = $('newList'), elNewSec = $('newSection'),
      elMsgs = $('messages'), elInput = $('input'), elTyping = $('typing'), elTypingText = $('typingText'),
      elBanner = $('banner'), elStatus = $('statusLine'), elToast = $('toast'),
      elPeer = $('peerName'), elMeLine = $('meLine'), elMyCode = $('myCodeValue');

  function show(el) { el.classList.remove('hidden'); }
  function hide(el) { el.classList.add('hidden'); }
  function toast(t) { elToast.textContent = t; show(elToast); clearTimeout(toast._t); toast._t = setTimeout(function () { hide(elToast); }, 2600); }
  function normCode(s) {
    var d = String(s || '').replace(/[^0-9+]/g, '');
    if (d.indexOf('+') === 0) d = '+' + d.slice(1).replace(/\+/g, '');
    else d = d.replace(/\+/g, '');
    if (d.indexOf('00') === 0) d = '+' + d.slice(2);
    if (d.charAt(0) === '0') d = '+20' + d.slice(1);          // مصري
    else if (d.indexOf('20') === 0 && d.charAt(0) !== '+') d = '+' + d;
    return d;
  }
  function prettyPhone(p) { return String(p || '').replace(/^\+20/, '0'); }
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
  function pairKey(a, b) { return sha256Hex('pair|' + [a, b].sort().join('|')).then(function (h) { return h.slice(0, 32); }); }

  function saveContacts() { try { localStorage.setItem('chat_contacts', JSON.stringify(contacts)); } catch (e) {} }
  function findContact(c) { for (var i = 0; i < contacts.length; i++) if (contacts[i].code === c) return contacts[i]; return null; }
  function addContact(c, n) { if (!findContact(c)) { contacts.push({ code: c, name: n || c }); saveContacts(); } }

  /* ---------- كاش الرسايل ---------- */
  function cacheKey() { return 'chat_msgs_' + family.slice(0, 12) + '_' + pair; }
  function saveCache() {
    try {
      var arr = Object.keys(messages).map(function (k) { return messages[k]; }).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); }).slice(-200);
      localStorage.setItem(cacheKey(), JSON.stringify(arr));
    } catch (e) {}
  }
  function loadCache() { try { JSON.parse(localStorage.getItem(cacheKey()) || '[]').forEach(function (m) { if (m && m.id) messages[m.id] = m; }); } catch (e) {} }

  /* ---------- عرض ---------- */
  function sorted() { return Object.keys(messages).map(function (k) { return messages[k]; }).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); }); }
  function nearBottom() { return elMsgs.scrollHeight - elMsgs.scrollTop - elMsgs.clientHeight < 120; }
  function scrollDown() { elMsgs.scrollTop = elMsgs.scrollHeight; }

  function render() {
    var atBottom = nearBottom(), lastDay = '';
    elMsgs.innerHTML = '';
    var list = sorted();
    if (!list.length) {
      var e = document.createElement('div'); e.className = 'empty';
      e.textContent = 'لسه مفيش رسايل بينكم. اكتب أول رسالة.';
      elMsgs.appendChild(e);
    }
    list.forEach(function (m) {
      var day = fmtDay(m.ts || Date.now());
      if (day !== lastDay) { lastDay = day; var sep = document.createElement('div'); sep.className = 'daysep'; sep.textContent = day; elMsgs.appendChild(sep); }
      var b = document.createElement('div');
      b.className = 'bubble' + (m.from === myCode ? ' mine' : '');
      if (m.img) { var im = document.createElement('img'); im.src = m.img; im.alt = 'صورة'; im.loading = 'lazy'; b.appendChild(im); }
      if (m.text) { var t = document.createElement('div'); t.className = 'text'; t.textContent = m.text; b.appendChild(t); }
      var meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = fmtTime(m.ts || Date.now());
      b.appendChild(meta);
      elMsgs.appendChild(b);
    });
    if (atBottom) scrollDown();
  }

  function personRow(c, n, isNew) {
    var b = document.createElement('button');
    b.className = 'person'; b.type = 'button';
    var av = document.createElement('div'); av.className = 'avatar'; av.textContent = initial(n);
    var nm = document.createElement('div'); nm.className = 'pname'; nm.textContent = n || prettyPhone(c);
    b.appendChild(av); b.appendChild(nm);
    var bg = document.createElement('div'); bg.className = 'pbadge'; bg.textContent = isNew ? 'جديد' : prettyPhone(c);
    b.appendChild(bg);
    if (!isNew) {
      var ed = document.createElement('button');
      ed.type = 'button'; ed.className = 'iconbtn mini'; ed.textContent = '✏️'; ed.title = 'غيّر الاسم عندك';
      ed.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var nv = prompt('الاسم اللي تحبه:', n || prettyPhone(c));
        if (!nv) return;
        nv = nv.replace(/\s+/g, ' ').trim();
        if (nv.length < 1) return;
        var ct = findContact(c);
        if (ct) { ct.name = nv; saveContacts(); }
        renderHome();
      });
      b.appendChild(ed);
    }
    b.addEventListener('click', function () { openChat(c, n); });
    return b;
  }

  function renderHome() {
    elMeLine.textContent = 'إنت: ' + (myName || '—') + (myCode ? ' • ' + prettyPhone(myCode) : '');
    elMyCode.textContent = prettyPhone(myCode) || '—';
    elList.innerHTML = '';
    if (!contacts.length) {
      var e = document.createElement('div'); e.className = 'empty';
      e.textContent = 'لسه مفيش حد في جهاتك. ابعت رقمك للي عايزه، أو اكتب رقم حد فوق.';
      elList.appendChild(e);
    }
    contacts.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ar'); })
      .forEach(function (c) { elList.appendChild(personRow(c.code, c.name, false)); });

    if (elNewSec) hide(elNewSec);
  }

  /* ---------- الإرسال ---------- */
  function send(text, img) {
    var msg = { id: 'm' + Date.now().toString(36) + Math.floor(Math.random() * 9999), from: myCode, to: peerCode, text: text || '', ts: Date.now() };
    if (img) msg.img = img;
    if (!threadRef || restMode) { messages[msg.id] = msg; saveCache(); render(); scrollDown(); restSend(msg); return; }
    var out = { from: myCode, to: peerCode, text: msg.text, ts: firebase.database.ServerValue.TIMESTAMP };
    if (img) out.img = img;
    threadRef.child('messages').push(out).catch(function (err) {
      elBanner.textContent = 'مش قادر يبعت الرسالة. اتأكد من النت.'; elBanner.className = 'banner err'; show(elBanner);
      console.error(err);
    });
    db.ref(base + '/users/' + peerCode + '/inbox/' + myCode).set({ ts: Date.now(), name: myName }).catch(function () {});
    stopTyping();
  }
  function restSend(msg) {
    if (!restMode) return;
    var ub = FB.databaseURL.replace(/\/+$/, '') + '/rooms/' + family;
    fetch(ub + '/dm/' + pair + '/messages.json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: msg.from, to: msg.to, text: msg.text, ts: Date.now() }) }).catch(function () {});
    fetch(ub + '/users/' + peerCode + '/inbox/' + myCode + '.json', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ts: Date.now(), name: myName }) }).catch(function () {});
  }

  /* ---------- بيكتب ---------- */
  function onType() {
    var now = Date.now();
    if (now - lastTypingSent > 1800) {
      lastTypingSent = now;
      var p = { name: myName, ts: now };
      if (restMode) fetch(FB.databaseURL.replace(/\/+$/, '') + '/rooms/' + family + '/dm/' + pair + '/typing/' + myCode + '.json', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) }).catch(function () {});
      else if (typingRef) typingRef.child(myCode).set(p).catch(function () {});
    }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(stopTyping, 3000);
  }
  function stopTyping() {
    clearTimeout(typingTimer);
    if (restMode) { fetch(FB.databaseURL.replace(/\/+$/, '') + '/rooms/' + family + '/dm/' + pair + '/typing/' + myCode + '.json', { method: 'DELETE' }).catch(function () {}); return; }
    if (typingRef) typingRef.child(myCode).remove().catch(function () {});
  }
  function renderTyping() {
    var now = Date.now(), names = [];
    Object.keys(typingUsers).forEach(function (c) {
      var t = typingUsers[c];
      if (c !== myCode && t && now - (t.ts || 0) < 7000) names.push(t.name || 'حد');
    });
    if (names.length) { elTypingText.textContent = names.length === 1 ? names[0] + ' بيكتب…' : names.join('، ') + ' بيكتبوا…'; show(elTyping); }
    else hide(elTyping);
  }
  setInterval(renderTyping, 2500);

  /* ---------- إشعارات ---------- */
  function notify(m) {
    if (!m || m.from === myCode || !document.hidden) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    var who = findContact(m.from) ? findContact(m.from).name : ((inbox[m.from] && inbox[m.from].name) || peerName || 'رسالة جديدة');
    var opts = { body: m.text ? m.text.slice(0, 120) : 'بعتهالك صورة', icon: 'chat-icon-192.png', tag: 'chat-' + pair, badge: 'chat-icon-192.png' };
    if (navigator.serviceWorker && navigator.serviceWorker.ready) {
      navigator.serviceWorker.ready.then(function (reg) {
        if (reg && reg.showNotification) reg.showNotification(who, opts);
        else try { new Notification(who, opts); } catch (e) {}
      }).catch(function () { try { new Notification(who, opts); } catch (e) {} });
    } else {
      try { new Notification(who, opts); } catch (e) {}
    }
  }
  function askNotify() {
    if (!('Notification' in window)) { toast('المتصفح ده مش بيدعم الإشعارات'); return; }
    Notification.requestPermission().then(function (p) { toast(p === 'granted' ? 'الإشعارات اتشغلت' : 'الإشعارات متقفلة من إعدادات المتصفح'); });
  }

  /* ---------- Firebase ---------- */
  function startFirebase() {
    if (db || restMode) return Promise.resolve();
    var sdk = 'https://www.gstatic.com/firebasejs/10.12.2/';
    function load(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
    return load(sdk + 'firebase-app-compat.js')
      .then(function () { return load(sdk + 'firebase-database-compat.js'); })
      .then(function () { firebase.initializeApp(FB); db = firebase.database(); base = 'rooms/' + family; })
      .catch(function (e) { console.warn('SDK غير متاح — نسخة REST', e); restMode = true; });
  }

  /* ---------- الشاشات ---------- */
  function startHome() {
    show(elHome); hide(elChat); hide(elCode); hide(elName); hide(elSetup);
    startFirebase().then(function () {
      if (restMode) return;
      db.ref(base + '/users/' + myCode).update({ name: myName, ts: Date.now() }).catch(function () {});
      if (inboxRef) inboxRef.off();
      inboxRef = db.ref(base + '/users/' + myCode + '/inbox');
      inboxRef.on('value', function (snap) {
        inbox = snap.val() || {};
        var changed = false;
        Object.keys(inbox).forEach(function (c) {
          if (!c || c === myCode || findContact(c)) return;
          addContact(c, (inbox[c] && inbox[c].name) || prettyPhone(c));
          changed = true;
        });
        if (changed) saveContacts();
        renderHome();
      }, function () {});
      renderHome();
    });
    renderHome();
  }

  function openChat(c, n) {
    peerCode = c; peerName = n || c; pair = '';
    messages = {}; typingUsers = {};
    elPeer.textContent = peerName;
    hide(elHome); show(elChat);
    elMsgs.innerHTML = ''; hide(elBanner); hide(elTyping);
    elStatus.textContent = 'متوصل';
    pairKey(myCode, peerCode).then(function (k) {
      pair = k;
      loadCache(); render(); scrollDown();
      if (restMode) return;
      if (msgRef) msgRef.off();
      if (typingRef) typingRef.off();
      threadRef = db.ref(base + '/dm/' + pair);
      msgRef = threadRef.child('messages').limitToLast(200);
      msgRef.on('child_added', function (snap) {
        var m = snap.val() || {}; m.id = snap.key;
        if (typeof m.ts !== 'number') m.ts = Date.now();
        messages[m.id] = m; saveCache(); notify(m); render();
      }, function () {});
      typingRef = threadRef.child('typing');
      typingRef.on('value', function (snap) { typingUsers = snap.val() || {}; renderTyping(); }, function () {});
    });
  }

  function closeChat() {
    if (msgRef) { msgRef.off(); msgRef = null; }
    if (typingRef) { typingRef.off(); typingRef = null; }
    threadRef = null; pair = ''; peerCode = ''; messages = {}; typingUsers = {};
    hide(elChat); show(elHome); renderHome();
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
  function register(name, phone) {
    var n = String(name || '').replace(/\s+/g, ' ').trim();
    var ph = normCode(phone);
    if (n.length < 2) { toast('اكتب اسم (حرفين على الأقل)'); return; }
    if (ph.replace(/[^0-9]/g, '').length < 9) { toast('اكتب رقم موبايل صحيح'); return; }
    myName = n; localStorage.setItem('chat_name', myName);
    myCode = ph; localStorage.setItem('chat_myphone', myCode);
    startHome();
  }

  function pickFromPhonebook() {
    if (!(navigator.contacts && navigator.contacts.select)) {
      toast('متصفحك مش بيفتح سجل التليفون — اكتب الرقم تحت');
      var inp = $('addCodeInput'); if (inp) { inp.focus(); }
      return;
    }
    navigator.contacts.select(['name', 'tel'], { multiple: false }).then(function (list) {
      if (!list || !list.length) return;
      var c = list[0];
      var name = (c.name && c.name[0]) || '';
      var tel = (c.tel && c.tel[0]) || '';
      if (!tel) { toast('الاسم ده مش فيه رقم'); return; }
      var ph = normCode(tel);
      if (ph.replace(/[^0-9]/g, '').length < 9) { toast('الرقم ده مش صالح'); return; }
      if (ph === myCode) { toast('ده رقمك إنت'); return; }
      addContact(ph, name || prettyPhone(ph));
      openChat(ph, name || prettyPhone(ph));
    }).catch(function (e) {
      if (e && e.name === 'AbortError') return;
      toast('مش قادر يفتح سجل التليفون — اكتب الرقم تحت');
    });
  }

  function openByNumber() {
    var c = normCode($('addCodeInput').value);
    if (c.replace(/[^0-9]/g, '').length < 9) { toast('اكتب رقم موبايل صحيح'); return; }
    if (c === myCode) { toast('ده رقمك إنت'); return; }
    $('addCodeInput').value = '';
    var known = findContact(c);
    if (known) { openChat(c, known.name); return; }
    openChat(c, prettyPhone(c));                       // بيفتح على طول بالرقم
    if (!db) return;
    db.ref(base + '/users/' + c).once('value').then(function (snap) {
      var p = snap.val();
      if (p && p.name) {
        var ct = findContact(c);
        if (ct) { ct.name = p.name; saveContacts(); }
        else addContact(c, p.name);
        if (peerCode === c) { peerName = p.name; elPeer.textContent = p.name; }
        renderHome();
      }
    }).catch(function () {});
  }

  /* ---------- تشغيل ---------- */
  function boot() {
    if (!configured) { show(elSetup); return; }
    if (!code) { show(elCode); $('codeInput').focus(); return; }
    sha256Hex('kharoba-chat|' + String(code).replace(/\s+/g, '').toLowerCase()).then(function (h) {
      family = h;
      if (!myCode || !myName) { show(elName); $('nameInput').focus(); return; }
      startHome();
    });
  }

  /* ---------- أحداث ---------- */
  $('tryBtn').addEventListener('click', function () { location.search = '?demo=1'; });
  $('codeBtn').addEventListener('click', function () {
    var v = $('codeInput').value.trim();
    if (v.length < 3) { toast('اكتب الكود اللي وصلك'); return; }
    localStorage.setItem('chat_code', v); code = v; boot();
  });
  $('codeInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('codeBtn').click(); });
  $('nameBtn').addEventListener('click', function () { register($('nameInput').value, $('phoneInput').value); });
  $('nameInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('nameBtn').click(); });
  $('addCodeBtn').addEventListener('click', openByNumber);
  var sb = $('searchBtn'); if (sb) sb.addEventListener('click', pickFromPhonebook);
  $('addCodeInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); openByNumber(); } });

  $('myCodeBox').addEventListener('click', function () {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(prettyPhone(myCode)).then(function () { toast('الرقم اتنسخ'); }, function () { prompt('رقمك:', prettyPhone(myCode)); });
    else prompt('رقمك:', prettyPhone(myCode));
  });

  $('editNameBtn').addEventListener('click', function () {
    var v = prompt('اسمك الجديد:', myName);
    if (!v) return;
    v = v.replace(/\s+/g, ' ').trim();
    if (v.length < 2) { toast('اكتب اسم (حرفين على الأقل)'); return; }
    myName = v; localStorage.setItem('chat_name', v);
    renderHome();
    if (db) db.ref(base + '/users/' + myCode).update({ name: v }).catch(function () {});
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
