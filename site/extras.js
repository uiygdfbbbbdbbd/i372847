/* i372847 site extras: snow toggle, press / to search, a secret code, and a little fun. Everything runs in the page; nothing is sent anywhere. */
(function () {
  "use strict";
  var I = window.I3; if (!I) return;
  var $ = I.$;

  // ---------- snow (on by default in December, toggle with the ❄ button) ----------
  var snowOn = (function () { var v = I.ls("i3snow"); return v == null ? new Date().getMonth() === 11 : v === "1"; })();
  var cv = null, flakes = [], raf = 0;
  function startSnow() {
    if (cv) return;
    cv = document.createElement("canvas"); cv.id = "i3-snow"; document.body.appendChild(cv);
    var ctx = cv.getContext("2d"), w, h;
    function size() { w = cv.width = innerWidth; h = cv.height = innerHeight; }
    size(); addEventListener("resize", size);
    var n = Math.min(90, Math.round(innerWidth / 16));
    flakes = []; for (var i = 0; i < n; i++) flakes.push({ x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 2.6, s: 0.3 + Math.random() * 0.9, d: Math.random() * 6.28 });
    var last = performance.now();
    function tick(t) {
      var dt = Math.min(0.05, (t - last) / 1000); last = t;
      if (!document.hidden && !document.querySelector("#i3-player.on")) {
        ctx.clearRect(0, 0, w, h); ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.beginPath();
        for (var i = 0; i < flakes.length; i++) {
          var f = flakes[i]; f.d += dt; f.y += f.s * 40 * dt; f.x += Math.sin(f.d) * 12 * dt;
          if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
          ctx.moveTo(f.x + f.r, f.y); ctx.arc(f.x, f.y, f.r, 0, 6.283);
        }
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
  }
  function stopSnow() { if (!cv) return; cancelAnimationFrame(raf); cv.remove(); cv = null; }
  function setSnow(on) { snowOn = on; I.ls("i3snow", on ? "1" : "0"); if (on) startSnow(); else stopSnow(); }
  var right = document.querySelector(".nav-right");
  if (right) {
    var b = document.createElement("button"); b.className = "nav-fun"; b.title = "Snow on or off"; b.textContent = "❄";
    b.onclick = function () { setSnow(!snowOn); I.toast(snowOn ? "Let it snow ❄" : "Snow off"); };
    right.insertBefore(b, right.firstChild);
  }
  if (snowOn) startSnow();

  // ---------- press / to search games ----------
  addEventListener("keydown", function (e) {
    var t = e.target, typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    if (e.key === "/" && !typing && !document.querySelector("#i3-player.on")) {
      e.preventDefault(); I.go("games");
      setTimeout(function () { var q = $("#g-q"); if (q) q.focus(); }, 60);
    }
  });

  // ---------- confetti ----------
  function confetti(n) {
    var c = document.createElement("canvas"); c.id = "i3-confetti"; document.body.appendChild(c);
    var x = c.getContext("2d"), w = c.width = innerWidth, h = c.height = innerHeight, ps = [], cols = I.COLORS, t0 = performance.now();
    for (var i = 0; i < (n || 160); i++) ps.push({ x: w / 2, y: h / 3, vx: (Math.random() - .5) * 900, vy: -Math.random() * 700 - 150, a: Math.random() * 6, va: (Math.random() - .5) * 12, c: cols[i % cols.length], s: 5 + Math.random() * 6 });
    var last = t0;
    (function tick(t) {
      var dt = Math.min(0.05, (t - last) / 1000); last = t; x.clearRect(0, 0, w, h);
      ps.forEach(function (p) { p.vy += 900 * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore(); });
      if (t - t0 < 3200) requestAnimationFrame(tick); else c.remove();
    })(t0);
  }
  I.confetti = confetti;

  // ---------- secret code: up up down down left right left right b a ----------
  var code = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"], pos = 0;
  addEventListener("keydown", function (e) {
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    pos = k === code[pos] ? pos + 1 : (k === code[0] ? 1 : 0);
    if (pos === code.length) {
      pos = 0; confetti(220); I.toast("🎉 You found the secret code!");
      var r = I.lsj("i3secret", 0); I.ls("i3secret", JSON.stringify(r + 1));
      document.body.classList.toggle("i3-party");
      setTimeout(function () { document.body.classList.remove("i3-party"); }, 6000);
    }
  });
  var st = document.createElement("style");
  st.textContent = "body.i3-party .nav{animation:i3hue 2s linear infinite}@keyframes i3hue{to{filter:hue-rotate(360deg)}}";
  document.head.appendChild(st);

  // ---------- confetti when a streak grows ----------
  var _toast = I.toast;
  I.toast = function (t, bad) { _toast(t, bad); if (!bad && /day streak!/.test(t)) confetti(120); };

  // ---------- badges: little goals that unlock as you use the site (kept in this browser only) ----------
  var BADGES = [
    ["first", "🎮", "First game", "Play any game"],
    ["explore", "🧭", "Explorer", "Play 10 different games"],
    ["hopper", "🦘", "Game hopper", "Play 30 different games"],
    ["regular", "⭐", "Regular", "Start 25 games"],
    ["superfan", "🏆", "Superfan", "Start 100 games"],
    ["online", "🌐", "Better together", "Start a game in an online room"],
    ["collector", "💖", "Collector", "Save 5 games to Favorites"],
    ["roll", "🔥", "On a roll", "Play the game of the day 3 days in a row"],
    ["week", "📅", "Full week", "Play the game of the day 7 days in a row"],
    ["popcorn", "🍿", "Movie night", "Open the Movies or Videos tab"],
    ["hello", "💬", "Say hi", "Open the Chat tab"],
    ["snow", "☃️", "Snow day", "Turn the snow on or off"],
    ["owl", "🦉", "Night owl", "Play a game between midnight and 5 AM"],
    ["lucky", "🎲", "Feeling lucky", "Press the random game button"],
    ["visitor", "🗓️", "Coming back", "Visit the site on 5 different days"],
    ["secret", "🕹️", "Code breaker", "Find the secret code"],
    ["party", "🎉", "Watch party", "Join or start a movie watch party"],
    ["hour", "⏱️", "One hour in", "Play games for an hour in total"],
    ["finder", "🔍", "Quick finder", "Open quick search with Ctrl+K or 🔍"]
  ];
  function got() { return I.lsj("i3badges", {}); }
  function unlock(id) {
    var g = got(); if (g[id]) return;
    var b = BADGES.filter(function (x) { return x[0] === id; })[0]; if (!b) return;
    g[id] = Date.now(); I.ls("i3badges", JSON.stringify(g));
    _toast("🏅 Badge unlocked: " + b[1] + " " + b[2]); confetti(90); paintBtn();
  }
  I.badge = unlock;
  function bump(k) { var n = I.lsj(k, 0) + 1; I.ls(k, JSON.stringify(n)); return n; }
  function check() {
    var r = I.recents().length, plays = I.lsj("i3plays", 0), fav = I.lsj("i3favs", []).length, gd = I.lsj("i3gotd", { n: 0 }).n || 0;
    if (r >= 1 || plays >= 1) unlock("first");
    if (r >= 10) unlock("explore");
    if (r >= 30) unlock("hopper");
    if (plays >= 25) unlock("regular");
    if (plays >= 100) unlock("superfan");
    if (fav >= 5) unlock("collector");
    if (gd >= 3) unlock("roll");
    if (gd >= 7) unlock("week");
    if (I.lsj("i3secret", 0) > 0) unlock("secret");
    if ((I.lsj("i3days", []) || []).length >= 5) unlock("visitor");
  }
  var _play = I.play;
  I.play = function (g, hash) {
    var n = bump("i3plays");
    if (hash && /room=/.test(hash)) unlock("online");
    var h = new Date().getHours(); if (h < 5) unlock("owl");
    var out = _play.apply(this, arguments);
    setTimeout(check, 300); return out;
  };
  var rnd = document.getElementById("g-rand"); if (rnd) rnd.addEventListener("click", function () { unlock("lucky"); });
  document.addEventListener("click", function (e) { var t = e.target; if (t && t.id === "g-rand") unlock("lucky"); if (t && t.classList && t.classList.contains("nav-fun") && t.textContent === "❄") unlock("snow"); }, true);
  I.onPage("movies", function () { unlock("popcorn"); }); I.onPage("videos", function () { unlock("popcorn"); }); I.onPage("chat", function () { unlock("hello"); });
  (function () { var d = new Date(), k = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(), days = I.lsj("i3days", []); if (days.indexOf(k) < 0) { days.push(k); I.ls("i3days", JSON.stringify(days.slice(-60))); } })();
  var bbtn = null;
  function paintBtn() { if (bbtn) { var n = Object.keys(got()).length; bbtn.textContent = "🏅" + (n ? " " + n : ""); } }
  function showBadges() {
    var g = got(), wrap = document.createElement("div"); wrap.className = "i3-badges";
    var head = document.createElement("p"); head.className = "muted"; head.textContent = Object.keys(g).length + " of " + BADGES.length + " unlocked. Badges are saved in this browser.";
    wrap.appendChild(head);
    var grid = document.createElement("div"); grid.className = "bgrid";
    BADGES.forEach(function (b) {
      var c = document.createElement("div"); c.className = "bcell" + (g[b[0]] ? " on" : "");
      var ic = document.createElement("div"); ic.className = "bic"; ic.textContent = g[b[0]] ? b[1] : "🔒";
      var nm = document.createElement("b"); nm.textContent = b[2];
      var ds = document.createElement("small"); ds.textContent = b[3];
      c.append(ic, nm, ds); grid.appendChild(c);
    });
    wrap.appendChild(grid);
    I.modal({ title: "Badges", body: wrap });
  }
  if (right) {
    bbtn = document.createElement("button"); bbtn.className = "nav-fun"; bbtn.title = "Your badges"; bbtn.onclick = showBadges;
    right.insertBefore(bbtn, right.firstChild); paintBtn();
  }
  var bst = document.createElement("style");
  bst.textContent = ".i3-badges .bgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;margin-top:10px}" +
    ".i3-badges .bcell{border:1px solid rgba(127,127,127,.25);border-radius:12px;padding:10px;text-align:center;opacity:.55}" +
    ".i3-badges .bcell.on{opacity:1;border-color:#f5c542;box-shadow:0 0 0 1px #f5c54255 inset}" +
    ".i3-badges .bic{font-size:30px}.i3-badges b{display:block;margin-top:4px;font-size:13px}.i3-badges small{display:block;opacity:.75;font-size:11px;margin-top:2px}";
  document.head.appendChild(bst);
  setTimeout(check, 1200);
  // About page: back up / restore saves
  var abx = document.getElementById("ab-export"), abi = document.getElementById("ab-import");
  if (abx) abx.onclick = function () { I.exportSaves(); };
  if (abi) abi.onclick = function () { I.importSaves(); };
})();
