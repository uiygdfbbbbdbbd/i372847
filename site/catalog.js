/* Games catalog, Play online, Scores and the home page extras. */
(function () {
  "use strict";
  var I = window.I3, $ = I.$, el = I.el, esc = I.esc;
  var games = [], byId = {}, filter = "all", sort = "popular", query = "", shown = 0, PAGE = 96;

  function card(g) {
    var st = I.stats(), plays = (st.plays || {})[g.id] || 0, r = (st.ratings || {})[g.id];
    var c = el('<div class="gcard" tabindex="0"><div class="gthumb" style="' + I.thumbStyle(g) + '">' + (g.image ? "" : esc(I.initials(g.name))) + "</div>" +
      '<div class="badges">' + (g.multiplayer ? '<span class="pill mp">👥 Online</span>' : "") + "</div>" +
      '<button class="fav' + (I.isFav(g.id) ? " on" : "") + '" title="Favorite">★</button>' +
      '<div class="gi"><div class="gn"></div><div class="gm">' +
      (plays ? "<span>▶ " + I.num(plays) + "</span>" : "") + (r ? "<span>★ " + r.avg + "</span>" : "") +
      (g.official ? '<span class="pill new">Featured</span>' : "") + "</div></div></div>");
    $(".gn", c).textContent = g.name;
    c.title = g.description || g.name;
    c.onclick = function (e) {
      if (e.target.classList.contains("fav")) { e.stopPropagation(); var on = I.toggleFav(g.id); e.target.classList.toggle("on", on); I.toast(on ? "Added to favorites" : "Removed from favorites"); if (filter === "favs") render(); return; }
      details(g);
    };
    c.onkeydown = function (e) { if (e.key === "Enter") details(g); };
    return c;
  }

  // Kinds of game, guessed from each game's name and description
  var KINDS = {
    "Racing": /\b(rac(e|er|ing)|kart|drift|drive|driving|cars?|speed|lap)\b/i,
    "Shooter": /\b(shoot\w*|guns?|tanks?|sniper|fps|blast\w*|bullets?|laser|siege|arena)\b/i,
    "Puzzle": /\b(puzzles?|match|2048|sudoku|words?|maze|logic|blocks?|merge|memory|tetr\w*)\b/i,
    "Board & cards": /\b(chess|checkers|board|cards?|reversi|mancala|dots|tac|domino\w*|dice|boxes|seeds)\b/i,
    "Sports": /\b(soccer|football|basket\w*|golf|hockey|tennis|pong|bowling|sumo|putt|ball)\b/i,
    "Tycoon & idle": /\b(tycoon|idle|clicker|empire|build\w*|craft\w*|forge|shop|store|restaurant|mall|park\w*)\b/i,
    "3D": /\b3d\b/i,
    "Arcade": /\b(arcade|runner|run|jump\w*|snake|flap\w*|retro|platform\w*|dodge|brick)\b/i
  };
  function list() {
    var st = I.stats(), q = query.toLowerCase(), out = games;
    if (filter === "mp") out = out.filter(function (g) { return g.multiplayer; });
    else if (filter === "orig") out = out.filter(function (g) { return g.official; });
    else if (filter === "favs") { var f = I.favs(); out = f.map(function (id) { return byId[id]; }).filter(Boolean); }
    else if (filter === "recent") { var rc = I.recents(); out = rc.map(function (id) { return byId[id]; }).filter(Boolean); }
    else if (filter.indexOf("k:") === 0 && KINDS[filter.slice(2)]) { var rx = KINDS[filter.slice(2)]; out = out.filter(function (g) { return rx.test(g.name + " " + (g.description || "") + " " + (g.tags || []).join(" ")); }); }
    if (q) out = out.filter(function (g) { return g.name.toLowerCase().indexOf(q) >= 0 || (g.description || "").toLowerCase().indexOf(q) >= 0; });
    if (filter !== "favs" && filter !== "recent") {
      out = out.slice();
      if (sort === "popular") out.sort(function (a, b) { return ((st.plays || {})[b.id] || 0) - ((st.plays || {})[a.id] || 0) || (b.official - a.official) || a.name.localeCompare(b.name); });
      else if (sort === "rated") out.sort(function (a, b) { var x = (st.ratings || {})[a.id], y = (st.ratings || {})[b.id]; return (y ? y.avg + y.n / 1000 : 0) - (x ? x.avg + x.n / 1000 : 0); });
      else if (sort === "az") out.sort(function (a, b) { return a.name.localeCompare(b.name); });
      else if (sort === "za") out.sort(function (a, b) { return b.name.localeCompare(a.name); });
      else if (sort === "random") { for (var i = out.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = out[i]; out[i] = out[j]; out[j] = t; } }
    }
    return out;
  }

  function render() {
    var grid = $("#g-grid"), more = $("#g-more"), items = list();
    grid.innerHTML = ""; shown = 0;
    $("#g-count").textContent = items.length + " game" + (items.length === 1 ? "" : "s");
    if (!items.length) { grid.innerHTML = '<div class="empty" style="grid-column:1/-1">' + (filter === "favs" ? "No favorites yet. Tap the ★ on a game to save it here." : filter === "recent" ? "Games you play show up here." : "No games match that.") + "</div>"; more.style.display = "none"; return; }
    function addMore() {
      var frag = document.createDocumentFragment();
      items.slice(shown, shown + PAGE).forEach(function (g) { frag.appendChild(card(g)); });
      shown += PAGE; grid.appendChild(frag);
      more.style.display = shown < items.length ? "" : "none";
    }
    more.onclick = addMore;
    addMore();
  }

  function rows() {
    // Featured rows shown above the grid when nothing is being searched.
    var box = $("#g-rows"); box.innerHTML = "";
    if (query || filter !== "all") return;
    var mp = games.filter(function (g) { return g.multiplayer; });
    var rc = I.recents().map(function (id) { return byId[id]; }).filter(Boolean).slice(0, 12);
    function row(title, list) {
      if (!list.length) return;
      box.appendChild(el('<div class="gsec">' + title + "</div>"));
      var r = el('<div class="hscroll"></div>');
      list.forEach(function (g) { r.appendChild(card(g)); });
      box.appendChild(r);
    }
    var gd = gameOfDay();
    if (gd) {
      var sk = dayStreak();
      var h = el('<div class="gotd"><div class="gotd-img" style="' + I.thumbStyle(gd) + '"></div><div class="gotd-txt"><div class="gotd-k">🌟 Game of the day</div><div class="gotd-n"></div><div class="gotd-d"></div>' +
        '<div class="row" style="margin-top:10px;gap:8px;align-items:center"><button class="btn pri gotd-p">▶ Play</button><span class="muted small gotd-s"></span></div></div></div>');
      $(".gotd-n", h).textContent = gd.name;
      $(".gotd-d", h).textContent = (gd.description || "").slice(0, 170) + ((gd.description || "").length > 170 ? "…" : "");
      $(".gotd-s", h).textContent = sk.today ? "Played today. Streak: " + sk.n + " day" + (sk.n === 1 ? "" : "s") + " 🔥" : sk.n ? "Play today to keep your " + sk.n + " day streak" : "Play it every day to build a streak";
      $(".gotd-p", h).onclick = function () { markDay(); I.play(gd); };
      box.appendChild(h);
    }
    if (rc.length) row("Keep playing", rc);
    var party = ["ReflexRumble", "HotPotato", "PuttParty", "QuadPong", "SnowballBrawl", "HexDrop", "KartDash", "BlastMaze", "KeyboardBlitz", "BrainBuzz", "SumoBumpers", "GobbleHole", "PaintPanic", "FleetStrike", "MegaTacToe", "MemoryDuel", "BoomHills", "NeonTrails", "BoxClaim", "FlipField", "JumpKings", "SeedSow", "EightsUp", "RaceHome", "GemSwap", "CueClash", "StackUp", "LetterBomb", "DoodleGuess", "AirHockeyDuel", "FourInARow"];
    var pl = party.map(function (n) { return games.filter(function (g) { return (g.file || "").replace(/\.html$/i, "") === n; })[0]; }).filter(Boolean);
    if (pl.length >= 3) {
      row('🎉 Party games <span class="pill mp">quick rounds with friends</span>', pl);
      var ph = box.lastChild && box.lastChild.previousSibling;
      if (ph) {
        var rb = el('<button class="chip" style="margin-left:8px">🎲 Random party game</button>');
        rb.onclick = function () { I.play(pl[Math.floor(Math.random() * pl.length)]); };
        ph.appendChild(rb);
      }
    }
    row('👥 Play with friends <span class="pill mp">online</span>', mp);
    box.appendChild(el('<div class="gsec">All games</div>'));
  }

  // Game of the day: the same pick for everyone, changes at midnight.
  function dayKey(d) { d = d || new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  function gameOfDay() {
    var pool = games.filter(function (g) { return g.official && g.image && (g.description || "").length > 80 && !/^(1v1|1\.|3\.|-3|ashfall|breachline|geometry|embed)/i.test(g.file); });
    if (!pool.length) return null;
    var k = dayKey(), h = 0; for (var i = 0; i < k.length; i++) h = (h * 131 + k.charCodeAt(i)) >>> 0;
    pool.sort(function (a, b) { return a.file < b.file ? -1 : 1; });
    return pool[h % pool.length];
  }
  function dayStreak() {
    var s = I.lsj("i3gotd", { last: "", n: 0 }), today = dayKey(), y = dayKey(new Date(Date.now() - 864e5));
    return { today: s.last === today, n: s.last === today || s.last === y ? s.n : 0 };
  }
  function markDay() {
    var s = I.lsj("i3gotd", { last: "", n: 0 }), today = dayKey(), y = dayKey(new Date(Date.now() - 864e5));
    if (s.last === today) return;
    s.n = s.last === y ? s.n + 1 : 1; s.last = today; I.ls("i3gotd", JSON.stringify(s));
    if (s.n > 1) I.toast("🔥 " + s.n + " day streak!");
  }

  function details(g) {
    var st = I.stats(), r = (st.ratings || {})[g.id], plays = (st.plays || {})[g.id] || 0;
    var m = I.modal({ title: "", cls: "wide", body:
      '<div class="gdet"><div><div class="gthumb" style="' + I.thumbStyle(g) + '">' + (g.image ? "" : esc(I.initials(g.name))) + "</div>" +
      '<div class="row" style="margin-top:12px"><button class="btn pri" id="d-play" style="flex:1;padding:10px">▶ Play</button>' +
      (g.multiplayer ? '<button class="btn" id="d-mp" style="flex:1;padding:10px">👥 Play online</button>' : "") +
      '<button class="btn" id="d-fav">' + (I.isFav(g.id) ? "★ Saved" : "☆ Save") + "</button></div>" +
      '<div class="row small muted" style="margin-top:8px"><span>▶ ' + I.num(plays) + " plays</span><span>★ " + (r ? r.avg + " (" + r.n + ")" : "not rated yet") + '</span><button class="chip" id="d-rate">Rate it</button><button class="chip" id="d-share">Copy link</button><button class="chip" id="d-dl" title="Save this game as a file you can open later">⬇ Download</button><button class="chip" id="d-tab">Open in new tab</button></div>' +
      '<div id="d-rec"></div><div id="d-top"></div><div id="d-sim"></div></div>' +
      '<div><div style="font-size:22px;font-weight:700" id="d-n"></div><div class="row" style="margin:6px 0">' + (g.multiplayer ? '<span class="pill mp">👥 ' + esc(g.players || "Online") + " players</span>" : "") + (g.official ? '<span class="pill new">Featured</span>' : "") + "</div>" +
      '<p class="muted" id="d-desc" style="white-space:pre-wrap"></p>' +
      '<div class="gsec" style="margin-top:14px">Comments</div><div class="row"><input class="i3-in" id="d-cin" maxlength="400" placeholder="Say what you think…" style="flex:1"><button class="btn pri" id="d-cgo">Post</button></div>' +
      '<div class="clist" id="d-cl"><div class="muted small">Loading…</div></div></div></div>' });
    (function () {
      var o = I.gameTrophies ? I.gameTrophies(g.id) : null, box = $("#d-rec", m.body); if (!o || !box) return;
      var tot = Math.max(o.def.length, o.an), line = el('<div class="d-rec small"></div>');
      line.textContent = "Your record: " + (o.r.w || 0) + " won · " + (o.r.l || 0) + " lost" + (o.r.b > 1 ? " · best streak " + o.r.b : "") + (tot ? "  ·  🏆 " + o.an + " of " + tot + " achievements" : "");
      line.title = "Open the Trophy room"; line.style.cursor = "pointer"; line.onclick = function () { m.close(); I.showTrophies(); };
      box.appendChild(line);
    })();
    $("#d-n", m.body).textContent = g.name;
    $("#d-desc", m.body).textContent = g.description || "No description yet.";
    $("#d-play", m.body).onclick = function () { m.close(); I.play(g); };
    if (g.multiplayer) $("#d-mp", m.body).onclick = function () { m.close(); I.go("online"); setTimeout(function () { openOnlineFor(g); }, 50); };
    $("#d-fav", m.body).onclick = function (e) { var on = I.toggleFav(g.id); e.target.textContent = on ? "★ Saved" : "☆ Save"; };
    $("#d-rate", m.body).onclick = function () { I.rateBox(g); };
    $("#d-dl", m.body).onclick = function () { I.downloadGame(g); };
    $("#d-tab", m.body).onclick = function () { try { window.open((I.BASE || I.SITE) + g.file, "_blank", "noopener"); } catch (e) { I.toast("This device blocked opening a new tab.", true); } };
    $("#d-share", m.body).onclick = function () {
      var url = I.SITE + "#game=" + encodeURIComponent(g.id);
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { I.toast("Link copied"); }, function () { I.prompt("Game link", "Copy this link", url); });
    };
    function loadComments() {
      I.api("/api/comments?game=" + encodeURIComponent(g.id), { auth: false }).then(function (j) {
        var cl = $("#d-cl", m.body); cl.innerHTML = "";
        if (!j.comments.length) { cl.innerHTML = '<div class="muted small">No comments yet. Be the first.</div>'; return; }
        var me = I.me();
        j.comments.forEach(function (c) {
          var d = el('<div class="cm2"><b></b><span class="muted"></span><div></div></div>');
          $("b", d).textContent = c.name; $(".muted", d).textContent = I.ago(c.ts); $("div", d).textContent = c.text;
          if (me && (me.name === c.name || me.role === "owner" || me.role === "admin")) {
            var x = el('<button class="chip" style="float:right;font-size:11px">Delete</button>');
            x.onclick = function () { I.api("/api/comments?id=" + c.id, { method: "DELETE" }).then(loadComments).catch(function (e) { I.toast(e.message, true); }); };
            d.insertBefore(x, d.firstChild);
          }
          cl.appendChild(d);
        });
      }).catch(function () { $("#d-cl", m.body).innerHTML = '<div class="muted small">Comments could not load.</div>'; });
    }
    $("#d-cgo", m.body).onclick = function () {
      var t = $("#d-cin", m.body).value.trim(); if (!t) return;
      I.needAuth("Sign in to comment.").then(function (me) {
        if (!me) return;
        I.api("/api/comments", { body: { game: g.id, text: t } }).then(function () { $("#d-cin", m.body).value = ""; loadComments(); }).catch(function (e) { I.toast(e.message, true); });
      });
    };
    $("#d-cin", m.body).onkeydown = function (e) { if (e.key === "Enter") $("#d-cgo", m.body).click(); };
    loadComments();
    // More like this: games of the same kind, most played first
    (function () {
      var txt = function (x) { return x.name + " " + (x.description || "") + " " + (x.tags || []).join(" "); };
      var mine = Object.keys(KINDS).filter(function (k) { return KINDS[k].test(txt(g)); });
      if (!mine.length) return;
      var plays = (I.stats().plays || {});
      var sim = games.filter(function (x) { return x.id !== g.id && mine.some(function (k) { return KINDS[k].test(txt(x)); }); })
        .map(function (x) { return { g: x, s: mine.filter(function (k) { return KINDS[k].test(txt(x)); }).length * 1000 + (plays[x.id] || 0) + (x.official ? 50 : 0) + (x.multiplayer === g.multiplayer ? 30 : 0) }; })
        .sort(function (a, b) { return b.s - a.s; }).slice(0, 6);
      if (!sim.length) return;
      var box = $("#d-sim", m.body); box.appendChild(el('<div class="gsec">More like this</div>'));
      var row = el('<div class="simrow"></div>'); box.appendChild(row);
      sim.forEach(function (o) {
        var c = el('<div class="simcard" tabindex="0"><div class="gthumb" style="' + I.thumbStyle(o.g) + '">' + (o.g.image ? "" : esc(I.initials(o.g.name))) + '</div><div class="simn"></div></div>');
        $(".simn", c).textContent = o.g.name;
        c.onclick = function () { m.close(); details(o.g); };
        row.appendChild(c);
      });
    })();
    I.api("/api/scores?game=" + encodeURIComponent(g.id) + "&limit=5", { auth: false }).then(function (j) {
      if (!j.scores || !j.scores.length) return;
      var t = '<div class="gsec">Top scores</div><table class="sc"><tr><th>#</th><th>Player</th><th>Score</th></tr>';
      j.scores.forEach(function (s, i) { t += "<tr><td>" + (i + 1) + "</td><td>" + esc(s.name) + "</td><td>" + esc(I.num(s.score)) + "</td></tr>"; });
      $("#d-top", m.body).innerHTML = t + "</table>";
    }).catch(function () {});
  }

  var built = false;
  function build() {
    if (built) return; built = true;
    var pg = $("#page-games");
    pg.innerHTML = '<div class="pg"><h2>Games</h2><p class="sub" id="g-count">Loading games…</p>' +
      '<div class="gfilters"><input class="field" id="g-q" placeholder="Search games" autocomplete="off">' +
      '<select id="g-sort"><option value="popular">Most played</option><option value="rated">Top rated</option><option value="az">A to Z</option><option value="za">Z to A</option><option value="random">Shuffle</option></select>' +
      '<button class="btn" id="g-rand" title="Play a random game">🎲 Surprise me</button></div>' +
      '<div class="chipbar" id="g-f"><button class="chip on" data-f="all">All</button><button class="chip" data-f="mp">👥 Multiplayer</button><button class="chip" data-f="orig">Featured</button>' +
      '<button class="chip" data-f="favs">★ Favorites</button><button class="chip" data-f="recent">🕘 Recently played</button></div>' +
      '<div class="chipbar kinds" id="g-k">' + Object.keys(KINDS).map(function (k) { return '<button class="chip" data-f="k:' + esc(k) + '">' + esc(k) + '</button>'; }).join("") + '</div>' +
      '<div id="g-rows"></div><div class="ggrid" id="g-grid"></div><div style="text-align:center;margin:20px"><button class="btn" id="g-more" style="display:none">Show more</button></div></div>';
    var t = 0;
    $("#g-q").oninput = function (e) { clearTimeout(t); t = setTimeout(function () { query = e.target.value.trim(); rows(); render(); }, 150); };
    $("#g-sort").onchange = function (e) { sort = e.target.value; render(); };
    $("#g-rand").onclick = function () { var l = list(); if (l.length) I.play(l[Math.floor(Math.random() * l.length)]); };
    $("#g-f").onclick = function (e) {
      var b = e.target.closest("[data-f]"); if (!b) return;
      filter = b.dataset.f;
      $("#g-f").querySelectorAll(".chip").forEach(function (x) { x.classList.toggle("on", x === b); });
      $("#g-k").querySelectorAll(".chip").forEach(function (x) { x.classList.remove("on"); });
      rows(); render();
    };
    $("#g-k").onclick = function (e) {
      var b = e.target.closest("[data-f]"); if (!b) return;
      var off = filter === b.dataset.f;
      filter = off ? "all" : b.dataset.f;
      $("#g-k").querySelectorAll(".chip").forEach(function (x) { x.classList.toggle("on", !off && x === b); });
      $("#g-f").querySelectorAll(".chip").forEach(function (x) { x.classList.toggle("on", off && x.dataset.f === "all"); });
      rows(); render();
    };
    Promise.all([I.loadGames(), I.loadStats()]).then(function (res) {
      games = res[0]; byId = {}; games.forEach(function (g) { byId[g.id] = g; });
      rows(); render();
    });
  }
  I.onPage("games", build);

  // ---------- Play online ----------
  var roomTimer = 0, onlineBuilt = false;
  function newCode() { var c = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = ""; for (var i = 0; i < 5; i++) s += c[Math.floor(Math.random() * c.length)]; return s; }
  function openOnlineFor(g) {
    var m = I.modal({ title: g.name + " online", body:
      '<p class="muted">Start a room and send your friend the 5 letter code, or jump into an open room.</p>' +
      '<div style="display:grid;gap:8px"><button class="btn pri" id="o-new" style="padding:10px">Create a room</button>' +
      '<button class="btn" id="o-quick" style="padding:10px">⚡ Quick match (join any open room)</button>' +
      '<div class="row"><input class="i3-in" id="o-code" maxlength="6" placeholder="Room code" style="flex:1;text-transform:uppercase"><button class="btn" id="o-join">Join</button></div>' +
      '<div class="i3-err" id="o-err"></div></div>' });
    $("#o-new", m.body).onclick = function () { m.close(); var c = newCode(); I.toast("Your room code is " + c + ". Send it to a friend."); I.play(g, "room=" + c); };
    $("#o-quick", m.body).onclick = function () {
      I.api("/api/quickmatch?game=" + encodeURIComponent(g.id), { auth: false }).then(function (j) {
        m.close();
        if (j.code) I.play(g, "room=" + j.code);
        else { var c = newCode(); I.toast("No open rooms right now, so you started room " + c); I.play(g, "room=" + c); }
      }).catch(function (e) { $("#o-err", m.body).textContent = e.message; });
    };
    $("#o-join", m.body).onclick = function () { var c = $("#o-code", m.body).value.trim().toUpperCase(); if (c.length < 3) return; m.close(); I.play(g, "room=" + c); };
    $("#o-code", m.body).onkeydown = function (e) { if (e.key === "Enter") $("#o-join", m.body).click(); };
  }
  function joinByCode(code) {
    code = String(code || "").trim().toUpperCase();
    if (code.length < 3) return;
    fetch(I.API + "/room/" + encodeURIComponent(code) + "/info").then(function (r) { return r.json(); }).then(function (j) {
      if (!j.exists) { I.toast("No room with that code. Check the letters.", true); return; }
      var gid = (j.meta && j.meta.game) || "";
      return I.loadGames().then(function (all) {
        var g = all.filter(function (x) { return x.id === gid; })[0];
        if (!g) { I.toast("That room is for a game this site doesn't have.", true); return; }
        I.play(g, "room=" + code);
      });
    }).catch(function () { I.toast("Could not reach the game server.", true); });
  }
  function buildOnline() {
    if (!onlineBuilt) {
      onlineBuilt = true;
      $("#page-online").innerHTML = '<div class="pg"><h2>Play online</h2><p class="sub">Play with friends: make a room, share the 5 letter code, or join a room that is already open.</p>' +
        '<div class="row" id="o-stats"></div>' +
        '<div class="row" style="margin-top:16px"><input class="field" id="o-code2" maxlength="6" placeholder="Got a room code? Type it here" style="max-width:300px;text-transform:uppercase"><button class="btn pri" id="o-join2">Join room</button></div>' +
        '<div class="gsec">Open rooms <span class="muted small" id="o-upd"></span></div><div class="olist" id="o-rooms"><div class="muted">Loading…</div></div>' +
        '<div class="gsec">Multiplayer games</div><div class="olist" id="o-games"></div></div>';
      $("#o-join2").onclick = function () { joinByCode($("#o-code2").value); };
      $("#o-code2").onkeydown = function (e) { if (e.key === "Enter") joinByCode(e.target.value); };
      I.loadGames().then(function (all) {
        var box = $("#o-games");
        all.filter(function (g) { return g.multiplayer; }).forEach(function (g) {
          var c = el('<div class="ocard"><div class="gthumb" style="' + I.thumbStyle(g) + '"></div><div class="grow"><div class="on1"></div><div class="on2"></div><div class="row" style="margin-top:6px"><button class="btn sm pri">Play online</button><button class="btn sm">Solo</button></div></div></div>');
          $(".on1", c).textContent = g.name; $(".on2", c).textContent = (g.players || "") + " players";
          c.querySelectorAll("button")[0].onclick = function () { openOnlineFor(g); };
          c.querySelectorAll("button")[1].onclick = function () { I.play(g); };
          box.appendChild(c);
        });
      });
    }
    refreshRooms();
    clearInterval(roomTimer);
    roomTimer = setInterval(function () { if ($("#page-online").classList.contains("active") && !document.hidden) refreshRooms(); }, 8000);
  }
  function refreshRooms() {
    Promise.all([I.api("/api/rooms", { auth: false }).catch(function () { return { rooms: [] }; }), I.api("/api/online", { auth: false }).catch(function () { return {}; }), I.loadGames()]).then(function (res) {
      var rooms = res[0].rooms || [], on = res[1], all = res[2], map = {};
      all.forEach(function (g) { map[g.id] = g; });
      var inRooms = rooms.reduce(function (a, r) { return a + r.players; }, 0);
      $("#o-stats").innerHTML = '<div class="stat"><b>' + I.num(on.online || 0) + '</b><span>on the site now</span></div><div class="stat"><b>' + inRooms + '</b><span>in game rooms</span></div><div class="stat"><b>' + rooms.length + '</b><span>open rooms</span></div><div class="stat"><b>' + I.num(on.users || 0) + "</b><span>accounts</span></div>";
      $("#o-upd").textContent = "updated " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
      var box = $("#o-rooms"); box.innerHTML = "";
      if (!rooms.length) { box.innerHTML = '<div class="muted">No open rooms right now. Pick a game below and start one.</div>'; return; }
      rooms.forEach(function (r) {
        var g = map[r.game] || { name: r.game, id: r.game };
        var full = r.players >= r.max;
        var c = el('<div class="ocard"><div class="gthumb" style="' + I.thumbStyle(g) + '"></div><div class="grow"><div class="on1"></div><div class="on2"></div><div class="row" style="margin-top:6px"><button class="btn sm pri"></button></div></div></div>');
        $(".on1", c).textContent = g.name + (r.mode ? " · " + r.mode : "");
        $(".on2", c).textContent = "Host " + (r.host || "?") + " · " + r.players + "/" + r.max + " players · " + (r.started ? "playing" : "in lobby") + " · code " + r.code;
        var b = $("button", c);
        b.textContent = full ? "Full" : r.started ? "Join" : "Join lobby";
        b.disabled = full || !map[r.game];
        b.onclick = function () { I.play(g, "room=" + r.code); };
        box.appendChild(c);
      });
    });
  }
  I.onPage("online", buildOnline);

  // ---------- Scores ----------
  var boardsBuilt = false;
  function buildBoards() {
    var pg = $("#page-scores");
    if (!boardsBuilt) {
      boardsBuilt = true;
      pg.innerHTML = '<div class="pg"><h2>Leaderboards</h2><p class="sub">Best scores from games that save them. Sign in so your scores show your account name.</p>' +
        '<div class="gdet"><div><div class="chipbar" id="b-list"><span class="muted">Loading…</span></div></div><div id="b-table"></div></div></div>';
    }
    Promise.all([I.api("/api/leaderboards", { auth: false }), I.loadGames()]).then(function (res) {
      var boards = res[0].boards || [], map = {};
      res[1].forEach(function (g) { map[g.id] = g; });
      var box = $("#b-list"); box.innerHTML = "";
      if (!boards.length) { box.innerHTML = '<span class="muted">No scores yet. Play an online race in Flap Runner, Neon Snake, Merge 2048, Orbit Swarm or Dice Dungeon to get on the board.</span>'; return; }
      boards.forEach(function (b, i) {
        var nm = (map[b.game] ? map[b.game].name : b.game) + (b.board ? " · " + b.board : "");
        var c = el('<button class="chip"></button>'); c.textContent = nm + " (" + b.n + ")";
        c.onclick = function () { box.querySelectorAll(".chip").forEach(function (x) { x.classList.toggle("on", x === c); }); showBoard(b, nm, map[b.game]); };
        box.appendChild(c);
        if (i === 0) c.click();
      });
    }).catch(function () { $("#b-list").innerHTML = '<span class="muted">Leaderboards could not load.</span>'; });
  }
  function showBoard(b, nm, g) {
    var t = $("#b-table"); t.innerHTML = '<div class="muted">Loading…</div>';
    I.api("/api/scores?game=" + encodeURIComponent(b.game) + "&board=" + encodeURIComponent(b.board || "") + "&limit=50", { auth: false }).then(function (j) {
      var me = I.me();
      var h = '<div class="row"><div class="gsec grow" style="margin:0"></div>' + (g ? '<button class="btn sm pri" id="b-play">Play</button>' : "") + '<button class="btn sm" id="b-csv" title="Save this leaderboard as a spreadsheet file">⬇ CSV</button></div><table class="sc"><tr><th>#</th><th>Player</th><th>Score</th><th>When</th></tr>';
      j.scores.forEach(function (s, i) {
        h += "<tr" + (me && me.name === s.name ? ' style="background:rgba(88,101,242,.15)"' : "") + "><td>" + (i + 1) + "</td><td>" + esc(s.name) + "</td><td>" + esc(Number(s.score).toLocaleString()) + "</td><td class='muted'>" + esc(I.ago(s.ts)) + "</td></tr>";
      });
      t.innerHTML = h + "</table>";
      $(".gsec", t).textContent = nm;
      if (g) $("#b-play").onclick = function () { I.play(g); };
      $("#b-csv").onclick = function () {
        var q = function (v) { v = String(v == null ? "" : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
        var rows = [["rank", "player", "score", "date"]].concat(j.scores.map(function (s, i) { return [i + 1, s.name, s.score, new Date(s.ts).toISOString()]; }));
        I.saveFile(nm.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") + "_scores.csv", rows.map(function (r) { return r.map(q).join(","); }).join("\n"), "text/csv");
      };
    });
  }
  I.onPage("scores", buildBoards);

  // ---------- home extras + deep links ----------
  function homeExtras() {
    var box = $("#home-extras"); if (!box) return;
    var cards = [["🎮", "Games", "Thousands of games with search, favorites and ratings.", "games"], ["👥", "Play online", "Make a room and play with friends using a code.", "online"],
      ["💬", "Chat", "Servers, channels, friends and DMs.", "chat"], ["📺", "Videos", "Share and watch YouTube videos together.", "videos"],
      ["🎬", "Movies", "Free classic movies from the public domain.", "movies"], ["🏆", "Leaderboards", "See who has the best scores.", "scores"]];
    box.innerHTML = "";
    cards.forEach(function (c) {
      var d = el('<div class="hcard"><div class="ic">' + c[0] + "</div><h4>" + c[1] + "</h4><p>" + c[2] + "</p></div>");
      d.onclick = function () { I.go(c[3]); };
      box.appendChild(d);
    });
    I.api("/api/online", { auth: false }).then(function (j) {
      var s = $("#home-online"); if (s) s.textContent = j.users ? (j.online || 0) + " online now · " + j.users + " accounts" : "";
    }).catch(function () {});
  }
  function deepLink() {
    var m = (location.hash || "").match(/game=([\w.\-]+)/);
    if (!m) return;
    I.loadGames().then(function (all) { var g = all.filter(function (x) { return x.id === m[1]; })[0]; if (g) { I.go("games"); setTimeout(function () { details(g); }, 100); } });
  }
  function boot() { homeExtras(); deepLink(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  window.I3Catalog = { details: details, openOnlineFor: openOnlineFor, joinByCode: joinByCode };
})();
