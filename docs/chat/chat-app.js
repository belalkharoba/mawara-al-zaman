window.onerror=function(m,src,l){var d=document.createElement('div');d.id='__err';d.textContent='ERR '+m+' @'+l;document.body.appendChild(d);return false;};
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
      elApp = $('app'), elChat = $('chat');
  var elList = $('chatList'),
      elMsgs = $('messages'), elInput = $('input'), elTyping = $('typing'), elTypingText = $('typingText'),
      elBanner = $('banner'), elStatus = $('statusLine'), elToast = $('toast'),
      elPeer = $('peerName'), elMeName = $('meName'), elMePhone = $('mePhone'),
      elMeAvatar = $('meAvatar'), elChatsSub = $('chatsSub'), elLogin = $('loginScreen'), elPhone = $('phoneScreen');
      elLogin = $('loginScreen'), elPhone = $('phoneScreen');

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


  /* ---------- تشفير من الجهاز للجهاز (ECDH P-256 + AES-GCM) ---------- */
  var myPriv = null, myPubJwk = null, peerPubCache = {}, pending = [];
  function b64(buf) { var b = new Uint8Array(buf), s = ''; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
  function unb64(str) { var s = atob(str), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }

  function ensureKeys() {
    if (myPriv) return Promise.resolve();
    var saved = localStorage.getItem('chat_priv');
    if (saved) {
      try {
        var jwk = JSON.parse(saved);
        if (jwk && jwk.x && jwk.y) myPubJwk = { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
        return crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
          .then(function (k) { myPriv = k; });
      } catch (e) {}
    }
    return crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']).then(function (kp) {
      myPriv = kp.privateKey;
      return Promise.all([crypto.subtle.exportKey('jwk', kp.publicKey), crypto.subtle.exportKey('jwk', kp.privateKey)]);
    }).then(function (pair) {
      myPubJwk = pair[0];
      localStorage.setItem('chat_priv', JSON.stringify(pair[1]));
    });
  }
  function publishPub() {
    if (!db || !myPubJwk) return Promise.resolve();
    return db.ref(base + '/users/' + myCode + '/pub').set(myPubJwk).catch(function () {});
  }
  function aesFor(other) {
    if (!other || !myPriv) return Promise.resolve(null);
    var get = peerPubCache[other] ? Promise.resolve(peerPubCache[other]) : (db ? db.ref(base + '/users/' + other + '/pub').once('value').then(function (sn) { return sn.val(); }) : Promise.resolve(null));
    return get.then(function (jwk) {
      if (!jwk) return null;
      peerPubCache[other] = jwk;
      return crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
        .then(function (pk) { return crypto.subtle.deriveBits({ name: 'ECDH', public: pk }, myPriv, 256); })
        .then(function (bits) { return crypto.subtle.importKey('raw', bits, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); })
        .catch(function () { return null; });
    }).catch(function () { return null; });
  }
  function encryptFor(other, payload) {
    return aesFor(other).then(function (key) {
      if (!key) return null;
      var iv = crypto.getRandomValues(new Uint8Array(12));
      return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(JSON.stringify(payload)))
        .then(function (ct) { return { c: b64(ct), iv: b64(iv) }; });
    }).catch(function () { return null; });
  }
  function decryptMsg(m) {
    if (m._plain !== undefined) return Promise.resolve(m._plain);
    if (m.plain) { m._plain = { t: m.t || '', i: m.i || '', a: m.a || '', dur: m.dur || 0, rp: m.rp || null }; return Promise.resolve(m._plain); }
    if (groupKey) {
      if (!m.c) { m._plain = { t: '', i: '' }; return Promise.resolve(m._plain); }
      return decWith(groupKey, m).then(function (p) { m._plain = p || null; return p; });
    }
    if (!m.c) { m._plain = { t: m.text || '', i: m.img || '' }; return Promise.resolve(m._plain); }
    var other = (m.from === myCode) ? m.to : m.from;
    return aesFor(other).then(function (key) {
      if (!key) return null;
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(m.iv) }, key, unb64(m.c))
        .then(function (pt) { m._plain = JSON.parse(new TextDecoder().decode(pt)); return m._plain; })
        .catch(function () { m._plain = null; return null; });
    });
  }
  function outKey() { return 'chat_out_' + family.slice(0, 12) + '_' + pair; }
  function loadPending() { try { pending = JSON.parse(localStorage.getItem(outKey()) || '[]') || []; } catch (e) { pending = []; } }
  function savePending() { try { localStorage.setItem(outKey(), JSON.stringify(pending)); } catch (e) {} }
  function queueOut(text, img, extra) {
    var it = { t: text || '', i: img || '', ts: Date.now() };
    if (extra) { if (extra.a) it.a = extra.a; if (extra.dur) it.dur = extra.dur; }
    pending.push(it);
    savePending(); render();
    toast('الرسالة محفوظة وهتتبعت أول ما الطرف التاني يفتح التطبيق');
  }
  function flushPending() {
    if (!pending.length || !peerCode) return;
    var copy = pending.slice();
    pending = []; savePending(); render();
    copy.forEach(function (m) { doSend(m.t, m.i, m.ts, (m.a ? { a: m.a, dur: m.dur } : null)); });
  }


  /* ---------- الرسايل الصوتية ---------- */
  var curAudio = null, curVoiceEl = null;
  function voiceEl(src, dur) {
    var wrap = document.createElement('div'); wrap.className = 'voice';
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'vplay'; btn.textContent = '▶';
    var bars = document.createElement('div'); bars.className = 'vbars';
    var n = 26, seed = (String(src).length + (dur || 1)) % 97;
    for (var i = 0; i < n; i++) {
      var bar = document.createElement('i');
      seed = (seed * 9301 + 49297) % 233280;
      bar.style.height = (5 + Math.round((seed / 233280) * 20)) + 'px';
      bars.appendChild(bar);
    }
    var d = document.createElement('span'); d.className = 'vdur'; d.textContent = fmtDur(dur);
    wrap.appendChild(btn); wrap.appendChild(bars); wrap.appendChild(d);
    var audio = new Audio(src);
    function setProg() {
      var p = audio.duration ? (audio.currentTime / audio.duration) : 0;
      Array.prototype.forEach.call(bars.children, function (el, idx) { el.classList.toggle('on', idx / n <= p); });
      d.textContent = fmtDur(audio.duration && isFinite(audio.duration) ? audio.duration : dur);
    }
    audio.addEventListener('timeupdate', setProg);
    audio.addEventListener('ended', function () { btn.textContent = '▶'; setProg(); });
    btn.addEventListener('click', function () {
      if (curAudio && curAudio !== audio) { curAudio.pause(); if (curVoiceEl) curVoiceEl.textContent = '▶'; }
      if (audio.paused) { audio.play().catch(function () { toast('مش قادر يشغل التسجيل ده'); }); btn.textContent = '⏸'; curAudio = audio; curVoiceEl = btn; }
      else { audio.pause(); btn.textContent = '▶'; }
    });
    return wrap;
  }
  function fmtDur(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  var rec = null, recChunks = [], recTimer = null, recSecs = 0, recStream = null;
  function recStart() {
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast('الجهاز ده مش بيسجل صوت من المتصفح'); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      recStream = stream; recChunks = []; recSecs = 0;
      var mime = (window.MediaRecorder && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) ? 'audio/webm;codecs=opus' : '';
      rec = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 24000 }) : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
      rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) recChunks.push(ev.data); };
      rec.onstop = function () { recFinish(); };
      rec.start();
      show($('recBar'));
      var t0 = Date.now();
      recTimer = setInterval(function () {
        recSecs = Math.round((Date.now() - t0) / 1000);
        $('recTime').textContent = fmtDur(recSecs);
        if (recSecs >= 120) recStop(true);
      }, 250);
    }).catch(function () { toast('محتاج إذن المايك من إعدادات الموبايل'); });
  }
  function recStop(sendIt) {
    if (!rec) return;
    rec.__send = sendIt !== false;
    try { rec.stop(); } catch (e) { recFinish(); }
  }
  function recFinish() {
    clearInterval(recTimer);
    hide($('recBar'));
    if (recStream) { recStream.getTracks().forEach(function (t) { t.stop(); }); recStream = null; }
    var sendIt = rec ? rec.__send : false;
    var chunks = recChunks.slice();
    rec = null; recChunks = [];
    if (!sendIt || !chunks.length) { toast('اتلغى التسجيل'); return; }
    var blob = new Blob(chunks, { type: chunks[0].type || 'audio/webm' });
    if (blob.size > 6 * 1024 * 1024) { toast('التسجيل كبير — خليه أقصر'); return; }
    var fr = new FileReader();
    fr.onload = function () { sendVoice(fr.result, recSecs || 0); scrollDown(); };
    fr.readAsDataURL(blob);
  }

  /* ---------- عرض ---------- */
  function sorted() { return Object.keys(messages).map(function (k) { return messages[k]; }).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); }); }
  function nearBottom() { return elMsgs.scrollHeight - elMsgs.scrollTop - elMsgs.clientHeight < 120; }
  function scrollDown() { elMsgs.scrollTop = elMsgs.scrollHeight; }

  /* ---------- الرد باقتباس ---------- */
  var replyTo = null;
  function replyLabel(from) {
    if (from === myCode) return 'أنت';
    return memberNames[from] || prettyPhone(from) || 'رسالة';
  }
  function setReplyBar() {
    var bar = $('replyBar'); if (!bar) return;
    if (!replyTo) { hide(bar); return; }
    var n = $('replyName'), pv = $('replyPrev');
    if (n) n.textContent = (replyTo.n === 'أنت') ? 'بترد على رسالتك' : ('بترد على ' + replyTo.n);
    if (pv) pv.textContent = replyTo.t || '';
    show(bar);
  }
  function startReply(from, plain) {
    var prev = '';
    if (plain && plain.t) prev = plain.t;
    else if (plain && plain.i) prev = '📷 صورة';
    else if (plain && plain.a) prev = '🎙️ رسالة صوتية';
    replyTo = { n: replyLabel(from), t: String(prev).slice(0, 90) };
    setReplyBar();
    var i = $('input'); if (i) i.focus();
  }
  function openMsgMenu(m, plain) {
    var old = document.getElementById('msgMenu'); if (old) old.remove();
    var ov = document.createElement('div'); ov.id = 'msgMenu'; ov.className = 'msgmenu';
    var card = document.createElement('div'); card.className = 'mmcard';
    var bReply = document.createElement('button'); bReply.type = 'button'; bReply.textContent = '↩ رد على الرسالة';
    bReply.addEventListener('click', function () { ov.remove(); startReply(m.from, plain); });
    card.appendChild(bReply);
    var txt = (plain && plain.t) || '';
    if (txt) {
      var bCopy = document.createElement('button'); bCopy.type = 'button'; bCopy.textContent = '📋 نسخ النص';
      bCopy.addEventListener('click', function () {
        ov.remove();
        try { navigator.clipboard.writeText(txt); toast('اتنسخت'); }
        catch (e) {
          var ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select();
          try { document.execCommand('copy'); toast('اتنسخت'); } catch (e2) { toast('مش قادر ينسخ'); }
          ta.remove();
        }
      });
      card.appendChild(bCopy);
    }
    var bClose = document.createElement('button'); bClose.type = 'button'; bClose.textContent = 'إلغاء';
    bClose.addEventListener('click', function () { ov.remove(); });
    card.appendChild(bClose);
    ov.appendChild(card);
    ov.addEventListener('click', function (e) { if (e.target === ov) ov.remove(); });
    document.body.appendChild(ov);
  }
  function wireBubble(b, m, plain) {
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); openMsgMenu(m, plain); });
    var t = null;
    b.addEventListener('touchstart', function () { clearTimeout(t); t = setTimeout(function () { openMsgMenu(m, plain); }, 520); }, { passive: true });
    b.addEventListener('touchend', function () { clearTimeout(t); });
    b.addEventListener('touchmove', function () { clearTimeout(t); }, { passive: true });
  }

  function render() {
    var list = sorted();
    Promise.all(list.map(function (m) { return decryptMsg(m); })).then(function (plains) { paint(list, plains); });
  }
  function paint(list, plains) {
    var atBottom = nearBottom(), lastDay = '';
    elMsgs.innerHTML = '';
    if (!list.length && !pending.length) {
      var e = document.createElement('div'); e.className = 'empty';
      e.textContent = 'لسه مفيش رسايل بينكم. اكتب أول رسالة.';
      elMsgs.appendChild(e);
    }
    list.forEach(function (m, idx) {
      var pl = plains[idx] || { t: '', i: '' };
      if (m.sys) {
        var sl = document.createElement('div'); sl.className = 'sysline'; sl.textContent = m.sys;
        elMsgs.appendChild(sl); return;
      }
      var day = fmtDay(m.ts || Date.now());
      if (day !== lastDay) { lastDay = day; var sep = document.createElement('div'); sep.className = 'daysep'; sep.textContent = day; elMsgs.appendChild(sep); }
      var b = document.createElement('div');
      b.className = 'bubble' + (m.from === myCode ? ' mine' : '');
      if (groupId && m.from !== myCode) {
        var sn = document.createElement('div'); sn.className = 'sname';
        sn.textContent = memberNames[m.from] || prettyPhone(m.from);
        b.appendChild(sn);
      }
      if (pl.rp) {
        var q = document.createElement('div'); q.className = 'quote';
        var qn = document.createElement('div'); qn.className = 'qn'; qn.textContent = pl.rp.n || '';
        var qt = document.createElement('div'); qt.className = 'qt'; qt.textContent = pl.rp.t || '';
        q.appendChild(qn); q.appendChild(qt); b.appendChild(q);
      }
      if (pl.i) { var im = document.createElement('img'); im.src = pl.i; im.alt = 'صورة'; im.loading = 'lazy'; b.appendChild(im); }
      if (pl.a) b.appendChild(voiceEl(pl.a, pl.dur || 0));
      if (pl.t) { var t = document.createElement('div'); t.className = 'text'; t.textContent = pl.t; b.appendChild(t); }
      if (m.c && !pl.t && !pl.i) { var w = document.createElement('div'); w.className = 'text'; w.textContent = '🔒 رسالة مشفّرة — مش قادر يفتحها على الجهاز ده'; b.appendChild(w); }
      var meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = fmtTime(m.ts || Date.now());
      b.appendChild(meta);
      wireBubble(b, m, pl);
      elMsgs.appendChild(b);
    });
    pending.forEach(function (m) {
      var b2 = document.createElement('div'); b2.className = 'bubble mine';
      if (m.i) { var im2 = document.createElement('img'); im2.src = m.i; b2.appendChild(im2); }
      if (m.a) b2.appendChild(voiceEl(m.a, m.dur || 0));
      if (m.t) { var t2 = document.createElement('div'); t2.className = 'text'; t2.textContent = m.t; b2.appendChild(t2); }
      var mt = document.createElement('div'); mt.className = 'meta';
      if (m.failed) {
        var sp = document.createElement('span'); sp.className = 'failed'; sp.textContent = 'فشلت — اضغط للإعادة';
        sp.addEventListener('click', function () { pending = pending.filter(function (x) { return x !== m; }); savePending(); render(); doSend(m.t, m.i, m.ts, (m.a ? { a: m.a, dur: m.dur } : null)); });
        mt.appendChild(sp);
      } else { mt.textContent = '⏳ بيتبعت…'; }
      b2.appendChild(mt); elMsgs.appendChild(b2);
    });
    if (atBottom) scrollDown();
  }

  var lastMsgs = {};
  try { lastMsgs = JSON.parse(localStorage.getItem('chat_lastmsgs') || '{}') || {}; } catch (e) { lastMsgs = {}; }
  function saveLast() { try { localStorage.setItem('chat_lastmsgs', JSON.stringify(lastMsgs)); } catch (e) {} }
  function previewOf(c) {
    var m = lastMsgs[c];
    if (!m) return 'ابدأ المحادثة';
    if (m.t) return m.t.slice(0, 60);
    if (m.i) return '📷 صورة';
    return 'ابدأ المحادثة';
  }
  function timeOf(c) { var m = lastMsgs[c]; return m && m.ts ? fmtTime(m.ts) : ''; }

  function chatRow(c, n) {
    var b = document.createElement('button');
    b.className = 'chatrow'; b.type = 'button';
    b.setAttribute('data-name', (n || '') + ' ' + prettyPhone(c) + ' ' + c);
    var av = document.createElement('div'); av.className = 'avatar'; setAvatar(av, n, photos[c]);
    loadPeerPhoto(c);
    var main = document.createElement('div'); main.className = 'chatmain';
    var nm = document.createElement('div'); nm.className = 'chatname'; nm.textContent = n || prettyPhone(c);
    var pv = document.createElement('div'); pv.className = 'chatprev'; pv.textContent = previewOf(c);
    main.appendChild(nm); main.appendChild(pv);
    var tm = document.createElement('div'); tm.className = 'chattime'; tm.textContent = timeOf(c);
    var cnt = unread[c] || 0;
    if (cnt > 0) {
      var bd = document.createElement('div'); bd.className = 'badge'; bd.textContent = cnt > 9 ? '9+' : String(cnt);
      tm.appendChild(bd);
    }
    b.appendChild(av); b.appendChild(main); b.appendChild(tm);
    b.addEventListener('click', function () { openChat(c, n); });
    return b;
  }

  function renderHome() {
    if (elMeName) elMeName.textContent = myName || '—';
    if (elMePhone) elMePhone.textContent = prettyPhone(myCode) || '—';
    setAvatar(elMeAvatar, myName, myPhoto);
    if (elChatsSub) elChatsSub.textContent = contacts.length ? contacts.length + ' محادثة' : 'لسه مفيش محادثات';
    elList.innerHTML = '';
    if (!contacts.length && !groups.length) {
      var e = document.createElement('div'); e.className = 'emptystate';
      e.innerHTML = '<div class="bigicon">💬</div><h2>ابدأ محادثة</h2><p>دوس الزرار الأخضر تحت، واختار حد من سجل تليفونك<br>أو اكتب رقمه — والمحادثة هتفتح على طول.</p>';
      elList.appendChild(e);
      return;
    }
    contacts.slice().sort(function (a, b) {
      var ta = (lastMsgs[a.code] && lastMsgs[a.code].ts) || 0, tb = (lastMsgs[b.code] && lastMsgs[b.code].ts) || 0;
      if (ta !== tb) return tb - ta;
      return String(a.name).localeCompare(String(b.name), 'ar');
    }).forEach(function (c) { elList.appendChild(chatRow(c.code, c.name)); });
    groups.forEach(function (g) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'chatrow';
      var av = document.createElement('div'); av.className = 'avatar groupav'; av.textContent = '👥';
      var main = document.createElement('div'); main.className = 'chatmain';
      var nm = document.createElement('div'); nm.className = 'chatname'; nm.textContent = g.name;
      var pv = document.createElement('div'); pv.className = 'chatprev';
      var glm = lastMsgs[g.gid];
      pv.textContent = glm ? (glm.t ? glm.t.slice(0, 60) : (glm.i ? '📷 صورة' : (glm.a ? '🎙️ رسالة صوتية' : 'جروب'))) : ('جروب · ' + ((g.members && g.members.length) || 1) + ' أعضاء');
      main.appendChild(nm); main.appendChild(pv);
      var gtm = document.createElement('div'); gtm.className = 'chattime';
      gtm.textContent = glm && glm.ts ? fmtTime(glm.ts) : '';
      b.setAttribute('data-name', g.name);
      b.appendChild(av); b.appendChild(main); b.appendChild(gtm);
      b.addEventListener('click', function () { openGroup(g.gid, g.name); });
      elList.appendChild(b);
    });
  }


  /* ---------- قائمة الحظر ---------- */
  function renderBlockSheet() {
    var box = $('blockList'); if (!box) return;
    box.innerHTML = '';
    var keys = Object.keys(blocked);
    if (!keys.length) {
      box.innerHTML = '<div class="empty">مفيش حد محظور. تقدر تحظر أي حد من خيارات المحادثة.</div>';
      return;
    }
    keys.forEach(function (code) {
      var row = document.createElement('div'); row.className = 'blockrow';
      var av = document.createElement('div'); av.className = 'avatar'; av.textContent = initial((blocked[code] && blocked[code].name) || prettyPhone(code));
      var main = document.createElement('div'); main.className = 'chatmain';
      var nm = document.createElement('div'); nm.className = 'chatname'; nm.textContent = (blocked[code] && blocked[code].name) || prettyPhone(code);
      var pv = document.createElement('div'); pv.className = 'chatprev'; pv.textContent = prettyPhone(code) || code;
      main.appendChild(nm); main.appendChild(pv);
      var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'unblockbtn'; btn.textContent = 'إلغاء الحظر';
      btn.addEventListener('click', function () { setBlocked(code, false); toast('اتلغى الحظر'); });
      row.appendChild(av); row.appendChild(main); row.appendChild(btn);
      box.appendChild(row);
    });
  }



  /* ---------- الخصوصية والشروط والإبلاغ وحذف الحساب ---------- */
  function wirePolicy() {
    var pb = $('privacyBtn'); if (pb) pb.addEventListener('click', function () { show($('privacySheet')); });
    var pc = $('privacyClose'); if (pc) pc.addEventListener('click', function () { hide($('privacySheet')); });
    var tb2 = $('termsBtn'); if (tb2) tb2.addEventListener('click', function () { show($('termsSheet')); });
    var tc = $('termsClose'); if (tc) tc.addEventListener('click', function () { hide($('termsSheet')); });
    var rb = $('reportBtn'); if (rb) rb.addEventListener('click', function () { sendReport('مشكلة عامة', ''); });
    var db2 = $('deleteAccBtn'); if (db2) db2.addEventListener('click', deleteAccount);
  }
  function sendReport(what, extra) {
    var why = prompt('اكتب سبب الإبلاغ في سطر:', what || '');
    if (why === null) return;
    if (!db) { toast('محتاج نت عشان يتبعت'); return; }
    db.ref(base + '/reports').push({ from: myCode, about: what || '', why: String(why).slice(0, 300), extra: extra || '', ts: Date.now() })
      .then(function () { toast('الإبلاغ اتبعت — شكرًا'); })
      .catch(function () { toast('مش قادر يبعت الإبلاغ دلوقتي'); });
  }
  function deleteAccount() {
    var ok = confirm('حذف حسابك نهائيًا؟\n\nهيتشال: اسمك، صورتك، حالتك، وعضويتك في الجروبات.\nالرسايل اللي اتبعتت بالفعل هتفضل عند اللي استلمها.\n\nمش هينفع ترجع تاني.');
    if (!ok) return;
    var again = confirm('تأكيد أخير: احذف الحساب خلاص؟');
    if (!again) return;
    var jobs = [];
    if (db) {
      jobs.push(db.ref(base + '/users/' + myCode).remove());
      jobs.push(db.ref(base + '/status/' + myCode).remove());
      groups.forEach(function (g) {
        jobs.push(db.ref(base + '/groups/' + g.gid + '/members/' + myCode).remove());
      });
    }
    Promise.all(jobs.map(function (p) { return p.catch(function () {}); })).then(function () {
      try {
        localStorage.clear();
      } catch (e) {}
      toast('الحساب اتحذف');
      setTimeout(function () { location.reload(); }, 1200);
    });
  }

  /* ---------- النسخة الاحتياطية ---------- */
  function backupStamp() {
    var t = localStorage.getItem('chat_backup_ts');
    var el = $('backupWhen'); if (!el) return;
    if (!t) { el.textContent = 'لسه مفيش'; return; }
    var d = new Date(Number(t));
    el.textContent = fmtTime(Number(t)) + ' · ' + d.toLocaleDateString('ar-EG');
  }
  function exportBackup() {
    try {
      var data = {
        app: 'kharoba', v: 1, ts: Date.now(), phone: myCode, name: myName,
        settings: settings, contacts: contacts, groups: groups,
        lastMsgs: lastMsgs, photos: photos, unread: unread
      };
      var blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'kharoba-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      localStorage.setItem('chat_backup_ts', String(Date.now()));
      backupStamp();
      toast('النسخة اتنزّلت على تليفونك');
    } catch (e) { toast('مش قادر يعمل النسخة دلوقتي'); }
  }
  function importBackup(file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var d = JSON.parse(fr.result);
        if (!d || d.app !== 'kharoba') { toast('الملف ده مش نسخة من التطبيق'); return; }
        if (Array.isArray(d.contacts)) { contacts = d.contacts; saveContacts(); }
        if (Array.isArray(d.groups)) { groups = d.groups; saveGroups(); }
        if (d.lastMsgs) { lastMsgs = d.lastMsgs; saveLast(); }
        if (d.photos) { photos = d.photos; savePhotos(); }
        if (d.unread) { unread = d.unread; saveUnread(); }
        if (d.settings) { for (var k in d.settings) settings[k] = d.settings[k]; saveSettings(); applySettings(); }
        toast('رجعت النسخة — هيفتح تاني');
        setTimeout(function () { location.reload(); }, 900);
      } catch (e) { toast('الملف مش سليم'); }
    };
    fr.readAsText(file);
  }

  /* ---------- المجتمعات والمكالمات والبحث ---------- */
  function filterHome(q) {
    q = String(q || '').trim().toLowerCase();
    Array.prototype.forEach.call(elList.querySelectorAll('.chatrow'), function (row) {
      var t = (row.getAttribute('data-name') || row.textContent || '').toLowerCase();
      row.style.display = (!q || t.indexOf(q) >= 0) ? '' : 'none';
    });
  }
  function renderComm() {
    var box = $('commList'); if (!box) return;
    box.innerHTML = '';
    var intro = document.createElement('div'); intro.className = 'commintro';
    intro.innerHTML = '<h3>المجتمعات</h3><p>المجتمع بيجمع أكتر من جروب تحت اسم واحد — زي العيلة الكبيرة: جروب الكبار، جروب الولاد، وجروب المناسبات.</p>';
    box.appendChild(intro);
    groups.forEach(function (g) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'commrow';
      var av = document.createElement('div'); av.className = 'avatar groupav'; av.textContent = '👥';
      var m = document.createElement('div'); m.className = 'chatmain';
      var n = document.createElement('div'); n.className = 'chatname'; n.textContent = g.name;
      var p = document.createElement('div'); p.className = 'chatprev'; p.textContent = ((g.members && g.members.length) || 1) + ' أعضاء';
      m.appendChild(n); m.appendChild(p);
      b.appendChild(av); b.appendChild(m);
      b.addEventListener('click', function () { openGroup(g.gid, g.name); });
      box.appendChild(b);
    });
    var add2 = document.createElement('button'); add2.type = 'button'; add2.className = 'commadd';
    add2.textContent = '＋ اعمل جروب جديد';
    add2.addEventListener('click', openGroupSheet);
    box.appendChild(add2);
  }
  function renderCalls() {
    var box = $('callsList'); if (!box) return;
    box.innerHTML = '<div class="commintro"><h3>المكالمات</h3><p>المكالمات الصوتية والفيديو لسه مش متاحة في النسخة دي — محتاجة سيرفر مكالمات (WebRTC) وده الشغل اللي جاي. لما تتشغل، مكالماتك هتظهر هنا بالوقت والنوع.</p></div>';
  }

  /* ---------- الإرسال ---------- */
  function send(text, img) { doSend(text, img, Date.now()); stopTyping(); }
  function sendVoice(dataUrl, dur) {
    stopTyping();
    if (groupId && groupId) { /* في الجروبات بنستخدم نفس مسار الإرسال */ }
    doSend('', '', Date.now(), { a: dataUrl, dur: dur || 0 });
  }

  function doSend(text, img, ts, extra) {
    if (!groupId && isBlocked(peerCode)) { toast('أنت حظرت الشخص ده. الغِ الحظر الأول.'); return; }
    var rp = replyTo ? { n: replyTo.n, t: String(replyTo.t || '').slice(0, 90) } : null;
    replyTo = null; setReplyBar();
    if (groupId && !groupKey && !groupPlain) {
      var gf = { t: text || '', i: img || '', ts: ts || Date.now(), failed: true };
      if (extra) { if (extra.a) gf.a = extra.a; if (extra.dur) gf.dur = extra.dur; }
      pending.push(gf); savePending(); render();
      toast('استنى ثانية — بندوّر على مفتاح الجروب');
      return;
    }
    if (groupId && !groupKey && groupPlain) {
      var pl2 = { from: myCode, ts: firebase.database.ServerValue.TIMESTAMP, plain: 1, t: text || '', i: img || '' };
      if (rp) pl2.rp = rp;
      if (extra) { if (extra.a) pl2.a = extra.a; if (extra.dur) pl2.dur = extra.dur; }
      db.ref(base + '/groups/' + groupId + '/messages').push(pl2).catch(function () {
        var it2 = { t: text || '', i: img || '', ts: ts || Date.now(), failed: true };
        if (extra) { if (extra.a) it2.a = extra.a; if (extra.dur) it2.dur = extra.dur; }
        pending.push(it2); savePending(); render(); toast('الرسالة مابعتتش — اضغط عليها للإعادة');
      });
      return;
    }
    if (groupKey && groupId) {
      var gp = { t: text || '', i: img || '' }; if (extra) { if (extra.a) gp.a = extra.a; if (extra.dur) gp.dur = extra.dur; }
      if (rp) gp.rp = rp;
      return encWith(groupKey, gp).then(function (enc) {
        if (!enc || !db) return;
        db.ref(base + '/groups/' + groupId + '/messages')
          .push({ from: myCode, ts: firebase.database.ServerValue.TIMESTAMP, c: enc.c, iv: enc.iv, v: 1 })
          .catch(function () { toast('مش قادر يبعت الرسالة'); });
      });
    }
    var pay = { t: text || '', i: img || '' };
    if (rp) pay.rp = rp;
    if (extra) { if (extra.a) pay.a = extra.a; if (extra.dur) pay.dur = extra.dur; }
    ensureKeys().then(function () { return encryptFor(peerCode, pay); }).then(function (enc) {
      if (!enc) { queueOut(text, img, extra); return; }
      var out = { from: myCode, to: peerCode, ts: firebase.database.ServerValue.TIMESTAMP, c: enc.c, iv: enc.iv, v: 1 };
      if (!threadRef) { queueOut(text, img, extra); return; }
      threadRef.child('messages').push(out).catch(function (err) {
        var it = { t: text || '', i: img || '', ts: ts || Date.now(), failed: true };
        if (extra) { if (extra.a) it.a = extra.a; if (extra.dur) it.dur = extra.dur; }
        pending.push(it); savePending(); render();
        toast('الرسالة مابعتتش — اضغط عليها للإعادة');
        console.error(err);
      });
      if (db) db.ref(base + '/users/' + peerCode + '/inbox/' + myCode).set({ ts: Date.now(), name: myName }).catch(function () {});
    });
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
  setInterval(function () { if (pending.length && peerCode && !document.hidden) { peerPubCache[peerCode] = null; delete peerPubCache[peerCode]; flushPending(); } }, 8000);

  /* ---------- إشعارات ---------- */
  function notify(m) {
    if (!settings.notif) return;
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
      .then(function () { return load(sdk + 'firebase-auth-compat.js').catch(function () {}); })
      .then(function () { firebase.initializeApp(FB); db = firebase.database(); base = 'rooms/' + family; })
      .then(function () { watchRedirectResult(); return ensureAuth(); })
      .catch(function (e) { console.warn('SDK غير متاح — نسخة REST', e); restMode = true; });
  }

  function renderNc() {
    var box = $('ncList'); if (!box) return;
    var q = ($('ncSearch').value || '').trim();
    box.innerHTML = '';
    var list = contacts.slice().sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), 'ar'); });
    var qd = q.replace(/[^0-9]/g, '');
    if (q) {
      list = list.filter(function (c) {
        var byName = String(c.name || '').indexOf(q) >= 0;
        var byNum = qd && String(c.code).indexOf(qd) >= 0;
        return byName || byNum;
      });
      $('ncActions').classList.add('hidden');
      $('ncLabel').textContent = 'نتايج البحث';
      if (qd.length >= 6 && !contacts.some(function (c) { return String(c.code).indexOf(qd) >= 0; })) {
        var nb = document.createElement('button'); nb.type = 'button'; nb.className = 'ncrow';
        var av0 = document.createElement('div'); av0.className = 'avatar'; av0.textContent = '📱';
        var nm0 = document.createElement('div'); nm0.className = 'ncname';
        var b0 = document.createElement('b'); b0.textContent = prettyPhone(qd);
        var s0 = document.createElement('small'); s0.textContent = 'رقم جديد — ابدأ محادثة';
        nm0.appendChild(b0); nm0.appendChild(s0); nb.appendChild(av0); nb.appendChild(nm0);
        nb.addEventListener('click', function () { openChat(qd, ''); });
        box.appendChild(nb);
      }
    } else {
      $('ncActions').classList.remove('hidden');
      $('ncLabel').textContent = 'جهات اتصالك';
    }
    if (!list.length && !box.children.length) {
      var e = document.createElement('div'); e.className = 'ncempty';
      e.textContent = 'لسه مفيش جهات اتصال. اكتب رقم من «جهة اتصال جديدة» أو استورد من سجل تليفونك.';
      box.appendChild(e);
    }
    list.forEach(function (c) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'ncrow';
      var av = document.createElement('div'); av.className = 'avatar'; setAvatar(av, c.name, photos[c.code]);
      var nm = document.createElement('div'); nm.className = 'ncname';
      var bb = document.createElement('b'); bb.textContent = c.name || prettyPhone(c.code);
      var ss = document.createElement('small'); ss.textContent = prettyPhone(c.code);
      nm.appendChild(bb); nm.appendChild(ss);
      b.appendChild(av); b.appendChild(nm);
      b.addEventListener('click', function () { openChat(c.code, c.name); });
      box.appendChild(b);
    });
  }

  function showTab(name) {
    ['Chats', 'Status', 'Search', 'Me', 'Comm', 'Calls'].forEach(function (t) {
      var p = $('panel' + t), b = $('tab' + t);
      if (p) p.classList.toggle('hidden', t.toLowerCase() !== name);
      if (b) b.classList.toggle('active', t.toLowerCase() === name);
    });
    if (name === 'search') renderNc();
    if (name === 'comm') renderComm();
    if (name === 'calls') renderCalls();
    if (name === 'me') { var pme = $('panelMe'); if (pme) pme.scrollTop = 0; }
    var nb = $('navBadge'); if (nb) { var u = 0; Object.keys(unread).forEach(function (k) { u += unread[k] || 0; }); nb.textContent = u > 99 ? '99+' : String(u); nb.classList.toggle('hidden', !u); }
  }
  function startHome() {
    pollInbox(); loadGroupInvites(); setInterval(pollInbox, 20000);
    show(elApp); hide(elChat); hide(elCode); hide(elName); hide(elSetup);
    showTab('chats');
    startFirebase().then(function () {
      if (restMode) return;
      db.ref(base + '/users/' + myCode).update({ name: myName, ts: Date.now() }).catch(function () {});
      ensureKeys().then(publishPub);
      if (inboxRef) inboxRef.off();
      markMember(authUser);
      loadBlockedFromServer();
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
    groupKey = null; groupId = ''; groupPlain = false; if (groupKeyWait) { clearTimeout(groupKeyWait); groupKeyWait = null; }
    unread[c] = 0; lastSeen[c] = Date.now(); saveUnread(); saveSeen();
    peerCode = c; peerName = n || c; pair = '';
    messages = {}; typingUsers = {};
    elPeer.textContent = peerName;
    setAvatar($('peerAvatar'), peerName, photos[c]);
    loadPeerPhoto(c);
    hide(elApp); show(elChat);
    elMsgs.innerHTML = ''; hide(elBanner); hide(elTyping);
    elStatus.textContent = 'متوصل';
    pairKey(myCode, peerCode).then(function (k) {
      pair = k;
      loadCache(); loadPending(); render(); scrollDown();
      ensureKeys().then(publishPub).then(function () { flushPending(); });
      if (restMode) return;
      if (msgRef) msgRef.off();
      if (typingRef) typingRef.off();
      threadRef = db.ref(base + '/dm/' + pair);
      msgRef = threadRef.child('messages').limitToLast(200);
      msgRef.on('child_added', function (snap) {
        var m = snap.val() || {}; m.id = snap.key;
        if (typeof m.ts !== 'number') m.ts = Date.now();
        if (m.from && isBlocked(m.from)) return;
        messages[m.id] = m; saveCache(); notify(m); render();
        if (!lastMsgs[peerCode] || (m.ts || 0) >= (lastMsgs[peerCode].ts || 0)) {
          decryptMsg(m).then(function (pl) {
            lastMsgs[peerCode] = { t: (pl && pl.t) || '', i: (pl && pl.i) ? 1 : 0, ts: m.ts || Date.now() };
            saveLast();
          });
        }
      }, function () {});
      typingRef = threadRef.child('typing');
      typingRef.on('value', function (snap) { typingUsers = snap.val() || {}; renderTyping(); }, function () {});
    });
  }

  function closeChat() {
    if (msgRef) { msgRef.off(); msgRef = null; }
    if (typingRef) { typingRef.off(); typingRef = null; }
    threadRef = null; pair = ''; peerCode = ''; messages = {}; typingUsers = {};
    hide(elChat); show(elApp); renderHome();
  }

  /* ---------- صور ---------- */
  function compress(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.width, h = img.height, max = 1000, q = 0.6, data = '';
        for (var i = 0; i < 7; i++) {
          var sc = Math.min(1, max / Math.max(w, h));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          data = c.toDataURL('image/jpeg', q);
          if (data.length < 140000) break;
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

  function hasNativeContacts() {
    return !!(window.KharobaNative && typeof window.KharobaNative.readContacts === 'function');
  }
  function canPickContacts() {
    return hasNativeContacts() || !!(navigator.contacts && navigator.contacts.select);
  }
  /* بيكلم الجسر الأصلي (تطبيق الأندرويد) ويرجّع جهات الاتصال */
  window.KharobaContacts = function (json) {
    var list = [];
    try { list = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { list = []; }
    if (!list || !list.length) { toast('مفيش أرقام في سجل تليفونك'); return; }
    list.forEach(function (c) {
      var ph = normCode(c && (c.tel || c.phone) || '');
      if (ph.replace(/[^0-9]/g, '').length >= 9) addContact(ph, (c && c.name) || prettyPhone(ph));
    });
    showTab('search'); renderNc('');
    toast('اتضاف ' + list.length + ' من سجل تليفونك');
  };
  window.KharobaContactsError = function (msg) { toast(msg || 'مش قادر يفتح سجل التليفون'); };
  function pickFromPhonebook() {
    if (hasNativeContacts()) {
      try { window.KharobaNative.readContacts(); } catch (e) { toast('مش قادر يفتح سجل التليفون'); }
      return;
    }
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




  /* ---------- الإعدادات ---------- */
  var sysDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var settings = { dark: null, fs: 'm', wall: '1', showPhone: true, notif: false, preview: true, about: '' };
  try { var st = JSON.parse(localStorage.getItem('chat_settings') || '{}'); for (var k in st) settings[k] = st[k]; } catch (e) {}
  function saveSettings() { try { localStorage.setItem('chat_settings', JSON.stringify(settings)); } catch (e) {} }
  if (window.matchMedia) { try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function (e) { sysDark = e.matches; applySettings(); }); } catch (e) {} }
  function isDark() { return settings.dark === null ? sysDark : !!settings.dark; }
  function applySettings() {
    document.documentElement.classList.toggle('dark', isDark());
    document.documentElement.style.fontSize = settings.fs === 's' ? '14px' : (settings.fs === 'l' ? '18px' : '16px');
    document.body.setAttribute('data-wall', settings.wall || '1');
    var ab = $('meAbout'); if (ab) ab.textContent = settings.about || 'اكتب حالتك النصية';
    var av = $('nameVal'); if (av) av.textContent = myName || '›';
    var pv = $('mePhone'); if (pv) pv.textContent = settings.showPhone ? (prettyPhone(myCode) || '—') : 'الرقم مخفي';
    var sp = $('setShowPhone'); if (sp) sp.checked = !!settings.showPhone;
    var sd = $('setDark'); if (sd) sd.checked = isDark();
    var sn = $('setNotif'); if (sn) sn.checked = !!settings.notif;
    var spr = $('setNotifPreview'); if (spr) spr.checked = !!settings.preview;
    Array.prototype.forEach.call(document.querySelectorAll('#fsSeg button'), function (b) { b.classList.toggle('on', b.getAttribute('data-fs') === settings.fs); });
    Array.prototype.forEach.call(document.querySelectorAll('#wallSwatches .sw'), function (b) { b.classList.toggle('on', b.getAttribute('data-wall') === String(settings.wall)); });
    var sz = $('storageSize'); if (sz) sz.textContent = storageSize();
    var vpi = $('vpInfo'); if (vpi) { var vp = document.documentElement.getAttribute('data-vpfix'); vpi.textContent = (window.innerWidth||0) + '×' + (window.innerHeight||0) + (vp ? ' · مصحّح ' + vp.split('|')[0] : ''); }
  }
  function storageSize() {
    var total = 0;
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); total += (k.length + String(localStorage.getItem(k)).length); } } catch (e) {}
    return (total / 1024).toFixed(0) + ' كيلو';
  }
  function askNotif(on) {
    if (!on) { settings.notif = false; saveSettings(); toast('الإشعارات متقفلة'); return; }
    if (!('Notification' in window)) { toast('الجهاز ده مش بيدعم الإشعارات'); settings.notif = false; saveSettings(); applySettings(); return; }
    Notification.requestPermission().then(function (p) {
      settings.notif = (p === 'granted'); saveSettings(); applySettings();
      toast(settings.notif ? 'الإشعارات شغالة' : 'محتاج إذن الإشعارات من إعدادات الموبايل');
    }).catch(function () { settings.notif = false; saveSettings(); applySettings(); });
  }

  /* ---------- تسجيل الدخول ---------- */
  var authUser = null;
  var apiKeyOk = !!(FB.apiKey && String(FB.apiKey).length > 10);
  function authReady() { return !!(window.firebase && firebase.auth); }
  var AUTHLOG = 'chat_authlog';
  function authLog(step, extra) {
    var arr = [];
    try { arr = JSON.parse(localStorage.getItem(AUTHLOG) || '[]') || []; } catch (e) { arr = []; }
    arr.push({ t: Date.now(), step: step, extra: String(extra || '').slice(0, 120) });
    if (arr.length > 25) arr = arr.slice(-25);
    try { localStorage.setItem(AUTHLOG, JSON.stringify(arr)); } catch (e) {}
    try { console.log('[auth]', step, extra || ''); } catch (e) {}
    renderAuthLog();
  }
  function fmtAuthLog() {
    var arr = []; try { arr = JSON.parse(localStorage.getItem(AUTHLOG) || '[]') || []; } catch (e) { arr = []; }
    return arr.slice(-3).reverse().map(function (x) {
      var d = new Date(x.t);
      var hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
      return hh + ' · ' + x.step + (x.extra ? ' (' + x.extra + ')' : '');
    }).join('  ⟵  ');
  }
  function renderAuthLog() {
    var el = $('authLogText'); if (el) el.textContent = fmtAuthLog() || '—';
  }
  function authErrBox(code, msg) {
    var box = $('loginErr'); if (!box) return;
    box.innerHTML = '';
    var t = document.createElement('div'); t.textContent = msg; box.appendChild(t);
    if (code) { var c = document.createElement('span'); c.className = 'code'; c.textContent = code; box.appendChild(c); }
    show(box);
    authLog('error', code || '');
  }
  function clearAuthErr() { var b = $('loginErr'); if (b) { b.textContent = ''; hide(b); } }
  function authErrText(e) {
    var c = (e && e.code) || '';
    if (c === 'auth/unauthorized-domain') return 'الدومين لسه مش متسجل في Firebase — لازم يتضاف في Authorized domains.';
    if (c === 'auth/popup-blocked') return 'المتصفح منع نافذة جوجل. جرّب تاني، أو استخدم «الدخول بالطريقة القديمة».';
    if (c === 'auth/popup-closed-by-user') return 'قفلت نافذة جوجل قبل ما تخلص. جرّب تاني.';
    if (c === 'auth/cancelled-popup-request') return 'فيه محاولة دخول شغالة. استنى ثانية وجرّب.';
    if (c === 'auth/operation-not-allowed') return 'الدخول بجوجل مش مفعّل في المشروع.';
    if (c === 'auth/network-request-failed') return 'النت قطع أثناء الدخول. جرّب تاني.';
    if (c === 'auth/internal-error') return 'خطأ من جوجل نفسه. جرّب تاني بعد شوية.';
    if (c === 'auth/web-storage-unsupported') return 'المتصفح قافل التخزين — افتح التطبيق في متصفح عادي.';
    return 'الدخول بجوجل مامشيش. جرّب تاني، أو استخدم «الدخول بالطريقة القديمة».';
  }
  function isMobileUA() {
    var ua = navigator.userAgent || '';
    var m = /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(ua);
    try { if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) m = true; } catch (e) {}
    return m;
  }
  function afterSignIn(u) {
    if (!u) return;
    authUser = u;
    if (!myName && u.displayName) { myName = u.displayName; try { localStorage.setItem('chat_name', myName); } catch (e) {} }
    markMember(u);
    applyAuthUI();
    clearAuthErr();
    if (myCode) startHome();
    else { if (elLogin) hide(elLogin); show(elPhone); var pi = $('phoneOnly'); if (pi) pi.focus(); }
  }
  function startGoogleAuth() {
    clearAuthErr(); showWait(true);
    if (!authReady()) { authErrBox('firebase/not-loaded', 'تسجيل الدخول مش جاهز — اتأكد من النت وجرّب تاني.'); return; }
    var prov = new firebase.auth.GoogleAuthProvider();
    authLog('press', isMobileUA() ? 'mobile' : 'desktop');
    if (isMobileUA()) {
      authLog('redirect-start');
      firebase.auth().signInWithRedirect(prov).catch(function (e) { authErrBox(e && e.code, authErrText(e)); });
      return;
    }
    firebase.auth().signInWithPopup(prov).then(function (r) {
      showWait(false);
      authLog('popup-ok');
      afterSignIn(r.user);
    }).catch(function (e) {
      showWait(false);
      var c = e && e.code;
      if (c === 'auth/popup-blocked' || c === 'auth/operation-not-supported-in-this-environment') {
        authLog('popup-blocked-to-redirect');
        firebase.auth().signInWithRedirect(prov).catch(function (e2) { authErrBox(e2 && e2.code, authErrText(e2)); });
        return;
      }
      if (c === 'auth/popup-closed-by-user') { authLog('popup-closed'); return; }
      authErrBox(c, authErrText(e));
    });
  }
  function showWait(on) {
    var w = $('loginWait'); if (!w) return;
    if (on) show(w); else hide(w);
  }
  function watchRedirectResult() {
    if (!authReady()) return;
    authLog('redirect-return');
    showWait(true);
    firebase.auth().getRedirectResult().then(function (res) {
      showWait(false);
      if (res && res.user) { authLog('redirect-result', 'user'); afterSignIn(res.user); }
      else { authLog('redirect-result', 'none'); }
    }).catch(function (e) {
      showWait(false);
      authLog('redirect-error', (e && e.code) || '');
      authErrBox(e && e.code, authErrText(e));
    });
  }

  function ensureAuth() {
    if (!authReady()) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var done = false;
      function finish(u) { if (done) return; done = true; authUser = u; if (u) markMember(u); resolve(u); }
      try {
        firebase.auth().onAuthStateChanged(function (u) {
          if (u) { finish(u); return; }
          // مفيش جلسة — بنسجّل دخول مجهول تلقائيًا لو المزوّد مفعّل
          firebase.auth().signInAnonymously().then(function (r) { finish(r && r.user); })
            .catch(function () { finish(null); });
        });
      } catch (e) { finish(null); }
      setTimeout(function () { finish(authUser); }, 8000);
    });
  }
  function markMember(u) {
    if (!u || !db || !myCode) return;
    db.ref(base + '/members/' + u.uid).update({ phone: myCode, ts: Date.now(), name: myName || '' }).catch(function () {});
  }
  function signInGoogle() { startGoogleAuth(); }
  function applyAuthUI() {
    var lbl = $('authState'), btn = $('googleSignBtn');
    if (!lbl) return;
    if (authUser && !authUser.isAnonymous) {
      var nm = authUser.displayName || 'حساب جوجل';
      var em = authUser.email || '';
      var masked = em ? em.replace(/^(.{1,2})[^@]*(@.*)$/, '$1***$2') : '';
      lbl.textContent = 'مسجل الدخول كـ ' + nm + (masked ? ' — ' + masked : '');
      if (btn) { btn.textContent = 'خروج من الحساب'; btn.onclick = function () { firebase.auth().signOut().then(function () { location.reload(); }); }; }
    } else if (authUser && authUser.isAnonymous) {
      lbl.textContent = 'داخل بحساب مجهول';
      if (btn) { btn.textContent = 'اربط حساب جوجل'; }
    } else {
      lbl.textContent = 'تسجيل الدخول لسه مش متفعّل';
    }
  }

  /* ---------- شاشة الحالات + العدّاد ---------- */
  var unread = {};
  try { unread = JSON.parse(localStorage.getItem('chat_unread') || '{}') || {}; } catch (e) { unread = {}; }
  var unreadTs = {};
  try { unreadTs = JSON.parse(localStorage.getItem('chat_unreadts') || '{}') || {}; } catch (e) { unreadTs = {}; }
  function saveUnread() { try { localStorage.setItem('chat_unread', JSON.stringify(unread)); localStorage.setItem('chat_unreadts', JSON.stringify(unreadTs)); } catch (e) {} }
  var lastSeen = {};
  try { lastSeen = JSON.parse(localStorage.getItem('chat_seen') || '{}') || {}; } catch (e) { lastSeen = {}; }
  function saveSeen() { try { localStorage.setItem('chat_seen', JSON.stringify(lastSeen)); } catch (e) {} }

  function loadGroupInvites() {
    if (!db || !myCode) return;
    db.ref(base + '/users/' + myCode + '/groups').once('value').then(function (sn) {
      var val = sn.val() || {}, changed = false;
      Object.keys(val).forEach(function (gid) {
        if (groups.some(function (g) { return g.gid === gid; })) return;
        groups.push({ gid: gid, name: (val[gid] && val[gid].name) || 'جروب', members: [] });
        changed = true;
      });
      if (changed) { saveGroups(); renderHome(); toast('اتضفت لجروب جديد'); }
    }).catch(function () {});
  }

  function pollInbox() {
    if (!db || !myCode) return;
    db.ref(base + '/users/' + myCode + '/inbox').once('value').then(function (sn) {
      var val = sn.val() || {}, changed = false;
      Object.keys(val).forEach(function (from) {
        var it = val[from] || {};
        var seen = Math.max(lastSeen[from] || 0, unreadTs[from] || 0);
        if (it.ts && it.ts > seen) { unread[from] = (unread[from] || 0) + 1; unreadTs[from] = it.ts; changed = true; }
        if (it.name && !findContact(from)) { addContact(from, it.name); changed = true; }
      });
      if (changed) { saveUnread(); renderHome(); }
    }).catch(function () {});
  }

  function statusRow(phone, name, items) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'statusrow';
    var ring = document.createElement('span'); ring.className = 'statusring';
    var av = document.createElement('span'); av.className = 'avatar'; setAvatar(av, name, photos[phone]);
    ring.appendChild(av);
    var main = document.createElement('div'); main.className = 'chatmain';
    var nm = document.createElement('div'); nm.className = 'chatname'; nm.textContent = name;
    var pv = document.createElement('div'); pv.className = 'chatprev';
    pv.textContent = items && items.length ? (items[0].t ? items[0].t.slice(0, 40) : '📷 صورة') : 'مفيش حالة';
    main.appendChild(nm); main.appendChild(pv);
    var tm = document.createElement('div'); tm.className = 'chattime';
    tm.textContent = items && items.length ? fmtTime(items[0].ts) : '';
    b.appendChild(ring); b.appendChild(main); b.appendChild(tm);
    if (items && items.length) b.addEventListener('click', function () { viewStatus(items, 0, phone, name); });
    return b;
  }

  function renderStatusPanel() {
    var box = $('statusList'); if (!box) return;
    box.innerHTML = '';
    var mine = statusCache[myCode] || [];
    var myRow = statusRow(myCode, 'حالتي', mine);
    myRow.classList.add('mine');
    if (!mine.length) {
      myRow.addEventListener('click', function () { stReset(); show($('statusSheet')); });
    }
    box.appendChild(myRow);
    var any = false;
    contacts.forEach(function (c) {
      var items = statusCache[c.code];
      if (!items || !items.length || isBlocked(c.code)) return;
      any = true;
      box.appendChild(statusRow(c.code, c.name, items));
    });
    if (!any) {
      var p = document.createElement('div'); p.className = 'empty';
      p.textContent = 'مفيش حالات من أصحابك دلوقتي. حالتك تظهر للي عندهم رقمك.';
      box.appendChild(p);
    }
    if (elChatsSub) elChatsSub.textContent = contacts.length ? contacts.length + ' محادثة' : 'لسه مفيش محادثات';
  }

  var viewTimer = null, viewItems = null, viewIdx = 0;
  var viewPhone = '', viewName = '';
  function viewStatus(items, idx, phone, name) {
    if (!items || !items.length) return;
    viewItems = items; viewIdx = Math.max(0, Math.min(idx || 0, items.length - 1));
    if (phone) viewPhone = phone;
    if (name) viewName = name;
    var it = items[viewIdx]; if (!it) return;
    $('viewHead').textContent = (viewName || it.name || '') + ' · ' + fmtTime(it.ts || Date.now());
    var body = $('viewBody'); body.innerHTML = '';
    var isText = !it.i && !it.v && !it.a;
    if (it.i) { var im = document.createElement('img'); im.src = it.i; im.className = 'viewimg'; body.appendChild(im); }
    if (it.v) { var vd = document.createElement('video'); vd.src = it.v; vd.className = 'viewimg'; vd.controls = true; vd.autoplay = true; vd.playsInline = true; body.appendChild(vd); }
    if (it.a) { var au = document.createElement('audio'); au.src = it.a; au.controls = true; au.autoplay = true; body.appendChild(au); }
    if (it.t) {
      var p = document.createElement('div'); p.className = 'viewtext' + (isText ? ' bg fn-' + (it.fn || '') : '');
      if (isText) p.style.background = it.bg || '#0a5d52';
      p.textContent = it.t; body.appendChild(p);
    }
    var tm = document.createElement('div'); tm.className = 'viewtime'; tm.textContent = fmtTime(it.ts || Date.now());
    body.appendChild(tm);
    // شريط التقدم
    var bars = $('vbars');
    if (bars) {
      bars.innerHTML = '';
      items.forEach(function (_, i) {
        var d = document.createElement('i');
        d.className = 'vbar' + (i < viewIdx ? ' done' : (i === viewIdx ? ' cur' : ''));
        bars.appendChild(d);
      });
    }
    show($('viewSheet'));
    clearTimeout(viewTimer);
    viewTimer = setTimeout(function () {
      if (viewIdx + 1 < items.length) viewStatus(items, viewIdx + 1);
      else hide($('viewSheet'));
    }, isText ? 6000 : 15000);
  }
  function viewNext(dir) {
    if (!viewItems || !viewItems.length) return;
    var n = viewIdx + dir;
    if (n < 0) n = 0;
    if (n >= viewItems.length) { hide($('viewSheet')); return; }
    viewStatus(viewItems, n);
  }

  /* ---------- الصور الشخصية ---------- */
  var photos = {};
  try { photos = JSON.parse(localStorage.getItem('chat_photos') || '{}') || {}; } catch (e) { photos = {}; }
  var myPhoto = localStorage.getItem('chat_photo') || '';
  var blocked = {};
  try { blocked = JSON.parse(localStorage.getItem('chat_blocked') || '{}') || {}; } catch (e) { blocked = {}; }
  function saveBlocked() { try { localStorage.setItem('chat_blocked', JSON.stringify(blocked)); } catch (e) {} }
  function isBlocked(code) { return !!blocked[code]; }
  function setBlocked(code, on, name) {
    if (!code) return;
    if (on) { blocked[code] = { ts: Date.now(), name: name || '' }; } else { delete blocked[code]; }
    saveBlocked();
    if (db) {
      var r = db.ref(base + '/users/' + myCode + '/blocked/' + code);
      if (on) r.set({ ts: Date.now() }).catch(function () {});
      else r.remove().catch(function () {});
    }
    renderHome(); renderStatusPanel(); renderStatusStrip(); renderBlockSheet();
  }
  function loadBlockedFromServer() {
    if (!db) return;
    db.ref(base + '/users/' + myCode + '/blocked').on('value', function (sn) {
      var v = sn.val() || {}, ch = false;
      Object.keys(v).forEach(function (k) { if (!blocked[k]) { blocked[k] = { ts: (v[k] && v[k].ts) || 0 }; ch = true; } });
      if (ch) { saveBlocked(); renderHome(); }
    }, function () {});
  }
  var groupPhotos = {};
  try { groupPhotos = JSON.parse(localStorage.getItem('chat_gphotos') || '{}') || {}; } catch (e) { groupPhotos = {}; }
  function saveGroupPhotos() { try { localStorage.setItem('chat_gphotos', JSON.stringify(groupPhotos)); } catch (e) {} }
  function savePhotos() { try { localStorage.setItem('chat_photos', JSON.stringify(photos)); } catch (e) {} }
  function setAvatar(el, name, photo) {
    if (!el) return;
    if (photo) {
      el.style.backgroundImage = 'url("' + photo + '")';
      el.style.backgroundSize = 'cover';
      el.style.backgroundPosition = 'center';
      el.textContent = '';
    } else {
      el.style.backgroundImage = '';
      el.textContent = initial(name);
    }
  }
  function shrinkPhoto(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var max = 240, sc = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * sc)); c.height = Math.max(1, Math.round(img.height * sc));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        var out = c.toDataURL('image/jpeg', 0.7);
        URL.revokeObjectURL(url); res(out);
      };
      img.onerror = rej; img.src = url;
    });
  }
  function loadPeerPhoto(phone) {
    if (!db || !phone || photos[phone]) return;
    db.ref(base + '/users/' + phone + '/photo').once('value').then(function (sn) {
      var v = sn.val();
      if (v) {
        photos[phone] = v; savePhotos(); renderHome();
        if (peerCode === phone && !groupId) setAvatar($('peerAvatar'), peerName, v);
      }
    }).catch(function () {});
  }
  function setMyPhoto(dataUrl) {
    myPhoto = dataUrl;
    try { localStorage.setItem('chat_photo', dataUrl); } catch (e) {}
    photos[myCode] = dataUrl; savePhotos();
    setAvatar($('meAvatar'), myName, myPhoto); applySettings();
    if (db) db.ref(base + '/users/' + myCode + '/photo').set(dataUrl).catch(function () { toast('الصورة محفوظة على جهازك، وهنرفعها لما النت يرجع'); });
  }

  /* ---------- الحالة والجروبات ---------- */
  var statusCache = {}, groupKey = null, groupId = '', groups = [];
  try { groups = JSON.parse(localStorage.getItem('chat_groups') || '[]') || []; } catch (e) { groups = []; }
  function saveGroups() { try { localStorage.setItem('chat_groups', JSON.stringify(groups)); } catch (e) {} }

  function genAes() { return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']); }
  function rawOf(k) { return crypto.subtle.exportKey('raw', k).then(b64); }
  function aesOf(raw) { return crypto.subtle.importKey('raw', unb64(raw), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); }
  function wrapFor(phone, key) { return rawOf(key).then(function (raw) { return encryptFor(phone, { k: raw }); }); }
  function unwrapRawFrom(phone, w) {
    return aesFor(phone).then(function (key) {
      if (!key || !w) return null;
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(w.iv) }, key, unb64(w.c))
        .then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)).k; })
        .catch(function () { return null; });
    });
  }
  function unwrapFrom(phone, w) {
    return aesFor(phone).then(function (key) {
      if (!key || !w) return null;
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(w.iv) }, key, unb64(w.c))
        .then(function (pt) { return aesOf(JSON.parse(new TextDecoder().decode(pt)).k); })
        .catch(function () { return null; });
    });
  }
  function encWith(key, payload) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(JSON.stringify(payload)))
      .then(function (ct) { return { c: b64(ct), iv: b64(iv) }; });
  }
  function decWith(key, obj) {
    if (!key || !obj || !obj.c) return Promise.resolve(null);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(obj.iv) }, key, unb64(obj.c))
      .then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); }).catch(function () { return null; });
  }

  function postStatus(text, img) { return postStatusPayload({ t: text || '', i: img || '', kind: img ? 'photo' : 'text' }); }
  function postStatusPayload(payload) {
    if (!db || !myCode) { toast('مفيش نت — جرّب تاني'); return; }
    var targets = contacts.filter(function (c) { return !isBlocked(c.code); }).map(function (c) { return c.code; });
    if (targets.indexOf(myCode) < 0) targets.push(myCode);
    ensureKeys().then(genAes).then(function (key) {
      return encWith(key, payload).then(function (body) {
        var keys = {};
        return Promise.all(targets.map(function (p) { return wrapFor(p, key).then(function (w) { if (w) keys[p] = w; }); }))
          .then(function () {
            return db.ref(base + '/status/' + myCode + '/' + Date.now().toString(36))
              .set({ ts: Date.now(), exp: Date.now() + 86400000, body: body, keys: keys });
          });
      });
    }).then(function () { toast('الحالة اتنشرت'); loadStatuses(); })
      .catch(function () { toast('مش قادر ينشر الحالة دلوقتي'); });
  }

  function loadStatuses() {
    if (!db || !myCode) return;
    var now = Date.now();
    var all = contacts.map(function (c) { return { code: c.code, name: c.name }; });
    if (!all.some(function (x) { return x.code === myCode; })) all.push({ code: myCode, name: 'حالتي' });
    all.forEach(function (c) {
      db.ref(base + '/status/' + c.code).once('value').then(function (sn) {
        var val = sn.val() || {}, jobs = [], out = [];
        Object.keys(val).forEach(function (id) {
          var it = val[id];
          if (it && it.exp && it.exp < now && c.code === myCode && db) { db.ref(base + '/status/' + c.code + '/' + id).remove().catch(function () {}); }
          if (!it || (it.exp && it.exp < now) || !it.keys || !it.keys[myCode]) return;
          jobs.push(unwrapFrom(c.code, it.keys[myCode]).then(function (k) {
            return decWith(k, it.body).then(function (p) { if (p) out.push({ id: id, ts: it.ts, t: p.t, i: p.i, v: p.v, a: p.a, bg: p.bg, fn: p.fn, kind: p.kind, name: c.name }); });
          }));
        });
        Promise.all(jobs).then(function () {
          out.sort(function (a, b) { return b.ts - a.ts; });
          statusCache[c.code] = out; renderStatusStrip(); renderStatusPanel();
        });
      }).catch(function () {});
    });
  }

  function renderStatusStrip() {
    var box = $('statusOthers'); if (!box) return;
    box.innerHTML = '';
    var mine = statusCache[myCode] || [];
    var myBtn = $('myStatusBtn');
    if (myBtn) { if (mine.length) myBtn.classList.add('has'); else myBtn.classList.remove('has'); }
    Object.keys(statusCache).forEach(function (p) {
      if (p === myCode || isBlocked(p)) return;
      var items = statusCache[p]; if (!items || !items.length) return;
      var ct = findContact(p) || { name: prettyPhone(p) };
      var b = document.createElement('button'); b.type = 'button'; b.className = 'statusitem';
      var ring = document.createElement('span'); ring.className = 'statusring';
      var av = document.createElement('span'); av.className = 'avatar'; av.textContent = initial(ct.name);
      ring.appendChild(av);
      var nm = document.createElement('span'); nm.className = 'statusname'; nm.textContent = ct.name || prettyPhone(p);
      b.appendChild(ring); b.appendChild(nm);
      b.addEventListener('click', function () { viewStatus(items, 0); });
      box.appendChild(b);
    });
  }

  function viewStatus(items, idx) {
    var it = items[idx]; if (!it) return;
    $('viewHead').textContent = it.name || '';
    var body = $('viewBody'); body.innerHTML = '';
    if (it.i) { var im = document.createElement('img'); im.src = it.i; im.className = 'viewimg'; body.appendChild(im); }
    if (it.t) { var p = document.createElement('div'); p.className = 'viewtext'; p.textContent = it.t; body.appendChild(p); }
    var tm = document.createElement('div'); tm.className = 'viewtime'; tm.textContent = fmtTime(it.ts || Date.now());
    body.appendChild(tm);
    show($('viewSheet'));
  }

  function openGroupSheet() {
    var box = $('groupPicker'); box.innerHTML = '';
    if (!contacts.length) { var p = document.createElement('p'); p.className = 'hint'; p.textContent = 'لازم يكون عندك محادثات الأول.'; box.appendChild(p); }
    contacts.forEach(function (c) {
      var l = document.createElement('label'); l.className = 'grouppick';
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.value = c.code;
      var sp = document.createElement('span'); sp.textContent = c.name || prettyPhone(c.code);
      l.appendChild(cb); l.appendChild(sp); box.appendChild(l);
    });
    $('groupName').value = '';
    show($('groupSheet'));
  }

  function createGroup(name, members) {
    if (!db || !myCode) { toast('مفيش نت — جرّب تاني'); return; }
    var all = members.slice();
    if (all.indexOf(myCode) < 0) all.push(myCode);
    var gid = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(10)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    ensureKeys().then(genAes).then(function (key) {
      var keys = {};
      return Promise.all(all.map(function (p) { return wrapFor(p, key).then(function (w) { if (w) keys[p] = w; }); }))
        .then(function () { return db.ref(base + '/groups/' + gid + '/meta').set({ name: name, by: myCode, ts: Date.now(), members: all }); })
        .then(function () {
          return Promise.all(Object.keys(keys).map(function (p) {
            var w = keys[p]; w.by = myCode;
            return db.ref(base + '/groups/' + gid + '/keys/' + p).set(w);
          }));
        })
        .then(function () {
          return Promise.all(all.map(function (p) {
            return db.ref(base + '/users/' + p + '/groups/' + gid).set({ name: name, ts: Date.now(), by: myCode }).catch(function () {});
          }));
        })
        .then(function () {
          groups.push({ gid: gid, name: name, members: all }); saveGroups(); renderHome();
          toast('الجروب اتعمل'); openGroup(gid, name);
        });
    }).catch(function () { toast('مش قادر يعمل الجروب دلوقتي'); });
  }

  var groupMeta = null, memberNames = {}, groupPlain = false, groupKeyWait = null, groupKeyRaw = null;

  function groupSys(text) {
    if (!db || !groupId) return;
    db.ref(base + '/groups/' + groupId + '/messages').push({ sys: text, ts: firebase.database.ServerValue.TIMESTAMP, from: myCode }).catch(function () {});
  }
  function currentMembers() { return ((groupMeta && groupMeta.members) || []).slice(); }
  function addMember(raw) {
    var ph = normCode(raw || '');
    if (ph.replace(/[^0-9]/g, '').length < 9) { toast('اكتب رقم موبايل صحيح'); return; }
    if (!db || !groupId) { toast('مفيش نت — جرّب تاني'); return; }
    if (currentMembers().indexOf(ph) > -1) { toast('العضو ده موجود بالفعل'); return; }
    var key = groupKey;
    var wrap = key ? wrapFor(ph, key).catch(function () { return null; }) : Promise.resolve(null);
    wrap.then(function (w) {
      var mem = currentMembers(); mem.push(ph);
      var name = peerName || 'جروب';
      return db.ref(base + '/groups/' + groupId + '/meta/members').set(mem)
        .then(function () { if (w) { w.by = myCode; return db.ref(base + '/groups/' + groupId + '/keys/' + ph).set(w).catch(function () {}); } })
        .then(function () { return db.ref(base + '/users/' + ph + '/groups/' + groupId).set({ name: name, ts: Date.now(), by: myCode }).catch(function () {}); })
        .then(function () { groupSys((myName || 'حد') + ' ضاف ' + (memberNames[ph] || prettyPhone(ph))); })
        .then(function () { groupMeta.members = mem; var gi = $('giPhone'); if (gi) gi.value = ''; toast('اتضاف للجروب'); openGroupInfo(); renderHome(); });
    }).catch(function () { toast('مش قادر يضيف العضو دلوقتي'); });
  }
  function removeMember(ph) {
    if (!db || !groupId) return;
    var mem = currentMembers().filter(function (x) { return x !== ph; });
    var name = peerName || 'جروب';
    db.ref(base + '/groups/' + groupId + '/meta/members').set(mem)
      .then(function () { return db.ref(base + '/groups/' + groupId + '/keys/' + ph).remove(); })
      .then(function () { return db.ref(base + '/users/' + ph + '/groups/' + groupId).remove().catch(function () {}); })
      .then(function () { groupSys((myName || 'حد') + ' شال ' + (memberNames[ph] || prettyPhone(ph))); })
      .then(function () { groupMeta.members = mem; toast('اتشال من الجروب'); openGroupInfo(); renderHome(); })
      .catch(function () { toast('مش قادر يشيل العضو دلوقتي'); });
  }
  function openGroupInfo() {
    if (!groupId) return;
    var box = $('giList'); box.innerHTML = '';
    var mem = (groupMeta && groupMeta.members) || [];
    var admin = (groupMeta && groupMeta.by) || '';
    $('giTitle').textContent = (peerName || 'جروب') + ' · ' + mem.length + ' أعضاء';
    var sub = $('statusLine'); if (sub && groupId) sub.textContent = 'جروب · ' + mem.length + ' أعضاء';
    mem.forEach(function (p) {
      var row = document.createElement('div'); row.className = 'girow';
      var av = document.createElement('div'); av.className = 'avatar'; setAvatar(av, memberNames[p] || '', photos[p]);
      var nm = document.createElement('div'); nm.className = 'giname';
      nm.textContent = memberNames[p] || prettyPhone(p);
      row.appendChild(av); row.appendChild(nm);
      if (p === myCode) { var me = document.createElement('span'); me.className = 'gime'; me.textContent = 'أنا'; row.appendChild(me); }
      if (p === admin) { var ad = document.createElement('span'); ad.className = 'giadmin'; ad.textContent = 'أدمن'; row.appendChild(ad); }
      box.appendChild(row);
    });
    if (!mem.length) { var e = document.createElement('p'); e.className = 'hint'; e.textContent = 'مش قادر يجيب قائمة الأعضاء دلوقتي.'; box.appendChild(e); }
    var addRow = $('giAddRow'); if (addRow) addRow.style.display = (admin && admin === myCode) ? 'flex' : 'none';
    if (admin && admin === myCode) {
      Array.prototype.forEach.call(box.querySelectorAll('.girow'), function (row, i) {
        var p2 = mem[i];
        if (!p2 || p2 === admin) return;
        var del = document.createElement('button'); del.type = 'button'; del.className = 'gidel'; del.textContent = '✕';
        del.title = 'شيل من الجروب';
        del.addEventListener('click', function () { removeMember(p2); });
        row.appendChild(del);
      });
    }
    show($('groupInfoSheet'));
  }

  function openGroup(gid, name) {
    groupId = gid; groupKey = null; peerCode = 'g:' + gid; peerName = name;
    if (groupPhotos[gid]) setAvatar($('peerAvatar'), name, groupPhotos[gid]);
    if (db && !groupPhotos[gid]) { db.ref(base + '/groups/' + gid + '/photo').once('value').then(function (sn) { var v = sn.val(); if (typeof v === 'string' && v) { groupPhotos[gid] = v; saveGroupPhotos(); setAvatar($('peerAvatar'), name, v); } }).catch(function () {}); }
    groupMeta = null; memberNames = {};
    messages = {}; pending = [];
    elPeer.textContent = name; setAvatar($('peerAvatar'), name, groupPhotos[gid] || ''); hide(elApp); show(elChat);
    elMsgs.innerHTML = ''; hide(elBanner); hide(elTyping);
    elStatus.textContent = 'جروب';
    if (db) {
      db.ref(base + '/groups/' + gid + '/meta').once('value').then(function (sn) {
        groupMeta = sn.val() || null;
        var mem = (groupMeta && groupMeta.members) || [];
        elStatus.textContent = 'جروب · ' + mem.length + ' أعضاء';
        mem.forEach(function (p) {
          db.ref(base + '/users/' + p + '/name').once('value').then(function (n) {
            var v = n.val(); if (v) { memberNames[p] = v; render(); }
          }).catch(function () {});
        });
      }).catch(function () {});
    }
    render();
    if (!db) return;
    function startGroupMsgs() {
      if (msgRef) msgRef.off();
      msgRef = db.ref(base + '/groups/' + gid + '/messages').limitToLast(200);
      msgRef.on('child_added', function (s) {
        var m = s.val() || {}; m.id = s.key; if (typeof m.ts !== 'number') m.ts = Date.now();
        messages[m.id] = m; render();
        if (!lastMsgs[gid] || (m.ts || 0) >= (lastMsgs[gid].ts || 0)) {
          decryptMsg(m).then(function (pl) {
            lastMsgs[gid] = { t: (pl && pl.t) || '', i: (pl && pl.i) ? 1 : 0, a: (pl && pl.a) ? 1 : 0, ts: m.ts || Date.now() };
            saveLast(); renderHome();
          });
        }
      });
      render();
    }
    /* لو أنا عندي المفتاح: أرد على طلبات باقي الأعضاء (وبنستنى المفتاح لو لسه مجاش) */
    var keyReqs = [];
    function answerKeyReq(ph) {
      if (!ph || ph === myCode || !groupKeyRaw) return;
      encryptFor(ph, { k: groupKeyRaw }).then(function (w) {
        if (!w) return null;
        w.by = myCode;
        return db.ref(base + '/groups/' + gid + '/keys/' + ph).set(w);
      }).then(function () {
        return db.ref(base + '/groups/' + gid + '/keyreq/' + ph).remove().catch(function () {});
      }).catch(function () {});
    }
    function flushKeyReqs() {
      if (!groupKeyRaw) return;
      keyReqs.forEach(function (ph) { answerKeyReq(ph); });
      keyReqs = [];
    }
    db.ref(base + '/groups/' + gid + '/keyreq').on('child_added', function (s) {
      var ph = s.key;
      if (!ph || ph === myCode) return;
      if (groupKeyRaw) { answerKeyReq(ph); return; }
      if (keyReqs.indexOf(ph) < 0) keyReqs.push(ph);
    });
    /* مفتاحي أنا: لو مش موجود بطلبه، ولو مجاش في ٤ ثواني بنكمل من غير تشفير */
    db.ref(base + '/groups/' + gid + '/keys/' + myCode).on('value', function (sn) {
      var w = sn.val();
      if (!w) return;
      unwrapRawFrom(w.by || myCode, w).then(function (raw) {
        if (!raw) return null;
        groupKeyRaw = raw;
        return unwrapFrom(w.by || myCode, w).then(function (k) {
        if (!k) return;
        groupKey = k; groupPlain = false;
        if (groupKeyWait) { clearTimeout(groupKeyWait); groupKeyWait = null; }
        if (typeof flushKeyReqs === 'function') flushKeyReqs();
        db.ref(base + '/groups/' + gid + '/keyreq/' + myCode).remove().catch(function () {});
        if (!msgRef) startGroupMsgs(); else render();
        });
      }).catch(function () {});
    });
    db.ref(base + '/groups/' + gid + '/keyreq/' + myCode).set({ ts: Date.now(), name: myName || '' }).catch(function () {});
    groupKeyWait = setTimeout(function () {
      if (groupKey) return;
      groupPlain = true;
      startGroupMsgs();
      toast('الجروب شغال من غير تشفير لحد ما مفتاحه يوصل');
    }, 4000);
  }

  /* ---------- تشغيل ---------- */
  function boot() {
    applySettings();
    if (!configured) {
      // ممكن config.js ماوصلش أول مرة — بنحاول تاني قبل ما نطلع رسالة
      var tried = false;
      try { tried = sessionStorage.getItem('cfg_retry') === '1'; } catch (e) {}
      if (!tried) {
        try { sessionStorage.setItem('cfg_retry', '1'); } catch (e) {}
        var sc = document.createElement('script');
        sc.src = 'config.js?r=' + Date.now();
        sc.onload = function () {
          if (self.CHAT_CONFIG && self.CHAT_CONFIG.firebase && self.CHAT_CONFIG.firebase.databaseURL) location.reload();
          else show(elSetup);
        };
        sc.onerror = function () { show(elSetup); };
        document.head.appendChild(sc);
        return;
      }
      show(elSetup); return;
    }
    if (!code) { show(elCode); $('codeInput').focus(); return; }
    sha256Hex('kharoba-chat|' + String(code).replace(/\s+/g, '').toLowerCase()).then(function (h) {
      family = h;
      if (apiKeyOk) {
        // بوابة جوجل: بنجهز الاتصال وبنسأل مين داخل قبل أي شاشة
        startFirebase().then(function () {
          if (!authUser) { show(elLogin); return; }
          if (!myCode) { show(elPhone); var pi = $('phoneOnly'); if (pi) pi.focus(); return; }
          if (!myName && authUser.displayName) { myName = authUser.displayName; try { localStorage.setItem('chat_name', myName); } catch (e) {} }
          startHome(); setTimeout(applyAuthUI, 2000);
        });
        return;
      }
      if (!myCode || !myName) { show(elName); $('nameInput').focus(); return; }
      startHome(); setTimeout(applyAuthUI, 2500);
    });
  }

  /* ---------- أحداث ---------- */
  var sr = $('setupRetry'); if (sr) sr.addEventListener('click', function () { location.reload(); });
  var tb = $('tryBtn'); if (tb) tb.addEventListener('click', function () { location.search = '?demo=1'; });
  $('codeBtn').addEventListener('click', function () {
    var v = $('codeInput').value.trim();
    if (v.length < 3) { toast('اكتب الكود اللي وصلك'); return; }
    localStorage.setItem('chat_code', v); code = v; boot();
  });
  $('codeInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('codeBtn').click(); });
  $('nameBtn').addEventListener('click', function () { register($('nameInput').value, $('phoneInput').value); });
  $('nameInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('nameBtn').click(); });
  $('addCodeBtn').addEventListener('click', openByNumber);
  var sb = $('searchBtn');
  if (sb) {
    if (canPickContacts()) sb.addEventListener('click', pickFromPhonebook);
    else sb.style.display = 'none';   /* المتصفح ممنوع يقرا جهات الاتصال — منسيبش زرار بيفشل */
  }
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
    renderHome();
  });

  $('backBtn').addEventListener('click', closeChat);

  var rcb = $('replyCancel'); if (rcb) rcb.addEventListener('click', function () { replyTo = null; setReplyBar(); });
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
  var mb2 = $('micBtn'); if (mb2) mb2.addEventListener('click', recStart);
  var rs = $('recStop'); if (rs) rs.addEventListener('click', function () { recStop(true); });
  var rc = $('recCancel'); if (rc) rc.addEventListener('click', function () { recStop(false); });
  $('imgInput').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    toast('بيجهّز الصورة…');
    compress(f).then(function (d) { send('', d); scrollDown(); }).catch(function () { toast('مش قادر يقرا الصورة دي'); });
    this.value = '';
  });
  var bb0 = $('bellBtn'); if (bb0) bb0.addEventListener('click', askNotify);
  var nb2 = $('bellBtn2'); if (nb2) nb2.addEventListener('click', askNotify);
  var nt = $('notifBtn'); if (nt) nt.addEventListener('click', askNotify);
  $('tabChats').addEventListener('click', function () { showTab('chats'); renderHome(); });
  $('tabStatus').addEventListener('click', function () { showTab('status'); renderStatusPanel(); loadStatuses(); });
  $('fabNew').addEventListener('click', function () { showTab('search'); var i = $('addCodeInput'); if (i) i.focus(); });
  $('searchBack').addEventListener('click', function () { showTab('chats'); renderHome(); });
  $('ncSearch').addEventListener('input', renderNc);
  $('newContactBtn').addEventListener('click', function () {
    var row = $('ncNumberRow'); row.classList.toggle('hidden');
    if (!row.classList.contains('hidden')) { var i = $('addCodeInput'); if (i) i.focus(); }
  });
  $('newStatusBtn').addEventListener('click', function () { stReset(); show($('statusSheet')); });
  $('tabComm').addEventListener('click', function () { showTab('comm'); });
  $('tabCalls').addEventListener('click', function () { showTab('calls'); });
  var sb = $('setBack'); if (sb) sb.addEventListener('click', function () { showTab('chats'); renderHome(); });
  var mb = $('menuBtn'); if (mb) mb.addEventListener('click', function () { show($('mainMenu')); });
  var mc = $('mClose'); if (mc) mc.addEventListener('click', function () { hide($('mainMenu')); });
  var m1 = $('mNewChat'); if (m1) m1.addEventListener('click', function () { hide($('mainMenu')); showTab('search'); var i = $('addCodeInput'); if (i) i.focus(); });
  var m2 = $('mNewGroup'); if (m2) m2.addEventListener('click', function () { hide($('mainMenu')); openGroupSheet(); });
  var m3 = $('mSettings'); if (m3) m3.addEventListener('click', function () { hide($('mainMenu')); showTab('me'); renderHome(); });
  var bkb = $('blockListBtn'); if (bkb) bkb.addEventListener('click', function () { renderBlockSheet(); show($('blockSheet')); });
  var bkc = $('blockClose'); if (bkc) bkc.addEventListener('click', function () { hide($('blockSheet')); });
  var gbtn = $('googleSignBtn'); if (gbtn) gbtn.addEventListener('click', signInGoogle);
  var lgb = $('loginGoogleBtn'); if (lgb) lgb.addEventListener('click', startGoogleAuth);
  renderAuthLog();
  var lob = $('loginOldBtn'); if (lob) lob.addEventListener('click', function () { if (elLogin) hide(elLogin); show(elName); var i = $('nameInput'); if (i) i.focus(); });
  var psb = $('phoneSaveBtn'); if (psb) psb.addEventListener('click', function () {
    var ph = normCode($('phoneOnly').value || '');
    if (ph.replace(/[^0-9]/g, '').length < 9) { toast('اكتب رقم موبايل صحيح'); return; }
    myCode = ph; try { localStorage.setItem('chat_myphone', myCode); } catch (e) {}
    if (!myName && authUser && authUser.displayName) { myName = authUser.displayName; try { localStorage.setItem('chat_name', myName); } catch (e) {} }
    markMember(authUser);
    startHome();
  });
  wirePolicy();
  var bkb2 = $('backupBtn'); if (bkb2) bkb2.addEventListener('click', exportBackup);
  var rsb = $('restoreBtn'); if (rsb) rsb.addEventListener('click', function () { var i = $('restoreInput'); if (i) i.click(); });
  var rin = $('restoreInput'); if (rin) rin.addEventListener('change', function () { var f = this.files && this.files[0]; this.value = ''; if (f) importBackup(f); });
  backupStamp();
  var hs = $('homeSearch'); if (hs) hs.addEventListener('input', function () { filterHome(this.value); });
  var cb = $('camBtn'); if (cb) cb.addEventListener('click', function () { stReset(); show($('statusSheet')); });
  var cmb = $('chatMenuBtn'); if (cmb) cmb.addEventListener('click', function () {
    var gp = $('cmGroupPhoto'), gm = $('cmGroupMembers'), bl = $('cmBlock');
    if (gp) gp.classList.toggle('hidden', !(groupId));
    if (gm) gm.classList.toggle('hidden', !(groupId));
    if (bl) {
      bl.classList.toggle('hidden', !!groupId);
      var lbl = bl.querySelector('span'); if (lbl) lbl.textContent = isBlocked(peerCode) ? 'إلغاء الحظر' : 'حظر';
    }
    show($('chatMenu'));
  });
  var cmBl = $('cmBlock'); if (cmBl) cmBl.addEventListener('click', function () {
    hide($('chatMenu'));
    var was = isBlocked(peerCode);
    setBlocked(peerCode, !was, peerName);
    toast(was ? 'اتلغى الحظر' : 'اتحظر. مش هيقدر يبعتلك تاني.');
  });
  var cmc = $('cmClose'); if (cmc) cmc.addEventListener('click', function () { hide($('chatMenu')); });
  var cmMy = $('cmMyPhoto'); if (cmMy) cmMy.addEventListener('click', function () { hide($('chatMenu')); var i = $('myPhotoInput'); if (i) i.click(); });
  var giAb = $('giAddBtn'); if (giAb) giAb.addEventListener('click', function () { addMember($('giPhone').value); });
  var cmGp = $('cmGroupPhoto'); if (cmGp) cmGp.addEventListener('click', function () { hide($('chatMenu')); var i = $('groupPhotoInput'); if (i) i.click(); });
  var cmGm = $('cmGroupMembers'); if (cmGm) cmGm.addEventListener('click', function () { hide($('chatMenu')); var b = $('peerAvatar'); if (b) b.click(); });
  var gpIn = $('groupPhotoInput'); if (gpIn) gpIn.addEventListener('change', function () {
    var f = this.files && this.files[0]; this.value = '';
    if (!f || !groupId) return;
    var gid = groupId;
    toast('بيجهّز الصورة…');
    compress(f).then(function (d) {
      groupPhotos[gid] = d; saveGroupPhotos();
      setAvatar($('peerAvatar'), peerName, d);
      if (db) db.ref(base + '/groups/' + gid + '/photo').set(d).catch(function () { toast('الصورة اتحفظت على جهازك'); });
      toast('صورة الجروب اتغيرت');
    }).catch(function () { toast('مش قادر يقرا الصورة دي'); });
  });



  /* ---------- الإعدادات: أحداث ---------- */
  $('setShowPhone').addEventListener('change', function () { settings.showPhone = this.checked; saveSettings(); applySettings(); });
  $('setDark').addEventListener('change', function () { settings.dark = this.checked; saveSettings(); applySettings(); });
  $('setNotif').addEventListener('change', function () { askNotif(this.checked); });
  $('setNotifPreview').addEventListener('change', function () { settings.preview = this.checked; saveSettings(); });
  $('fsSeg').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    settings.fs = b.getAttribute('data-fs'); saveSettings(); applySettings();
  });
  $('wallSwatches').addEventListener('click', function (e) {
    var b = e.target.closest('.sw'); if (!b) return;
    settings.wall = b.getAttribute('data-wall'); saveSettings(); applySettings();
  });
  $('editAboutBtn').addEventListener('click', function () {
    var v = prompt('حالتك النصية (سطر قصير):', settings.about || '');
    if (v === null) return;
    settings.about = String(v).trim().slice(0, 60); saveSettings(); applySettings();
    if (db && myCode) db.ref(base + '/users/' + myCode + '/about').set(settings.about).catch(function () {});
    toast('اتحفظت');
  });
  $('clearChatsBtn').addEventListener('click', function () {
    if (!confirm('هتمسح كل الرسايل من الجهاز ده بس. متأكد؟')) return;
    try {
      var del = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf('chat_msgs_') === 0 || k.indexOf('chat_out_') === 0 || k === 'chat_lastmsgs' || k === 'chat_unread') del.push(k); }
      del.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
    lastMsgs = {}; unread = {}; saveUnread(); renderHome(); applySettings();
    toast('اتمسحت المحادثات من الجهاز');
  });
  $('clearCacheBtn').addEventListener('click', function () {
    try { localStorage.removeItem('chat_lastmsgs'); localStorage.removeItem('chat_photos'); localStorage.removeItem('chat_seen'); } catch (e) {}
    lastMsgs = {}; photos = {}; lastSeen = {}; renderHome(); applySettings();
    toast('الكاش اتمسح، والمحادثات زي ما هي');
  });
  $('profileCard').addEventListener('click', function () { $('myPhotoInput').click(); });

  /* ---------- الحالة والجروبات: أحداث ---------- */
  $('myPhotoBtn').addEventListener('click', function () { $('myPhotoInput').click(); });
  $('myPhotoInput').addEventListener('change', function () {
    var f = this.files && this.files[0]; if (!f) return;
    shrinkPhoto(f).then(function (d) { setMyPhoto(d); toast('صورتك اتظبطت'); }).catch(function () { toast('مش قادر يقرا الصورة دي'); });
    this.value = '';
  });
  var msb = $('myStatusBtn'); if (msb) msb.addEventListener('click', function () { stReset(); show($('statusSheet')); });
  $('statusCancel').addEventListener('click', function () { hide($('statusSheet')); });
  /* ---------- ناشر الحالة: ألوان + خطوط + صورة + فيديو + فويس + أغنية ---------- */
  var stDraft = { kind: 'text', i: '', v: '', a: '', bg: '#0a5d52', fn: '' };
  var stRec = null, stChunks = [], stRecTimer = null;
  function stReset() {
    stDraft = { kind: 'text', i: '', v: '', a: '', bg: '#0a5d52', fn: '' };
    var t = $('statusText'); if (t) t.value = '';
    var pv0 = $('stPreview'); if (pv0) pv0.innerText = '';
    var m = $('stMedia'); if (m) { m.innerHTML = ''; m.classList.add('hidden'); }
    var tw = $('stTextWrap'); if (tw) tw.classList.remove('hidden');
    stPreview();
    Array.prototype.forEach.call(document.querySelectorAll('#stColors .stc'), function (b) { b.classList.toggle('on', b.getAttribute('data-bg') === '#0a5d52'); });
    Array.prototype.forEach.call(document.querySelectorAll('#stFonts .stf'), function (b) { b.classList.toggle('on', b.getAttribute('data-fn') === ''); });
    var vb = $('stVoiceBtn'); if (vb) { vb.classList.remove('rec'); vb.innerHTML = '<span>🎙️</span>فويس'; }
  }
  function stPreview() {
    var pv = $('stPreview'); if (!pv) return;
    pv.style.background = stDraft.bg;
    pv.className = 'stpreview fn-' + (stDraft.fn || '');
  }
  function stShowMedia(html) {
    var m = $('stMedia'); if (!m) return;
    m.innerHTML = html; m.classList.remove('hidden');
    var tw = $('stTextWrap'); if (tw) tw.classList.add('hidden');
  }
  var stPrevEl = $('stPreview');
  if (stPrevEl) stPrevEl.addEventListener('input', function () {
    var t = $('statusText'); if (t) t.value = this.innerText || '';
  });
  $('statusText').addEventListener('input', stPreview);
  $('stColors').addEventListener('click', function (e) {
    var b = e.target.closest('.stc'); if (!b) return;
    stDraft.bg = b.getAttribute('data-bg');
    Array.prototype.forEach.call(document.querySelectorAll('#stColors .stc'), function (x) { x.classList.toggle('on', x === b); });
    stPreview();
  });
  $('stFonts').addEventListener('click', function (e) {
    var b = e.target.closest('.stf'); if (!b) return;
    stDraft.fn = b.getAttribute('data-fn') || '';
    Array.prototype.forEach.call(document.querySelectorAll('#stFonts .stf'), function (x) { x.classList.toggle('on', x === b); });
    stPreview();
  });
  $('stPhotoBtn').addEventListener('click', function () { $('statusImg').click(); });
  $('stVideoBtn').addEventListener('click', function () { $('stVideoInput').click(); });
  $('stAudioBtn').addEventListener('click', function () { $('stAudioInput').click(); });
  $('statusImg').addEventListener('change', function () {
    var f = this.files && this.files[0]; this.value = '';
    if (!f) return;
    toast('بيجهّز الصورة…');
    compress(f).then(function (d) { stDraft.kind = 'photo'; stDraft.i = d; stShowMedia('<img src="' + d + '" alt="">'); })
      .catch(function () { toast('مش قادر يقرا الصورة دي'); });
  });
  $('stVideoInput').addEventListener('change', function () {
    var f = this.files && this.files[0]; this.value = '';
    if (!f) return;
    if (f.size > 12 * 1024 * 1024) { toast('الفيديو كبير — خليه أقل من ١٢ ميجا'); return; }
    toast('بيجهّز الفيديو…');
    var fr = new FileReader();
    fr.onload = function () { stDraft.kind = 'video'; stDraft.v = fr.result; stShowMedia('<video src="' + fr.result + '" controls playsinline></video>'); };
    fr.readAsDataURL(f);
  });
  $('stAudioInput').addEventListener('change', function () {
    var f = this.files && this.files[0]; this.value = '';
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) { toast('الملف كبير — خليه أقل من ٨ ميجا'); return; }
    var fr = new FileReader();
    fr.onload = function () { stDraft.kind = 'audio'; stDraft.a = fr.result; stShowMedia('<audio src="' + fr.result + '" controls></audio>'); };
    fr.readAsDataURL(f);
  });
  $('stVoiceBtn').addEventListener('click', function () {
    var btn = this;
    if (stRec && stRec.state === 'recording') { stRec.stop(); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast('الجهاز ده مش بيسجل صوت من المتصفح'); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      stChunks = [];
      var mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
      stRec = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 24000 }) : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
      stRec.ondataavailable = function (ev) { if (ev.data && ev.data.size) stChunks.push(ev.data); };
      stRec.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        clearTimeout(stRecTimer);
        btn.classList.remove('rec'); btn.innerHTML = '<span>🎙️</span>فويس';
        var blob = new Blob(stChunks, { type: stChunks[0] ? stChunks[0].type : 'audio/webm' });
        var fr = new FileReader();
        fr.onload = function () { stDraft.kind = 'voice'; stDraft.a = fr.result; stShowMedia('<audio src="' + fr.result + '" controls></audio>'); toast('الفويس اتسجل'); };
        fr.readAsDataURL(blob);
      };
      stRec.start();
      btn.classList.add('rec'); btn.innerHTML = '<span>⏹️</span>إيقاف';
      stRecTimer = setTimeout(function () { if (stRec && stRec.state === 'recording') stRec.stop(); }, 60000);
    }).catch(function () { toast('محتاج إذن المايك من إعدادات الموبايل'); });
  });
  $('statusPost').addEventListener('click', function () {
    var t = ($('statusText').value || '').trim();
    if (stDraft.kind === 'text' && !t) { toast('اكتب حاجة الأول'); return; }
    if (stDraft.kind !== 'text' && !stDraft.i && !stDraft.v && !stDraft.a) { toast('اختار حاجة تنشرها'); return; }
    var payload = { t: t, i: stDraft.i, v: stDraft.v, a: stDraft.a, bg: stDraft.bg, fn: stDraft.fn, kind: stDraft.kind };
    hide($('statusSheet'));
    postStatusPayload(payload);
    setTimeout(stReset, 300);
  });
  var vp = $('vtapPrev'); if (vp) vp.addEventListener('click', function () { viewNext(-1); });
  var vn = $('vtapNext'); if (vn) vn.addEventListener('click', function () { viewNext(1); });
  $('viewClose').addEventListener('click', function () { clearTimeout(viewTimer); hide($('viewSheet')); });
  ['mainMenu', 'chatMenu', 'blockSheet', 'groupSheet', 'groupInfoSheet', 'statusSheet', 'viewSheet'].forEach(function (sid) {
    var sh = $(sid); if (!sh) return;
    sh.addEventListener('click', function (e) { if (e.target === sh) { clearTimeout(viewTimer); hide(sh); } });
  });
  $('newGroupBtn').addEventListener('click', openGroupSheet);
  $('peerAvatar').addEventListener('click', openGroupInfo);
  $('peerName').addEventListener('click', openGroupInfo);
  $('giClose').addEventListener('click', function () { hide($('groupInfoSheet')); });
  $('groupCancel').addEventListener('click', function () { hide($('groupSheet')); });
  $('groupCreate').addEventListener('click', function () {
    var name = $('groupName').value.trim();
    if (name.length < 2) { toast('اكتب اسم للجروب'); return; }
    var sel = [];
    Array.prototype.forEach.call($('groupPicker').querySelectorAll('input[type=checkbox]'), function (cb) { if (cb.checked) sel.push(cb.value); });
    if (!sel.length) { toast('اختار حد على الأقل'); return; }
    hide($('groupSheet')); createGroup(name, sel);
  });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('chat-sw.js').catch(function () {});
  boot();
})();
