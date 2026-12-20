/* i372847 more features: play time stats, quick search (Ctrl+K), keyboard shortcuts. All saved in this browser only. */
(function () {
  "use strict";
  var I = window.I3; if (!I) return;
  var $ = I.$, el = I.el, esc = I.esc;

  // ---------- play time: counts the time a game is open and the tab is visible ----------
  var cur = null;
  var _play = I.play;
  I.play = function (g) { cur = g; return _play.apply(this, arguments); };
  function times() { return I.lsj("i3time", {}); }
  setInterval(function () {
    var p = document.getElementById("i3-player");
    if (!cur || !p || !p.classList.contains("on") || document.hidden) return;
    var t = times(); t[cur.id] = (t[cur.id] || 0) + 5; I.ls("i3time", JSON.stringify(t));
    var n = I.lsj("i3timen", {}); if (n[cur.id] !== cur.name) { n[cur.id] = cur.name; I.ls("i3timen", JSON.stringify(n)); }
    var tot = 0; for (var k in t) tot += t[k];
    if (tot >= 3600 && I.badge) I.badge("hour");
  }, 5000);
  function dur(s) { s = Math.round(s || 0); if (s < 60) return s + "s"; var m = Math.floor(s / 60); if (m < 60) return m + " min"; var h = Math.floor(m / 60); return h + " h " + (m % 60) + " min"; }

  function showStats() {
    var t = times(), names = I.lsj("i3timen", {}), ids = Object.keys(t), total = 0;
    ids.forEach(function (k) { total += t[k]; });
    ids.sort(function (a, b) { return t[b] - t[a]; });
    var gd = I.lsj("i3gotd", { n: 0 }), days = I.lsj("i3days", []), badges = Object.keys(I.lsj("i3badges", {})).length;
    var cells = [
      [dur(total), "time playing"], [String(I.lsj("i3plays", 0)), "games started"], [String(I.recents().length), "different games"],
      [String(I.favs().length), "favorites"], [String((gd && gd.n) || 0), "day streak"], [String(days.length), "days visited"],
      [String(I.lsj("i3moviehist", []).length), "movies opened"], [String(badges), "badges"]
    ];
    var w = document.createElement("div");
    w.innerHTML = '<div class="st-grid">' + cells.map(function (c) { return '<div class="st-cell"><b>' + esc(c[0]) + "</b><small>" + esc(c[1]) + "</small></div>"; }).join("") + "</div>" +
      '<div class="muted small" style="margin-bottom:4px">Most played (by time)</div><div id="st-top"></div>' +
      '<p class="muted small" style="margin-top:12px">These stats are kept in this browser. Back them up from the About page to move them to another computer.</p>';
    var top = $("#st-top", w), max = ids.length ? t[ids[0]] : 1;
    if (!ids.length) top.innerHTML = '<div class="muted small">Play a game for a bit and it shows up here.</div>';
    ids.slice(0, 8).forEach(function (id) {
      var r = el('<div class="st-row"><span style="width:38%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span><div class="st-bar"><i></i></div><span class="muted small" style="width:80px;text-align:right"></span></div>');
      r.children[0].textContent = names[id] || id; r.querySelector("i").style.width = Math.max(4, Math.round(t[id] / max * 100)) + "%"; r.children[2].textContent = dur(t[id]);
      top.appendChild(r);
    });
    I.modal({ title: "📊 Your stats", body: w, foot: [{ label: "Reset play time", click: function (m) { I.confirm("Clear the play time you've built up in this browser?", "Clear", true).then(function (y) { if (y) { I.ls("i3time", "{}"); I.ls("i3timen", "{}"); m.close(); I.toast("Play time cleared"); } }); } }, { label: "Close", cls: "pri", click: function (m) { m.close(); } }] });
  }
  I.showStats = showStats;

  // ---------- quick search: Ctrl+K (or the 🔍 button) finds games, movies, pages and actions ----------
  var PAGES = [["home", "🚀", "Launch"], ["games", "🎮", "Games"], ["online", "👥", "Play online"], ["chat", "💬", "Chat"], ["videos", "📺", "Videos"], ["movies", "🎬", "Movies"], ["scores", "🏆", "Scores"], ["how", "❓", "How it works"], ["about", "ℹ️", "About"]];
  function actions() {
    return [
      ["🎲", "Play a random game", function () { I.loadGames().then(function (g) { if (g.length) I.play(g[Math.floor(Math.random() * g.length)]); }); }],
      ["🍿", "Watch a random movie", function () { var ms = I.movies ? I.movies() : []; if (ms.length) { var m = ms[Math.floor(Math.random() * ms.length)]; I.go("movies"); I.theater(m[0], m[1], m[2]); } }],
      ["👥", "Start or join a watch party", function () { I.go("movies"); setTimeout(function () { var c = $("#m-pc"); if (c) c.focus(); }, 80); }],
      ["📊", "Your stats", showStats],
      ["🏆", "Daily challenge", function () { playDaily(); }],
      ["🏅", "Your badges", function () { var b = document.querySelector('.nav-fun[title="Your badges"]'); if (b) b.click(); }],
      ["⬇", "Back up my saves", function () { I.exportSaves(); }],
      ["⬆", "Restore saves from a backup", function () { I.importSaves(); }],
      ["⌨️", "Keyboard shortcuts", showKeys]
    ];
  }
  var qsOpen = false;
  function quickSearch() {
    if (qsOpen) return; qsOpen = true; if (I.badge) I.badge("finder");
    var bg = el('<div class="qs-bg"><div class="qs" role="dialog" aria-label="Quick search"><input placeholder="Search games, movies, pages…" autocomplete="off"><div class="qs-list"></div><div class="qs-foot">↑ ↓ to move · Enter to open · Esc to close</div></div></div>');
    document.body.appendChild(bg);
    var inp = $("input", bg), listEl = $(".qs-list", bg), items = [], sel = 0, games = [];
    function close() { qsOpen = false; bg.remove(); document.removeEventListener("keydown", key, true); }
    function score(name, q) { var n = name.toLowerCase(); if (!q) return 1; if (n.indexOf(q) === 0) return 3; if (n.indexOf(" " + q) >= 0) return 2; return n.indexOf(q) >= 0 ? 1 : 0; }
    function build() {
      var q = inp.value.trim().toLowerCase(), out = [];
      PAGES.forEach(function (p) { var s = score(p[2], q); if (s) out.push({ s: s + 1, ic: p[1], t: p[2], k: "page", go: function () { I.go(p[0]); } }); });
      actions().forEach(function (a) { var s = score(a[1], q); if (s && (q || out.length < 30)) out.push({ s: s + (q ? 1 : 0), ic: a[0], t: a[1], k: "action", go: a[2] }); });
      if (q) {
        games.forEach(function (g) { var s = score(g.name, q); if (s) out.push({ s: s + 0.5, ic: g.multiplayer ? "👥" : "🎮", t: g.name, k: "game", go: function () { I.play(g); } }); });
        (I.movies ? I.movies() : []).forEach(function (m) { var s = score(m[1], q); if (s) out.push({ s: s, ic: "🎬", t: m[1] + (m[2] ? " (" + m[2] + ")" : ""), k: "movie", go: function () { I.go("movies"); I.theater(m[0], m[1], m[2]); } }); });
      }
      out.sort(function (a, b) { return b.s - a.s; });
      items = out.slice(0, 40); sel = 0; paint();
    }
    function paint() {
      listEl.innerHTML = "";
      if (!items.length) { listEl.innerHTML = '<div class="muted small" style="padding:10px">Nothing found.</div>'; return; }
      items.forEach(function (it, i) {
        var r = el('<div class="qs-item"><span class="ic"></span><span class="t"></span><span class="k"></span></div>');
        r.children[0].textContent = it.ic; r.children[1].textContent = it.t; r.children[2].textContent = it.k;
        if (i === sel) r.classList.add("on");
        r.onmousedown = function (e) { e.preventDefault(); pick(i); };
        listEl.appendChild(r);
      });
      var on = listEl.children[sel]; if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
    }
    function pick(i) { var it = items[i]; if (!it) return; close(); try { it.go(); } catch (e) { I.toast(String(e.message || e), true); } }
    function key(e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); paint(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); paint(); }
      else if (e.key === "Enter") { e.preventDefault(); pick(sel); }
    }
    document.addEventListener("keydown", key, true);
    bg.addEventListener("mousedown", function (e) { if (e.target === bg) close(); });
    inp.oninput = build;
    build(); setTimeout(function () { inp.focus(); }, 20);
    I.loadGames().then(function (g) { games = g || []; if (inp.value.trim()) build(); }).catch(function () {});
  }
  I.quickSearch = quickSearch;

  function showKeys() {
    var rows = [["Ctrl + K", "Quick search: games, movies, pages"], ["/", "Search the games list"], ["?", "Show these shortcuts"], ["Esc", "Close a box or leave a game"], ["S", "Your stats"]];
    I.modal({ title: "⌨️ Keyboard shortcuts", body: rows.map(function (r) { return '<div class="st-row"><span style="width:110px"><span class="kbd">' + esc(r[0]) + "</span></span><span>" + esc(r[1]) + "</span></div>"; }).join("") });
  }

  addEventListener("keydown", function (e) {
    var t = e.target, typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) { e.preventDefault(); quickSearch(); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("#i3-player.on") || document.querySelector(".i3-modal-bg") || qsOpen) return;
    if (e.key === "?") { e.preventDefault(); showKeys(); }
    else if (e.key === "s" || e.key === "S") { e.preventDefault(); showStats(); }
  });

  var right = document.querySelector(".nav-right");
  if (right) {
    var b = document.createElement("button"); b.className = "nav-fun"; b.title = "Quick search (Ctrl+K)"; b.textContent = "🔍";
    b.onclick = quickSearch; right.insertBefore(b, right.firstChild);
  }
  // ---------- daily challenge: the same Gem Swap board for everyone today, with today's top scores ----------
  function dayKey() { var d = new Date(); return d.getFullYear() + ("0" + (d.getMonth() + 1)).slice(-2) + ("0" + d.getDate()).slice(-2); }
  function playDaily() { I.loadGames().then(function (gs) { var g = (gs || []).filter(function (x) { return x.id === "GemSwap"; })[0]; if (g) I.play(g, "daily"); else I.toast("The daily challenge game didn't load. Try again in a moment.", true); }); }
  I.playDaily = playDaily;
  function dailyBanner() {
    var pg = document.getElementById("page-games"), rows = document.getElementById("g-rows");
    if (!pg || !rows || document.getElementById("daily-ch")) return;
    var d = el('<div class="daily" id="daily-ch"><div style="font-size:34px">🏆</div><div><div class="dk">Daily challenge</div><div class="dn">Today\'s Gem Swap board</div><div class="muted small">Same gems for everyone. 90 seconds. New board every day.</div></div>' +
      '<div class="dtop">Loading today\'s top scores…</div><button class="btn pri" id="daily-go">▶ Play today\'s challenge</button></div>');
    rows.parentNode.insertBefore(d, rows);
    $("#daily-go", d).onclick = playDaily;
    var mine = +(I.ls("gemswap_daily_" + dayKey()) || 0);
    I.api("/api/scores?game=GemSwap&board=d" + dayKey() + "&limit=3", { auth: false }).then(function (j) {
      var t = $(".dtop", d), list = (j.scores || []);
      t.textContent = list.length ? "Today's top: " + list.map(function (r, i) { return (i + 1) + ". " + r.name + " " + r.score; }).join("  ·  ") : "No scores yet today. Be the first!";
      if (mine) t.textContent += "  ·  Your best today: " + mine;
    }).catch(function () { $(".dtop", d).textContent = mine ? "Your best today: " + mine : "Scores couldn't load right now."; });
  }
  I.onPage("games", function () { setTimeout(dailyBanner, 50); });
  if (location.hash === "#games") setTimeout(dailyBanner, 600);

  // home page: a card for stats once the cards are built
  function homeCard() {
    var box = document.getElementById("home-extras"); if (!box || box.querySelector(".hc-stats")) return;
    if (!box.children.length) return;
    var d = el('<div class="hcard hc-stats"><div class="ic">📊</div><h4>Your stats</h4><p>Play time, streaks and your most played games.</p></div>');
    d.onclick = showStats; box.appendChild(d);
  }
  var tries = 0, ht = setInterval(function () { homeCard(); if (++tries > 20 || document.querySelector(".hc-stats")) clearInterval(ht); }, 500);
})();
