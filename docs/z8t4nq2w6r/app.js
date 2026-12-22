/* =========================================================================
   العيادة — البيانات كلها في data.js.
   الشكل والسلوك هنا. لو المواعيد مش معروفة (hours = null) بنعرض سطر
   صادق بيروح على واتساب بدل جدول مواعيد مخترع.
   ========================================================================= */
var CLINIC = window.CLINIC;
var LINKS = window.CLINIC_LINKS || { sectionTitle: '', sectionDesc: '', items: [] };

(function () {
  'use strict';

  if (/^appassets/.test(location.host) || location.protocol === 'file:') {
    document.documentElement.classList.add('in-app');
  }

  /* ------------------------------ helpers ------------------------------ */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function isoDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  var AR_DAY = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
  var AR_TIME = new Intl.DateTimeFormat('ar-EG', { hour: 'numeric', minute: '2-digit', hour12: true });
  var AR_DATE_LONG = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  function minutesToLabel(m) {
    var d = new Date(2026, 0, 1, Math.floor(m / 60), m % 60, 0);
    return AR_TIME.format(d);
  }
  function hoursFor(dayNumber) {
    if (!CLINIC.hours) return { day: dayNumber, label: '', periods: [] };
    for (var i = 0; i < CLINIC.hours.length; i++) {
      if (CLINIC.hours[i].day === dayNumber) return CLINIC.hours[i];
    }
    return { day: dayNumber, label: '', periods: [] };
  }
  function periodsLabel(periods) {
    if (!periods.length) return null;
    return periods.map(function (p) {
      return minutesToLabel(toMin(p[0])) + ' – ' + minutesToLabel(toMin(p[1]));
    }).join(' · ');
  }
  function toMin(hhmm) {
    var parts = hhmm.split(':');
    return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
  }
  function slotsFor(dayNumber) {
    var out = [];
    hoursFor(dayNumber).periods.forEach(function (p) {
      var t = toMin(p[0]), end = toMin(p[1]);
      while (t + 30 <= end) { out.push(t); t += 30; }
    });
    return out;
  }
  function nextDays(count) {
    var base = new Date();
    base.setHours(0, 0, 0, 0);
    var list = [];
    for (var i = 0; i < count; i++) {
      var d = new Date(base.getTime());
      d.setDate(base.getDate() + i);
      list.push(d);
    }
    return list;
  }

  /* --------------------------- booking message -------------------------- */
  function buildMessage(data) {
    var lines = [
      'حجز كشف جديد',
      CLINIC.clinicName,
      'الاسم: ' + data.name,
      'الموبايل: ' + data.phone
    ];
    if (data.dayLabel) lines.push('اليوم: ' + data.dayLabel);
    if (data.timeLabel) lines.push('الساعة: ' + data.timeLabel);
    if (data.preferred) lines.push('اليوم أو الوقت المقترح: ' + data.preferred);
    if (data.note) lines.push('ملاحظة: ' + data.note);
    return lines.join('\n');
  }
  function buildWhatsAppUrl(message) {
    if (CLINIC.temporary) return '';
    return 'https://wa.me/' + String(CLINIC.phoneWhatsApp).replace(/\D/g, '') +
      '?text=' + encodeURIComponent(message);
  }
  var HOURS_LINE = 'احجزي أو اسألي عن المواعيد على واتساب';
  /* رابط الخريطة: بيشتغل بس لما الإحداثيات موجودة، وبيفتح على الدبوس بالظبط.
     لو مفيش إحداثيات بيرجع فاضي، والزرار بيختفي خالص. */
  function mapUrl() {
    var loc = CLINIC.location;
    if (!loc || typeof loc.lat !== 'number' || typeof loc.lng !== 'number') return '';
    return 'https://www.google.com/maps/search/?api=1&query=' + loc.lat + ',' + loc.lng;
  }
  function hoursWhatsAppUrl() {
    return 'https://wa.me/' + String(CLINIC.phoneWhatsApp).replace(/\D/g, '') +
      '?text=' + encodeURIComponent('المواعيد: ' + HOURS_LINE);
  }
  function buildSmsUrl(message) {
    if (CLINIC.temporary) return '';
    return 'sms:' + CLINIC.phoneDial + '?&body=' + encodeURIComponent(message);
  }
  function normalizePhone(raw) {
    var digits = String(raw).replace(/[^\d+]/g, '');
    digits = digits.replace(/^\+/, '');
    if (digits.indexOf('0020') === 0) digits = digits.slice(2);
    if (digits.indexOf('20') === 0 && digits.length === 12) digits = '0' + digits.slice(2);
    return digits;
  }
  function isValidEgyptMobile(raw) {
    return /^01[0125]\d{8}$/.test(normalizePhone(raw));
  }

  /* ------------------------------- icons -------------------------------- */
  var ICON = {
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.2s-7.3-4.5-7.3-9.4a4.2 4.2 0 0 1 7.3-2.7 4.2 4.2 0 0 1 7.3 2.7c0 4.9-7.3 9.4-7.3 9.4z"/></svg>',
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 3.6h2.7l1.4 3.6-2 1.4a11 11 0 0 0 5.1 5.1l1.4-2 3.6 1.4v2.7a2 2 0 0 1-2.2 2A15.4 15.4 0 0 1 4.6 5.8a2 2 0 0 1 2-2.2z"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5v3M17 3.5v3M4 8.5h16M5.5 5.5h13a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1z"/><path d="m9.5 14 1.8 1.8 3.4-3.4"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.4"/><path d="M12 7.6V12l3 1.9"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6.5-6.1 6.5-11a6.5 6.5 0 1 0-13 0C5.5 14.9 12 21 12 21z"/><circle cx="12" cy="10" r="2.4"/></svg>',
    info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2M12 7.9v.2"/></svg>',
    chevron: '<svg class="card__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.6"/><path d="m8.4 12.2 2.4 2.4 4.8-4.9"/></svg>',
    alert: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.6 3.9 19h16.2z"/><path d="M12 9.6v4.2M12 16.4v.2"/></svg>',
    baby: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9.6" cy="7.6" r="3.1"/><path d="M4.2 19.4c.6-3.4 2.9-5.3 5.4-5.3 1 0 1.9.3 2.7.8"/><circle cx="17.4" cy="13.6" r="2.1"/><path d="M14.5 20.2c.4-2.1 1.6-3.3 2.9-3.3 1.4 0 2.5 1.2 2.9 3.3"/></svg>',
    spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5v3M12 16.5v3M4.5 12h3M16.5 12h3M6.7 6.7l2.1 2.1M15.2 15.2l2.1 2.1M17.3 6.7l-2.1 2.1M8.8 15.2l-2.1 2.1"/></svg>',
    shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6 19 6v6c0 4.4-3 7.4-7 8.4-4-1-7-4-7-8.4V6z"/><path d="m9.2 11.8 2 2 3.6-3.6"/></svg>',
    temp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5 3.8 19h16.4z"/><path d="M12 9.5v4.3M12 16.3v.2"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.8 21v-8h2.7l.4-3.1h-3.1V7.9c0-.9.3-1.5 1.6-1.5H18V3.6c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.3H8.9V13h2.7v8z"/></svg>',
    youtube: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="4"/><path d="m10.5 9.6 4.6 2.4-4.6 2.4z"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.4a8.6 8.6 0 0 0-7.3 13l-1.2 4.2 4.3-1.1A8.6 8.6 0 1 0 12 3.4z"/><path d="M9.2 9.1c0 3 2.4 5.4 5.4 5.4"/></svg>',
    instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.6" y="3.6" width="16.8" height="16.8" rx="5"/><circle cx="12" cy="12" r="3.9"/><path d="M17 7.1v.2"/></svg>',
    globe: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.4"/><path d="M3.6 12h16.8M12 3.6c2.4 2.4 3.6 5.3 3.6 8.4S14.4 18 12 20.4C9.6 18 8.4 15.1 8.4 12S9.6 6 12 3.6z"/></svg>',
    link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.4 13.6a3.6 3.6 0 0 0 5.1 0l2.8-2.8a3.6 3.6 0 0 0-5.1-5.1l-1 1"/><path d="M13.6 10.4a3.6 3.6 0 0 0-5.1 0l-2.8 2.8a3.6 3.6 0 0 0 5.1 5.1l1-1"/></svg>',
    external: '<svg class="link-card__go" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>'
  };

  /* ------------------------------- views -------------------------------- */
  function tempBanner() {
    if (!CLINIC.temporary) return '';
    return '<div class="temp">' + ICON.temp +
      '<div>نسخة تجريبية: بيانات العيادة (الاسم، الرقم، العنوان، المواعيد) مؤقتة وبتتبدّل قبل الاستخدام.<br>الحجز مش مفعّل لحد ما البيانات تتأكد</div></div>';
  }

  function pageHead(title, sub) {
    return '<div class="head">' +
      '<a class="head__back" href="#/" aria-label="رجوع">' + ICON.back + '</a>' +
      '<div><div class="head__title">' + esc(title) + '</div>' +
      (sub ? '<div class="head__sub">' + esc(sub) + '</div>' : '') + '</div>' +
      '</div>';
  }

  function viewHome() {
    var today = new Date().getDay();
    var todayHours = periodsLabel(hoursFor(today).periods);
    var photos = CLINIC.photos || [];
    var hero = photos[typeof CLINIC.heroPhoto === 'number' ? CLINIC.heroPhoto : 0] || null;

    var hoursCard = CLINIC.hours
      ? '<a class="card card--wide" href="#/hours">' +
          '<span class="card__icon">' + ICON.clock + '</span>' +
          '<span class="card__body"><span class="card__title">مواعيد العمل</span>' +
          '<span class="card__sub">' + (todayHours ? 'النهارده: ' + esc(todayHours) : 'النهارده: مغلق') + '</span></span>' +
        '</a>'
      : '<a class="card card--wide" href="' + esc(hoursWhatsAppUrl()) + '" target="_blank" rel="noopener">' +
          '<span class="card__icon card__icon--gold">' + ICON.clock + '</span>' +
          '<span class="card__body"><span class="card__title">المواعيد</span>' +
          '<span class="card__sub">' + esc(HOURS_LINE) + '</span></span>' +
        '</a>';

    return '' +
      tempBanner() +
      (hero
        ? '<figure class="hero-photo"><img src="' + esc(hero.src) + '" alt="' + esc(hero.alt) +
          '" width="' + hero.w + '" height="' + hero.h + '" fetchpriority="high" decoding="async"></figure>'
        : '') +
      '<div class="brand">' +
        '<div class="brand__head">' +
          '<span class="brand__logo"><img src="./logo-mark.png" alt="شعار العيادة" width="156" height="240" decoding="async"></span>' +
          '<div class="brand__eyebrow">' + esc(CLINIC.doctorTitle) + '</div>' +
        '</div>' +
        '<h1 class="brand__name">' + esc(CLINIC.doctorName) + '</h1>' +
        '<p class="brand__addr">' + ICON.pin + '<span>' + esc(CLINIC.addressLine1) + '، ' + esc(CLINIC.addressLine2) + '</span></p>' +
        (mapUrl() ? '<a class="brand__map" href="' + esc(mapUrl()) + '" target="_blank" rel="noopener">' + ICON.pin + 'افتحي الموقع على الخريطة</a>' : '') +
      '</div>' +

      '<a class="btn btn--primary" href="#/book">' + ICON.calendar + 'احجزي كشف</a>' +
      (CLINIC.temporary
        ? '<button class="btn btn--ghost btn--disabled" type="button" aria-disabled="true" data-temp-disabled="true">' + ICON.phone + '<span class="btn__stack">اتصال<span class="btn__sub">' + esc(CLINIC.phoneDisplay) + '</span></span></button>'
        : '<a class="btn btn--ghost" href="tel:' + esc(CLINIC.phoneDial) + '">' + ICON.phone + '<span class="btn__stack">اتصال<span class="btn__sub">' + esc(CLINIC.phoneDisplay) + '</span></span></a>') +
      (CLINIC.temporary ? '<p class="temp-action-message" id="temp-action-message" role="status" aria-live="polite" hidden></p>' : '') +

      '<div class="cards">' +
        hoursCard +
        '<a class="card" href="#/address">' +
          '<span class="card__icon card__icon--rose">' + ICON.pin + '</span>' +
          '<span class="card__body"><span class="card__title">العنوان</span>' +
          '<span class="card__sub">' + esc(CLINIC.addressLine2) + '</span></span>' +
        '</a>' +
        '<a class="card" href="#/info">' +
          '<span class="card__icon">' + ICON.heart + '</span>' +
          '<span class="card__body"><span class="card__title">معلومات للحوامل</span>' +
          '<span class="card__sub">المراحل، المتابعة، وعلامات لازم تراجعي فورًا</span></span>' +
        '</a>' +
      '</div>' +

      (photos.length
        ? '<section class="gallery">' +
            '<h2 class="gallery__title">' + ICON.spark + 'صور العيادة' +
              ' <span class="gallery__count">' + photos.length + ' صور</span></h2>' +
            '<div class="gallery__row">' +
              photos.map(function (p) {
                return '<figure class="gallery__item"><img src="' + esc(p.src) + '" alt="' + esc(p.alt) +
                  '" width="' + p.w + '" height="' + p.h + '" loading="eager" decoding="async"></figure>';
              }).join('') +
            '</div>' +
          '</section>'
        : '') +

      '<p class="foot">' + esc(CLINIC.clinicName) + '</p>' +
      '<a class="apk-link" id="apk-link" href="../clinic-apk/clinic.apk" download>حمّل التطبيق على الأندرويد</a>';
  }

  function viewBooking() {
    var hasHours = !!CLINIC.hours;
    var days = hasHours ? nextDays(14) : [];
    var dayOptions = days.map(function (d) {
      var h = hoursFor(d.getDay());
      var closed = h.periods.length === 0;
      return '<option value="' + isoDate(d) + '"' + (closed ? ' disabled' : '') + '>' +
        AR_DAY.format(d) + (closed ? ' — مغلق' : '') + '</option>';
    }).join('');

    var firstOpen = hasHours
      ? (days.filter(function (d) { return hoursFor(d.getDay()).periods.length > 0; })[0] || days[0])
      : null;
    var firstSlots = firstOpen ? slotsFor(firstOpen.getDay()) : [];
    var timeOptions = firstSlots.map(function (m) {
      return '<option value="' + m + '">' + minutesToLabel(m) + '</option>';
    }).join('');

    var scheduleFields = hasHours
      ? '<div class="field">' +
          '<label for="f-day">اليوم</label>' +
          '<select class="select" id="f-day" name="day">' + dayOptions + '</select>' +
          '<div class="err" id="e-day" role="alert"></div>' +
        '</div>' +
        '<div class="field">' +
          '<label for="f-time">الساعة</label>' +
          '<select class="select" id="f-time" name="time">' + timeOptions + '</select>' +
          '<div class="err" id="e-time" role="alert"></div>' +
        '</div>'
      : '<div class="field">' +
          '<label for="f-when">اليوم أو الوقت اللي يناسبك <span class="hint">(اختياري)</span></label>' +
          '<input class="input" id="f-when" name="when" type="text" placeholder="مثال: الأحد بعد العصر">' +
          '<div class="hint-line">العيادة هتأكدلك الميعاد على واتساب.</div>' +
        '</div>';

    return '' +
      pageHead('حجز كشف', 'املأي البيانات وهتوصلك رسالة جاهزة') +
      '<div class="done" id="done">' +
        '<div class="done__title">' + ICON.check + 'الرسالة اتجهزت</div>' +
        '<div class="done__body" id="done-body"></div>' +
      '</div>' +
      '<form class="panel" id="booking-form" novalidate>' +
        '<div class="field">' +
          '<label for="f-name">الاسم <span class="hint">(الاسم اللي تحبي ننادي بيه)</span></label>' +
          '<input class="input" id="f-name" name="name" type="text" autocomplete="name" inputmode="text" placeholder="مثال: منى محمد">' +
          '<div class="err" id="e-name" role="alert"></div>' +
        '</div>' +
        '<div class="field">' +
          '<label for="f-phone">رقم الموبايل</label>' +
          '<input class="input" id="f-phone" name="phone" type="tel" autocomplete="tel" inputmode="tel" dir="ltr" placeholder="01xxxxxxxxx">' +
          '<div class="err" id="e-phone" role="alert"></div>' +
        '</div>' +
        scheduleFields +
        '<div class="field">' +
          '<label for="f-note">ملاحظة <span class="hint">(اختياري)</span></label>' +
          '<textarea class="textarea" id="f-note" name="note" rows="3" placeholder="أي حاجة تحبي تقوليها قبل الكشف"></textarea>' +
        '</div>' +
        '<button class="btn btn--primary' + (CLINIC.temporary ? ' btn--disabled' : '') + '" type="submit" id="submit-booking"' + (CLINIC.temporary ? ' aria-disabled="true" data-temp-disabled="true"' : '') + '>' + ICON.check + 'أرسلي الحجز</button>' +
        '<button class="btn btn--soft' + (CLINIC.temporary ? ' btn--disabled' : '') + '" type="button" id="send-sms"' + (CLINIC.temporary ? ' aria-disabled="true" data-temp-disabled="true"' : '') + '>' + ICON.phone + 'مفيش محادثة؟ ابعتيلنا رسالة نصية</button>' +
        (CLINIC.temporary ? '<p class="temp-action-message" id="temp-action-message" role="status" aria-live="polite" hidden></p>' : '') +
        '<p class="form-note">الحجز بيتبعت على محادثة العيادة برسالة جاهزة فيها بياناتك، ومفيش أي بيانات بتتخزن على النت.</p>' +
      '</form>';
  }

  function viewHours() {
    if (!CLINIC.hours) {
      return pageHead('المواعيد', 'المواعيد على واتساب') +
        '<div class="addr"><div class="addr__row">' +
          '<span class="addr__icon addr__icon--gold">' + ICON.clock + '</span>' +
          '<div class="addr__text"><strong>المواعيد</strong>' + esc(HOURS_LINE) + '</div>' +
        '</div></div>' +
        '<a class="btn btn--primary" href="' + esc(hoursWhatsAppUrl()) + '" target="_blank" rel="noopener">' + ICON.phone + 'اسألي عن المواعيد على واتساب</a>' +
        '<a class="btn btn--ghost" href="tel:' + esc(CLINIC.phoneDial) + '">' + ICON.phone + '<span class="btn__stack">اتصال<span class="btn__sub">' + esc(CLINIC.phoneDisplay) + '</span></span></a>';
    }

    var today = new Date().getDay();
    var rows = CLINIC.hours.slice().sort(function (a, b) {
      var order = [6, 0, 1, 2, 3, 4, 5];
      return order.indexOf(a.day) - order.indexOf(b.day);
    }).map(function (h) {
      var label = periodsLabel(h.periods);
      return '<div class="hours__row' + (h.day === today ? ' hours__row--today' : '') + '">' +
        '<div class="hours__day">' + esc(h.label) +
        (h.day === today ? '<span class="hours__today">النهارده</span>' : '') + '</div>' +
        '<div class="hours__time' + (label ? '' : ' hours__time--off') + '">' + (label ? esc(label) : 'مغلق') + '</div>' +
        '</div>';
    }).join('');

    return pageHead('مواعيد العمل', 'كل يوم حسب فترات العيادة') +
      '<div class="hours">' + rows + '</div>' +
      '<div class="disclaimer">لو اليوم اللي تحبيه مش متاح أو محتاجة وقت مش موجود، كلمينا على ' +
      esc(CLINIC.phoneDisplay) + '.</div>' +
      '<a class="btn btn--primary" href="#/book" style="margin-top:16px">' + ICON.calendar + 'احجزي كشف</a>';
  }

  function viewAddress() {
    var url = CLINIC.temporary ? '' : mapUrl();
    return pageHead('العنوان', 'إزاي توصلينا') +
      '<div class="addr">' +
        '<div class="addr__row">' +
          '<span class="addr__icon">' + ICON.pin + '</span>' +
          '<div class="addr__text"><strong>' + esc(CLINIC.addressTitle) + '</strong>' +
          esc(CLINIC.addressLine1) + '<br>' + esc(CLINIC.addressLine2) + '</div>' +
        '</div>' +
      '</div>' +
      (url
        ? '<a class="btn btn--primary" href="' + esc(url) + '" target="_blank" rel="noopener">' + ICON.pin + 'افتحي الموقع</a>'
        : '') +
      (CLINIC.temporary
        ? '<button class="btn btn--ghost btn--disabled" type="button" aria-disabled="true" data-temp-disabled="true">' + ICON.phone + 'اتصال</button><p class="temp-action-message" id="temp-action-message" role="status" aria-live="polite" hidden></p>'
        : '<a class="btn btn--ghost" href="tel:' + esc(CLINIC.phoneDial) + '">' + ICON.phone + 'اتصال</a>') +
      '<p class="foot">لو الخريطة مش بتفتح، اتصلي بينا ونوصفلك الطريق.</p>';
  }

  function viewInfo() {
    return pageHead('معلومات للحوامل', 'معلومات عامة للتوعية') +
      '<div class="section">' +
        '<h2 class="section__title">' + ICON.baby + 'الثلاث مراحل</h2>' +
        '<div class="rich">' +
          '<div class="stage"><div class="stage__name">المرحلة الأولى</div>' +
            '<div class="stage__weeks">من أول الحمل لحد الأسبوع ١٣</div>' +
            'غالبًا بتبقى فترة تعب: غثيان، دوخة، ونوم كتير. الجسم بيبدأ يتغيّر، ودي أول فترة للمتابعة والفحوصات الأساسية. الراحة والأكل الخفيف المتكرر بيساعدوا كتير.</div>' +
          '<div class="stage"><div class="stage__name">المرحلة التانية</div>' +
            '<div class="stage__weeks">من الأسبوع ١٤ لحد ٢٧</div>' +
            'غالبًا الغثيان بيقل والإحساس بالطاقة بيرجع. دي الفترة اللي بيبان فيها الحمل، وبيتابع فيها نمو الجنين بانتظام.</div>' +
          '<div class="stage"><div class="stage__name">المرحلة التالتة</div>' +
            '<div class="stage__weeks">من الأسبوع ٢٨ لحد الولادة</div>' +
            'البطن بيكبر وحركة الجنين بتبقى أوضح، والمتابعة بتقرب. الفترة دي مناسبة للاستعداد للولادة وتجهيز حقيبة المستشفى.</div>' +
        '</div>' +
      '</div>' +

      '<div class="section">' +
        '<h2 class="section__title">' + ICON.calendar + 'مواعيد المتابعة المعتادة</h2>' +
        '<div class="rich"><ul>' +
          '<li>زيارة أولى أول ما يثبت الحمل.</li>' +
          '<li>كل ٤ أسابيع تقريبًا لحد الأسبوع ٢٨.</li>' +
          '<li>كل أسبوعين من الأسبوع ٢٨ لحد ٣٦.</li>' +
          '<li>كل أسبوع من ٣٦ لحد الولادة.</li>' +
        '</ul>' +
        '<p>المواعيد دي مجرد المعدل المعتاد، والدكتور ممكن يقرّبها أو يباعدها حسب حالتك.</p></div>' +
      '</div>' +

      '<div class="section">' +
        '<div class="alert">' +
          '<div class="alert__title">' + ICON.alert + 'علامات لازم تراجعي الدكتور فورًا</div>' +
          '<ul>' +
            '<li>نزيف من المهبل.</li>' +
            '<li>مغص قوي أو ألم مستمر في البطن.</li>' +
            '<li>نزول ماء.</li>' +
            '<li>تورم مفاجئ في الوش أو اليدين مع صداع أو زغللة في النظر.</li>' +
            '<li>حرارة عالية.</li>' +
            '<li>قلة حركة الجنين أو وقفها.</li>' +
            '<li>قيء مستمر مش قادرة تاكلي أو تشربي معاه.</li>' +
            '<li>ضيق نفس أو تعب في الصدر.</li>' +
          '</ul>' +
          '<p class="alert__foot">لو حصل أي حاجة من دول، كلمي العيادة على طول أو روحي أقرب مستشفى.</p>' +
        '</div>' +
      '</div>' +

      '<div class="section">' +
        '<h2 class="section__title">' + ICON.heart + 'نصائح بعد الولادة</h2>' +
        '<div class="rich"><ul>' +
          '<li>راحة وأكل متوازن وسوائل كتير، خصوصًا لو بترضعي.</li>' +
          '<li>الرضاعة الطبيعية مفيدة، ولو في ألم أو صعوبة اطلبي مساعدة متخصص رضاعة.</li>' +
          '<li>حركة خفيفة بعد ما الدكتور يسمح، وبلاش مجهود كبير في الأول.</li>' +
          '<li>متابعة بعد الولادة، غالبًا بعد ٦ أسابيع أو حسب ما الدكتور يحدد.</li>' +
          '<li>تقلبات المزاج في الأول طبيعية، لكن لو استمرت أو زادت كلمي الدكتور.</li>' +
          '<li>اهتمي بالنظافة الشخصية وبالعناية بالجرح لو الولادة قيصرية.</li>' +
        '</ul></div>' +
      '</div>' +

      '<div class="disclaimer">المعلومات دي عامة للتوعية بس، ومش بديل عن استشارة الطبيب. أي تشخيص أو قرار أو جرعة أدوية لازم يكون من الدكتور المتابع لحالتك.</div>';
  }

  function viewLinks() {
    var items = (LINKS.items || []).filter(function (it) { return it && it.url; });
    if (!items.length) {
      return pageHead(LINKS.sectionTitle || 'تابعينا', '') +
        '<div class="disclaimer">اللينكات هتظهر هنا قريب.</div>';
    }
    return pageHead(LINKS.sectionTitle || 'تابعينا', '') +
      (LINKS.sectionDesc ? '<p class="links__intro">' + esc(LINKS.sectionDesc) + '</p>' : '') +
      '<div class="links">' +
        items.map(function (it) {
          var icon = ICON[it.icon] || ICON.link;
          return '<a class="link-card" href="' + esc(it.url) + '" target="_blank" rel="noopener">' +
            '<span class="link-card__icon link-card__icon--' + esc(it.icon || 'link') + '">' + icon + '</span>' +
            '<span class="link-card__body">' +
              '<span class="link-card__title">' + esc(it.title) + '</span>' +
              (it.desc ? '<span class="link-card__desc">' + esc(it.desc) + '</span>' : '') +
            '</span>' +
            ICON.external +
          '</a>';
        }).join('') +
      '</div>';
  }

  /* ------------------------------ routing ------------------------------- */
  var ROUTES = {
    '/': viewHome,
    '/book': viewBooking,
    '/hours': viewHours,
    '/address': viewAddress,
    '/info': viewInfo,
    '/links': viewLinks
  };

  var appEl = document.getElementById('app');
  var formWired = false;

  function currentRoute() {
    var h = location.hash.replace(/^#/, '');
    if (!h || h === '/') return '/';
    return ROUTES[h] ? h : '/';
  }

  appEl.addEventListener('click', function (e) {
    var control = e.target.closest('[data-temp-disabled="true"]');
    if (!control || !CLINIC.temporary) return;
    e.preventDefault();
    showTempActionMessage();
  });

  function setActiveTab(route) {
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      var r = tabs[i].getAttribute('data-route');
      var active = r === route || (r === '/' && route === '/address');
      tabs[i].classList.toggle('is-active', active);
    }
  }

  function render() {
    var route = currentRoute();
    appEl.innerHTML = ROUTES[route]();
    setActiveTab(route);
    window.scrollTo(0, 0);
    formWired = false;
    if (route === '/book') wireForm();
  }

  /* ------------------------------- form --------------------------------- */
  function selectedDayDate() {
    var val = document.getElementById('f-day').value;
    var parts = val.split('-');
    return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  }

  function refreshSlots() {
    var daySelect = document.getElementById('f-day');
    var timeSelect = document.getElementById('f-time');
    var d = selectedDayDate();
    var slots = slotsFor(d.getDay());
    timeSelect.innerHTML = slots.map(function (m) {
      return '<option value="' + m + '">' + minutesToLabel(m) + '</option>';
    }).join('');
    timeSelect.disabled = slots.length === 0;
  }

  function showError(id, message) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('show', !!message);
    var field = el.previousElementSibling;
    if (field && field.setAttribute) field.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function readForm() {
    var daySelect = document.getElementById('f-day');
    var timeSelect = document.getElementById('f-time');
    var whenEl = document.getElementById('f-when');
    var data = {
      name: document.getElementById('f-name').value.trim(),
      phone: document.getElementById('f-phone').value.trim(),
      dayLabel: '',
      timeLabel: '',
      preferred: '',
      note: document.getElementById('f-note').value.trim()
    };
    if (daySelect && timeSelect) {
      var d = selectedDayDate();
      data.dayValue = daySelect.value;
      data.dayLabel = AR_DATE_LONG.format(d);
      data.timeLabel = timeSelect.value === '' ? '' : minutesToLabel(parseInt(timeSelect.value, 10));
    }
    if (whenEl) data.preferred = whenEl.value.trim();
    return data;
  }

  function validate(data) {
    var ok = true;
    showError('e-name', '');
    showError('e-phone', '');
    showError('e-time', '');

    if (data.name.length < 3) {
      showError('e-name', 'اكتبي اسمك لو سمحتي.');
      ok = false;
    }
    if (!data.phone) {
      showError('e-phone', 'اكتبي رقم الموبايل.');
      ok = false;
    } else if (!isValidEgyptMobile(data.phone)) {
      showError('e-phone', 'الرقم شكله مش مظبوط. اكتبيه بالشكل ده: 01xxxxxxxxx');
      ok = false;
    }
    if (document.getElementById('f-time') && !data.timeLabel) {
      showError('e-time', 'اختاري ميعاد تاني، اليوم ده مفيش فيه فترات.');
      ok = false;
    }
    return ok;
  }

  function showTempActionMessage() {
    var message = document.getElementById('temp-action-message');
    if (!message) return;
    message.textContent = 'الحجز هيتفعّل قريبًا';
    message.hidden = false;
  }

  function wireForm() {
    if (formWired) return;
    formWired = true;

    var daySelect = document.getElementById('f-day');
    var form = document.getElementById('booking-form');
    var done = document.getElementById('done');
    var doneBody = document.getElementById('done-body');
    var lastMessage = '';

    if (daySelect) daySelect.addEventListener('change', refreshSlots);

    function submit() {
      if (CLINIC.temporary) {
        showTempActionMessage();
        return;
      }
      var data = readForm();
      if (!validate(data)) return;
      var message = buildMessage(data);
      lastMessage = message;

      var url = buildWhatsAppUrl(message);
      if (document.documentElement.classList.contains('in-app')) {
        window.location.href = url;
      } else {
        var win = null;
        try { win = window.open(url, '_blank'); } catch (e) { win = null; }
        if (!win) { window.location.href = url; }
      }

      doneBody.textContent = message;
      done.classList.add('show');
      done.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      submit();
    });

    document.getElementById('send-sms').addEventListener('click', function (e) {
      if (CLINIC.temporary) {
        e.preventDefault();
        showTempActionMessage();
        return;
      }
      var data = readForm();
      if (!validate(data)) return;
      var message = buildMessage(data);
      lastMessage = message;
      doneBody.textContent = message;
      done.classList.add('show');
      window.location.href = buildSmsUrl(message);
    });

    window.__clinicLastMessage = function () { return lastMessage; };
  }

  /* ------------------------- test / debug hooks -------------------------- */
  window.__clinic = {
    config: CLINIC,
    buildMessage: buildMessage,
    buildWhatsAppUrl: buildWhatsAppUrl,
    buildSmsUrl: buildSmsUrl,
    validatePhone: isValidEgyptMobile,
    slotsFor: slotsFor,
    readForm: readForm,
    validate: validate,
    submit: function () {
      var form = document.getElementById('booking-form');
      if (form) form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    }
  };

  /* ------------------------------ startup ------------------------------- */
  window.addEventListener('hashchange', render);
  render();

  /* جوه التطبيق الصفحة بتتقرا من ملفات مدمجة في الأبلكيشن نفسه،
     فالـ service worker مالوش لازمة وهيفضل يقدّم نسخة قديمة من الكاش
     بعد التحديث. بنلغيه لو كان متسجّل من نسخة قديمة. */
  if ('serviceWorker' in navigator) {
    if (document.documentElement.classList.contains('in-app')) {
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        regs.forEach(function (r) { r.unregister(); });
      }).catch(function () {});
      if (window.caches && caches.keys) {
        caches.keys().then(function (keys) {
          keys.forEach(function (k) { caches.delete(k); });
        }).catch(function () {});
      }
    } else {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {});
      });
    }
  }
})();
