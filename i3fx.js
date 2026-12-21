/* i3fx: small shared kit for the i372847 games. Sounds made on the fly (no files), a mute button,
   a win/loss record kept in this browser, achievements, confetti and a little screen shake.
   Games carry their own copy inside a script tag with id "i3fx" (see tools/inline_fx.py). */
(function (root) {
  "use strict";
  if (root.I3FX) return;
  var ac = null, master = null, muted = false;
  try { muted = localStorage.getItem("i3fx_mute") === "1"; } catch (e) {}
  function ctx() {
    if (ac) { if (ac.state === "suspended") try { ac.resume(); } catch (e) {} return ac; }
    var A = root.AudioContext || root.webkitAudioContext; if (!A) return null;
    try { ac = new A(); master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination); } catch (e) { ac = null; }
    return ac;
  }
  // unlock audio on the first tap or key, as browsers ask
  ["pointerdown", "keydown", "touchstart"].forEach(function (ev) { root.addEventListener(ev, function () { ctx(); }, { once: true, passive: true }); });
  function tone(f, dur, type, vol, slide, delay) {
    var c = ctx(); if (!c || muted) return;
    var t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.3, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, hp, delay) {
    var c = ctx(); if (!c || muted) return;
    var t = c.currentTime + (delay || 0), n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); f.type = "highpass"; f.frequency.value = hp || 800;
    s.buffer = b; g.gain.value = vol || 0.25; s.connect(f); f.connect(g); g.connect(master); s.start(t);
  }
  var SOUNDS = {
    click: function () { tone(660, 0.05, "square", 0.08); },
    tap: function () { tone(520, 0.06, "triangle", 0.18); },
    place: function () { tone(330, 0.09, "triangle", 0.25, 0.7); noise(0.04, 0.08, 2000); },
    flip: function () { tone(500, 0.07, "triangle", 0.18, 1.6); },
    card: function () { noise(0.07, 0.18, 3000); },
    capture: function () { tone(220, 0.12, "sawtooth", 0.15, 0.5); tone(440, 0.15, "triangle", 0.18, 1.5, 0.05); },
    pop: function () { tone(880, 0.08, "sine", 0.22, 1.8); },
    combo: function (n) { var b = 520 + Math.min(8, n || 1) * 60; tone(b, 0.1, "triangle", 0.2); tone(b * 1.5, 0.12, "triangle", 0.16, 1, 0.06); },
    drop: function () { tone(180, 0.12, "sine", 0.3, 0.6); },
    perfect: function () { tone(784, 0.1, "triangle", 0.2); tone(1175, 0.16, "triangle", 0.18, 1, 0.07); },
    roll: function () { for (var i = 0; i < 5; i++) noise(0.03, 0.12, 2500, i * 0.05); },
    shoot: function () { noise(0.06, 0.2, 400); tone(140, 0.08, "sine", 0.25, 0.5); },
    hit: function (v) { tone(900 + (v || 0) * 400, 0.03, "square", Math.min(0.2, 0.05 + (v || 0) * 0.15)); },
    pocket: function () { tone(160, 0.2, "sine", 0.3, 0.5); noise(0.08, 0.1, 300, 0.02); },
    move: function () { tone(440, 0.05, "triangle", 0.12); },
    boom: function () { noise(0.4, 0.35, 120); tone(90, 0.35, "sine", 0.35, 0.4); },
    error: function () { tone(200, 0.12, "square", 0.12); tone(150, 0.16, "square", 0.12, 1, 0.1); },
    tick: function () { tone(1200, 0.02, "square", 0.06); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.22, "triangle", 0.22, 1, i * 0.11); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { tone(f, 0.26, "sawtooth", 0.12, 0.97, i * 0.14); }); },
    start: function () { tone(440, 0.1, "triangle", 0.2); tone(880, 0.16, "triangle", 0.2, 1, 0.1); }
  };
  function sound(name, arg) { if (muted) return; var f = SOUNDS[name]; if (f) try { f(arg); } catch (e) {} }
  function setMuted(m) { muted = !!m; try { localStorage.setItem("i3fx_mute", muted ? "1" : "0"); } catch (e) {} if (btn) btn.textContent = muted ? "🔇" : "🔊"; }
  var btn = null;
  function muteButton(opts) {
    opts = opts || {};
    if (btn) return btn;
    btn = document.createElement("button");
    btn.textContent = muted ? "🔇" : "🔊"; btn.title = "Sound on or off (M)";
    btn.style.cssText = "position:fixed;z-index:30;" + (opts.pos || "left:10px;bottom:10px") + ";width:38px;height:38px;border-radius:50%;border:0;background:#0007;color:#fff;font-size:18px;cursor:pointer;line-height:38px;padding:0";
    btn.onclick = function (e) { e.stopPropagation(); setMuted(!muted); if (!muted) sound("tap"); };
    btn.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    (document.body || document.documentElement).appendChild(btn);
    root.addEventListener("keydown", function (e) { var t = e.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return; if (e.key === "m" || e.key === "M") setMuted(!muted); });
    return btn;
  }
  // ---- win / loss record ----
  function rec(game) { try { return JSON.parse(localStorage.getItem("i3fx_rec_" + game) || "null") || { w: 0, l: 0, d: 0, s: 0, b: 0 }; } catch (e) { return { w: 0, l: 0, d: 0, s: 0, b: 0 }; } }
  function result(game, out) {
    var r = rec(game);
    seen(game); if (out === "win") addWeekWin();
    if (out === "win") { r.w++; r.s = Math.max(0, r.s) + 1; r.b = Math.max(r.b, r.s); } else if (out === "loss") { r.l++; r.s = 0; } else r.d++;
    try { localStorage.setItem("i3fx_rec_" + game, JSON.stringify(r)); } catch (e) {}
    sound(out === "win" ? "win" : out === "loss" ? "lose" : "pop");
    if (out === "win") confetti();
    return r;
  }
  // which page a game key belongs to, so the site's Trophy room can link records to games
  function seen(game) {
    try { var f = (location.pathname.split("/").pop() || "").replace(/\.html?$/i, ""); if (!f || f === game) return;
      var m = JSON.parse(localStorage.getItem("i3fx_map") || "{}"); if (m[game] !== f) { m[game] = f; localStorage.setItem("i3fx_map", JSON.stringify(m)); } } catch (e) {}
  }
  function weekKey() { var d = new Date(), j = new Date(d.getFullYear(), 0, 1); return d.getFullYear() + "w" + Math.ceil(((d - j) / 864e5 + j.getDay() + 1) / 7); }
  function addWeekWin() { try { var k = weekKey(), o = JSON.parse(localStorage.getItem("i3fx_wk") || "null"); if (!o || o.k !== k) o = { k: k, w: 0 }; o.w++; localStorage.setItem("i3fx_wk", JSON.stringify(o)); } catch (e) {} }
  // ---- achievements: games list theirs with achList, then unlock with ach ----
  function achGot(game) { try { return JSON.parse(localStorage.getItem("i3fx_ach_" + game) || "{}") || {}; } catch (e) { return {}; } }
  var defs = {};
  function achList(game, list) {
    defs[game] = list || []; seen(game);
    try { localStorage.setItem("i3fx_achdef_" + game, JSON.stringify(defs[game].map(function (a) { return [a.id, a.t, a.d || "", a.i || "🏆"]; }))); } catch (e) {}
    return list;
  }
  var toastBox = null;
  function toast(text, icon, sub) {
    if (!document.body) return;
    if (!toastBox) { toastBox = document.createElement("div"); toastBox.style.cssText = "position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:60;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none"; document.body.appendChild(toastBox); }
    var t = document.createElement("div");
    t.style.cssText = "display:flex;gap:10px;align-items:center;background:#15171ef2;color:#fff;border:1px solid #f5c54288;border-radius:14px;padding:9px 16px 9px 12px;font:600 14px system-ui,sans-serif;box-shadow:0 8px 28px #0008;max-width:86vw;opacity:0;transform:translateY(-12px);transition:opacity .25s,transform .25s";
    var ic = document.createElement("span"); ic.style.fontSize = "24px"; ic.textContent = icon || "🏆";
    var tx = document.createElement("div"); var a = document.createElement("div"); a.textContent = text; tx.appendChild(a);
    if (sub) { var b = document.createElement("div"); b.style.cssText = "font-weight:400;font-size:12px;opacity:.8"; b.textContent = sub; tx.appendChild(b); }
    t.appendChild(ic); t.appendChild(tx); toastBox.appendChild(t);
    requestAnimationFrame(function () { t.style.opacity = "1"; t.style.transform = "none"; });
    setTimeout(function () { t.style.opacity = "0"; t.style.transform = "translateY(-12px)"; setTimeout(function () { t.remove(); }, 300); }, 3600);
  }
  function ach(game, id) {
    var g = achGot(game); if (g[id]) return false;
    g[id] = Date.now(); try { localStorage.setItem("i3fx_ach_" + game, JSON.stringify(g)); } catch (e) {}
    seen(game);
    var d = (defs[game] || []).filter(function (a) { return a.id === id; })[0] || { t: id };
    sound("perfect"); toast("Achievement: " + d.t, d.i || "🏆", d.d);
    return true;
  }
  function achText(game) { var n = (defs[game] || []).length; if (!n) return ""; var g = achGot(game), k = 0; defs[game].forEach(function (a) { if (g[a.id]) k++; }); return "🏆 " + k + " of " + n + " achievements"; }
  function recordText(game) { var r = rec(game); if (!r.w && !r.l && !r.d) return ""; return "Your record: " + r.w + " won · " + r.l + " lost" + (r.d ? " · " + r.d + " tied" : "") + (r.s > 1 ? " · on a " + r.s + " win streak 🔥" : "") + (r.b > 1 ? " · best streak " + r.b : ""); }
  // ---- best scores kept in this browser ----
  function best(game, score, lowWins) {
    var k = "i3fx_best_" + game, old = null; try { old = localStorage.getItem(k); } catch (e) {}
    old = old == null ? null : +old;
    if (score == null) return old;
    var better = old == null || (lowWins ? score < old : score > old);
    if (better) try { localStorage.setItem(k, String(score)); } catch (e) {}
    return { best: better ? score : old, isNew: better && old != null };
  }
  // ---- confetti and shake ----
  function confetti(n) {
    if (document.body && document.body.classList.contains("lo")) return;
    var c = document.createElement("canvas"); c.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:40";
    document.body.appendChild(c); var x = c.getContext("2d"), w = c.width = innerWidth, h = c.height = innerHeight, ps = [], cols = ["#ff5d6c", "#ffd34d", "#4cd964", "#4fa8ff", "#d7a6ff", "#ff9f43"], t0 = performance.now(), last = t0;
    for (var i = 0; i < (n || 140); i++) ps.push({ x: w / 2 + (Math.random() - .5) * 80, y: h / 3, vx: (Math.random() - .5) * 900, vy: -Math.random() * 700 - 150, a: Math.random() * 6, va: (Math.random() - .5) * 12, c: cols[i % cols.length], s: 5 + Math.random() * 6 });
    (function tick(t) { var dt = Math.min(0.05, (t - last) / 1000); last = t; x.clearRect(0, 0, w, h);
      ps.forEach(function (p) { p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore(); });
      if (t - t0 < 2800) requestAnimationFrame(tick); else c.remove(); })(t0);
  }
  function shake(el, px) {
    el = el || document.body; if (!el || !el.animate || (document.body && document.body.classList.contains("lo"))) return;
    var p = px || 6; el.animate([{ transform: "translate(0,0)" }, { transform: "translate(" + p + "px," + (-p / 2) + "px)" }, { transform: "translate(" + (-p) + "px," + (p / 2) + "px)" }, { transform: "translate(" + (p / 2) + "px,0)" }, { transform: "translate(0,0)" }], { duration: 260 });
  }
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 20); } catch (e) {} }
  root.I3FX = { sound: sound, muteButton: muteButton, setMuted: setMuted, muted: function () { return muted; }, result: result, record: rec, recordText: recordText, best: best, ach: ach, achList: achList, achGot: achGot, achText: achText, toast: toast, confetti: confetti, shake: shake, buzz: buzz };
})(window);
