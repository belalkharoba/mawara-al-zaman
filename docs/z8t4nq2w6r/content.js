/* =========================================================================
   content.js — بيخلّي التطبيق يقرا بيانات العيادة الحقيقية من الموقع،
   بدل النسخة المتجمّدة اللي جوه ملف الـAPK.

   • على الموقع نفسه: بيشتغل على طول بـ data.js اللي في نفس المجلد (مفيش أي تأخير).
   • جوه التطبيق (appassets) أو file://: بيجرّب يجيب data.js من الموقع؛
     لو النت واقف أو خد وقت، بيشتغل بالنسخة اللي جوه التطبيق.

   التركيب: بدل <script src="./app.js"></script> في index.html، حطّ
   <script src="./data.js"></script>
   <script src="./content.js"></script>
   ========================================================================= */
(function () {
  'use strict';

  var REMOTE = 'https://belalkharoba.github.io/mawara-al-zaman/z8t4nq2w6r/data.js';
  var BASE = 'https://belalkharoba.github.io/mawara-al-zaman/z8t4nq2w6r/';
  var TIMEOUT = 3500;

  var LOCAL = window.CLINIC;
  var booted = false;

  function inApp() {
    return /^appassets/.test(location.host) ||
      location.protocol === 'file:' ||
      /[?&]app=1/.test(location.search);
  }

  /* صور data.js مساراتها نسبية — جوه التطبيق لازم تبقى من الموقع */
  function absolutize() {
    try {
      var d = window.CLINIC;
      if (!d || !d.photos) return;
      d.photos.forEach(function (p) {
        if (p && p.src && !/^(https?:|data:|blob:)/.test(p.src)) {
          p.src = BASE + String(p.src).replace(/^\.?\//, '');
        }
      });
    } catch (e) { /* مش مشكلة — الصور هتفضل زي ما هي */ }
  }

  function boot() {
    if (booted) return;
    booted = true;
    var s = document.createElement('script');
    s.src = './app.js';
    document.body.appendChild(s);
  }

  if (!inApp()) { boot(); return; }

  var timer = setTimeout(boot, TIMEOUT);
  var s = document.createElement('script');
  s.src = REMOTE + '?v=' + Date.now();
  s.onload = function () {
    clearTimeout(timer);
    if (!window.CLINIC || !window.CLINIC.doctorName) window.CLINIC = LOCAL;
    else absolutize();
    boot();
  };
  s.onerror = function () {
    clearTimeout(timer);
    window.CLINIC = LOCAL;
    boot();
  };
  document.body.appendChild(s);
})();
