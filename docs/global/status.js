/* KHAROBA CHAT — الحالات (ستوري ٢٤ ساعة) */
(function () {
'use strict';
var K = window.KHAROBA, db = K.db, $ = K.$, esc = K.esc;
var DAY = 24 * 60 * 60 * 1000;
var pendingImg = null;

function me() { return K.state.me; }

function age(ts) {
  var m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return 'الآن';
  if (m < 60) return 'من ' + m + ' دقيقة';
  var h = Math.floor(m / 60);
  if (h < 24) return 'من ' + h + ' ساعة';
  return 'من ' + Math.floor(h / 24) + ' يوم';
}

function fresh(st) {
  var out = {};
  Object.keys(st || {}).forEach(function (k) {
    var v = st[k];
    if (v && v.ts && (Date.now() - v.ts) < DAY) out[k] = v;
  });
  return out;
}

function mineNode() { return db.ref('g/users/' + me().uid + '/st'); }

function renderStatuses() {
  var box = $('my-status-box');
  var p = K.state.profile || {};
  mineNode().once('value').then(function (s) {
    var mine = fresh(s.val());
    var latest = Object.keys(mine).sort(function (a, b) { return mine[b].ts - mine[a].ts; })[0];
    box.innerHTML =
      '<div class="st-ring' + (latest ? '' : ' add') + '">' +
      (latest && mine[latest].img ? '<img src="' + mine[latest].img + '" alt="">' : (latest ? '✓' : '+')) +
      '</div><div class="ms-info"><div class="ms-t">حالتي</div>' +
      '<div class="ms-s">' + (latest ? age(mine[latest].ts) : 'أضف حالة تختفي بعد ٢٤ ساعة') + '</div></div>';
    box.onclick = function () {
      if (latest) openView({ name: 'حالتي', photo: p.photo, st: mine[latest] });
      else openComposer();
    };
  }).catch(function (e) {
    box.innerHTML = '<div class="ms-info"><div class="ms-t">حالتي</div><div class="ms-s">' +
      esc('مش قادر يقرأ الحالات: ' + K.codeOf(e)) + '</div></div>';
  });

  var uids = Object.keys(K.state.friends || {});
  var list = $('status-list');
  if (!uids.length) { list.innerHTML = ''; $('status-empty').classList.remove('hidden'); return; }
  Promise.all(uids.map(function (u) {
    return db.ref('g/users/' + u + '/st').once('value').then(function (s) {
      var st = fresh(s.val());
      var last = Object.keys(st).sort(function (a, b) { return st[b].ts - st[a].ts; })[0];
      return last ? { uid: u, st: st[last] } : null;
    }).catch(function () { return null; });
  })).then(function (rows) {
    var have = rows.filter(Boolean).sort(function (a, b) { return b.st.ts - a.st.ts; });
    $('status-empty').classList.toggle('hidden', have.length > 0);
    if (!have.length) { list.innerHTML = ''; return; }
    Promise.all(have.map(function (r) { return K.getProfile(r.uid); })).then(function (ps) {
      list.innerHTML = have.map(function (r, i) {
        return '<div class="row" data-i="' + i + '">' +
          '<div class="st-ring"><img src="' + K.avUrl(ps[i]) + '" alt=""></div>' +
          '<div class="info"><div class="nm">' + esc(ps[i].name) + '</div>' +
          '<div class="sub">' + esc(age(r.st.ts)) + '</div></div></div>';
      }).join('');
      Array.prototype.forEach.call(list.querySelectorAll('.row'), function (el) {
        el.onclick = function () {
          var r = have[+el.dataset.i];
          K.getProfile(r.uid).then(function (p) {
            openView({ name: p.name, photo: p.photo, st: r.st });
          });
        };
      });
    });
  });
}

function openView(o) {
  $('sv-name').textContent = o.name || '';
  $('sv-time').textContent = age(o.st.ts);
  $('sv-av').src = o.photo || K.avUrl({ name: o.name });
  if (o.st.img) { $('sv-img').src = o.st.img; $('sv-img').classList.remove('hidden'); }
  else { $('sv-img').classList.add('hidden'); $('sv-img').src = ''; }
  $('sv-text').textContent = o.st.t || '';
  $('status-view').classList.remove('hidden');
}

function openComposer() {
  pendingImg = null;
  $('st-text').value = '';
  $('st-preview').classList.add('hidden');
  $('st-preview').src = '';
  $('st-err').classList.add('hidden');
  $('status-sheet').classList.remove('hidden');
}

function wireStatus() {
  $('st-cancel').onclick = function () { $('status-sheet').classList.add('hidden'); };
  $('sv-close').onclick = function () { $('status-view').classList.add('hidden'); };
  $('status-view').onclick = function (e) {
    if (e.target === this || e.target.classList.contains('sv-body')) this.classList.add('hidden');
  };
  $('st-img-btn').onclick = function () { $('st-img-input').click(); };
  $('st-img-input').onchange = function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    K.compress(f).then(function (d) {
      if (!d) { K.toast('الصورة مش قابلة للقراءة'); return; }
      pendingImg = d;
      $('st-preview').src = d;
      $('st-preview').classList.remove('hidden');
    });
  };
  $('st-post').onclick = function () {
    var txt = $('st-text').value.trim();
    var err = $('st-err');
    err.classList.add('hidden');
    if (!txt && !pendingImg) {
      err.textContent = 'اكتب حاجة أو ضيف صورة.';
      err.classList.remove('hidden');
      return;
    }
    var sid = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    var payload = { ts: Date.now() };
    if (txt) payload.t = txt;
    if (pendingImg) payload.img = pendingImg;
    var btn = $('st-post');
    btn.disabled = true; btn.textContent = 'بيتنشر...';
    mineNode().child(sid).set(payload).then(function () {
      btn.disabled = false; btn.textContent = 'نشر الحالة';
      $('status-sheet').classList.add('hidden');
      K.toast('الحالة اتنشرت');
      renderStatuses();
      pruneMine();
    }).catch(function (e) {
      btn.disabled = false; btn.textContent = 'نشر الحالة';
      err.textContent = 'مش قادر ينشر: ' + K.codeOf(e);
      err.classList.remove('hidden');
    });
  };
}

function pruneMine() {
  mineNode().once('value').then(function (s) {
    var all = s.val() || {}, up = {};
    Object.keys(all).forEach(function (k) {
      if (!all[k] || !all[k].ts || (Date.now() - all[k].ts) >= DAY) up[k] = null;
    });
    if (Object.keys(up).length) mineNode().update(up).catch(function () {});
  }).catch(function () {});
}

K.renderStatuses = renderStatuses;
K.wireStatus = wireStatus;
})();
