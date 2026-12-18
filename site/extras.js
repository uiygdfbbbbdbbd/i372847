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
})();
