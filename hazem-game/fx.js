/* عالم حازم وحمزة — مؤثرات: فرقعات، أصوات، وخلفية متحركة */
(function () {
  "use strict";

  /* ---------- خلفية متحركة ---------- */
  function buildScene() {
    if (document.querySelector(".bg-scene")) return;
    var scene = document.createElement("div");
    scene.className = "bg-scene";
    scene.setAttribute("aria-hidden", "true");

    var clouds = [
      { w: 130, h: 44, top: 6, dur: 46, delay: 0 },
      { w: 90, h: 32, top: 16, dur: 62, delay: -18 },
      { w: 150, h: 50, top: 28, dur: 54, delay: -30 },
      { w: 74, h: 28, top: 40, dur: 72, delay: -44 }
    ];
    clouds.forEach(function (c) {
      var el = document.createElement("div");
      el.className = "cloud";
      el.style.width = c.w + "px";
      el.style.height = c.h + "px";
      el.style.top = c.top + "%";
      el.style.left = "100%";
      el.style.animationDuration = c.dur + "s";
      el.style.animationDelay = c.delay + "s";
      scene.appendChild(el);
    });

    for (var i = 0; i < 14; i++) {
      var b = document.createElement("div");
      b.className = "bub";
      var size = 10 + Math.random() * 26;
      b.style.width = size + "px";
      b.style.height = size + "px";
      b.style.left = (Math.random() * 96) + "%";
      b.style.bottom = "-40px";
      b.style.animationDuration = (9 + Math.random() * 9).toFixed(1) + "s";
      b.style.animationDelay = (-Math.random() * 12).toFixed(1) + "s";
      scene.appendChild(b);
    }

    var stars = ["✦", "✧", "⭐", "✨"];
    for (var j = 0; j < 10; j++) {
      var s = document.createElement("div");
      s.className = "tw";
      s.textContent = stars[j % stars.length];
      s.style.left = (Math.random() * 94) + "%";
      s.style.top = (Math.random() * 55) + "%";
      s.style.fontSize = (12 + Math.random() * 16).toFixed(0) + "px";
      s.style.animationDelay = (-Math.random() * 3).toFixed(1) + "s";
      scene.appendChild(s);
    }
    document.body.appendChild(scene);
  }

  /* ---------- أصوات ---------- */
  var ac = null;
  function audio() {
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === "suspended") ac.resume();
      return ac;
    } catch (e) { return null; }
  }
  function blip(freq, dur, type, vol) {
    var ctx = audio(); if (!ctx) return;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(freq * 1.6, ctx.currentTime + dur);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(vol || 0.09, ctx.currentTime + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + dur + 0.02);
  }
  function popSound() { blip(420, 0.09, "sine", 0.09); blip(760, 0.07, "triangle", 0.05); }

  /* ---------- فرقعات ---------- */
  var COLORS = ["#ffd43b", "#ff6b6b", "#4dabf7", "#51cf66", "#b197fc", "#ff922b", "#ffffff"];
  var layer = null;
  function fxLayer() {
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "fx-layer";
      document.body.appendChild(layer);
    }
    return layer;
  }
  function confetti(x, y, count) {
    var host = fxLayer();
    var n = count || 18;
    for (var i = 0; i < n; i++) {
      var p = document.createElement("div");
      p.className = "confetti";
      var angle = (Math.PI * 2 * i) / n + Math.random() * 0.6;
      var dist = 60 + Math.random() * 120;
      p.style.left = x + "px";
      p.style.top = y + "px";
      p.style.background = COLORS[i % COLORS.length];
      p.style.setProperty("--dx", Math.cos(angle) * dist + "px");
      p.style.setProperty("--dy", (Math.sin(angle) * dist - 40) + "px");
      p.style.setProperty("--rot", (Math.random() * 540 - 270) + "deg");
      if (i % 3 === 0) p.style.borderRadius = "50%";
      p.style.animationDelay = (Math.random() * 0.06).toFixed(2) + "s";
      host.appendChild(p);
      (function (el) { setTimeout(function () { el.remove(); }, 1100); })(p);
    }
    for (var k = 0; k < 4; k++) {
      var s = document.createElement("div");
      s.className = "spark";
      s.textContent = ["⭐", "✨", "🌟", "💫"][k % 4];
      var a2 = Math.random() * Math.PI * 2, d2 = 50 + Math.random() * 70;
      s.style.left = x + "px";
      s.style.top = y + "px";
      s.style.setProperty("--dx", Math.cos(a2) * d2 + "px");
      s.style.setProperty("--dy", (Math.sin(a2) * d2 - 30) + "px");
      host.appendChild(s);
      (function (el) { setTimeout(function () { el.remove(); }, 1000); })(s);
    }
  }

  /* ---------- ربط اللمس بالأزرار والكروت ---------- */
  function isTappable(el) {
    while (el && el !== document.body) {
      if (el.tagName === "BUTTON" || el.classList.contains("card-slot") || el.tagName === "A") return el;
      el = el.parentElement;
    }
    return null;
  }

  document.addEventListener("pointerdown", function (e) {
    var t = isTappable(e.target);
    if (!t) return;
    t.classList.remove("tap-pop");
    void t.offsetWidth;
    t.classList.add("tap-pop");
    popSound();
    confetti(e.clientX, e.clientY, 14);
  }, { passive: true });

  /* احتفال أكبر لما الإجابة تطلع صح */
  function watchCorrect() {
    var options = document.getElementById("options");
    if (!options) return;
    var mo = new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        if (m.target && m.target.classList && m.target.classList.contains("correct")) {
          var r = m.target.getBoundingClientRect();
          confetti(r.left + r.width / 2, r.top + r.height / 2, 26);
        }
      });
    });
    mo.observe(options, { attributes: true, subtree: true, attributeFilter: ["class"] });
  }

  function start() {
    buildScene();
    watchCorrect();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
