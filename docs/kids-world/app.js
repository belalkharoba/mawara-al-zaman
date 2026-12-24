/* عالم الأطفال — منطق اللعبة */
(function () {
  "use strict";

  var STORE_KEY = "abtal-game-v1";
  var OLD_KEY = "abtal.game.v1";
  var DEFAULT_STATE = { stars: 0, sound: true, quiz: {}, memLevel: 0, memDone: {}, finished: {} };
  var state = loadState();

  var LEVELS = [
    { cols: 3, rows: 2, pairs: 3, name: "٣ × ٢", note: "سهل خالص" },
    { cols: 4, rows: 2, pairs: 4, name: "٤ × ٢", note: "شوية صعب" },
    { cols: 4, rows: 3, pairs: 6, name: "٤ × ٣", note: "متوسط" },
    { cols: 4, rows: 4, pairs: 8, name: "٤ × ٤", note: "للبطل الكبير" }
  ];
  var MEM_EMOJI = ["🐶","🐱","🦁","🐘","🦒","🐢","🦋","🐝","🍎","🍌","🍓","🌟","🚗","🚀","⚽","🎈","🐬","🦉","🌻","🍦"];

  var quiz = null;   // { section, order:[], at, perm:[], locked, runStars }
  var mem = null;    // { level, deck, open, lock, matched }
  var rq = null;     // { group, at, score, locked } — أسئلة التربية الدينية
  var religionActive = false;
  var lastDone = null; // { mode:'quiz'|'religion', id }

  /* ---------- أدوات ---------- */
  function $(id) { return document.getElementById(id); }
  function fmt(n) { return String(n).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[+d]; }); }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) {
        var oldRaw = null;
        try { oldRaw = localStorage.getItem(OLD_KEY); } catch (e2) { oldRaw = null; }
        if (!oldRaw) return JSON.parse(JSON.stringify(DEFAULT_STATE));
        raw = oldRaw;
      }
      var s = JSON.parse(raw);
      var out = JSON.parse(JSON.stringify(DEFAULT_STATE));
      if (typeof s.stars === "number" && s.stars >= 0) out.stars = s.stars;
      if (typeof s.sound === "boolean") out.sound = s.sound;
      if (s.quiz && typeof s.quiz === "object") out.quiz = s.quiz;
      if (typeof s.memLevel === "number") out.memLevel = s.memLevel;
      if (s.memDone && typeof s.memDone === "object") out.memDone = s.memDone;
      if (s.finished && typeof s.finished === "object") out.finished = s.finished;
      try { localStorage.setItem(STORE_KEY, JSON.stringify(out)); localStorage.removeItem(OLD_KEY); } catch (e3) {}
      return out;
    } catch (e) {
      return JSON.parse(JSON.stringify(DEFAULT_STATE));
    }
  }
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function show(id) {
    var screens = document.querySelectorAll(".screen");
    for (var i = 0; i < screens.length; i++) screens[i].classList.toggle("active", screens[i].id === id);
    window.scrollTo(0, 0);
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ---------- أصوات ---------- */
  var ac = null;
  function actx() {
    if (!state.sound) return null;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === "suspended") ac.resume();
      return ac;
    } catch (e) { return null; }
  }
  function tone(ctx, freq, at, dur, type, vol) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, ctx.currentTime + at);
    g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
    g.gain.exponentialRampToValueAtTime(vol || 0.09, ctx.currentTime + at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(ctx.currentTime + at);
    o.stop(ctx.currentTime + at + dur + 0.03);
  }
  function sfx(kind) {
    var ctx = actx(); if (!ctx) return;
    if (kind === "correct") { tone(ctx, 659, 0, 0.12, "triangle", 0.10); tone(ctx, 880, 0.1, 0.16, "triangle", 0.10); }
    else if (kind === "wrong") { tone(ctx, 262, 0, 0.16, "sine", 0.07); tone(ctx, 220, 0.12, 0.2, "sine", 0.06); }
    else if (kind === "win") { [523, 659, 784, 1047].forEach(function (f, i) { tone(ctx, f, i * 0.12, 0.22, "triangle", 0.09); }); }
    else if (kind === "flip") { tone(ctx, 720, 0, 0.07, "sine", 0.05); }
    else if (kind === "match") { tone(ctx, 784, 0, 0.1, "triangle", 0.08); tone(ctx, 1047, 0.08, 0.14, "triangle", 0.08); }
    else if (kind === "star") { tone(ctx, 988, 0, 0.09, "triangle", 0.08); tone(ctx, 1319, 0.07, 0.12, "triangle", 0.07); }
  }

  /* ---------- عدّاد النجوم ---------- */
  function paintStars() {
    ["home-stars", "sections-stars", "quiz-stars", "levels-stars", "memory-stars", "religion-stars"].forEach(function (id) {
      var el = $(id); if (!el) return;
      var num = el.querySelector(".num");
      if (num) num.textContent = fmt(state.stars);
    });
  }
  function addStar(n) {
    state.stars += (n || 1);
    saveState(); paintStars();
    ["home-stars", "quiz-stars", "memory-stars"].forEach(function (id) {
      var el = $(id); if (!el) return;
      el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop");
    });
  }

  /* ---------- الرئيسية ---------- */
  function lastProgress() {
    var best = null;
    Object.keys(state.quiz).forEach(function (sid) {
      var p = state.quiz[sid];
      if (!p || !p.order || typeof p.at !== "number" || p.at >= p.order.length) return;
      if (!best || (p.ts || 0) > (best.p.ts || 0)) best = { sid: sid, p: p };
    });
    return best;
  }
  function sectionById(id) {
    for (var i = 0; i < SECTIONS.length; i++) if (SECTIONS[i].id === id) return SECTIONS[i];
    return null;
  }
  function allFinished() {
    for (var i = 0; i < SECTIONS.length; i++) if (!state.finished[SECTIONS[i].id]) return false;
    return true;
  }
  function restartAll() {
    state.quiz = {};
    state.finished = {};
    saveState();
    paintHome();
    paintSections();
  }
  function paintHome() {
    paintStars();
    var lp = lastProgress();
    var btn = $("btn-continue");
    if (lp) {
      var sec = sectionById(lp.sid);
      btn.hidden = false;
      btn.querySelector(".big-btn-text").textContent = "كمّل من حيث ما وقفت";
      btn.querySelector(".big-btn-ico").textContent = "▶️";
      var holder = btn.querySelector(".big-btn-text");
      var note = btn.querySelector(".big-btn-note");
      if (!note) { note = document.createElement("span"); note.className = "big-btn-note"; holder.appendChild(note); }
      note.textContent = (sec ? sec.name : "") + " — سؤال " + fmt(lp.p.at + 1);
    } else {
      btn.hidden = true;
    }
    var homeScreen = $("screen-home");
    if (homeScreen) homeScreen.classList.toggle("has-resume", !!lp);
    var doneAll = allFinished();
    var banner = $("home-done");
    if (banner) banner.hidden = !doneAll;
    var restart = $("btn-restart");
    if (restart) restart.hidden = !doneAll;
    var snd = $("sound-toggle");
    snd.querySelector(".snd-on").hidden = !state.sound;
    snd.querySelector(".snd-off").hidden = state.sound;
  }

  /* ---------- اختيار القسم ---------- */
  function paintSections() {
    paintStars();
    var grid = $("section-grid");
    grid.innerHTML = "";
    SECTIONS.forEach(function (sec) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "section-card";
      var p = state.quiz[sec.id];
      var note = document.createElement("span");
      note.className = "sec-note";
      note.textContent = sec.note;
      var ico = document.createElement("span");
      ico.className = "sec-ico"; ico.textContent = sec.icon;
      var nm = document.createElement("span");
      nm.className = "sec-name"; nm.textContent = sec.name;
      card.appendChild(ico); card.appendChild(nm); card.appendChild(note);
      if (state.finished[sec.id]) {
        var fin = document.createElement("span");
        fin.className = "sec-progress sec-done";
        fin.textContent = "خلصتها ✓";
        card.appendChild(fin);
      } else if (p && p.order && p.at < p.order.length) {
        var prog = document.createElement("span");
        prog.className = "sec-progress";
        prog.textContent = "وقفت عند سؤال " + fmt(p.at + 1);
        card.appendChild(prog);
      }
      card.addEventListener("click", function () { startSection(sec.id, false); });
      grid.appendChild(card);
    });
  }

  /* ---------- الأسئلة ---------- */
  function startSection(sectionId, resume) {
    religionActive = false;
    var qs = questionsOf(sectionId);
    var saved = state.quiz[sectionId];
    var order, at = 0;
    if (resume && saved && saved.order && saved.at < saved.order.length) {
      order = saved.order.slice();
      at = saved.at;
    } else {
      order = shuffle(qs.map(function (_, i) { return i; }));
      at = 0;
    }
    quiz = { section: sectionId, order: order, at: at, perm: null, locked: false, runStars: 0 };
    persistQuiz();
    show("screen-quiz");
    renderQuestion();
    paintScene();
  }


  /* ---------- مشهد أسفل شاشة السؤال ---------- */
  function paintScene() {
    var el = $("quiz-scene");
    if (!el) return;
    var sec = religionActive ? religionGroupById(rq && rq.group) : (quiz ? sectionById(quiz.section) : null);
    var key = sec && sec.icon && window.__iconKey ? window.__iconKey(sec.icon) : null;
    var svg = key && window.__iconSVG ? window.__iconSVG(key) : "";
    el.innerHTML = svg ? '<span class="scene-ico svg-ico">' + svg + '</span>' : "";
  }

  function persistQuiz() {
    if (!quiz) return;
    state.quiz[quiz.section] = { order: quiz.order, at: quiz.at, ts: Date.now() };
    saveState();
  }

  function artNode(art, small) {
    var d = document.createElement("span");
    if (art.indexOf("#") === 0) {
      d.className = "art-color";
      d.style.background = art;
    } else if (art.indexOf("sh:") === 0) {
      var parts = art.split(":");
      d.className = "art-shape " + parts[1];
      if (parts[2]) d.style.background = parts[2];
      if (parts[1] === "triangle") { d.style.background = "transparent"; d.style.borderBottomColor = parts[2] || "#7cc7b5"; }
      if (parts[1] === "star") d.style.background = parts[2] || "#7cc7b5";
    } else if (art.indexOf("L:") === 0 || art.indexOf("N:") === 0) {
      d.className = "art-letter";
      d.textContent = art.slice(2);
    } else {
      d.textContent = art;
    }
    return d;
  }

  function renderQuestion() {
    var sec = sectionById(quiz.section);
    var qs = questionsOf(quiz.section);
    var q = qs[quiz.order[quiz.at]];
    quiz.locked = false;

    $("quiz-cat").textContent = sec.name;
    $("quiz-progress").textContent = fmt(quiz.at + 1) + " / " + fmt(quiz.order.length);
    $("progress-fill").style.width = Math.round(((quiz.at + 1) / quiz.order.length) * 100) + "%";

    $("question-text").className = "question";
    var qbody = document.querySelector(".quiz-body");
    if (qbody) qbody.classList.remove("rel-body");
    $("question-text").textContent = q.q;

    var vis = $("question-visual");
    vis.innerHTML = "";
    vis.className = "visual" + (q.v ? " has-pic" : "");
    if (q.v) {
      var chars = Array.from(q.v);
      if (chars.length > 2) {
        var row = document.createElement("span");
        row.className = "row-emoji"; row.textContent = q.v;
        vis.appendChild(row);
      } else {
        var big = document.createElement("span");
        big.className = "big-emoji"; big.textContent = q.v;
        vis.appendChild(big);
      }
    }

    quiz.perm = shuffle([0, 1, 2]);
    var opts = $("options");
    opts.className = "options";
    opts.innerHTML = "";
    quiz.perm.forEach(function (orig) {
      var pair = q.o[orig];
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "opt";
      btn.dataset.orig = String(orig);
      var art = document.createElement("span");
      art.className = "opt-art";
      art.appendChild(artNode(pair[0]));
      var lab = document.createElement("span");
      lab.className = "opt-label"; lab.textContent = pair[1];
      btn.appendChild(art); btn.appendChild(lab);
      btn.addEventListener("click", function () { choose(btn, orig); });
      opts.appendChild(btn);
    });

    var nudge = $("nudge");
    nudge.textContent = ""; nudge.className = "nudge";
    paintStars();
  }

  function nudge(text, bad) {
    var el = $("nudge");
    el.textContent = text;
    el.className = "nudge show" + (bad ? " bad" : "");
  }

  function choose(btn, orig) {
    if (!quiz || quiz.locked) return;
    if (btn.classList.contains("dim")) return;
    var qs = questionsOf(quiz.section);
    var q = qs[quiz.order[quiz.at]];

    if (orig === q.a) {
      quiz.locked = true;
      btn.classList.add("correct");
      quiz.runStars++;
      addStar(1);
      sfx("correct");
      nudge(["برافو يا بطل! 🌟", "صح صح! 👏", "إجابة صح ⭐", "انت شاطر! 💚"][Math.floor(Math.random() * 4)], false);
      setTimeout(function () {
        quiz.at++;
        if (quiz.at >= quiz.order.length) {
          finishSection();
        } else {
          persistQuiz();
          renderQuestion();
        }
      }, 820);
    } else {
      btn.classList.add("wrong");
      sfx("wrong");
      nudge("مش دي، جرّب تاني 💛", true);
      setTimeout(function () {
        btn.classList.remove("wrong");
        btn.classList.add("dim");
      }, 420);
    }
  }

  function finishSection() {
    var sec = sectionById(quiz.section);
    var gained = quiz.runStars;
    lastDone = { mode: "quiz", id: quiz.section };
    doneStarsHtml(fmt(gained) + '</span> نجمة في القسم ده');
    delete state.quiz[quiz.section];
    state.finished[quiz.section] = true;
    saveState();
    $("done-burst").textContent = ["🎉", "🏅", "🌟", "🥳"][Math.floor(Math.random() * 4)];
    $("done-title").textContent = "خلصت قسم " + sec.name + "!";
    $("done-star-count").textContent = fmt(gained);
    $("done-line").textContent = gained >= 28 ? "كل الإجابات صح تقريبًا.. انت بطل بجد!" : (gained >= 20 ? ("شغل حلو خالص يا " + ((window.BRAND && window.BRAND.kid) || "بطل") + " 👏") : "كمّل كده وهتبقى أحسن 💪");
    sfx("win");
    show("screen-done");
    paintStars();
  }

  /* ---------- الذاكرة ---------- */
  function paintLevels() {
    paintStars();
    var grid = $("level-grid");
    grid.innerHTML = "";
    LEVELS.forEach(function (lvl, idx) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "level-card";
      var g = document.createElement("span");
      g.className = "lvl-grid";
      g.style.gridTemplateColumns = "repeat(" + lvl.cols + ", 1fr)";
      for (var c = 0; c < lvl.cols * lvl.rows; c++) {
        var dot = document.createElement("i");
        dot.className = "dot";
        g.appendChild(dot);
      }
      var n = document.createElement("span");
      n.className = "lvl-name"; n.textContent = fmt(lvl.pairs) + " أزواج";
      var note = document.createElement("span");
      note.className = "lvl-note";
      note.textContent = idx === state.memLevel ? "آخر مستوى لعبت فيه" : lvl.note;
      card.appendChild(g); card.appendChild(n); card.appendChild(note);
      card.addEventListener("click", function () { startMemory(idx); });
      grid.appendChild(card);
    });
  }

  function startMemory(idx) {
    var lvl = LEVELS[idx];
    state.memLevel = idx; saveState();
    var picks = shuffle(MEM_EMOJI).slice(0, lvl.pairs);
    var deck = shuffle(picks.concat(picks));
    mem = { level: idx, deck: deck, open: [], lock: false, matched: 0, pairs: lvl.pairs };
    $("memory-title").textContent = "لعبة الذاكرة";
    $("memory-nudge").textContent = ""; $("memory-nudge").className = "nudge";
    var board = $("board");
    board.style.gridTemplateColumns = "repeat(" + lvl.cols + ", 1fr)";
    board.innerHTML = "";
    deck.forEach(function (emoji, i) {
      var slot = document.createElement("div");
      slot.className = "card-slot";
      slot.dataset.idx = String(i);
      var inner = document.createElement("div");
      inner.className = "card-inner";
      var back = document.createElement("div");
      back.className = "card-face card-back"; back.textContent = "❓";
      var front = document.createElement("div");
      front.className = "card-face card-front"; front.textContent = emoji;
      inner.appendChild(back); inner.appendChild(front);
      slot.appendChild(inner);
      slot.addEventListener("click", function () { flipCard(slot); });
      board.appendChild(slot);
    });
    paintMemoryStatus();
    show("screen-memory");
  }

  function paintMemoryStatus() {
    $("memory-status").textContent = fmt(mem.matched) + " / " + fmt(mem.pairs) + " أزواج";
  }

  function flipCard(slot) {
    if (!mem || mem.lock) return;
    if (slot.classList.contains("flipped") || slot.classList.contains("matched")) return;
    slot.classList.add("flipped");
    sfx("flip");
    mem.open.push(slot);
    if (mem.open.length < 2) return;

    var a = mem.open[0], b = mem.open[1];
    var ea = mem.deck[+a.dataset.idx], eb = mem.deck[+b.dataset.idx];
    mem.lock = true;
    if (ea === eb) {
      setTimeout(function () {
        a.classList.add("matched"); b.classList.add("matched");
        mem.matched++; paintMemoryStatus();
        addStar(1); sfx("match");
        var nn = $("memory-nudge");
        nn.textContent = "زوج صح! ⭐"; nn.className = "nudge show";
        mem.open = []; mem.lock = false;
        if (mem.matched === mem.pairs) setTimeout(memoryDone, 420);
      }, 300);
    } else {
      setTimeout(function () {
        a.classList.remove("flipped"); b.classList.remove("flipped");
        var nn = $("memory-nudge");
        nn.textContent = "مش زيهم، جرّب تاني 💛"; nn.className = "nudge show bad";
        mem.open = []; mem.lock = false;
      }, 750);
    }
  }

  function memoryDone() {
    $("mem-done-stars").textContent = fmt(mem.pairs);
    state.memDone[String(mem.level)] = true; saveState();
    sfx("win");
    show("screen-memory-done");
    paintStars();
  }

  /* ---------- التربية الدينية ---------- */
  function doneStarsHtml(inner) {
    var el = document.querySelector("#screen-done .done-stars");
    if (!el) return;
    el.innerHTML = '<span class="ico">\u2b50</span><span id="done-star-count">' + inner;
  }

  function religionGroupById(id) {
    for (var i = 0; i < RELIGION_GROUPS.length; i++) if (RELIGION_GROUPS[i].id === id) return RELIGION_GROUPS[i];
    return null;
  }

  function paintReligion() {
    paintStars();
    var grid = $("religion-grid");
    grid.innerHTML = "";
    RELIGION_GROUPS.forEach(function (g, idx) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "section-card" + (idx === RELIGION_GROUPS.length - 1 && RELIGION_GROUPS.length % 2 === 1 ? " wide" : "");
      var ico = document.createElement("span"); ico.className = "sec-ico"; ico.textContent = g.icon;
      var nm = document.createElement("span"); nm.className = "sec-name"; nm.textContent = g.name;
      var note = document.createElement("span"); note.className = "sec-note"; note.textContent = fmt(g.count) + " سؤال";
      card.appendChild(ico); card.appendChild(nm); card.appendChild(note);
      card.addEventListener("click", function () { startReligion(g.id); });
      grid.appendChild(card);
    });
  }

  function startReligion(groupId) {
    rq = { group: groupId, at: 0, score: 0, locked: false };
    religionActive = true;
    show("screen-quiz");
    renderReligionQuestion();
    paintScene();
  }

  function renderReligionQuestion() {
    var g = religionGroupById(rq.group);
    var list = RELIGION_QUESTIONS[rq.group];
    var q = list[rq.at];
    rq.locked = false;

    $("quiz-cat").textContent = g.name;
    $("quiz-progress").textContent = fmt(rq.at + 1) + " / " + fmt(list.length);
    $("progress-fill").style.width = Math.round(((rq.at + 1) / list.length) * 100) + "%";

    var qbody = document.querySelector(".quiz-body");
    if (qbody) qbody.classList.add("rel-body");
    var qt = $("question-text");
    qt.className = "question rel-q";
    qt.textContent = q.q;

    var vis = $("question-visual");
    vis.innerHTML = "";
    vis.className = "visual";

    var opts = $("options");
    opts.className = "options" + (q.o.length <= 2 ? " few" : "");
    opts.innerHTML = "";
    q.o.forEach(function (text, idx) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "opt text-only";
      btn.dataset.idx = String(idx);
      var lab = document.createElement("span");
      lab.className = "opt-label";
      lab.textContent = text;
      btn.appendChild(lab);
      btn.addEventListener("click", function () { chooseReligion(btn, idx); });
      opts.appendChild(btn);
    });

    var nudge = $("nudge");
    nudge.textContent = ""; nudge.className = "nudge";
    paintStars();
  }

  function chooseReligion(btn, idx) {
    if (!rq || rq.locked) return;
    var q = RELIGION_QUESTIONS[rq.group][rq.at];
    rq.locked = true;

    if (idx === q.a) {
      btn.classList.add("correct");
      rq.score++;
      addStar(1);
      sfx("correct");
      nudge(["برافو يا بطل! \ud83c\udf1f", "صح صح! \ud83d\udc4f", "إجابة صح \u2b50", "انت شاطر! \ud83d\udc9a"][Math.floor(Math.random() * 4)], false);
      setTimeout(nextReligionQuestion, 780);
    } else {
      btn.classList.add("wrong");
      var right = $("options").querySelector('[data-idx="' + q.a + '"]');
      if (right) right.classList.add("correct");
      sfx("wrong");
      nudge("الإجابة الصح هي اللي بالأخضر \ud83d\udc9b", true);
      setTimeout(nextReligionQuestion, 1700);
    }
  }

  function nextReligionQuestion() {
    rq.at++;
    if (rq.at >= RELIGION_QUESTIONS[rq.group].length) { finishReligion(); return; }
    renderReligionQuestion();
  }

  function finishReligion() {
    var g = religionGroupById(rq.group);
    var total = RELIGION_QUESTIONS[rq.group].length;
    var score = rq.score;
    lastDone = { mode: "religion", id: rq.group };
    religionActive = false;
    $("question-text").className = "question";
    var qbody = document.querySelector(".quiz-body");
    if (qbody) qbody.classList.remove("rel-body");
    $("done-burst").textContent = ["\ud83c\udf89", "\ud83c\udfc5", "\ud83c\udf1f", "\ud83e\udd73"][Math.floor(Math.random() * 4)];
    $("done-title").textContent = "خلصت قسم " + g.name + "!";
    doneStarsHtml(fmt(score) + '</span> من ' + fmt(total));
    var pct = total ? (score / total) : 0;
    $("done-line").textContent = pct >= 0.9 ? "ما شاء الله عليك! \ud83c\udf1f" : (pct >= 0.65 ? "شغل حلو يا بطل \ud83d\udc4f" : "جرّب تاني وهتبقى أحسن \ud83d\udcaa");
    sfx("win");
    show("screen-done");
    paintStars();
  }

  /* ---------- أزرار ---------- */
  function bind() {
    $("btn-quiz").addEventListener("click", function () { paintSections(); show("screen-sections"); });
    $("btn-memory").addEventListener("click", function () { paintLevels(); show("screen-levels"); });
    $("btn-religion").addEventListener("click", function () { paintReligion(); show("screen-religion"); });
    $("religion-back").addEventListener("click", function () { paintHome(); show("screen-home"); });
    $("btn-continue").addEventListener("click", function () {
      var lp = lastProgress();
      if (lp) startSection(lp.sid, true); else { paintSections(); show("screen-sections"); }
    });

    var restartBtn = $("btn-restart");
    if (restartBtn) restartBtn.addEventListener("click", function () { restartAll(); });
    $("sections-back").addEventListener("click", function () { paintHome(); show("screen-home"); });
    $("quiz-back").addEventListener("click", function () {
      if (religionActive) { religionActive = false; paintReligion(); show("screen-religion"); return; }
      if (quiz) { persistQuiz(); }
      paintSections(); show("screen-sections");
    });
    $("done-again").addEventListener("click", function () {
      if (lastDone && lastDone.mode === "religion") { startReligion(lastDone.id); return; }
      var sid = quiz.section;
      startSection(sid, false);
    });
    $("done-home").addEventListener("click", function () { paintHome(); show("screen-home"); });

    $("levels-back").addEventListener("click", function () { paintHome(); show("screen-home"); });
    $("memory-back").addEventListener("click", function () { paintLevels(); show("screen-levels"); });
    $("mem-again").addEventListener("click", function () { startMemory(mem.level); });
    $("mem-next").addEventListener("click", function () {
      var next = Math.min(mem.level + 1, LEVELS.length - 1);
      startMemory(next);
    });
    $("mem-home").addEventListener("click", function () { paintHome(); show("screen-home"); });

    $("sound-toggle").addEventListener("click", function () {
      state.sound = !state.sound; saveState(); paintHome();
      if (state.sound) sfx("star");
    });

    document.addEventListener("click", function () { actx(); }, { once: true });
  }

  /* ---------- زر الرجوع في الموبايل ---------- */
  window.__back = function () {
    var active = document.querySelector(".screen.active");
    if (!active) return false;
    switch (active.id) {
      case "screen-home": return false;
      case "screen-quiz":
        if (religionActive) { religionActive = false; paintReligion(); show("screen-religion"); }
        else { if (quiz) persistQuiz(); paintSections(); show("screen-sections"); }
        return true;
      case "screen-sections": paintHome(); show("screen-home"); return true;
      case "screen-religion": paintHome(); show("screen-home"); return true;
      case "screen-done": paintHome(); show("screen-home"); return true;
      case "screen-levels": paintHome(); show("screen-home"); return true;
      case "screen-memory": paintLevels(); show("screen-levels"); return true;
      case "screen-memory-done": paintLevels(); show("screen-levels"); return true;
      default: return true;
    }
  };

  /* ---------- تشغيل ---------- */
  bind();
  var apkLink = $("apk-link");
  if (apkLink && (/^appassets/.test(location.host) || location.protocol === "file:")) {
    apkLink.style.display = "none";
  }
  paintHome();
  paintStars();

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") persistQuiz();
  });
  window.addEventListener("pagehide", function () { persistQuiz(); });

  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }
})();
