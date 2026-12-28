/* KHAROBA CHAT — النواة العالمية | الجزء الأول: الأدوات، الدخول، إنشاء الحساب */
(function () {
'use strict';

var CFG = self.KHAROBA_CONFIG;
var K = {};

/* ---------- أدوات ---------- */
K.$ = function (id) { return document.getElementById(id); };
K.esc = function (s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};
K.toast = function (m) {
  var t = K.$('toast'); t.textContent = m; t.classList.remove('hidden');
  clearTimeout(t._h); t._h = setTimeout(function () { t.classList.add('hidden'); }, 3400);
};
K.show = function (id) {
  ['boot', 'scr-auth', 'scr-onboard', 'scr-setup', 'scr-home', 'scr-chat'].forEach(function (s) {
    var el = K.$(s); if (el) el.classList.toggle('hidden', s !== id);
  });
  var nav = K.$('bottom-nav');
  if (nav) nav.classList.toggle('hidden', id !== 'scr-home');
};
K.fmt = function (ts) {
  if (!ts) return '';
  var d = new Date(ts), h = d.getHours(), m = d.getMinutes();
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
};
K.codeOf = function (e) { return (e && (e.code || e.message)) || 'خطأ غير معروف'; };

/* ---------- Firebase ---------- */
firebase.initializeApp(CFG.firebase);
var auth = firebase.auth();
var db = firebase.database();
try { auth.languageCode = 'ar'; } catch (e) {}

K.state = {
  me: null, profile: null, chat: null,
  friends: {}, reqs: {}, sent: {}, profiles: {},
  chats: {}, groups: {}, results: []
};

/* ---------- دول ومفاتيح ---------- */
var COUNTRIES = [
  ['مصر', '20'], ['السعودية', '966'], ['الإمارات', '971'], ['الكويت', '965'], ['قطر', '974'],
  ['البحرين', '973'], ['عمان', '968'], ['الأردن', '962'], ['لبنان', '961'], ['سوريا', '963'],
  ['فلسطين', '970'], ['العراق', '964'], ['اليمن', '967'], ['السودان', '249'], ['ليبيا', '218'],
  ['تونس', '216'], ['الجزائر', '213'], ['المغرب', '212'], ['موريتانيا', '222'], ['الصومال', '252'],
  ['جيبوتي', '253'], ['تركيا', '90'], ['إيران', '98'], ['باكستان', '92'], ['الهند', '91'],
  ['بنغلاديش', '880'], ['إندونيسيا', '62'], ['ماليزيا', '60'], ['الفلبين', '63'], ['أفغانستان', '93'],
  ['نيجيريا', '234'], ['كينيا', '254'], ['إثيوبيا', '251'], ['جنوب أفريقيا', '27'], ['غانا', '233'],
  ['المملكة المتحدة', '44'], ['ألمانيا', '49'], ['فرنسا', '33'], ['إيطاليا', '39'], ['إسبانيا', '34'],
  ['هولندا', '31'], ['بلجيكا', '32'], ['السويد', '46'], ['النرويج', '47'], ['الدنمارك', '45'],
  ['سويسرا', '41'], ['النمسا', '43'], ['روسيا', '7'], ['أوكرانيا', '380'], ['رومانيا', '40'],
  ['اليونان', '30'], ['البرتغال', '351'], ['أمريكا', '1'], ['كندا', '1'], ['المكسيك', '52'],
  ['البرازيل', '55'], ['الأرجنتين', '54'], ['أستراليا', '61'], ['نيوزيلندا', '64'], ['الصين', '86'],
  ['اليابان', '81'], ['كوريا الجنوبية', '82'], ['تايلاند', '66'], ['فيتنام', '84'], ['سنغافورة', '65']
];

function buildDial() {
  var sel = K.$('dial'), html = '';
  COUNTRIES.forEach(function (c, i) {
    html += '<option value="' + c[1] + '"' + (i === 0 ? ' selected' : '') + '>' +
      K.esc(c[0]) + ' +' + c[1] + '</option>';
  });
  sel.innerHTML = html;
}


var RULES_TEXT = "{\n  \"rules\": {\n    \".read\": false,\n    \".write\": false,\n    \"rooms\": {\n      \"$room\": {\n        \"users\": {\n          \"$phone\": {\n            \".read\": true,\n            \".write\": true\n          }\n        },\n        \"dm\": {\n          \"$pair\": {\n            \".read\": true,\n            \".write\": true\n          }\n        },\n        \"status\": {\n          \"$phone\": {\n            \".read\": true,\n            \".write\": true\n          }\n        },\n        \"groups\": {\n          \"$gid\": {\n            \".read\": true,\n            \".write\": true\n          }\n        }\n      }\n    },\n    \"g\": {\n      \"users\": {\n        \".read\": \"auth != null\",\n        \".indexOn\": [\n          \"nl\"\n        ],\n        \"$uid\": {\n          \".write\": \"auth != null && auth.uid == $uid\"\n        }\n      },\n      \"usernames\": {\n        \".read\": \"auth != null\",\n        \"$un\": {\n          \".write\": \"auth != null && (!data.exists() || data.val() == auth.uid)\"\n        }\n      },\n      \"phoneIdx\": {\n        \".read\": \"auth != null\",\n        \"$h\": {\n          \".write\": \"auth != null && (!data.exists() || data.val() == auth.uid)\"\n        }\n      },\n      \"freq\": {\n        \"$uid\": {\n          \".read\": \"auth != null && auth.uid == $uid\",\n          \"$from\": {\n            \".write\": \"auth != null && (auth.uid == $from || auth.uid == $uid)\"\n          }\n        }\n      },\n      \"freqSent\": {\n        \"$uid\": {\n          \".read\": \"auth != null && auth.uid == $uid\",\n          \".write\": \"auth != null && auth.uid == $uid\"\n        }\n      },\n      \"friendList\": {\n        \"$uid\": {\n          \".read\": \"auth != null && auth.uid == $uid\",\n          \"$other\": {\n            \".write\": \"auth != null && (auth.uid == $uid || root.child('g/freq/' + auth.uid + '/' + $uid).exists())\"\n          }\n        }\n      },\n      \"userChats\": {\n        \"$uid\": {\n          \".read\": \"auth != null && auth.uid == $uid\",\n          \"$cid\": {\n            \".write\": \"auth != null && (auth.uid == $uid || root.child('g/chats/' + $cid + '/members/' + auth.uid).exists())\"\n          }\n        }\n      },\n      \"chats\": {\n        \"$cid\": {\n          \".read\": \"auth != null && data.child('members').child(auth.uid).exists()\",\n          \".write\": \"auth != null && (data.child('members').child(auth.uid).exists() || (!data.exists() && newData.child('members').child(auth.uid).exists()))\"\n        }\n      }\n    }\n  }\n}\n";

function showSetup() {
  var pre = K.$('rules-text');
  if (pre) pre.textContent = RULES_TEXT;
  K.show('scr-setup');
}

/* ---------- رسائل الأخطاء ---------- */
var ERR = {
  'auth/invalid-phone-number': 'الرقم مش صحيح. اكتبه من غير صفر في الأول ومن غير مفتاح الدولة (المفتاح متحدد فوق).',
  'auth/missing-phone-number': 'اكتب رقم الموبايل الأول.',
  'auth/too-many-requests': 'محاولات كتير من نفس الجهاز. استنى شوية وجرب تاني.',
  'auth/invalid-verification-code': 'الكود غلط. راجع الستة أرقام وجرب تاني.',
  'auth/code-expired': 'الكود انتهت مدته. اضغط «تغيير الرقم» وابعت كود جديد.',
  'auth/captcha-check-failed': 'فحص reCAPTCHA فشل. حدّث الصفحة وجرب تاني.',
  'auth/quota-exceeded': 'حد الرسايل اليومي خلص على المشروع. بكرة يرجع.',
  'auth/operation-not-allowed': 'تسجيل الدخول بالهاتف مش مفعّل في المشروع. صاحب المشروع يفعّله من Authentication ← Sign-in method ← Phone.',
  'auth/unauthorized-domain': 'الدومين ده مش مضاف في Authorized domains.',
  'auth/popup-closed-by-user': 'قفلت نافذة جوجل قبل ما تختار حسابك.',
  'auth/network-request-failed': 'النت وقع. جرب تاني.',
  'auth/admin-restricted-operation': 'التسجيل مش مفعّل في المشروع.',
  'auth/billing-not-enabled': 'رسايل SMS محتاجة تفعيل الفاتورة (Blaze) في Firebase.',
  'auth/phone-auth-requires-billing': 'رسايل SMS محتاجة تفعيل الفاتورة (Blaze) في Firebase.'
};
function errText(e) {
  var c = K.codeOf(e);
  return ERR[c] || ('حصل خطأ: ' + c);
}
function showErr(e) {
  var box = K.$('auth-err');
  box.textContent = errText(e);
  box.classList.remove('hidden');
}
function hideErr() { K.$('auth-err').classList.add('hidden'); }

/* ---------- الدخول بجوجل ---------- */
function isMobile() { return /Android|iPhone|iPad|iPod|Mobile|TWA/i.test(navigator.userAgent); }

function googleSignIn() {
  hideErr();
  var provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  if (isMobile()) {
    auth.signInWithRedirect(provider).catch(showErr);
    return;
  }
  auth.signInWithPopup(provider).catch(function (e) {
    var c = K.codeOf(e);
    if (c === 'auth/popup-blocked' || c === 'auth/operation-not-supported-in-this-environment' ||
        c === 'auth/cancelled-popup-request') {
      auth.signInWithRedirect(provider).catch(showErr);
    } else {
      showErr(e);
    }
  });
}

/* ---------- الدخول بالهاتف ---------- */
var recaptcha = null, confirmResult = null;

function phoneE164() {
  var dial = K.$('dial').value;
  var raw = K.$('phone').value.replace(/\D/g, '').replace(/^0+/, '');
  if (!raw) return '';
  return '+' + dial + raw;
}

function ensureRecaptcha() {
  if (recaptcha) return recaptcha;
  var box = K.$('recaptcha-container');
  box.innerHTML = '';
  recaptcha = new firebase.auth.RecaptchaVerifier('recaptcha-container', { size: 'invisible' });
  return recaptcha;
}

function resetRecaptcha() {
  if (recaptcha) { try { recaptcha.clear(); } catch (x) {} }
  recaptcha = null;
  try { K.$('recaptcha-container').innerHTML = ''; } catch (x) {}
}

function sendCode() {
  hideErr();
  var num = phoneE164();
  if (!num || num.length < 8) { showErr({ code: 'auth/missing-phone-number' }); return; }
  var btn = K.$('btn-sendcode');
  btn.disabled = true; btn.textContent = 'بيبعت...';
  auth.signInWithPhoneNumber(num, ensureRecaptcha()).then(function (res) {
    confirmResult = res;
    K.$('code-num').textContent = num;
    K.$('phone-box').classList.add('hidden');
    K.$('code-box').classList.remove('hidden');
    K.$('code').value = '';
    K.$('code').focus();
    btn.disabled = false; btn.textContent = 'أرسل كود التحقق';
  }).catch(function (e) {
    btn.disabled = false; btn.textContent = 'أرسل كود التحقق';
    resetRecaptcha();
    showErr(e);
  });
}

function verifyCode() {
  hideErr();
  var code = K.$('code').value.replace(/\D/g, '');
  if (code.length < 4) { showErr({ code: 'auth/invalid-verification-code' }); return; }
  if (!confirmResult) { showErr({ code: 'auth/code-expired' }); return; }
  var btn = K.$('btn-verify');
  btn.disabled = true; btn.textContent = 'بيتأكد...';
  confirmResult.confirm(code).then(function () {
    btn.disabled = false; btn.textContent = 'تأكيد ودخول';
  }).catch(function (e) {
    btn.disabled = false; btn.textContent = 'تأكيد ودخول';
    showErr(e);
  });
}

/* ---------- اسم المستخدم ---------- */
function normUn(v) { return String(v || '').trim().toLowerCase().replace(/^@+/, ''); }
function validUn(v) { return /^[a-z0-9][a-z0-9_.]{2,19}$/.test(v); }

var unTimer = null, unOk = null;
function checkUsername() {
  var v = normUn(K.$('ob-user').value);
  var st = K.$('un-state');
  unOk = null;
  if (!v) { st.textContent = ''; st.className = 'un-state'; return; }
  if (!validUn(v)) {
    st.textContent = '٣ إلى ٢٠ حرف إنجليزي أو رقم أو _ أو . (يبدأ بحرف أو رقم)';
    st.className = 'un-state bad';
    return;
  }
  st.textContent = 'بنتأكد...'; st.className = 'un-state';
  clearTimeout(unTimer);
  unTimer = setTimeout(function () {
    db.ref('g/usernames/' + v).once('value').then(function (s) {
      if (normUn(K.$('ob-user').value) !== v) return;
      if (s.exists()) {
        unOk = false;
        st.textContent = '@' + v + ' محجوز. جرّب غيره.';
        st.className = 'un-state bad';
      } else {
        unOk = true;
        st.textContent = '@' + v + ' متاح ✓';
        st.className = 'un-state ok';
      }
    }).catch(function (e) {
      st.textContent = 'مش قادر يتأكد: ' + K.codeOf(e);
      st.className = 'un-state bad';
    });
  }, 350);
}

function sha256hex(str) {
  if (!(self.crypto && self.crypto.subtle)) return Promise.resolve(null);
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (x) {
      return ('0' + x.toString(16)).slice(-2);
    }).join('');
  }).catch(function () { return null; });
}

function hashPhone(num) {
  var pepper = (CFG && CFG.phonePepper) || '';
  var clean = String(num || '').replace(/[^\d+]/g, '');
  return sha256hex(pepper + '|' + clean);
}

function saveProfile() {
  var un = normUn(K.$('ob-user').value);
  var name = K.$('ob-name').value.trim();
  var errBox = K.$('ob-err');
  errBox.classList.add('hidden');
  function fail(m) { errBox.textContent = m; errBox.classList.remove('hidden'); }

  if (!validUn(un)) return fail('اسم المستخدم لازم ٣ إلى ٢٠ حرف إنجليزي أو رقم أو _ أو .');
  if (name.length < 2) return fail('اكتب الاسم اللي الناس هتشوفه.');

  var me = K.state.me;
  var btn = K.$('ob-save');
  btn.disabled = true; btn.textContent = 'بيتحفظ...';

  db.ref('g/usernames/' + un).transaction(function (cur) {
    if (cur === null) return me.uid;
    return; // محجوز
  }).then(function (res) {
    if (!res.committed) {
      btn.disabled = false; btn.textContent = 'إنشاء الحساب';
      return fail('@' + un + ' اتحجز في اللحظة دي. جرّب اسم تاني.');
    }
    var p = { un: un, nl: name.toLowerCase(), name: name, photo: me.photoURL || '', ts: Date.now() };
    return db.ref('g/users/' + me.uid).set(p).then(function () {
      if (me.phoneNumber) {
        return hashPhone(me.phoneNumber).then(function (h) {
          if (h) return db.ref('g/phoneIdx/' + h).set(me.uid);
        }).catch(function () {});
      }
    }).then(function () {
      K.state.profile = p;
      K.enterHome();
    });
  }).catch(function (e) {
    btn.disabled = false; btn.textContent = 'إنشاء الحساب';
    fail('مش قادر يحفظ: ' + K.codeOf(e));
  });
}

function prefillOnboard() {
  var me = K.state.me;
  K.$('ob-photo').src = me.photoURL || 'data:image/svg+xml;utf8,' +
    encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="86" height="86"><rect width="86" height="86" fill="#182229"/><circle cx="43" cy="34" r="16" fill="#3a4a54"/><rect x="16" y="54" width="54" height="30" rx="15" fill="#3a4a54"/></svg>');
  K.$('ob-name').value = (me.displayName || '').trim();
  var base = ((me.email || '').split('@')[0] || 'user').toLowerCase().replace(/[^a-z0-9_.]/g, '');
  if (base.length < 3) base = 'user' + (me.uid || '').slice(-4).toLowerCase().replace(/[^a-z0-9]/g, '');
  K.$('ob-user').value = base.slice(0, 16);
  checkUsername();
}

/* ---------- دخول وخروج ---------- */
function loadMyProfile() {
  var me = K.state.me;
  db.ref('g/users/' + me.uid).once('value').then(function (s) {
    var p = s.val();
    if (!p || !p.un) {
      K.$('scr-onboard').classList.remove('hidden');
      K.show('scr-onboard');
      prefillOnboard();
    } else {
      K.state.profile = p;
      K.enterHome();
    }
  }).catch(function (e) {
    if (K.codeOf(e) === 'PERMISSION_DENIED') {
      showSetup();
    } else {
      K.toast('مش قادر يحمّل حسابك: ' + K.codeOf(e));
      K.show('scr-auth');
    }
  });
}

function signOut() {
  try { auth.signOut(); } catch (e) {}
  K.state.me = null; K.state.profile = null;
  K.show('scr-auth');
}

/* ---------- التشغيل ---------- */
function boot() {
  buildDial();
  K.$('ver-line').textContent = 'v' + CFG.version + ' • النواة العالمية';
  K.$('btn-google').onclick = googleSignIn;
  K.$('btn-sendcode').onclick = sendCode;
  K.$('btn-verify').onclick = verifyCode;
  K.$('btn-back-phone').onclick = function () {
    K.$('code-box').classList.add('hidden');
    K.$('phone-box').classList.remove('hidden');
    hideErr();
  };
  K.$('btn-copy-rules').onclick = function () {
    var txt = K.$('rules-text').textContent;
    var done = function () { K.toast('اتنسخ. الصقه في Firebase Console ← Rules'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done).catch(function () { K.toast('مش قادر ينسخ، حدد النص بصباعك'); });
    } else { K.toast('حدد النص بصباعك وانسخه'); }
  };
  K.$('btn-setup-retry').onclick = function () { K.$('setup-err').classList.add('hidden'); loadMyProfile(); };
  K.$('ob-user').addEventListener('input', checkUsername);
  K.$('ob-save').onclick = saveProfile;

  auth.getRedirectResult().catch(function (e) {
    if (K.codeOf(e) !== 'auth/popup-closed-by-user') showErr(e);
  });

  auth.onAuthStateChanged(function (u) {
    K.state.me = u;
    if (!u) { K.show('scr-auth'); return; }
    loadMyProfile();
  });
}

window.KHAROBA = K;
K.db = db;
K.auth = auth;
K.signOut = signOut;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
})();
