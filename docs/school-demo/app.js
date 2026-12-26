/* حضور وامتحانات — نسخة تجريبية (بدون سيرفر) */
(function () {
  'use strict';

  var LS_KEY = 'school_demo_v2'; /* نسخة ٢: بقت فيها امتحانات بدرجات ودرجات طلبة */
  var LS_VIEW = 'school_demo_view';
  var LS_STUDENT = 'school_demo_student';
  var CLASS_LABEL = 'الصف الأول الثانوي — فصل أ';
  var SUBJECTS = ['اللغة العربية', 'اللغة الإنجليزية', 'الرياضيات', 'العلوم', 'الدراسات الاجتماعية', 'التربية الدينية'];
  var LATE_AFTER = 8 * 60 + 15; /* 8:15 ص */
  var AR_D = '٠١٢٣٤٥٦٧٨٩';
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var WD_SHORT = ['أحد', 'اثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];
  var WD_LONG = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  var NAMES = [
    'أحمد محمود عبد الرحمن',
    'مريم سيد إبراهيم',
    'يوسف عمرو حسن',
    'فاطمة خالد السيد',
    'عمر إبراهيم فتحي',
    'نور الهدى أحمد شعبان',
    'محمد مصطفى كامل',
    'سلمى عبد الله راشد',
    'كريم حسام الدين',
    'هبة الله طارق منصور'
  ];

  /* ---------- أدوات ---------- */
  function ar(v) { return String(v).replace(/[0-9]/g, function (d) { return AR_D[+d]; }); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function isSchoolDay(d) { return d.getDay() !== 5; } /* الجمعة بس إجازة */
  function mins(t) { var p = t.split(':'); return (+p[0]) * 60 + (+p[1]); }
  function hhmm(m) { m = Math.round(m); return pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60); }
  function nowTime() { var d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function fmtTime(t) {
    if (!t) return '—';
    var p = t.split(':'), h = +p[0], m = +p[1];
    var per = h < 12 ? 'ص' : 'م';
    var hh = h % 12; if (hh === 0) hh = 12;
    return ar(hh) + ':' + ar(pad(m)) + ' ' + per;
  }
  function fmtDate(d) { return WD_LONG[d.getDay()] + ' ' + ar(d.getDate()) + ' ' + MONTHS[d.getMonth()]; }
  function fmtDateShort(d) { return WD_SHORT[d.getDay()] + ' ' + ar(d.getDate()) + ' ' + MONTHS[d.getMonth()]; }
  function daysBetween(a, b) {
    /* فرق أيام صحيح بين تاريخين بالميلادي — من غير تأثير التوقيت الصيفي */
    var A = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    var B = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((B - A) / 86400000);
  }
  function whenLabel(diff) {
    if (diff === 0) return 'النهاردة';
    if (diff === 1) return 'بكرة';
    if (diff === 2) return 'بعد بكرة';
    if (diff > 2) return 'بعد ' + ar(diff) + ' أيام';
    return 'فات';
  }
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function daysWord(n) {
    if (n >= 3 && n <= 10) return 'أيام';
    return 'يوم';
  }
  function studentsWord(n) {
    if (n >= 3 && n <= 10) return 'طلاب';
    return 'طالب';
  }
  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function icon(name) { return '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>'; }

  /* ---------- بيانات تجريبية ---------- */
  function seedState() {
    var today = new Date();
    var students = NAMES.map(function (n, i) { return { id: 's' + (i + 1), name: n, code: 1001 + i }; });
    var attendance = {};
    var rnd = rng(20261226);

    for (var back = 45; back >= 0; back--) {
      var d = addDays(today, -back);
      if (!isSchoolDay(d)) continue;
      var key = ymd(d);
      var day = {};
      students.forEach(function (st) {
        var r = rnd(), rec;
        if (r < 0.06) {
          rec = { status: 'absent', in: null, out: null };
        } else {
          var late = r < 0.20;
          var inMin = late ? 8 * 60 + 17 + Math.floor(rnd() * 32) : 7 * 60 + 40 + Math.floor(rnd() * 33);
          var outMin = 14 * 60 + 4 + Math.floor(rnd() * 26);
          rec = { status: late ? 'late' : 'present', in: hhmm(inMin), out: hhmm(outMin) };
        }
        day[st.id] = rec;
      });
      attendance[key] = day;
    }

    /* النهاردة: جزء من الفصل متسجل والباقي لسه — عشان الديمو يبان فيه الحالتين */
    var todayKey = ymd(today);
    if (isSchoolDay(today)) {
      var partial = {};
      var times = ['07:52', '08:01', '07:58', '08:06', '08:11', '07:47'];
      students.forEach(function (st, i) {
        if (i < 6) partial[st.id] = { status: 'present', in: times[i], out: null };
        else if (i === 6) partial[st.id] = { status: 'late', in: '08:29', out: null };
        else if (i === 7) partial[st.id] = { status: 'absent', in: null, out: null };
      });
      attendance[todayKey] = partial;
    }

    /* نضمن إن يوم المتابعة فيه غياب وتأخير عشان الديمو يبان */
    var activeProbe = today;
    for (var k = 0; k < 8 && !isSchoolDay(activeProbe); k++) activeProbe = addDays(activeProbe, -1);
    var aKey = ymd(activeProbe);
    if (attendance[aKey]) {
      if (students[7]) attendance[aKey][students[7].id] = { status: 'absent', in: null, out: null };
      if (students[8]) attendance[aKey][students[8].id] = { status: 'late', in: '08:24', out: '14:10' };
    }

    var examSeeds = [
      { subject: 'الرياضيات', off: 2, time: '09:00', hall: 'قاعة ١' },
      { subject: 'اللغة العربية', off: 4, time: '10:30', hall: 'قاعة ٢' },
      { subject: 'العلوم', off: 7, time: '09:00', hall: 'قاعة ١' },
      { subject: 'اللغة الإنجليزية', off: 9, time: '11:00', hall: 'قاعة ٣' },
      { subject: 'الدراسات الاجتماعية', off: 12, time: '09:30', hall: 'قاعة ٢' }
    ];
    var exams = examSeeds.map(function (e, i) {
      return { id: 'e' + (i + 1), subject: e.subject, date: ymd(addDays(today, e.off)), time: e.time, hall: e.hall, cls: CLASS_LABEL, total: 50, done: false };
    });

    /* امتحانات فاتت (٣ جولات × ٦ مواد) + درجاتها، عشان الدرجات يكون فيها تاريخ */
    var grades = {};
    var rounds = [
      { round: 0, off: -58, total: 30 },
      { round: 1, off: -30, total: 30 },
      { round: 2, off: -9, total: 40 }
    ];
    rounds.forEach(function (r) {
      SUBJECTS.forEach(function (sub, si) {
        var id = 'p' + r.round + '-' + si;
        exams.push({
          id: id,
          subject: sub,
          date: ymd(addDays(today, r.off + si)),
          time: '09:00',
          hall: 'قاعة ' + ((si % 3) + 1),
          cls: CLASS_LABEL,
          total: r.total,
          done: true,
          round: r.round
        });
        var row = {};
        students.forEach(function (st, i) {
          var base = 0.58 + (i % 5) * 0.06 + r.round * 0.03;
          var v = Math.round(r.total * Math.min(0.98, base + rnd() * 0.22));
          row[st.id] = Math.max(Math.round(r.total * 0.35), v);
        });
        grades[id] = row;
      });
    });

    return { v: 1, seedDate: todayKey, students: students, attendance: attendance, exams: exams, grades: grades };
  }

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
  }
  function load() {
    var todayKey = ymd(new Date());
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && s.v === 1 && s.students && s.students.length) {
          if (s.seedDate === todayKey) return s;
        }
      }
    } catch (e) {}
    var fresh = seedState();
    try { localStorage.setItem(LS_KEY, JSON.stringify(fresh)); } catch (e) {}
    return fresh;
  }

  var state = load();
  var today = new Date();
  var todayKey = ymd(today);

  function activeDate() {
    var d = today;
    for (var i = 0; i < 8; i++) {
      if (isSchoolDay(d)) return d;
      d = addDays(d, -1);
    }
    return d;
  }
  var active = activeDate();
  var activeKey = ymd(active);

  var selectedId = (function () {
    try {
      var v = localStorage.getItem(LS_STUDENT);
      if (v && state.students.some(function (s) { return s.id === v; })) return v;
    } catch (e) {}
    return state.students[0].id;
  })();

  /* ---------- حسابات ---------- */
  function recFor(studentId, key) {
    var day = state.attendance[key];
    return day ? day[studentId] || null : null;
  }
  function monthStats(studentId) {
    var y = today.getFullYear(), m = today.getMonth();
    var out = { absent: 0, late: 0, present: 0, total: 0 };
    Object.keys(state.attendance).forEach(function (key) {
      var d = parseYmd(key);
      if (d.getFullYear() !== y || d.getMonth() !== m) return;
      var rec = recFor(studentId, key);
      if (!rec) return;
      out.total++;
      if (rec.status === 'absent') out.absent++;
      else if (rec.status === 'late') out.late++;
      else out.present++;
    });
    return out;
  }
  function dayCounts(key) {
    var c = { present: 0, late: 0, absent: 0, none: 0 };
    state.students.forEach(function (st) {
      var rec = recFor(st.id, key);
      if (!rec) c.none++;
      else c[rec.status]++;
    });
    return c;
  }
  function upcomingExams() {
    return state.exams.slice().sort(function (a, b) {
      return (a.date + a.time).localeCompare(b.date + b.time);
    }).filter(function (e) { return e.date >= todayKey; });
  }

  /* ---------- واجهة ولي الأمر ---------- */
  function renderParent() {
    var st = state.students.find(function (s) { return s.id === selectedId; }) || state.students[0];
    var rec = recFor(st.id, activeKey);
    var isToday = activeKey === todayKey;

    var tone = 'none', badge = 'لسه ما اتسجلش', badgeIcon = 'clock', main = 'مفيش تسجيل لسه';
    if (rec) {
      if (rec.status === 'absent') { tone = 'absent'; badge = 'غايب'; badgeIcon = 'x'; main = 'لم يحضر'; }
      else if (rec.status === 'late') { tone = 'late'; badge = 'متأخر'; badgeIcon = 'clock'; main = 'حضر الساعة ' + fmtTime(rec.in); }
      else { tone = 'present'; badge = 'حاضر'; badgeIcon = 'check'; main = 'حضر الساعة ' + fmtTime(rec.in); }
      if (rec.out) { main = 'انصرف الساعة ' + fmtTime(rec.out); }
    }

    var card = el('statusCard');
    card.setAttribute('data-state', tone);
    card.innerHTML =
      '<div class="status-top">' +
        '<div>' +
          '<div class="status-name">' + esc(st.name) + '</div>' +
          '<div class="status-sub">' + (isToday ? 'النهاردة · ' : 'آخر يوم دراسي · ') + fmtDate(active) + '</div>' +
        '</div>' +
        '<span class="status-badge" data-tone="' + tone + '">' + icon(badgeIcon) + badge + '</span>' +
      '</div>' +
      '<div class="status-main" data-tone="' + tone + '">' + main + '</div>' +
      '<div class="status-times">' +
        '<div class="time-box">' + icon('check') + '<div><small>الحضور</small><strong>' + (rec && rec.in ? fmtTime(rec.in) : '—') + '</strong></div></div>' +
        '<div class="time-box">' + icon('door') + '<div><small>الانصراف</small><strong>' + (rec && rec.out ? fmtTime(rec.out) : '—') + '</strong></div></div>' +
      '</div>';

    var ms = monthStats(st.id);
    var rate = ms.total ? Math.round(((ms.present + ms.late) / ms.total) * 100) : 0;
    el('parentTiles').innerHTML =
      tile(ms.present, 'حضور في الميعاد', 'present') +
      tile(ms.late, 'تأخير', 'late') +
      tile(ms.absent, 'غياب', 'absent') +
      tile(ar(rate) + '٪', 'نسبة الحضور', 'none');

    var pNote = el('parentTilesNote');
    var pSum = ms.present + ms.late + ms.absent;
    var pOk = pSum === ms.total;
    pNote.setAttribute('data-state', pOk ? 'ok' : 'warn');
    pNote.textContent = 'الشهر ده: ' + ar(ms.total) + ' يوم دراسي — ' +
      ar(ms.present) + ' حاضر في الميعاد + ' + ar(ms.late) + ' متأخر + ' + ar(ms.absent) + ' غايب' +
      (pOk ? ' ✓' : ' ✗ المجموع مش مطابق');

    renderNotifications(st);
    renderHistory(st);
    renderExams();
    var clsChip = el('studentClass');
    if (clsChip) clsChip.textContent = CLASS_LABEL;
  }

  function tile(num, label, tone) {
    return '<div class="tile" data-tone="' + tone + '"><span class="tile-num">' + (typeof num === 'number' ? ar(num) : num) + '</span><span class="tile-lbl">' + label + '</span></div>';
  }

  function renderNotifications(st) {
    var keys = Object.keys(state.attendance).sort().reverse();
    var items = [];
    for (var i = 0; i < keys.length && items.length < 4; i++) {
      var key = keys[i];
      if (key > todayKey) continue;
      var rec = recFor(st.id, key);
      if (!rec) continue;
      var d = parseYmd(key);
      var rel = daysBetween(d, today);
      var when = rel === 0 ? 'النهاردة' : (rel === 1 ? 'امبارح' : 'قبل ' + ar(rel) + ' أيام');
      if (rec.status === 'absent') {
        items.push({ tone: 'absent', ic: 'x', title: 'غياب — ' + fmtDateShort(d), body: 'الطالب ما حضرش ' + when });
      } else if (rec.status === 'late') {
        items.push({ tone: 'late', ic: 'clock', title: 'تأخير — ' + fmtDateShort(d), body: 'الطالب دخل ' + fmtTime(rec.in) + ' (' + when + ')' });
      }
    }
    if (!items.length) {
      el('notifList').innerHTML = '<li class="empty">مفيش إشعارات — الحضور منتظم.</li>';
      return;
    }
    el('notifList').innerHTML = items.map(function (n) {
      return '<li class="notif" data-tone="' + n.tone + '">' +
        '<span class="notif-ico">' + icon(n.ic) + '</span>' +
        '<div class="notif-body"><strong>' + n.title + '</strong><span>' + n.body + '</span></div>' +
        '</li>';
    }).join('');
  }

  function renderHistory(st) {
    var html = '';
    for (var back = 0; back < 30; back++) {
      var d = addDays(today, -back);
      var key = ymd(d);
      var rec = recFor(st.id, key);
      var tone, label;
      if (!isSchoolDay(d)) { tone = 'off'; label = 'إجازة'; }
      else if (!rec) { tone = 'none'; label = 'لسه'; }
      else if (rec.status === 'absent') { tone = 'absent'; label = 'غايب'; }
      else if (rec.status === 'late') { tone = 'late'; label = 'متأخر'; }
      else { tone = 'present'; label = 'حاضر'; }
      html += '<div class="day' + (back === 0 ? ' is-today' : '') + '" data-tone="' + tone + '" title="' + fmtDate(d) + ' — ' + label + '">' +
        '<span class="d-wd">' + WD_SHORT[d.getDay()] + '</span>' +
        '<span class="d-num">' + ar(d.getDate()) + '</span>' +
        '<span class="d-st">' + label + '</span>' +
        '</div>';
    }
    el('historyGrid').innerHTML = html;
  }

  function renderExams() {
    var list = upcomingExams();
    el('examCount').textContent = ar(list.length) + ' امتحان';
    if (!list.length) {
      el('examList').innerHTML = '<div class="empty">مفيش امتحانات قادمة متسجلة.</div>';
      return;
    }
    el('examList').innerHTML = list.map(function (e) {
      var d = parseYmd(e.date);
      var when = whenLabel(daysBetween(today, d));
      return '<div class="exam">' +
        '<div class="exam-date"><span class="e-day">' + ar(d.getDate()) + '</span><span class="e-mon">' + MONTHS[d.getMonth()] + '</span></div>' +
        '<div class="exam-body">' +
          '<h3>' + esc(e.subject) + '</h3>' +
          '<div class="exam-meta">' +
            '<span>' + icon('cal') + WD_LONG[d.getDay()] + '</span>' +
            '<span>' + icon('clock') + fmtTime(e.time) + '</span>' +
            '<span>' + icon('door') + esc(e.hall) + '</span>' +
          '</div>' +
        '</div>' +
        '<span class="pill exam-when">' + when + '</span>' +
      '</div>';
    }).join('');
  }

  /* ---------- واجهة المدرسة ---------- */
  function renderSchool() {
    var isToday = activeKey === todayKey;
    el('activeDay').textContent = fmtDate(active);
    el('activeDayNote').textContent = isToday ? 'النهاردة' : 'آخر يوم دراسي';

    var c = dayCounts(activeKey);
    el('schoolTiles').innerHTML =
      tile(c.present, 'حاضر', 'present') +
      tile(c.late, 'متأخر', 'late') +
      tile(c.absent, 'غايب', 'absent') +
      tile(c.none, 'لسه ما سجلش', 'none');

    var absent = state.students.filter(function (s) { var r = recFor(s.id, activeKey); return r && r.status === 'absent'; });
    var late = state.students.filter(function (s) { var r = recFor(s.id, activeKey); return r && r.status === 'late'; });

    el('absentList').innerHTML = absent.length
      ? absent.map(function (s) { return '<span class="chip">' + esc(s.name) + '</span>'; }).join('')
      : '<span class="empty">مفيش غياب</span>';
    el('lateList').innerHTML = late.length
      ? late.map(function (s) {
          var r = recFor(s.id, activeKey);
          return '<span class="chip">' + esc(s.name) + ' · ' + fmtTime(r.in) + '</span>';
        }).join('')
      : '<span class="empty">مفيش تأخير</span>';

    el('rosterCount').textContent = ar(state.students.length) + ' ' + studentsWord(state.students.length);

    var sNote = el('schoolTilesNote');
    var sSum = c.present + c.late + c.absent + c.none;
    var sOk = sSum === state.students.length;
    sNote.setAttribute('data-state', sOk ? 'ok' : 'warn');
    sNote.textContent = 'إجمالي الطلبة: ' + ar(state.students.length) + ' — مجموع العدّادات: ' + ar(sSum) + (sOk ? ' ✓' : ' ✗ في فرق في الحساب');

    el('roster').innerHTML = state.students.map(function (s) {
      var rec = recFor(s.id, activeKey);
      var st = rec ? rec.status : 'none';
      var badge = st === 'present' ? 'حاضر' : (st === 'late' ? 'متأخر' : (st === 'absent' ? 'غايب' : 'لسه'));
      var meta = [];
      meta.push('دخل: ' + (rec && rec.in ? fmtTime(rec.in) : '—'));
      meta.push('خرج: ' + (rec && rec.out ? fmtTime(rec.out) : '—'));
      meta.push('كود ' + ar(s.code));

      var actions;
      if (!rec) {
        actions = btn('in', s.id, 'حضور', 'btn-primary', 'check') + btn('absent', s.id, 'غياب', 'btn-absent', 'x');
      } else if (rec.status === 'absent') {
        actions = btn('in', s.id, 'حضور', 'btn-primary', 'check') + btn('clear', s.id, 'إلغاء الغياب', 'btn-ghost', 'x');
      } else if (!rec.out) {
        actions = btn('out', s.id, 'انصراف', 'btn-out', 'door') + btn('absent', s.id, 'غياب', 'btn-absent', 'x');
      } else {
        actions = '<button class="btn btn-done" type="button" disabled>' + icon('check') + 'تم الانصراف</button>' + btn('clear', s.id, 'إلغاء', 'btn-ghost', 'x');
      }

      return '<div class="student" data-state="' + st + '">' +
        '<div>' +
          '<div class="stu-name">' + esc(s.name) + '<span class="status-badge" data-tone="' + st + '">' + badge + '</span></div>' +
          '<div class="stu-meta">' + meta.map(function (m) { return '<span>' + m + '</span>'; }).join('') + '</div>' +
        '</div>' +
        '<div class="stu-actions">' + actions + '</div>' +
      '</div>';
    }).join('');
  }

  function btn(act, id, label, cls, ic) {
    return '<button class="btn ' + cls + '" type="button" data-act="' + act + '" data-id="' + id + '">' + icon(ic) + label + '</button>';
  }

  /* ---------- أحداث ---------- */
  function toast(msg) {
    var t = el('toast');
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('is-on'); }, 2400);
  }

  function liveNote(tone, title, body) {
    var n = el('liveNote');
    if (!n) return;
    n.setAttribute('data-tone', tone);
    n.innerHTML = '<span class="ln-ico">' + icon(tone === 'absent' ? 'x' : 'clock') + '</span>' +
      '<div><strong>' + esc(title) + '</strong><span>' + esc(body) + '</span></div>';
    n.classList.add('is-on');
    clearTimeout(liveNote._t);
    liveNote._t = setTimeout(function () { n.classList.remove('is-on'); }, 5200);
  }

  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem('school_demo_theme'); } catch (e) {}
    var forced = /(?:^|[?&])theme=(dark|light)/.exec(location.search);
    var dark = forced ? forced[1] === 'dark'
      : (saved ? saved === 'dark' : !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches));
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var b = el('themeBtn');
    if (!b) return;
    b.addEventListener('click', function () {
      var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      var next = isDark ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('school_demo_theme', next); } catch (e) {}
      toast(next === 'dark' ? 'الوضع الليلي اتشغل' : 'الوضع النهاري اتشغل');
    });
  }

  var currentRole = 'parent';
  var currentTab = 'attendance';

  function setView(role, tab) {
    currentRole = role === 'school' ? 'school' : 'parent';
    currentTab = (tab === 'exams' || tab === 'grades') ? tab : 'attendance';

    document.querySelectorAll('.tab').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-role') === currentRole);
    });
    document.querySelectorAll('.subtab').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-tab') === currentTab);
    });

    var shown = null;
    document.querySelectorAll('.panel').forEach(function (p) {
      var on = p.getAttribute('data-role') === currentRole && p.getAttribute('data-tab') === currentTab;
      p.hidden = !on;
      p.classList.remove('is-anim');
      if (on) shown = p;
    });
    if (shown) { void shown.offsetWidth; shown.classList.add('is-anim'); }

    try { localStorage.setItem(LS_VIEW, currentRole + '/' + currentTab); } catch (e) {}
    if (history.replaceState) history.replaceState(null, '', '#' + currentRole + '/' + currentTab);

    if (currentRole === 'parent') { renderParent(); renderGradesParent(); }
    else { renderSchool(); renderSchoolExams(); renderGradesSchool(); }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function applyAction(act, id) {
    var s = state.students.find(function (x) { return x.id === id; });
    if (!s) return;
    state.attendance[activeKey] = state.attendance[activeKey] || {};
    var day = state.attendance[activeKey];

    if (act === 'in') {
      var t = nowTime();
      var late = mins(t) > LATE_AFTER;
      day[id] = { status: late ? 'late' : 'present', in: t, out: null };
      toast(late ? 'تم تسجيل ' + s.name.split(' ')[0] + ' — متأخر ' + fmtTime(t) : 'تم تسجيل ' + s.name.split(' ')[0] + ' — حاضر ' + fmtTime(t));
      if (late) liveNote('late', 'إشعار لولي الأمر — ' + s.name.split(' ')[0], 'الطالب اتأخر ودخل ' + fmtTime(t));
    } else if (act === 'out') {
      var cur = day[id] || { status: 'present', in: nowTime(), out: null };
      cur.out = nowTime();
      day[id] = cur;
      toast('تم تسجيل انصراف ' + s.name.split(' ')[0] + ' — ' + fmtTime(cur.out));
    } else if (act === 'absent') {
      day[id] = { status: 'absent', in: null, out: null };
      toast('تم تسجيل غياب ' + s.name.split(' ')[0]);
      liveNote('absent', 'إشعار لولي الأمر — ' + s.name.split(' ')[0], 'الطالب متسجل غايب ' + fmtDate(active));
    } else if (act === 'clear') {
      delete day[id];
      toast('تم إلغاء تسجيل ' + s.name.split(' ')[0]);
    }
    save();
    renderSchool();
    renderParent();
    selfTest();
  }

  function syncStudentSelects() {
    ['studentSelect', 'studentSelectGrades'].forEach(function (id) {
      var sel = el(id);
      if (!sel) return;
      sel.innerHTML = state.students.map(function (s) {
        return '<option value="' + s.id + '"' + (s.id === selectedId ? ' selected' : '') + '>' + esc(s.name) + '</option>';
      }).join('');
      sel.value = selectedId;
    });
  }

  function bind() {
    document.querySelectorAll('.tab').forEach(function (b) {
      b.addEventListener('click', function () { setView(b.getAttribute('data-role'), currentTab); });
    });
    document.querySelectorAll('.subtab').forEach(function (b) {
      b.addEventListener('click', function () { setView(currentRole, b.getAttribute('data-tab')); });
    });

    ['studentSelect', 'studentSelectGrades'].forEach(function (id) {
      var sel = el(id);
      if (!sel) return;
      sel.addEventListener('change', function (e) {
        selectedId = e.target.value;
        try { localStorage.setItem(LS_STUDENT, selectedId); } catch (err) {}
        syncStudentSelects();
        renderParent();
        renderGradesParent();
      });
    });

    var roster = el('roster');
    if (roster) roster.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-act]');
      if (!b) return;
      applyAction(b.getAttribute('data-act'), b.getAttribute('data-id'));
    });

    var form = el('examForm');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var subject = el('examSubject').value;
      var date = el('examDate').value;
      var time = el('examTime').value;
      var hall = el('examHall').value.trim();
      var total = parseInt(el('examTotal').value, 10) || 50;
      if (!subject || !date || !time || !hall) { toast('كمّل بيانات الامتحان'); return; }
      state.exams.push({ id: 'e' + Date.now(), subject: subject, date: date, time: time, hall: hall, cls: CLASS_LABEL, total: total, done: false });
      save();
      renderExams();
      renderSchoolExams();
      renderGradesSchool();
      renderGradesParent();
      el('examHall').value = 'قاعة ١';
      toast('تمت إضافة امتحان ' + subject);
      selfTest();
    });

    var gsel = el('gradeExamSelect');
    if (gsel) gsel.addEventListener('change', function (e) {
      gradeExamId = e.target.value;
      renderGradesSchool();
    });

    var gsave = el('saveGradesBtn');
    if (gsave) gsave.addEventListener('click', saveGrades);

    var gtable = el('gradeTable');
    if (gtable) gtable.addEventListener('input', function (e) {
      var inp = e.target;
      if (!inp.matches('input[data-student]')) return;
      var ex = state.exams.find(function (x) { return x.id === gradeExamId; });
      if (!ex) return;
      var out = inp.parentNode.parentNode.querySelector('.grade-out');
      var raw = inp.value.trim();
      var v = Number(raw);
      if (!out) return;
      if (raw === '' || isNaN(v)) { out.innerHTML = '<span class="score-tag">—</span>'; return; }
      var pct = Math.round((Math.min(v, ex.total) / ex.total) * 100);
      out.innerHTML = '<span class="score-tag" data-tone="' + gradeTone(pct) + '">' + gradeLabel(pct) + ' · ' + ar(pct) + '٪</span>';
    });

    var rb = el('resetBtn');
    if (rb) rb.addEventListener('click', function () {
      if (!window.confirm('هيتم إرجاع البيانات التجريبية من الأول. تكمل؟')) return;
      state = seedState();
      gradeExamId = null;
      save();
      syncStudentSelects();
      renderAll();
      toast('تم إرجاع البيانات التجريبية');
    });
  }

  /* ---------- الدرجات ---------- */
  function gradeLabel(pct) {
    if (pct >= 90) return 'ممتاز';
    if (pct >= 80) return 'جيد جدًا';
    if (pct >= 70) return 'جيد';
    if (pct >= 50) return 'مقبول';
    return 'ضعيف';
  }
  function gradeTone(pct) {
    if (pct >= 80) return 'present';
    if (pct >= 60) return 'late';
    return 'absent';
  }
  function scoreOf(examId, studentId) {
    var row = state.grades && state.grades[examId];
    if (!row) return null;
    var v = row[studentId];
    return typeof v === 'number' ? v : null;
  }
  function classAvg(examId) {
    var row = (state.grades && state.grades[examId]) || {};
    var vals = state.students.map(function (s) { return row[s.id]; }).filter(function (v) { return typeof v === 'number'; });
    if (!vals.length) return null;
    return vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
  }
  function doneExams(subject) {
    return state.exams.filter(function (e) { return e.done && (!subject || e.subject === subject); })
      .sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
  }
  function lastDoneExam(subject) {
    var list = doneExams(subject);
    return list.length ? list[list.length - 1] : null;
  }
  function nextExam(subject) {
    var list = state.exams.filter(function (e) { return !e.done && e.subject === subject && e.date >= todayKey; })
      .sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
    return list.length ? list[0] : null;
  }

  function renderGradesParent() {
    var list = el('gradesList');
    if (!list) return;
    var st = state.students.find(function (s) { return s.id === selectedId; }) || state.students[0];

    list.innerHTML = SUBJECTS.map(function (sub) {
      var ex = lastDoneExam(sub);
      var up = nextExam(sub);
      var sc = ex ? scoreOf(ex.id, st.id) : null;
      var pct = (ex && sc !== null) ? Math.round((sc / ex.total) * 100) : null;
      var head = '<div class="subj-head"><strong>' + esc(sub) + '</strong>' +
        (up ? '<span class="pill pill-warm">امتحان جاي ' + fmtDateShort(parseYmd(up.date)) + '</span>' : '') + '</div>';
      if (!ex) return '<div class="subject">' + head + '<div class="subj-meta">مفيش امتحان متسجل للمادة دي لسه.</div></div>';
      return '<div class="subject">' + head +
        '<div class="subj-score" data-tone="' + (pct === null ? 'none' : gradeTone(pct)) + '">' +
          '<span class="score-main">' + (sc === null ? '—' : ar(sc)) + '<small>/' + ar(ex.total) + '</small></span>' +
          '<span class="score-tag">' + (pct === null ? 'مفيش درجة' : gradeLabel(pct) + ' · ' + ar(pct) + '٪') + '</span>' +
        '</div>' +
        '<div class="bar"><i style="width:' + (pct === null ? 0 : pct) + '%"></i></div>' +
        '<div class="subj-meta">آخر امتحان: ' + fmtDateShort(parseYmd(ex.date)) + '</div>' +
      '</div>';
    }).join('');

    var totalSc = 0, totalMax = 0, counted = 0;
    SUBJECTS.forEach(function (sub) {
      var ex = lastDoneExam(sub);
      if (!ex) return;
      var sc = scoreOf(ex.id, st.id);
      if (sc === null) return;
      totalSc += sc; totalMax += ex.total; counted++;
    });
    var totalPct = totalMax ? Math.round((totalSc / totalMax) * 100) : 0;
    var sum = el('gradesSummary');
    if (sum) {
      sum.innerHTML =
        '<div class="status-top">' +
          '<div><div class="status-name">' + esc(st.name) + '</div>' +
          '<div class="status-sub">' + ar(counted) + ' مواد من ' + ar(SUBJECTS.length) + ' · ' + CLASS_LABEL + '</div></div>' +
          '<span class="status-badge" data-tone="' + gradeTone(totalPct) + '">' + gradeLabel(totalPct) + '</span>' +
        '</div>' +
        '<div class="status-main" data-tone="' + gradeTone(totalPct) + '">' + ar(totalSc) + ' من ' + ar(totalMax) + ' · ' + ar(totalPct) + '٪</div>' +
        '<div class="bar bar-big"><i style="width:' + totalPct + '%"></i></div>';
    }
    var cnt = el('gradesCount');
    if (cnt) cnt.textContent = ar(SUBJECTS.length) + ' مواد';

    var chart = el('gradeChart');
    if (chart) {
      var labels = ['الشهر الأول', 'منتصف الترم', 'الشهر الثاني'];
      chart.innerHTML = [0, 1, 2].map(function (r) {
        var exs = doneExams().filter(function (e) { return e.round === r; });
        var mine = [], all = [];
        exs.forEach(function (e) {
          var sc = scoreOf(e.id, st.id);
          if (sc !== null) mine.push((sc / e.total) * 100);
          var avg = classAvg(e.id);
          if (avg !== null) all.push((avg / e.total) * 100);
        });
        var m = mine.length ? Math.round(mine.reduce(function (a, b) { return a + b; }, 0) / mine.length) : 0;
        var c = all.length ? Math.round(all.reduce(function (a, b) { return a + b; }, 0) / all.length) : 0;
        return '<div class="chart-col">' +
          '<div class="chart-bars">' +
            '<span class="chart-bar is-mine" style="height:' + m + '%" title="الطالب ' + m + '٪"></span>' +
            '<span class="chart-bar is-class" style="height:' + c + '%" title="متوسط الفصل ' + c + '٪"></span>' +
          '</div>' +
          '<div class="chart-val">' + ar(m) + '٪</div>' +
          '<div class="chart-lbl">' + labels[r] + '</div>' +
        '</div>';
      }).join('') + '<div class="chart-legend"><span><i class="dot dot-present"></i> الطالب</span><span><i class="dot dot-off"></i> متوسط الفصل</span></div>';
    }

    var cmp = el('gradeCompare');
    if (cmp) {
      var exs = doneExams().filter(function (e) { return e.round === 2; });
      var mine = [], all = [];
      exs.forEach(function (e) {
        var sc = scoreOf(e.id, st.id);
        if (sc !== null) mine.push((sc / e.total) * 100);
        var avg = classAvg(e.id);
        if (avg !== null) all.push((avg / e.total) * 100);
      });
      var m = mine.length ? Math.round(mine.reduce(function (a, b) { return a + b; }, 0) / mine.length) : 0;
      var c = all.length ? Math.round(all.reduce(function (a, b) { return a + b; }, 0) / all.length) : 0;
      var diff = m - c;
      cmp.innerHTML =
        '<div class="cmp">' +
          '<div class="cmp-row"><span>الطالب</span><div class="bar"><i style="width:' + m + '%"></i></div><b>' + ar(m) + '٪</b></div>' +
          '<div class="cmp-row is-class"><span>متوسط الفصل</span><div class="bar"><i style="width:' + c + '%"></i></div><b>' + ar(c) + '٪</b></div>' +
          '<p class="cmp-note">' + (diff >= 0 ? 'الطالب أعلى من متوسط الفصل بـ ' + ar(diff) + ' نقطة.' : 'الطالب أقل من متوسط الفصل بـ ' + ar(Math.abs(diff)) + ' نقطة.') + ' (من غير أسماء طلبة تانية)</p>' +
        '</div>';
    }
  }

  var gradeExamId = null;

  function gradeExamList() {
    return state.exams.slice().sort(function (a, b) { return (b.date + b.time).localeCompare(a.date + a.time); });
  }

  function renderGradesSchool() {
    var sel = el('gradeExamSelect');
    if (!sel) return;
    var list = gradeExamList();
    if (!gradeExamId || !state.exams.some(function (e) { return e.id === gradeExamId; })) {
      var done = list.filter(function (e) { return e.done; });
      gradeExamId = (done[0] || list[0] || {}).id || null;
    }
    sel.innerHTML = list.map(function (e) {
      return '<option value="' + e.id + '"' + (e.id === gradeExamId ? ' selected' : '') + '>' +
        esc(e.subject) + ' — ' + fmtDateShort(parseYmd(e.date)) + '</option>';
    }).join('');

    var ex = state.exams.find(function (e) { return e.id === gradeExamId; });
    var meta = el('gradeMeta');
    var table = el('gradeTable');
    if (!ex) {
      if (table) table.innerHTML = '<div class="empty">ضيف امتحان الأول.</div>';
      if (meta) meta.innerHTML = '';
      return;
    }

    var avg = classAvg(ex.id);
    if (meta) {
      meta.innerHTML =
        '<span class="chip chip-class">' + esc(ex.subject) + '</span>' +
        '<span class="chip">' + fmtDateShort(parseYmd(ex.date)) + ' · ' + fmtTime(ex.time) + '</span>' +
        '<span class="chip">من ' + ar(ex.total) + '</span>' +
        '<span class="chip">متوسط الفصل: ' + (avg === null ? '—' : ar(Math.round(avg * 10) / 10)) + '</span>';
    }

    if (table) {
      table.innerHTML = state.students.map(function (s) {
        var sc = scoreOf(ex.id, s.id);
        var pct = sc === null ? null : Math.round((sc / ex.total) * 100);
        return '<div class="grade-row">' +
          '<div class="grade-name">' + esc(s.name) + '</div>' +
          '<div class="grade-input"><input type="number" min="0" max="' + ex.total + '" step="0.5" data-student="' + s.id + '" value="' + (sc === null ? '' : sc) + '" placeholder="—" aria-label="درجة ' + esc(s.name) + '" /></div>' +
          '<div class="grade-out">' + (pct === null ? '<span class="score-tag">—</span>' : '<span class="score-tag" data-tone="' + gradeTone(pct) + '">' + gradeLabel(pct) + ' · ' + ar(pct) + '٪</span>') + '</div>' +
        '</div>';
      }).join('');
    }
  }

  function saveGrades() {
    var ex = state.exams.find(function (e) { return e.id === gradeExamId; });
    if (!ex) { toast('اختار امتحان الأول'); return; }
    var inputs = document.querySelectorAll('#gradeTable input[data-student]');
    var row = state.grades[ex.id] || {};
    var bad = 0, filled = 0;
    inputs.forEach(function (inp) {
      var raw = inp.value.trim();
      if (raw === '') { delete row[inp.getAttribute('data-student')]; return; }
      var v = Number(raw);
      if (isNaN(v) || v < 0 || v > ex.total) { bad++; return; }
      row[inp.getAttribute('data-student')] = v;
      filled++;
    });
    if (bad) { toast('فيه ' + ar(bad) + ' درجة غلط (لازم من ٠ لـ ' + ar(ex.total) + ')'); return; }
    state.grades[ex.id] = row;
    ex.done = true;
    save();
    renderGradesSchool();
    renderGradesParent();
    renderExams();
    renderSchoolExams();
    var note = el('gradeSaveNote');
    if (note) { note.setAttribute('data-state', 'ok'); note.textContent = 'اتحفظت ' + ar(filled) + ' درجة لامتحان ' + ex.subject + ' ✓'; }
    toast('اتحفظت الدرجات');
    selfTest();
  }

  function renderSchoolExams() {
    var box = el('schoolExamList');
    if (!box) return;
    var list = gradeExamList();
    var cnt = el('schoolExamCount');
    if (cnt) cnt.textContent = ar(list.length) + ' امتحان';
    if (!list.length) { box.innerHTML = '<div class="empty">مفيش امتحانات متسجلة.</div>'; return; }
    box.innerHTML = list.map(function (e) {
      var d = parseYmd(e.date);
      var diff = daysBetween(today, d);
      var when = e.done ? 'خلص' : whenLabel(diff);
      var avg = classAvg(e.id);
      return '<div class="exam' + (e.done ? ' is-done' : '') + '">' +
        '<div class="exam-date"><span class="e-day">' + ar(d.getDate()) + '</span><span class="e-mon">' + MONTHS[d.getMonth()] + '</span></div>' +
        '<div class="exam-body"><h3>' + esc(e.subject) + '</h3>' +
          '<div class="exam-meta"><span>' + icon('clock') + fmtTime(e.time) + '</span><span>' + icon('door') + esc(e.hall) + '</span><span>من ' + ar(e.total) + '</span>' +
          (avg === null ? '' : '<span>' + icon('star') + 'متوسط ' + ar(Math.round(avg * 10) / 10) + '</span>') + '</div>' +
        '</div>' +
        '<span class="pill' + (e.done ? '' : ' pill-warm') + '">' + when + '</span>' +
      '</div>';
    }).join('');
  }

  function selfTest() {
    var problems = [];
    var n = state.students.length;

    var c = dayCounts(activeKey);
    var schoolSum = c.present + c.late + c.absent + c.none;
    if (schoolSum !== n) {
      problems.push('عدّادات المدرسة: ' + schoolSum + ' من ' + n + ' طالب');
    }
    var seen = 0;
    state.students.forEach(function (s) {
      var rec = recFor(s.id, activeKey);
      var bucket = !rec ? 'none' : (rec.status === 'present' || rec.status === 'late' || rec.status === 'absent' ? rec.status : 'other');
      if (bucket === 'other') problems.push('حالة غير معروفة للطالب ' + s.name);
      seen++;
    });
    if (seen !== n) problems.push('عدد الطلبة في القايمة: ' + seen + ' مش ' + n);

    state.students.forEach(function (s) {
      var ms = monthStats(s.id);
      var sum = ms.present + ms.late + ms.absent;
      if (sum !== ms.total) {
        problems.push('شهر ' + s.name.split(' ')[0] + ': ' + sum + ' من ' + ms.total + ' يوم');
      }
    });

    state.exams.forEach(function (e) {
      var row = (state.grades && state.grades[e.id]) || {};
      Object.keys(row).forEach(function (sid) {
        var v = row[sid];
        if (typeof v !== 'number' || v < 0 || v > e.total) {
          problems.push('درجة غير صحيحة في ' + e.subject + ' (' + v + ' من ' + e.total + ')');
        }
      });
    });

    if (problems.length) {
      console.error('[اختبار العدّادات] فشل: ' + problems.join(' | '));
      return false;
    }
    console.log('[اختبار العدّادات] تمام: مجموع عدّادات المدرسة = ' + schoolSum + ' = عدد الطلبة (' + n + ')، وعدّادات كل طالب مطابقة لأيام الشهر.');
    return true;
  }

  function renderAll() {
    renderParent();
    renderSchool();
    renderSchoolExams();
    renderGradesParent();
    renderGradesSchool();
    selfTest();
  }

  function init() {
    window.addEventListener('hashchange', function () {
      var parts = (location.hash || '').replace('#', '').split('/');
      setView(parts[0] === 'school' ? 'school' : 'parent', parts[1]);
    });

    syncStudentSelects();
    if (el('examDate')) el('examDate').value = ymd(addDays(new Date(), 3));
    if (el('examHall')) el('examHall').value = 'قاعة ١';

    initTheme();
    bind();
    renderAll();

    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }

    var role = 'parent', tab = 'attendance';
    try {
      var saved = localStorage.getItem(LS_VIEW) || '';
      if (saved) {
        var sp = saved.split('/');
        role = sp[0] === 'school' ? 'school' : 'parent';
        tab = sp[1] || 'attendance';
      }
    } catch (e) {}
    var h = (location.hash || '').replace('#', '');
    if (h) {
      var hp = h.split('/');
      role = hp[0] === 'school' ? 'school' : 'parent';
      tab = hp[1] || 'attendance';
    }
    setView(role, tab);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
