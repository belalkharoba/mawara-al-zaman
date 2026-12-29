/* KHAROBA CHAT — الجزء الثاني: الرئيسية، الدردشات، الأصدقاء والبحث */
(function () {
'use strict';
var K = window.KHAROBA, db = K.db, $ = K.$, esc = K.esc;
var me = function () { return K.state.me; };

/* ---------- صور رمزية ---------- */
function initials(name) {
  var n = String(name || '?').trim();
  return n ? n.slice(0, 2) : '?';
}
function avUrl(p) {
  if (p && p.photo) return p.photo;
  var ch = initials(p && p.name);
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96">' +
    '<rect width="96" height="96" fill="#23343d"/>' +
    '<text x="48" y="60" font-size="36" font-family="sans-serif" fill="#8fb3c0" text-anchor="middle">' +
    esc(ch) + '</text></svg>';
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

/* ---------- كاش البروفايلات ---------- */
function getProfile(uid) {
  if (K.state.profiles[uid]) return Promise.resolve(K.state.profiles[uid]);
  return db.ref('g/users/' + uid).once('value').then(function (s) {
    var p = s.val() || { name: 'مستخدم', un: '' };
    return photoGate(uid, p);
  }).catch(function () { return { name: 'مستخدم', un: '' }; });
}

/* خصوصية الصورة: all / contacts (اللي كلمتهم) / none */
function photoGate(uid, p) {
  var vis = (p.pv && p.pv.photo) || 'all';
  if (vis === 'all' || !p.photo) { K.state.profiles[uid] = p; return p; }
  if (vis === 'none') { delete p.photo; K.state.profiles[uid] = p; return p; }
  return db.ref('g/users/' + me().uid + '/ct/' + uid).once('value').then(function (c) {
    if (!c.exists()) delete p.photo;
    K.state.profiles[uid] = p;
    return p;
  }).catch(function () { delete p.photo; K.state.profiles[uid] = p; return p; });
}

/* ---------- الإبلاغ ---------- */
var rpUid = null;

function openReport(uid) {
  rpUid = uid;
  $('rp-who').textContent = '';
  getProfile(uid).then(function (p) {
    $('rp-who').innerHTML = 'بتبلّغ عن: ' + esc(p.name || 'مستخدم') + (p.un ? '  ·  <span dir="ltr" style="display:inline-block">@' + esc(p.un) + '</span>' : '');
  });
  var btns = document.querySelectorAll('#report-sheet .rp');
  for (var i = 0; i < btns.length; i++) {
    btns[i].onclick = function () { sendReport(this.getAttribute('data-reason')); };
  }
  $('rp-close').onclick = function () { $('report-sheet').classList.add('hidden'); };
  $('report-sheet').classList.remove('hidden');
}

function sendReport(reason) {
  if (!rpUid) return;
  var payload = { target: rpUid, reason: reason, ts: Date.now() };
  var id = db.ref('g/reports/' + me().uid).push().key;
  function done() { $('report-sheet').classList.add('hidden'); K.toast('وصلنا البلاغ، شكرًا.'); }
  db.ref('g/reports/' + me().uid + '/' + id).set(payload).then(done).catch(function () {
    return db.ref('g/users/' + me().uid + '/rep/' + id).set(payload).then(done).catch(function (e) {
      K.toast('مش قادر: ' + K.codeOf(e));
    });
  });
}

/* ---------- الرئيسية ---------- */
K.enterHome = function () {
  K.show('scr-home');
  var p = K.state.profile;
  $('me-name').textContent = p.name;
  $('me-photo').src = avUrl(p);
  $('me-chip').onclick = openSettings;
  wireTabs();
  var ce = $('chats-empty-btn');
  if (ce) ce.onclick = function () { showView('friends'); };
  if (K.wireStatus) K.wireStatus();
  wireProfile();
  wireSettings();
  K.wireProfileEdit();
  K.wireContacts();
  wireFriends();
  K.wireGroups();
  K.wireChat();
  loadChats();
  loadFriends();
  K.loadGroups();
};

function showView(v) {
  ['status', 'chats', 'calls', 'groups', 'friends'].forEach(function (n) {
    var el = $('panel-' + n);
    if (el) el.classList.toggle('hidden', n !== v);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.bnav'), function (b) {
    b.classList.toggle('active', b.dataset.view === v);
  });
  if (v === 'status' && K.renderStatuses) K.renderStatuses();
  if (v === 'friends') setTimeout(function () { var s2 = $('search'); if (s2) s2.focus(); }, 90);
}
K.showView = showView;

function wireTabs() {
  Array.prototype.forEach.call(document.querySelectorAll('.bnav'), function (b) {
    b.onclick = function () { showView(b.dataset.view); };
  });
  var bf = $('btn-friends');
  if (bf) bf.onclick = function () { showView('friends'); };
}

/* ---------- قائمة الدردشات ---------- */
var chatListeners = {};
function loadChats() {
  db.ref('g/userChats/' + me().uid).on('value', function (s) {
    var cids = s.val() || {};
    Object.keys(chatListeners).forEach(function (cid) {
      if (!cids[cid]) {
        chatListeners[cid].forEach(function (r) { r.ref.off(r.ev, r.cb); });
        delete chatListeners[cid];
        delete K.state.chats[cid];
      }
    });
    Object.keys(cids).forEach(function (cid) { watchChat(cid); });
    renderChats();
  }, function (e) { K.toast('مش قادر يجيب الدردشات: ' + K.codeOf(e)); });
}

function watchChat(cid) {
  if (chatListeners[cid]) return;
  chatListeners[cid] = [];
  var node = K.state.chats[cid] = K.state.chats[cid] || {};
  var ref = db.ref('g/chats/' + cid);
  var cb = function (snap) {
    var v = snap.val() || {};
    node.members = v.members || {};
    node.meta = v.meta || {};
    node.type = v.type || 'dm';
    renderChats();
  };
  ref.on('value', cb);
  chatListeners[cid].push({ ref: ref, ev: 'value', cb: cb });
}

function chatTitle(cid, done) {
  var c = K.state.chats[cid] || {};
  if (c.type === 'group') return Promise.resolve((c.meta && c.meta.name) || 'مجموعة');
  var other = Object.keys(c.members || {}).filter(function (u) { return u !== me().uid; })[0];
  if (!other) return Promise.resolve('محادثة');
  return getProfile(other).then(function (p) { return p.name || 'مستخدم'; });
}

function renderChats() {
  var list = $('chats-list'), cids = Object.keys(K.state.chats);
  var rows = [];
  var pending = cids.length;
  if (!pending) { list.innerHTML = ''; $('chats-empty').classList.remove('hidden'); return; }
  $('chats-empty').classList.add('hidden');
  cids.forEach(function (cid) {
    var c = K.state.chats[cid];
    chatTitle(cid, function () {}).then(function (title) {
      var last = (c.meta && c.meta.last) || {};
      rows.push({
        cid: cid, title: title, ts: last.ts || 0,
        sub: (last.from === me().uid ? 'أنت: ' : '') + (last.t || (last.ts ? 'رسالة' : 'لسه مفيش رسائل')),
        photo: null, type: c.type
      });
      if (--pending === 0) paintChats(rows);
    });
  });
}

function paintChats(rows) {
  rows.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  $('chats-list').innerHTML = rows.map(function (r) {
    return '<div class="row" data-cid="' + esc(r.cid) + '">' +
      '<img class="av" src="' + avUrl({ name: r.title }) + '" alt="">' +
      '<div class="info"><div class="nm">' + esc(r.title) + '</div>' +
      '<div class="sub">' + esc(r.sub) + '</div></div>' +
      '<div class="act"><span class="sub">' + esc(r.ts ? K.fmt(r.ts) : '') + '</span></div></div>';
  }).join('');
  Array.prototype.forEach.call($('chats-list').querySelectorAll('.row'), function (el) {
    el.onclick = function () { K.openChat(el.dataset.cid); };
  });
}

/* ---------- الأصدقاء ---------- */
function wireFriends() {
  var t = null;
  $('search').addEventListener('input', function () {
    clearTimeout(t);
    var q = $('search').value;
    t = setTimeout(function () { doSearch(q); }, 380);
  });
}

function loadFriends() {
  db.ref('g/friendList/' + me().uid).on('value', function (s) {
    K.state.friends = s.val() || {};
    renderFriends();
    renderSearch();
  });
  db.ref('g/freq/' + me().uid).on('value', function (s) {
    K.state.reqs = s.val() || {};
    renderReqs();
    renderSearch();
  });
  db.ref('g/freqSent/' + me().uid).on('value', function (s) {
    K.state.sent = s.val() || {};
    renderSearch();
  });
  db.ref('g/users/' + me().uid + '/blk').on('value', function (s) {
    K.state.blocked = s.val() || {};
    renderSearch();
  });
  db.ref('g/users/' + me().uid + '/pv').on('value', function (s) {
    var pv = s.val() || {};
    K.state.privacy = pv.msg || 'all';
    K.state.findable = pv.find || 'all';
    K.state.pvPhoto = pv.photo || 'all';
    K.state.pvGrp = pv.grp || 'all';
  });
  db.ref('g/users/' + me().uid + '/ph').on('value', function (s) {
    K.state.hasPhone = !!s.val();
  });
}

function personRow(uid, p, actions) {
  return '<div class="row" data-uid="' + esc(uid) + '">' +
    '<img class="av" src="' + avUrl(p) + '" alt="">' +
    '<div class="info"><div class="nm">' + esc(p.name) + '</div>' +
    '<div class="sub">@' + esc(p.un || '') + '</div></div>' +
    '<div class="act">' + actions + '</div></div>';
}

function relation(uid) {
  if (K.state.friends[uid]) return 'friend';
  if (K.state.reqs[uid]) return 'incoming';
  if (K.state.sent[uid]) return 'sent';
  return 'none';
}

function actionFor(uid) {
  if (K.state.blocked && K.state.blocked[uid]) return '<button class="mini gray" data-act="profile">محظور</button>';
  return '<button class="mini" data-act="profile">فتح</button>';
}

function renderFriends() {
  var uids = Object.keys(K.state.friends);
  var list = $('friends-list');
  $('friends-empty').classList.toggle('hidden', uids.length > 0);
  if (!uids.length) { list.innerHTML = ''; return; }
  Promise.all(uids.map(function (u) { return getProfile(u); })).then(function (ps) {
    list.innerHTML = uids.map(function (u, i) { return personRow(u, ps[i], actionFor(u)); }).join('');
    wireRows(list);
  });
}

function renderReqs() {
  var w = $('req-wrap'); if (w) w.classList.add('hidden');
  return;
}

function renderReqsLegacy() {
  var uids = Object.keys(K.state.reqs);
  var wrap = $('req-wrap');
  wrap.classList.toggle('hidden', uids.length === 0);
  if (!uids.length) return;
  Promise.all(uids.map(function (u) { return getProfile(u); })).then(function (ps) {
    $('req-list').innerHTML = uids.map(function (u, i) {
      return personRow(u, ps[i],
        '<button class="mini" data-act="accept">قبول</button>' +
        '<button class="mini red" data-act="reject">رفض</button>');
    }).join('');
    wireRows($('req-list'));
  });
}

function wireRows(root) {
  Array.prototype.forEach.call(root.querySelectorAll('.row'), function (el) {
    var uid = el.dataset.uid;
    Array.prototype.forEach.call(el.querySelectorAll('button'), function (b) {
      b.onclick = function (ev) {
        ev.stopPropagation();
        openProfile(uid);
      };
    });
    el.onclick = function () { openProfile(uid); };
  });
}

function sendRequest(uid) {
  var p = K.state.profile;
  var now = Date.now();
  db.ref('g/freq/' + uid + '/' + me().uid).set({ ts: now, name: p.name, un: p.un })
    .then(function () { return db.ref('g/freqSent/' + me().uid + '/' + uid).set({ ts: now }); })
    .then(function () { K.toast('اتبعت طلب الصداقة'); })
    .catch(function (e) { K.toast('مش قادر يبعت الطلب: ' + K.codeOf(e)); });
}

function acceptRequest(uid) {
  var now = Date.now(), up = {};
  up['g/friendList/' + me().uid + '/' + uid] = { ts: now };
  up['g/friendList/' + uid + '/' + me().uid] = { ts: now };
  up['g/freq/' + me().uid + '/' + uid] = null;
  db.ref().update(up).then(function () {
    K.toast('بقيتوا أصدقاء');
    openDM(uid);
  }).catch(function (e) { K.toast('مش قادر يقبل: ' + K.codeOf(e)); });
}

function rejectRequest(uid) {
  db.ref('g/freq/' + me().uid + '/' + uid).remove()
    .then(function () { K.toast('اترفض الطلب'); })
    .catch(function (e) { K.toast(K.codeOf(e)); });
}

/* ---------- أرقام ---------- */
function normPhone(raw, dial) {
  var d = String(raw || '').replace(/\D/g, '');
  if (!d) return '';
  if (dial) d = String(dial) + d.replace(/^0+/, '');
  else if (/^00/.test(d)) d = d.slice(2);
  else if (/^0/.test(d)) d = '20' + d.replace(/^0+/, '');
  return '+' + d;
}

function phoneHash(num) {
  var pepper = (self.KHAROBA_CONFIG && self.KHAROBA_CONFIG.phonePepper) || '';
  var clean = String(num || '').replace(/[^\d+]/g, '');
  if (!self.crypto || !crypto.subtle) return Promise.resolve(null);
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(pepper + '|' + clean))
    .then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) {
        return ('0' + x.toString(16)).slice(-2);
      }).join('');
    }).catch(function () { return null; });
}

function isPhoneQuery(q) {
  var d = String(q || '').replace(/[\s\-()]/g, '');
  return /^\+?\d{7,15}$/.test(d);
}

/* ---------- البحث ---------- */
function doSearch(q) {
  var out = $('search-out');
  q = String(q || '').trim().replace(/^@/, '');
  if (q.length < 2) { K.state.results = []; out.innerHTML = ''; return; }
  var low = q.toLowerCase(), found = [];

  if (isPhoneQuery(q)) {
    var dial = $('set-dial') ? $('set-dial').value : '20';
    var num = normPhone(q, dial);
    phoneHash(num).then(function (h) {
      if (!h) throw new Error('مش قادر يحسب');
      return db.ref('g/phoneIdx/' + h).once('value');
    }).then(function (snap) {
      var uid = snap && snap.val();
      if (!uid) {
        $('search-out').innerHTML = '<div class="empty">مفيش حساب بالرقم ده.</div>';
        return;
      }
      if (uid === me().uid) { $('search-out').innerHTML = '<div class="empty">ده رقمك انت.</div>'; return; }
      return getProfile(uid).then(function (p) {
        K.state.results = [{ uid: uid, p: p }];
        renderSearch();
      });
    }).catch(function (e) {
      $('search-out').innerHTML = '<div class="empty">' + esc(K.codeOf(e)) + '</div>';
    });
    return;
  }

  db.ref('g/usernames/' + low).once('value').then(function (s) {
    var uid = s.val();
    if (uid && uid !== me().uid) found.push(uid);
    return db.ref('g/users').orderByChild('nl').startAt(low).endAt(low + '\uf8ff')
      .limitToFirst(20).once('value');
  }).then(function (snap) {
    snap.forEach(function (c) {
      if (c.key !== me().uid && found.indexOf(c.key) < 0) found.push(c.key);
    });
    return Promise.all(found.slice(0, 20).map(function (u) { return getProfile(u); }));
  }).then(function (ps) {
    K.state.results = found.slice(0, 20).map(function (u, i) { return { uid: u, p: ps[i] }; });
    renderSearch();
  }).catch(function (e) {
    out.innerHTML = '<div class="empty">البحث مش شغال دلوقتي: ' + esc(K.codeOf(e)) + '</div>';
  });
}

function renderSearch() {
  var out = $('search-out');
  var rs = K.state.results || [];
  if (!rs.length) { out.innerHTML = ''; return; }
  out.innerHTML = rs.map(function (r) { return personRow(r.uid, r.p, actionFor(r.uid)); }).join('');
  wireRows(out);
}

function openDM(uid) {
  var cid = [me().uid, uid].sort().join('_');
  K.state.pendingMembers = [me().uid, uid];
  K.openChat(cid);
}

/* ---------- بروفايل ---------- */
var pfUid = null;

function openProfile(uid) {
  pfUid = uid;
  getProfile(uid).then(function (p) {
    $('pf-av').src = avUrl(p);
    $('pf-name').textContent = p.name || 'مستخدم';
    $('pf-un').textContent = '@' + (p.un || '');
    var blocked = (K.state.blocked || {})[uid];
    $('pf-report').onclick = function () {
      var u = pfUid;
      $('profile-sheet').classList.add('hidden');
      if (u) openReport(u);
    };
    $('pf-block').textContent = blocked ? 'إلغاء الحظر' : 'حظر';
    $('pf-note').textContent = blocked ? 'محظور: مش هتقدر تبعتله رسالة.' : '';
    $('profile-sheet').classList.remove('hidden');
  });
}

function wireProfile() {
  $('pf-close').onclick = function () { $('profile-sheet').classList.add('hidden'); };
  $('profile-sheet').onclick = function (e) {
    if (e.target === this) this.classList.add('hidden');
  };
  $('pf-msg').onclick = function () {
    var uid = pfUid;
    $('profile-sheet').classList.add('hidden');
    if (uid) openDM(uid);
  };
  $('pf-block').onclick = function () {
    if (!pfUid) return;
    var ref = K.db.ref('g/users/' + me().uid + '/blk/' + pfUid);
    var blocked = (K.state.blocked || {})[pfUid];
    ref.set(blocked ? null : true).then(function () {
      $('profile-sheet').classList.add('hidden');
      K.toast(blocked ? 'اتشال الحظر' : 'اتحظر');
    }).catch(function (e) { K.toast('مش قادر: ' + K.codeOf(e)); });
  };
}

/* ---------- الإعدادات ---------- */
function openSettings() {
  var p = K.state.profile || {};
  $('set-me').textContent = p.name + '  ·  @' + (p.un || '');
  $('set-photo').value = K.state.pvPhoto || 'all';
  $('set-grp').value = K.state.pvGrp || 'all';
  $('set-photo').onchange = function () { savePv('photo', this.value, 'اتحفظ'); };
  $('set-grp').onchange = function () { savePv('grp', this.value, 'اتحفظ'); };
  $('set-privacy').value = K.state.privacy || 'all';
  if (!$('set-dial').options.length) {
    var d = $('dial');
    if (d) $('set-dial').innerHTML = d.innerHTML;
  }
  $('set-find').value = K.state.findable || 'all';
  var av = $('set-av');
  if (av) av.src = p.photo || avUrl(p);
  if ($('set-name')) $('set-name').value = p.name || '';
  if ($('set-prof-state')) { $('set-prof-state').textContent = ''; $('set-prof-state').className = 'un-state'; }
  $('set-phone-state').textContent = K.state.hasPhone ? 'رقمك متسجل ✓' : 'مفيش رقم متسجل';
  $('set-phone-state').className = 'un-state' + (K.state.hasPhone ? ' ok' : '');
  $('settings-sheet').classList.remove('hidden');
}

function wireSettings() {
  $('set-close').onclick = function () { $('settings-sheet').classList.add('hidden'); };
  $('settings-sheet').onclick = function (e) {
    if (e.target === this) this.classList.add('hidden');
  };
  $('set-privacy').onchange = function () {
    var v = $('set-privacy').value;
    K.db.ref('g/users/' + me().uid + '/pv').update({ msg: v }).then(function () {
      K.toast('اتحفظ');
    }).catch(function (e) { K.toast('مش قادر يحفظ: ' + K.codeOf(e)); });
  };
  $('set-find').onchange = function () {
    var v = $('set-find').value;
    K.db.ref('g/users/' + me().uid + '/pv').update({ find: v }).then(function () {
      return K.db.ref('g/users/' + me().uid + '/ph').once('value');
    }).then(function (s) {
      var ph = s.val();
      if (!ph || !ph.h) return null;
      var ref = K.db.ref('g/phoneIdx/' + ph.h);
      return v === 'none' ? ref.remove() : ref.transaction(function (cur) {
        return (cur === null || cur === me().uid) ? me().uid : undefined;
      });
    }).then(function () {
      K.toast(v === 'none' ? 'محدش هيلاقيك برقمك دلوقتي' : 'أي حد يقدر يلاقيك برقمك');
    }).catch(function (e) { K.toast(K.codeOf(e)); });
  };

  $('set-phone-save').onclick = function () {
    var raw = $('set-phone').value.trim();
    var st = $('set-phone-state');
    if (!raw) { st.textContent = 'اكتب الرقم الأول'; st.className = 'un-state bad'; return; }
    var num = normPhone(raw, $('set-dial').value);
    if (num.length < 9) { st.textContent = 'الرقم مش مكتمل'; st.className = 'un-state bad'; return; }
    st.textContent = 'بيتحفظ...'; st.className = 'un-state';
    phoneHash(num).then(function (h) {
      if (!h) throw new Error('مش قادر يحسب');
      return K.db.ref('g/phoneIdx/' + h).transaction(function (cur) {
        if (cur === null) return me().uid;
        if (cur === me().uid) return me().uid;
        return;
      }).then(function (res) {
        if (!res.committed) throw new Error('الرقم ده متسجل لحساب تاني');
        return K.db.ref('g/users/' + me().uid + '/ph').set({ h: h, ts: Date.now() });
      });
    }).then(function () {
      K.state.hasPhone = true;
      $('set-phone').value = '';
      st.textContent = 'اتحفظ ✓ الرقم مش متخزن، بس بصمته';
      st.className = 'un-state ok';
      K.toast('رقمك اتسجل');
    }).catch(function (e) {
      st.textContent = (e && e.message) || K.codeOf(e);
      st.className = 'un-state bad';
    });
  };

  $('set-logout').onclick = function () {
    if (confirm('تسجيل الخروج من الحساب؟')) K.signOut();
  };
}

/* ---------- تعديل البروفايل ---------- */
function wireProfileEdit() {
  $('set-av-btn').onclick = function () { $('set-av-input').click(); };
  $('set-av-input').onchange = function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    var st = $('set-prof-state');
    st.textContent = 'بنجهّز الصورة...'; st.className = 'un-state';
    K.compress(f).then(function (d) {
      if (!d) { st.textContent = 'الصورة مش قابلة للقراءة'; st.className = 'un-state bad'; return; }
      return K.db.ref('g/users/' + me().uid).update({ photo: d }).then(function () {
        K.state.profile.photo = d;
        $('set-av').src = d;
        $('me-photo').src = d;
        K.state.profiles[me().uid] = K.state.profile;
        st.textContent = 'الصورة اتغيرت ✓';
        st.className = 'un-state ok';
      });
    }).catch(function (e2) {
      st.textContent = 'مش قادر يحفظ: ' + K.codeOf(e2);
      st.className = 'un-state bad';
    });
  };

  $('set-name-save').onclick = function () {
    var nm = $('set-name').value.trim();
    var st = $('set-prof-state');
    if (nm.length < 2) { st.textContent = 'الاسم قصير'; st.className = 'un-state bad'; return; }
    st.textContent = 'بيتحفظ...'; st.className = 'un-state';
    K.db.ref('g/users/' + me().uid).update({ name: nm, nl: nm.toLowerCase() }).then(function () {
      K.state.profile.name = nm;
      K.state.profile.nl = nm.toLowerCase();
      K.state.profiles[me().uid] = K.state.profile;
      $('me-name').textContent = nm;
      $('set-me').textContent = nm + '  ·  @' + (K.state.profile.un || '');
      st.textContent = 'الاسم اتغير ✓';
      st.className = 'un-state ok';
      renderFriends(); renderSearch(); renderChats();
    }).catch(function (e2) {
      st.textContent = 'مش قادر يحفظ: ' + K.codeOf(e2);
      st.className = 'un-state bad';
    });
  };
}

/* ---------- استيراد جهات الاتصال ---------- */
function parseVcf(text) {
  var out = [], seen = {};
  var cards = String(text || '').split(/BEGIN:VCARD/i);
  cards.forEach(function (card) {
    if (!/END:VCARD/i.test(card)) return;
    var nameM = card.match(/\nFN[^:\n]*:([^\r\n]+)/i);
    var name = nameM ? nameM[1].trim() : '';
    var re = /TEL[^:\n]*:([+\d\s\-().]+)/gi, m;
    while ((m = re.exec(card))) {
      var raw = m[1].replace(/[^\d+]/g, '');
      if (raw.replace(/\D/g, '').length < 7) continue;
      if (seen[raw]) continue;
      seen[raw] = 1;
      out.push({ num: raw, name: name });
    }
  });
  return out;
}

function importContacts(file) {
  var out = $('contacts-out');
  out.innerHTML = '<div class="empty">بندوّر...</div>';
  var fr = new FileReader();
  fr.onload = function () {
    var list = parseVcf(fr.result);
    if (!list.length) {
      out.innerHTML = '<div class="empty">الملف مفيهوش أرقام.</div>';
      return;
    }
    var hits = [], miss = 0, done = 0;
    list.forEach(function (c) {
      var num = normPhone(c.num, null);
      phoneHash(num).then(function (h) {
        if (!h) return null;
        return K.db.ref('g/phoneIdx/' + h).once('value');
      }).then(function (snap) {
        var uid = snap && snap.val();
        if (uid && uid !== me().uid) hits.push({ uid: uid, name: c.name });
        else miss++;
      }).catch(function () { miss++; }).then(function () {
        if (++done === list.length) paint();
      });
    });
    function paint() {
      var uniq = {}, rows = [];
      hits.forEach(function (h) { if (!uniq[h.uid]) { uniq[h.uid] = 1; rows.push(h); } });
      if (!rows.length) {
        out.innerHTML = '<div class="empty">مفيش حد من أرقامك مسجل هنا لسه.<br>(' + list.length + ' رقم اتفحص)</div>';
        return;
      }
      Promise.all(rows.map(function (r) { return getProfile(r.uid); })).then(function (ps) {
        out.innerHTML = '<div class="sec-title">' + rows.length + ' من أرقامك هنا</div>' +
          rows.map(function (r, i) {
            return '<div class="row" data-uid="' + esc(r.uid) + '">' +
              '<img class="av" src="' + avUrl(ps[i]) + '" alt="">' +
              '<div class="info"><div class="nm">' + esc(ps[i].name) + '</div>' +
              '<div class="sub">@' + esc(ps[i].un || '') + (r.name ? '  ·  ' + esc(r.name) : '') + '</div></div>' +
              '<div class="act"><button class="mini">فتح</button></div></div>';
          }).join('');
        wireRows(out);
      });
    }
  };
  fr.onerror = function () { out.innerHTML = '<div class="empty">مش قادر يقرأ الملف.</div>'; };
  fr.readAsText(file);
}

function wireContacts() {
  var b = $('btn-contacts');
  if (!b) return;
  b.onclick = function () { $('contacts-input').click(); };
  $('contacts-input').onchange = function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) importContacts(f);
  };
}

K.wireProfileEdit = wireProfileEdit;
K.wireContacts = wireContacts;
K.parseVcf = parseVcf;
K.openProfile = openProfile;
K.wireProfile = wireProfile;
K.wireSettings = wireSettings;
K.getProfile = getProfile;
K.avUrl = avUrl;
})();


function savePv(k, v, msg) {
  db.ref('g/users/' + me().uid + '/pv/' + k).set(v).then(function () {
    K.state.profiles = {};
    K.toast(msg);
  }).catch(function (e) { K.toast('مش قادر: ' + K.codeOf(e)); });
}

K.openReport = openReport;
