/* KHAROBA CHAT — الجزء الثالث: المحادثة، الصور، المجموعات، استيراد أوضة العيلة */
(function () {
'use strict';
var K = window.KHAROBA, db = K.db, $ = K.$, esc = K.esc;
var me = function () { return K.state.me; };

/* ---------- فتح محادثة ---------- */
K.openChat = function (cid) {
  var st = K.state;
  var known = (st.chats[cid] && st.chats[cid].members) || null;
  var members = known ? Object.keys(known) : (st.pendingMembers || [me().uid]);
  st.chat = { cid: cid, members: members };

  $('chat-name').textContent = '...';
  $('chat-sub').textContent = members.length > 2 ? (members.length + ' أعضاء') : '';
  $('msgs').innerHTML = '';
  K.show('scr-chat');
  $('input').value = '';
  $('input').focus();

  if (st.chats[cid] && st.chats[cid].type === 'group') {
    $('chat-name').textContent = (st.chats[cid].meta && st.chats[cid].meta.name) || 'مجموعة';
  } else {
    var other = members.filter(function (u) { return u !== me().uid; })[0];
    if (other) K.getProfile(other).then(function (p) {
      $('chat-name').textContent = p.name;
      $('chat-sub').textContent = '@' + (p.un || '');
    });
  }

  var headTitle = document.querySelector('.chat-title');
  if (headTitle) {
    headTitle.onclick = function () {
      var c = K.state.chats[cid];
      if (c && c.type === 'group') openGroupInfo(cid);
    };
  }
  if (st.chatRef) { st.chatRef.off(); st.chatRef = null; }
  var ref = db.ref('g/chats/' + cid + '/msgs').limitToLast(300);
  st.chatRef = ref;
  ref.on('child_added', function (snap) {
    if (!st.chat || st.chat.cid !== cid) return;
    addMsg(snap.key, snap.val());
  }, function (e) {
    if (K.codeOf(e) === 'PERMISSION_DENIED') {
      $('msgs').innerHTML = '<div class="empty">مش قادر يفتح الرسايل. لو ده أول مرة، محتاج قواعد g/ تتفتح في Firebase.</div>';
    } else {
      K.toast('خطأ في تحميل الرسايل: ' + K.codeOf(e));
    }
  });
};

function addMsg(id, m) {
  if (!m) return;
  if (document.getElementById('m-' + id)) return;
  if (m.sys) {
    var sd = document.createElement('div');
    sd.className = 'sys-line';
    sd.id = 'm-' + id;
    sd.textContent = m.t || '';
    var box0 = $('msgs');
    box0.appendChild(sd);
    box0.scrollTop = box0.scrollHeight;
    return;
  }
  var mine = m.from === me().uid;
  var div = document.createElement('div');
  div.className = 'bub' + (mine ? ' me' : '');
  div.id = 'm-' + id;
  var html = '';
  var isGroup = K.state.chat && K.state.chat.members.length > 2;
  if (!mine && isGroup && m.fn) html += '<div class="who">' + esc(m.fn) + '</div>';
  if (m.img) html += '<img class="pic" src="' + m.img + '" alt="">';
  if (m.t) html += '<div class="txt">' + esc(m.t) + '</div>';
  html += '<div class="t">' + esc(K.fmt(m.ts)) + '</div>';
  div.innerHTML = html;
  var pic = div.querySelector('.pic');
  if (pic) pic.onclick = function () { openLight(pic.src); };
  var box = $('msgs');
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

function openLight(src) {
  $('lightbox-img').src = src;
  $('lightbox').classList.remove('hidden');
}

/* ---------- إنشاء المحادثة لو مش موجودة ---------- */
function ensureChat(cid, members) {
  return db.ref('g/chats/' + cid).once('value').then(function (s) {
    if (s.exists()) return null;
    var mem = {};
    members.forEach(function (u) { mem[u] = true; });
    return db.ref('g/chats/' + cid).set({
      members: mem, type: members.length > 2 ? 'group' : 'dm', ts: Date.now()
    });
  }).then(function () {
    var up = {}, now = Date.now();
    members.forEach(function (u) { up['g/userChats/' + u + '/' + cid] = { ts: now }; });
    return db.ref().update(up);
  });
}

/* ---------- الإرسال ---------- */
function canSendTo(other) {
  return db.ref('g/users/' + other).once('value').then(function (s) {
    var p = s.val() || {};
    if (p.blk && p.blk[me().uid]) return { ok: false, why: 'مش قادر تبعت رسالة للشخص ده.' };
    var pv = (p.pv && p.pv.msg) || 'all';
    if (pv === 'contacts' && !(p.ct && p.ct[me().uid])) {
      return { ok: false, why: 'الشخص ده بيقبل رسايل من اللي كلمهم بس.' };
    }
    return { ok: true };
  }).catch(function () { return { ok: true }; });
}

function sendMsg(text, img) {
  var st = K.state;
  if (!st.chat) return;
  var cid = st.chat.cid, members = st.chat.members;
  if (!members.length) members = [me().uid];
  var other = members.length === 2 ? members.filter(function (u) { return u !== me().uid; })[0] : null;

  if (other && (K.state.blocked || {})[other]) {
    K.toast('محظور: الغِ الحظر الأول من الإعدادات.');
    return;
  }

  var gate = other ? canSendTo(other) : Promise.resolve({ ok: true });

  gate.then(function (res) {
    if (!res.ok) { K.toast(res.why); return; }
    var payload = { from: me().uid, fn: st.profile.name, ts: Date.now() };
    if (text) payload.t = text;
    if (img) payload.img = img;
    return ensureChat(cid, members).then(function () {
      return db.ref('g/chats/' + cid + '/msgs').push(payload);
    }).then(function () {
      return db.ref('g/chats/' + cid + '/meta').update({
        last: { t: text || '📷 صورة', ts: Date.now(), from: me().uid }
      });
    }).then(function () {
      if (other) db.ref('g/users/' + me().uid + '/ct/' + other).set(true).catch(function () {});
    });
  }).catch(function (e) {
    K.toast('الرسالة مابعتتش: ' + K.codeOf(e));
  });
}

function wireChat() {
  $('chat-back').onclick = function () {
    if (K.state.chatRef) { K.state.chatRef.off(); K.state.chatRef = null; }
    K.state.chat = null;
    K.show('scr-home');
  };
  $('btn-send').onclick = function () {
    var v = $('input').value.trim();
    if (!v) return;
    $('input').value = '';
    sendMsg(v, null);
  };
  $('input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); $('btn-send').click(); }
  });
  $('btn-img').onclick = function () { $('img-input').click(); };
  $('img-input').onchange = function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    K.toast('بنجهّز الصورة...');
    compress(f).then(function (d) {
      if (!d) { K.toast('الصورة مش قابلة للقراءة'); return; }
      sendMsg('', d);
    });
  };
  $('lightbox').onclick = function () { $('lightbox').classList.add('hidden'); };
  wireGroupSheet();
}

function compress(file) {
  return new Promise(function (res) {
    var r = new FileReader();
    r.onload = function () {
      var im = new Image();
      im.onload = function () {
        var max = 1000, w = im.width, h = im.height;
        if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
        else if (h >= w && h > max) { w = Math.round(w * max / h); h = max; }
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(im, 0, 0, w, h);
        var q = 0.72, d = c.toDataURL('image/jpeg', q);
        while (d.length > 430000 && q > 0.35) { q -= 0.1; d = c.toDataURL('image/jpeg', q); }
        res(d);
      };
      im.onerror = function () { res(null); };
      im.src = r.result;
    };
    r.onerror = function () { res(null); };
    r.readAsDataURL(file);
  });
}

/* ---------- المجموعات ---------- */
function loadGroups() {
  db.ref('g/userChats/' + me().uid).on('value', function () { renderGroups(); });
}

function renderGroups() {
  var rows = [];
  var cids = Object.keys(K.state.chats);
  var pending = cids.length;
  var out = $('groups-list');
  if (!pending) { out.innerHTML = ''; $('groups-empty').classList.remove('hidden'); return; }
  cids.forEach(function (cid) {
    var c = K.state.chats[cid];
    if (c.type !== 'group') { if (--pending === 0) paint(); return; }
    rows.push({
      cid: cid,
      title: (c.meta && c.meta.name) || 'مجموعة',
      sub: (Object.keys(c.members || {}).length) + ' أعضاء'
    });
    if (--pending === 0) paint();
  });
  function paint() {
    rows.sort(function (a, b) { return a.title.localeCompare(b.title, 'ar'); });
    $('groups-empty').classList.toggle('hidden', rows.length > 0);
    out.innerHTML = rows.map(function (r) {
      return '<div class="row" data-cid="' + esc(r.cid) + '">' +
        '<img class="av" src="' + K.avUrl({ name: r.title }) + '" alt="">' +
        '<div class="info"><div class="nm">' + esc(r.title) + '</div>' +
        '<div class="sub">' + esc(r.sub) + '</div></div></div>';
    }).join('');
    Array.prototype.forEach.call(out.querySelectorAll('.row'), function (el) {
      el.onclick = function () { K.openChat(el.dataset.cid); };
    });
  }
}

function wireGroups() {
  $('btn-newgroup').onclick = function () {
    $('sheet').classList.remove('hidden');
    $('g-name').value = '';
    $('g-err').classList.add('hidden');
    var uids = Object.keys(K.state.friends);
    var pick = $('g-pick');
    if (!uids.length) { pick.innerHTML = '<div class="empty">مفيش أصدقاء لسه. اعمل أصدقاء الأول.</div>'; return; }
    Promise.all(uids.map(function (u) { return K.getProfile(u); })).then(function (ps) {
      pick.innerHTML = uids.map(function (u, i) {
        return '<div class="row" data-uid="' + esc(u) + '">' +
          '<img class="av" src="' + K.avUrl(ps[i]) + '" alt="">' +
          '<div class="info"><div class="nm">' + esc(ps[i].name) + '</div>' +
          '<div class="sub">@' + esc(ps[i].un || '') + '</div></div></div>';
      }).join('');
      Array.prototype.forEach.call(pick.querySelectorAll('.row'), function (el) {
        el.onclick = function () { el.classList.toggle('on'); };
      });
    });
  };
  $('g-cancel').onclick = function () { $('sheet').classList.add('hidden'); };
  $('g-create').onclick = function () {
    var name = $('g-name').value.trim();
    var err = $('g-err');
    err.classList.add('hidden');
    if (name.length < 2) { err.textContent = 'اكتب اسم المجموعة'; err.classList.remove('hidden'); return; }
    var picked = Array.prototype.map.call($('g-pick').querySelectorAll('.row.on'), function (el) { return el.dataset.uid; });
    if (!picked.length) { err.textContent = 'اختار عضو واحد على الأقل'; err.classList.remove('hidden'); return; }
    var cid = 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var members = [me().uid].concat(picked);
    var mem = {};
    members.forEach(function (u) { mem[u] = (u === me().uid) ? 'owner' : 'member'; });
    db.ref('g/chats/' + cid).set({
      members: mem, type: 'group', ts: Date.now(),
      meta: { name: name, owner: me().uid, last: { t: 'اتعملت المجموعة', ts: Date.now(), from: me().uid } }
    }).then(function () {
      var up = {}, now = Date.now();
      members.forEach(function (u) { up['g/userChats/' + u + '/' + cid] = { ts: now }; });
      return db.ref().update(up);
    }).then(function () {
      $('sheet').classList.add('hidden');
      K.state.pendingMembers = members;
      K.openChat(cid);
    }).catch(function (e) {
      err.textContent = 'مش قادر يعمل المجموعة: ' + K.codeOf(e);
      err.classList.remove('hidden');
    });
  };
  $('btn-import').onclick = importLegacy;
}

/* ---------- استيراد أوضة العيلة ---------- */
function sha(str) {
  if (!(self.crypto && self.crypto.subtle)) return Promise.resolve(null);
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (b) {
    return Array.prototype.map.call(new Uint8Array(b), function (x) {
      return ('0' + x.toString(16)).slice(-2);
    }).join('');
  }).catch(function () { return null; });
}

function phoneCandidates(raw) {
  var s = String(raw || '').replace(/[^\d+]/g, '');
  var out = [s];
  var digits = s.replace(/\D/g, '');
  if (digits) out.push('+' + digits);
  if (/^0/.test(digits)) out.push('+20' + digits.replace(/^0+/, ''));
  if (/^20/.test(digits)) out.push('+' + digits);
  return out.filter(function (v, i) { return v && out.indexOf(v) === i; });
}

function importLegacy() {
  var btn = $('btn-import');
  btn.disabled = true; btn.textContent = 'بيستورد...';
  var room = self.KHAROBA_CONFIG.legacyRoom;
  db.ref('rooms/' + room + '/users').once('value').then(function (snap) {
    var users = snap.val() || {};
    var phones = Object.keys(users);
    if (!phones.length) throw new Error('أوضة العيلة فاضية أو مش موجودة');
    var found = [], names = [];
    var jobs = phones.map(function (ph) {
      var nm = (users[ph] && users[ph].name) || ph;
      names.push(nm);
      var cands = phoneCandidates(ph);
      return Promise.all(cands.map(function (c) { return sha(c); })).then(function (hs) {
        var hs2 = hs.filter(Boolean);
        return Promise.all(hs2.map(function (h) {
          return db.ref('g/phoneIdx/' + h).once('value').then(function (s) { return s.val(); });
        })).then(function (uids) {
          uids.forEach(function (u) { if (u && found.indexOf(u) < 0) found.push(u); });
        });
      });
    });
    return Promise.all(jobs).then(function () {
      if (found.indexOf(me().uid) < 0) found.push(me().uid);
      var cid = 'glegacy' + Date.now().toString(36);
      var mem = {};
      found.forEach(function (u) { mem[u] = true; });
      return db.ref('g/chats/' + cid).set({
        members: mem, type: 'group', ts: Date.now(),
        meta: {
          name: 'عيلة خروبة', owner: me().uid, legacy: room,
          roster: names.slice(0, 100),
          last: { t: 'أوضة العيلة اتحولت لمجموعة', ts: Date.now(), from: me().uid }
        }
      }).then(function () {
        var up = {}, now = Date.now();
        found.forEach(function (u) { up['g/userChats/' + u + '/' + cid] = { ts: now }; });
        return db.ref().update(up);
      }).then(function () {
        return { cid: cid, matched: found.length, total: phones.length };
      });
    });
  }).then(function (res) {
    btn.disabled = false; btn.textContent = 'استيراد أوضة العيلة';
    K.toast('اتعملت المجموعة: ' + res.matched + ' من ' + res.total + ' عضو ليهم حساب هنا');
    K.state.pendingMembers = null;
    K.openChat(res.cid);
  }).catch(function (e) {
    btn.disabled = false; btn.textContent = 'استيراد أوضة العيلة';
    K.toast('الاستيراد ماحصلش: ' + (e.message || K.codeOf(e)));
  });
}
K.compress = compress;
/* ---------- معلومات المجموعة والأدوار ---------- */
function sysMsg(cid, text) {
  db.ref('g/chats/' + cid + '/msgs').push({ sys: true, t: text, ts: Date.now() }).catch(function () {});
}

function openGroupInfo(cid) {
  var c = K.state.chats[cid] || {};
  var members = c.members || {};
  $('grp-name').textContent = (c.meta && c.meta.name) || 'المجموعة';
  var uids = Object.keys(members);
  var myRole = members[me().uid];
  var canManage = (myRole === 'owner' || myRole === 'admin');
  $('grp-add-wrap').classList.toggle('hidden', !canManage);
  $('grp-state').textContent = '';
  $('grp-state').className = 'un-state';
  $('group-sheet').classList.remove('hidden');

  Promise.all(uids.map(function (u) { return K.getProfile(u); })).then(function (ps) {
    $('grp-members').innerHTML = uids.map(function (u, i) {
      var role = members[u] || 'member';
      var label = role === 'owner' ? 'المالك' : (role === 'admin' ? 'مشرف' : 'عضو');
      var badge = '<span class="role-badge ' + role + '">' + label + '</span>';
      var acts = '';
      if (u !== me().uid) {
        if (myRole === 'owner' && role !== 'owner') {
          acts += '<button class="mini gray" data-a="role" data-u="' + esc(u) + '">' + (role === 'admin' ? 'شيل الإشراف' : 'خليه مشرف') + '</button>';
        }
        if (canManage) {
          acts += '<button class="mini red" data-a="kick" data-u="' + esc(u) + '">إزالة</button>';
        }
      }
      return '<div class="row"><img class="av" src="' + K.avUrl(ps[i]) + '" alt="">' +
        '<div class="info"><div class="nm">' + esc(ps[i].name) + badge + '</div>' +
        '<div class="sub">@' + esc(ps[i].un || '') + '</div></div>' +
        '<div class="act">' + acts + '</div></div>';
    }).join('');
    Array.prototype.forEach.call($('grp-members').querySelectorAll('button'), function (b) {
      b.onclick = function () {
        var u = b.dataset.u;
        if (b.dataset.a === 'kick') {
          if (!confirm('تشيل العضو من المجموعة؟')) return;
          db.ref('g/chats/' + cid + '/members/' + u).remove().then(function () {
            db.ref('g/userChats/' + u + '/' + cid).remove().catch(function () {});
            sysMsg(cid, (K.state.profile.name) + ' شال عضو من المجموعة');
            K.toast('اتشال');
            openGroupInfo(cid);
          }).catch(function (e) { K.toast(K.codeOf(e)); });
        } else if (b.dataset.a === 'role') {
          var newRole = (members[u] === 'admin') ? 'member' : 'admin';
          db.ref('g/chats/' + cid + '/members/' + u).set(newRole).then(function () {
            sysMsg(cid, (K.state.profile.name) + (newRole === 'admin' ? ' خلّى عضو مشرف' : ' شال الإشراف عن عضو'));
            openGroupInfo(cid);
          }).catch(function (e) { K.toast(K.codeOf(e)); });
        }
      };
    });
  });

  $('grp-add-btn').onclick = function () {
    var un = String($('grp-add').value || '').trim().replace(/^@/, '').toLowerCase();
    var st = $('grp-state');
    if (un.length < 3) { st.textContent = 'اكتب اسم المستخدم'; st.className = 'un-state bad'; return; }
    st.textContent = 'بندوّر...'; st.className = 'un-state';
    db.ref('g/usernames/' + un).once('value').then(function (snap) {
      var uid = snap.val();
      if (!uid) throw new Error('مفيش حد بالاسم ده');
      if (members[uid]) throw new Error('العضو ده موجود بالفعل');
      return db.ref('g/users/' + uid + '/pv').once('value').then(function (ps) {
        var g = (ps.val() || {}).grp || 'all';
        if (g === 'none') throw new Error('الشخص ده مش بيقبل إضافة للجروبات');
        if (g !== 'contacts') return db.ref('g/chats/' + cid + '/members/' + uid).set('member');
        return db.ref('g/users/' + uid + '/ct/' + me().uid).once('value').then(function (c) {
          if (!c.exists()) throw new Error('الشخص ده بيقبل الإضافة من اللي كلمهم بس');
          return db.ref('g/chats/' + cid + '/members/' + uid).set('member');
        });
      }).then(function () {
        return db.ref('g/userChats/' + uid + '/' + cid).set({ ts: Date.now() });
      }).then(function () {
        return K.getProfile(uid);
      }).then(function (p) {
        sysMsg(cid, (K.state.profile.name) + ' ضاف ' + p.name);
        $('grp-add').value = '';
        st.textContent = 'اتضاف ✓';
        st.className = 'un-state ok';
        openGroupInfo(cid);
      });
    }).catch(function (e) {
      st.textContent = (e && e.message) || K.codeOf(e);
      st.className = 'un-state bad';
    });
  };
}

function wireGroupSheet() {
  var c = $('grp-close');
  if (c) c.onclick = function () { $('group-sheet').classList.add('hidden'); };
  var sh = $('group-sheet');
  if (sh) sh.onclick = function (e) { if (e.target === this) this.classList.add('hidden'); };
}

K.openGroupInfo = openGroupInfo;
K.wireGroupSheet = wireGroupSheet;
K.wireChat = wireChat;
K.wireGroups = wireGroups;
K.loadGroups = loadGroups;
})();


/* زرار الخيارات في رأس الشات: بروفايل الطرف التاني (فيه إبلاغ وحظر) */
(function () {
  var b = document.getElementById('chat-more');
  if (!b) return;
  b.onclick = function () {
    var st = K.state;
    if (!st.chat) return;
    var mem = st.chat.members || [];
    var other = mem.length === 2 ? mem.filter(function (u) { return u !== me().uid; })[0] : null;
    if (other) K.openProfile(other);
    else K.toast('الإبلاغ متاح من بروفايل العضو');
  };
})();
