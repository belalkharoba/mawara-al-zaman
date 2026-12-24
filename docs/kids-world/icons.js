/* ===== أيقونات SVG مرسومة (بدل الإيموجي) ===== */
(function () {
  var S = function (bg, inner) {
    return '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<rect x="2" y="2" width="60" height="60" rx="18" fill="' + bg + '"/>' + inner + '</svg>';
  };
  var I = {
    mosque: S('#1c7ed6',
      '<rect x="10" y="26" width="6" height="20" rx="3" fill="#ffffff"/>' +
      '<rect x="48" y="26" width="6" height="20" rx="3" fill="#ffffff"/>' +
      '<circle cx="13" cy="22" r="3.2" fill="#ffd43b"/>' +
      '<circle cx="51" cy="22" r="3.2" fill="#ffd43b"/>' +
      '<rect x="19" y="32" width="26" height="16" rx="2" fill="#ffffff"/>' +
      '<path d="M18 33a14 14 0 0 1 28 0z" fill="#ffffff"/>' +
      '<rect x="28" y="38" width="8" height="10" rx="4" fill="#1c7ed6"/>' +
      '<rect x="7" y="47" width="50" height="5" rx="2.5" fill="#ffffff"/>'
    ),
    quran: S('#1864ab',
      '<path d="M32 18c-6-4-13-5-19-4v28c6-1 13 0 19 4z" fill="#ffffff"/>' +
      '<path d="M32 18c6-4 13-5 19-4v28c-6-1-13 0-19 4z" fill="#d0ebff"/>' +
      '<path d="M32 18v28" stroke="#1864ab" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M18 24c3.2-.7 6.6-.4 10 .7M18 31c3.2-.7 6.6-.4 10 .7M46 24c-3.2-.7-6.6-.4-10 .7M46 31c-3.2-.7-6.6-.4-10 .7" stroke="#1864ab" stroke-width="2.2" stroke-linecap="round" fill="none" opacity=".55"/>'
    ),
    dua: S('#2f9e44',
      '<rect x="15" y="13" width="34" height="38" rx="6" fill="#ffffff"/>' +
      '<path d="M32 21a9 9 0 0 1 9 9v13H23V30a9 9 0 0 1 9-9z" fill="#2f9e44"/>' +
      '<path d="M32 28a4 4 0 0 1 4 4v7h-8v-7a4 4 0 0 1 4-4z" fill="#ffffff"/>' +
      '<path d="M18 50h7M39 50h7" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>'
    ),
    crescent: S('#f08c00',
      '<circle cx="30" cy="36" r="17" fill="#ffffff"/>' +
      '<circle cx="39" cy="30" r="15" fill="#f08c00"/>' +
      '<path d="M45 14l2.4 5 5.4.7-4 3.8 1.1 5.4-4.9-2.7-4.9 2.7 1.1-5.4-4-3.8 5.4-.7z" fill="#ffd43b"/>'
    ),
    heart: S('#e64980',
      '<path d="M32 49S13 38 13 27A10 10 0 0 1 32 22a10 10 0 0 1 19 5c0 11-19 22-19 22z" fill="#ffffff"/>' +
      '<circle cx="23" cy="27" r="3" fill="#e64980" opacity=".35"/>'
    ),
    puzzle: S('#6741d9',
      '<path d="M19 19h9a5 5 0 1 1 10 0h9v9a5 5 0 1 0 0 10v9H38a5 5 0 1 1-10 0H19V38a5 5 0 1 0 0-10z" fill="#ffffff"/>' +
      '<circle cx="32" cy="32" r="4" fill="#6741d9" opacity=".5"/>'
    ),
    cards: S('#e8590c',
      '<rect x="14" y="16" width="20" height="30" rx="4" fill="#ffe8cc" transform="rotate(-14 24 31)"/>' +
      '<rect x="30" y="16" width="20" height="30" rx="4" fill="#ffffff" transform="rotate(14 40 31)"/>' +
      '<path d="M40 23l2.2 4.6 5 .7-3.6 3.5 1 5-4.6-2.5-4.6 2.5 1-5-3.6-3.5 5-.7z" fill="#e8590c"/>'
    ),
    play: S('#1c7ed6',
      '<path d="M25 17l22 15-22 15z" fill="#ffffff"/>'
    ),
    restart: S('#ffffff',
      '<path d="M32 17a15 15 0 1 1-14.4 19" fill="none" stroke="#1c7ed6" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M32 10l9 8-9 8z" fill="#1c7ed6"/>'
    ),
    star: '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M32 6l7.2 15.2 16.6 2.1-12.2 11.6 3.1 16.5L32 43.3 17.3 51.4l3.1-16.5L8.2 23.3l16.6-2.1z" fill="#ffc300" stroke="#f08c00" stroke-width="3" stroke-linejoin="round"/></svg>'
  };
  var MAP = { '🕌': 'mosque', '📖': 'quran', '🌙': 'crescent', '🤲': 'dua', '💚': 'heart', '🧩': 'puzzle', '🃏': 'cards', '▶️': 'play', '▶': 'play', '⭐': 'star', '🔄': 'restart', '🔁': 'restart' };
  function paint() {
    var els = document.querySelectorAll('.sec-ico, .big-btn-ico, .star-pill .ico, .restart-btn, .btn-again');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var k = MAP[(el.textContent || '').trim()];
      if (!k) continue;
      if (el.getAttribute('data-painted') === k) continue;
      el.innerHTML = I[k];
      el.setAttribute('data-painted', k);
      el.classList.add('svg-ico');
    }
  }
  var queued = false;
  function schedule() {
    if (queued) return; queued = true;
    requestAnimationFrame(function () { queued = false; paint(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint);
  else paint();
  try { new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, characterData: true }); } catch (e) {}
  window.__paintIcons = paint;
  window.__iconSVG = function (k) { return I[k] || ""; };
  window.__iconKey = function (t) { return MAP[(t || "").trim()] || null; };
})();
