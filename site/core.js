/* i372847 site core: account, API helpers, toasts, modals, game list, player overlay. Talks to the i3hub Worker. */
(function () {
  "use strict";
  var API = window.I3MP_API || "https://i3hub.darkgamercolingrummons.workers.dev";
  var SITE = "https://uiygdfbbbbdbbd.github.io/i372847/";
  var BASE = typeof window.I3_ASSET_BASE === "string" ? window.I3_ASSET_BASE : (/^https?:$/.test(location.protocol) ? "" : SITE);
  var AVATARS = ["😀","😎","🤖","👾","🐱","🐶","🦊","🐸","🐼","🐵","🦄","🐲","🐙","🦈","🐧","🦉","🍕","🍩","⚽","🏀","🎮","🚀","⭐","🔥","⚡","🌈","💎","👻","🎃","🧠","🥷","🧙","🐢","🦖","🐝","🍀","🌙","☄️","🎧","🏆","🎯","🛸","🐻","🐯","🦁","🐨","🐰","🦋"];
  var COLORS = ["#5865f2","#57f287","#fee75c","#eb459e","#ed4245","#f0b232","#3ba55d","#00a8fc","#9b59b6","#e67e22","#1abc9c","#ff73fa"];

  function ls(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    } catch (e) {}
    return null;
  }
  function lsj(k, d) { try { var v = JSON.parse(ls(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(s, r) { return (r || document).querySelector(s); }
  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstChild; }
  function ago(ts) {
    var s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    if (s < 86400 * 30) return Math.floor(s / 86400) + "d ago";
    return new Date(ts).toLocaleDateString();
  }
  function num(n) { n = Number(n) || 0; return n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "k" : String(n); }

  // ---------- toasts ----------
  function toast(text, bad) {
    var box = $("#i3-toasts");
    if (!box) { box = el('<div id="i3-toasts"></div>'); document.body.appendChild(box); }
    var t = el('<div class="i3-toast' + (bad ? " err" : "") + '"></div>');
    t.textContent = text;
    box.appendChild(t);
    setTimeout(function () { t.remove(); }, bad ? 4500 : 3000);
  }

  // ---------- modals ----------
  function modal(opts) {
    var bg = el('<div class="i3-modal-bg"><div class="i3-modal ' + (opts.cls || "") + '"><button class="x" title="Close">×</button>' +
      (opts.title ? '<div class="mh"></div>' : "") + '<div class="mb"></div></div></div>');
    if (opts.title) $(".mh", bg).textContent = opts.title;
    var body = $(".mb", bg);
    if (typeof opts.body === "string") body.innerHTML = opts.body; else if (opts.body) body.appendChild(opts.body);
    var m = { el: bg, body: body, box: $(".i3-modal", bg), close: function () { bg.remove(); document.removeEventListener("keydown", onKey); if (opts.onClose) opts.onClose(); } };
    function onKey(e) { if (e.key === "Escape") m.close(); }
    document.addEventListener("keydown", onKey);
    $(".x", bg).onclick = m.close;
    bg.addEventListener("mousedown", function (e) { if (e.target === bg) m.close(); });
    if (opts.foot) {
      var f = el('<div class="mf"></div>');
      opts.foot.forEach(function (b) {
        var x = el('<button class="btn ' + (b.cls || "") + '"></button>');
        x.textContent = b.label;
        x.onclick = function () { b.click(m, x); };
        f.appendChild(x);
      });
      m.box.appendChild(f);
    }
    document.body.appendChild(bg);
    var first = bg.querySelector("input,textarea");
    if (first && opts.focus !== false) setTimeout(function () { first.focus(); }, 30);
    return m;
  }
  function confirmBox(text, yesLabel, danger) {
    return new Promise(function (res) {
      var done = false;
      var m = modal({ title: "Are you sure?", body: "<p></p>", onClose: function () { if (!done) res(false); },
        foot: [{ label: "Cancel", click: function (m) { m.close(); } },
               { label: yesLabel || "OK", cls: danger ? "red" : "pri", click: function (m) { done = true; res(true); m.close(); } }] });
      $("p", m.body).textContent = text;
    });
  }
  function prompt2(title, label, value, opts) {
    opts = opts || {};
    return new Promise(function (res) {
      var done = false;
      var m = modal({ title: title, body: '<label></label><input class="i3-in" maxlength="' + (opts.max || 100) + '">',
        onClose: function () { if (!done) res(null); },
        foot: [{ label: "Cancel", click: function (m) { m.close(); } },
               { label: opts.ok || "OK", cls: "pri", click: function (m) { done = true; res($("input", m.body).value); m.close(); } }] });
      $("label", m.body).textContent = label || "";
      var inp = $("input", m.body); inp.value = value || "";
      if (opts.placeholder) inp.placeholder = opts.placeholder;
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { done = true; res(inp.value); m.close(); } });
    });
  }

  // ---------- API ----------
  function token() { return ls("i3token") || ""; }
  function api(path, opts) {
    opts = opts || {};
    var h = { };
    if (opts.body && typeof opts.body !== "string") { h["content-type"] = "application/json"; opts.body = JSON.stringify(opts.body); }
    if (token() && opts.auth !== false) h.authorization = "Bearer " + token();
    return fetch(API + path, { method: opts.method || (opts.body ? "POST" : "GET"), headers: h, body: opts.body })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || j.ok === false) { var e = new Error(j.error || ("Server error " + r.status)); e.status = r.status; throw e; }
        return j;
      }); });
  }

  // ---------- account ----------
  var me = lsj("i3user", null);
  var authCbs = [];
  function setMe(u, tok) {
    if (tok !== undefined) ls("i3token", tok || null);
    me = u || null;
    ls("i3user", u ? JSON.stringify(u) : null);
    if (u && u.name) ls("i3name", u.name);
    renderAcct();
    authCbs.forEach(function (f) { try { f(me); } catch (e) { console.error(e); } });
  }
  function onAuth(f) { authCbs.push(f); }
  function avatar(u, cls, status) {
    u = u || {};
    var s = '<span class="av ' + (cls || "") + '" style="background:' + esc(u.color || "#5865f2") + '">' + esc(u.avatar || (u.name || "?")[0]) +
      (status ? '<span class="dot ' + esc(status) + '"></span>' : "") + "</span>";
    return s;
  }
  function renderAcct() {
    var box = $("#i3-acct");
    if (!box) return;
    if (me) {
      box.innerHTML = '<button class="acct-btn">' + avatar(me, "") + '<span></span></button>';
      $("span:last-child", box.firstChild).textContent = me.name;
      box.firstChild.onclick = acctMenu;
    } else {
      box.innerHTML = '<button class="acct-btn" style="padding:6px 14px">Sign in</button>';
      box.firstChild.onclick = function () { showAuth(); };
    }
  }
  function showAuth(reason) {
    return new Promise(function (res) {
      var mode = "login";
      var m = modal({ title: "Welcome!", body:
        '<p class="muted" id="a-why" style="margin:0 0 6px"></p>' +
        '<div class="i3-tabs"><button data-m="login" class="on">Sign in</button><button data-m="register">Create account</button></div>' +
        '<label>Username</label><input class="i3-in" id="a-name" maxlength="20" autocomplete="username">' +
        '<label>Password</label><input class="i3-in" id="a-pass" type="password" maxlength="100" autocomplete="current-password">' +
        '<div id="a-reg" style="display:none"><label>Password again</label><input class="i3-in" id="a-pass2" type="password" maxlength="100" autocomplete="new-password">' +
        '<p class="muted small">Usernames can use letters, numbers, _ and . Be kind in chat. Breaking the rules gets accounts banned.</p></div>' +
        '<div class="i3-err" id="a-err"></div>' +
        '<button class="btn pri" id="a-go" style="width:100%;margin-top:6px;padding:10px">Sign in</button>',
        onClose: function () { res(me); } });
      $("#a-why", m.body).textContent = reason || "Sign in to chat, share videos, comment and save your scores under your name.";
      m.body.querySelectorAll(".i3-tabs button").forEach(function (b) {
        b.onclick = function () {
          mode = b.dataset.m;
          m.body.querySelectorAll(".i3-tabs button").forEach(function (x) { x.classList.toggle("on", x === b); });
          $("#a-reg", m.body).style.display = mode === "register" ? "" : "none";
          $("#a-go", m.body).textContent = mode === "register" ? "Create account" : "Sign in";
          $("#a-err", m.body).textContent = "";
        };
      });
      function go() {
        var name = $("#a-name", m.body).value.trim(), pass = $("#a-pass", m.body).value;
        var errEl = $("#a-err", m.body);
        if (mode === "register" && pass !== $("#a-pass2", m.body).value) { errEl.textContent = "The passwords don't match."; return; }
        errEl.textContent = "";
        $("#a-go", m.body).disabled = true;
        api("/api/auth/" + mode, { body: { name: name, password: pass }, auth: false }).then(function (j) {
          setMe(j.user, j.token);
          toast(mode === "register" ? "Account created. Welcome, " + j.user.name + "!" : "Signed in as " + j.user.name);
          m.close();
        }).catch(function (e) { errEl.textContent = e.message; $("#a-go", m.body).disabled = false; });
      }
      $("#a-go", m.body).onclick = go;
      m.body.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    });
  }
  function needAuth(reason) { return me ? Promise.resolve(me) : showAuth(reason); }
  function logout() {
    var t = token();
    if (t) api("/api/auth/logout", { method: "POST" }).catch(function () {});
    setMe(null, null);
    toast("Signed out");
  }
  function refreshMe() {
    if (!token()) { if (me) setMe(null, null); return; }
    api("/api/me").then(function (j) { setMe(j.user); }).catch(function (e) { if (e.status === 401) setMe(null, null); });
  }
  function acctMenu() {
    var m = modal({ title: "", cls: "", body:
      '<div style="text-align:center;padding-top:10px">' + avatar(me, "big") +
      '<div style="font-size:20px;font-weight:700;margin-top:8px" id="am-n"></div><div class="muted small" id="am-r"></div></div>' +
      '<div style="display:grid;gap:8px;margin-top:16px">' +
      '<button class="btn" data-a="profile">Edit profile</button>' +
      '<button class="btn" data-a="chat">Open chat</button>' +
      '<button class="btn" data-a="theme">Site theme</button>' +
      '<button class="btn" data-a="password">Change password</button>' +
      '<button class="btn" data-a="owner">Enter owner code</button>' +
      '<button class="btn red" data-a="out">Sign out</button></div>' });
    $("#am-n", m.body).textContent = me.name;
    $("#am-r", m.body).textContent = (me.role === "owner" ? "Site owner · " : me.role === "admin" ? "Site admin · " : "") + "Level " + level(me.xp) + " · joined " + new Date(me.created).toLocaleDateString();
    m.body.querySelectorAll("[data-a]").forEach(function (b) {
      b.onclick = function () {
        var a = b.dataset.a; m.close();
        if (a === "profile") editProfile();
        else if (a === "chat") go("chat");
        else if (a === "theme") themePicker();
        else if (a === "password") changePassword();
        else if (a === "owner") ownerCode();
        else if (a === "out") logout();
      };
    });
  }
  function level(xp) { return 1 + Math.floor(Math.sqrt((Number(xp) || 0) / 10)); }

  function editProfile() {
    if (!me) return showAuth();
    var cur = { avatar: me.avatar, color: me.color, banner: me.banner || "", bio: me.bio || "", custom: me.custom || "", status: me.statusPref || me.status || "online" };
    var m = modal({ title: "Edit profile", cls: "wide", body:
      '<div class="gdet"><div>' +
      '<label>Avatar</label><div class="emoji-grid" id="ep-av"></div>' +
      '<label>Avatar color</label><div class="swatches" id="ep-col"></div>' +
      '<label>Banner color</label><div class="swatches" id="ep-ban"></div>' +
      '</div><div>' +
      '<label>About me</label><textarea class="i3-in" id="ep-bio" maxlength="190"></textarea>' +
      '<label>Custom status</label><input class="i3-in" id="ep-cus" maxlength="60" placeholder="What are you up to?">' +
      '<label>Status</label><select class="i3-in" id="ep-st"><option value="online">Online</option><option value="idle">Idle</option><option value="dnd">Do not disturb</option><option value="invisible">Invisible</option></select>' +
      '<label>Preview</label><div id="ep-prev"></div><div class="i3-err" id="ep-err"></div></div></div>',
      foot: [{ label: "Cancel", click: function (m) { m.close(); } }, { label: "Save", cls: "pri", click: save }] });
    var avBox = $("#ep-av", m.body), colBox = $("#ep-col", m.body), banBox = $("#ep-ban", m.body);
    AVATARS.forEach(function (a) { var b = el("<button></button>"); b.textContent = a; b.onclick = function () { cur.avatar = a; paint(); }; avBox.appendChild(b); });
    COLORS.forEach(function (c) { var b = el('<button style="background:' + c + '"></button>'); b.dataset.c = c; b.onclick = function () { cur.color = c; paint(); }; colBox.appendChild(b); });
    [""].concat(COLORS).forEach(function (c) { var b = el('<button style="background:' + (c || "#1e1f22") + '" title="' + (c ? "" : "Default") + '"></button>'); b.dataset.c = c; b.onclick = function () { cur.banner = c; paint(); }; banBox.appendChild(b); });
    $("#ep-bio", m.body).value = cur.bio; $("#ep-cus", m.body).value = cur.custom; $("#ep-st", m.body).value = cur.status;
    function paint() {
      avBox.querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b.textContent === cur.avatar); });
      colBox.querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b.dataset.c === cur.color); });
      banBox.querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b.dataset.c === cur.banner); });
      var u = Object.assign({}, me, cur, { bio: $("#ep-bio", m.body).value, custom: $("#ep-cus", m.body).value });
      $("#ep-prev", m.body).innerHTML = profileCard(u);
    }
    m.body.addEventListener("input", paint);
    paint();
    function save(m) {
      cur.bio = $("#ep-bio", m.body).value; cur.custom = $("#ep-cus", m.body).value; cur.status = $("#ep-st", m.body).value;
      var send = window.I3Chat && I3Chat.send;
      var body = { avatar: cur.avatar, color: cur.color, banner: cur.banner, bio: cur.bio, custom: cur.custom, status: cur.status };
      if (send && I3Chat.connected()) {
        send(Object.assign({ op: "profile" }, body)).then(function () { toast("Profile saved"); refreshMe(); m.close(); })
          .catch(function (e) { $("#ep-err", m.body).textContent = e.message; });
      } else {
        // Open a short chat connection to save the profile.
        oneShot(Object.assign({ op: "profile" }, body)).then(function () { toast("Profile saved"); refreshMe(); m.close(); })
          .catch(function (e) { $("#ep-err", m.body).textContent = e.message; });
      }
    }
  }
  function profileCard(u, extra) {
    return '<div style="background:var(--d1);border-radius:10px;overflow:hidden;width:100%;max-width:340px">' +
      '<div style="height:60px;background:' + esc(u.banner || u.color || "#5865f2") + '"></div>' +
      '<div style="padding:0 14px 14px;margin-top:-34px">' +
      '<div style="display:inline-block;border:6px solid var(--d1);border-radius:50%">' + avatar(u, "big", u.status && u.status !== "offline" ? u.status : "") + '</div>' +
      '<div style="font-size:19px;font-weight:700;margin-top:4px">' + esc(u.name) + (u.role === "owner" ? ' <span class="pill hot">Owner</span>' : u.role === "admin" ? ' <span class="pill mp">Admin</span>' : "") + '</div>' +
      (u.custom ? '<div class="small" style="margin-top:2px">' + esc(u.custom) + "</div>" : "") +
      (extra || "") +
      '<div style="height:1px;background:var(--d4);margin:10px 0"></div>' +
      '<div class="small" style="font-weight:700;text-transform:uppercase;color:var(--dm)">About me</div>' +
      '<div class="small" style="white-space:pre-wrap;margin-top:4px">' + (esc(u.bio) || '<span class="muted">Nothing here yet.</span>') + '</div>' +
      '<div class="small muted" style="margin-top:8px">Level ' + level(u.xp) + " · member since " + new Date(u.created || Date.now()).toLocaleDateString() + "</div>" +
      "</div></div>";
  }
  // Send one chat op over a short-lived connection (for profile/password changes when chat is closed).
  function oneShot(msg) {
    return new Promise(function (res, rej) {
      var ws = new WebSocket(API.replace(/^http/, "ws") + "/chat?token=" + encodeURIComponent(token()));
      var t = setTimeout(function () { try { ws.close(); } catch (e) {} rej(new Error("Timed out")); }, 10000);
      ws.onmessage = function (ev) {
        var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.op === "ready") { msg.rid = 1; ws.send(JSON.stringify(msg)); }
        else if (m.op === "auth_fail") { clearTimeout(t); rej(new Error("Please sign in again.")); ws.close(); }
        else if (m.rid === 1) { clearTimeout(t); ws.close(); if (m.op === "err") rej(new Error(m.error)); else res(m); }
      };
      ws.onerror = function () { clearTimeout(t); rej(new Error("Could not connect")); };
    });
  }
  function changePassword() {
    var m = modal({ title: "Change password", body:
      '<label>Current password</label><input class="i3-in" type="password" id="cp-o"><label>New password</label><input class="i3-in" type="password" id="cp-n"><div class="i3-err" id="cp-e"></div>',
      foot: [{ label: "Cancel", click: function (m) { m.close(); } }, { label: "Change", cls: "pri", click: function (m) {
        var send = window.I3Chat && I3Chat.connected() ? I3Chat.send : oneShot;
        send({ op: "password", old: $("#cp-o", m.body).value, new: $("#cp-n", m.body).value })
          .then(function () { toast("Password changed"); m.close(); }).catch(function (e) { $("#cp-e", m.body).textContent = e.message; });
      } }] });
  }
  function ownerCode() {
    var m = modal({ title: "Owner code", body:
      '<p class="muted small">Only the site owner has this code. It is the OWNER_CLAIM value in the Cloudflare dashboard (Workers & Pages, i3hub, Settings, Variables). Entering it makes this account the site owner with full mod tools.</p>' +
      '<label>Code</label><input class="i3-in" type="password" id="oc"><div class="i3-err" id="oc-e"></div>',
      foot: [{ label: "Cancel", click: function (m) { m.close(); } }, { label: "Claim", cls: "pri", click: function (m) {
        api("/api/owner/claim", { body: { code: $("#oc", m.body).value } }).then(function () { toast("You are now the site owner"); refreshMe(); m.close(); if (window.I3Chat) I3Chat.reconnect(); })
          .catch(function (e) { $("#oc-e", m.body).textContent = e.message; });
      } }] });
  }
  var THEMES = [["dark", "Dark"], ["midnight", "Midnight"], ["forest", "Forest"], ["sunset", "Sunset"], ["light", "Light"]];
  function applyTheme(t) {
    THEMES.forEach(function (x) { document.body.classList.remove("theme-" + x[0]); });
    if (t && t !== "dark") document.body.classList.add("theme-" + t);
  }
  function themePicker() {
    var m = modal({ title: "Site theme", body: '<div style="display:grid;gap:8px" id="tp"></div>' });
    THEMES.forEach(function (t) {
      var b = el('<button class="btn"></button>'); b.textContent = t[1];
      if ((ls("i3theme") || "dark") === t[0]) b.classList.add("pri");
      b.onclick = function () { ls("i3theme", t[0]); applyTheme(t[0]); m.close(); };
      $("#tp", m.body).appendChild(b);
    });
  }

  // ---------- navigation ----------
  function go(page) {
    var t = document.querySelector('.tab[data-page="' + page + '"]');
    if (t) t.click();
  }
  var pageCbs = {};
  function onPage(page, f) { (pageCbs[page] = pageCbs[page] || []).push(f); }
  function hookTabs() {
    document.querySelectorAll(".tab").forEach(function (t) {
      t.addEventListener("click", function () {
        var p = t.dataset.page;
        try { history.replaceState(null, "", p === "home" ? location.pathname + location.search : "#" + p); } catch (e) {}
        (pageCbs[p] || []).forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
        window.scrollTo(0, 0);
      });
    });
  }
  function tabBadge(page, n) {
    var t = document.querySelector('.tab[data-page="' + page + '"]');
    if (!t) return;
    var b = t.querySelector(".tb");
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = el('<span class="tb"></span>'); t.appendChild(b); }
    b.textContent = n > 99 ? "99+" : n;
  }

  // ---------- games ----------
  var gamesP = null;
  function gameId(file) { return String(file).split("/").pop().replace(/\.[^.]+$/, "").replace(/[^\w.\-]/g, "").slice(0, 60); }
  function hue(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
  function thumbStyle(g) {
    if (g.image) return "background-image:url('" + esc(/^https?:/.test(g.image) ? g.image : BASE + g.image) + "')";
    var h = hue(g.name);
    return "background:linear-gradient(135deg,hsl(" + h + ",60%,38%),hsl(" + ((h + 50) % 360) + ",65%,22%))";
  }
  function initials(n) { var w = String(n).replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/); return ((w[0] || "?")[0] + ((w[1] || "")[0] || "")).toUpperCase(); }
  var SKIP = ["index.html", "games.html", "start.html", "browser2.html", "404.html"];
  function fromInfo(file, i) {
    var b = file.replace(/\.html?$/i, "");
    return { file: file, name: i.name || b.replace(/[-_]+/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }), description: i.description || "", image: i.image || "",
      multiplayer: !!i.multiplayer, players: i.players || "", tags: [].concat(i.tags || (i.category ? [i.category] : [])), official: true };
  }
  function loadGames() {
    if (gamesP) return gamesP;
    function j(u) { return fetch(u).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
    gamesP = Promise.all([j(BASE + "games.json"), j(BASE + "site/root.json?v=" + Math.floor(Date.now() / 6e5))]).then(function (res) {
      var man = Array.isArray(res[0]) ? res[0] : [], root = Array.isArray(res[1]) ? res[1] : [];
      var off = root.map(function (g) { return fromInfo(g.file, g); });
      var known = {}; off.forEach(function (g) { known[g.file.toLowerCase()] = 1; });
      // Games added to the repo after root.json was built: ask GitHub (best effort, it is rate limited).
      var extra = j("https://api.github.com/repos/uiygdfbbbbdbbd/i372847/contents?ref=main").then(function (files) {
        if (!Array.isArray(files)) return [];
        var infos = {};
        files.forEach(function (f) { if (/\.info$/i.test(f.name)) infos[f.name.replace(/\.info$/i, "")] = true; });
        var add = files.filter(function (f) { return f.type === "file" && /\.html?$/i.test(f.name) && SKIP.indexOf(f.name.toLowerCase()) < 0 && !known[f.name.toLowerCase()]; });
        return Promise.all(add.map(function (f) {
          var b = f.name.replace(/\.html?$/i, "");
          return (infos[b] ? j(BASE + b + ".info") : Promise.resolve(null)).then(function (i) { return fromInfo(f.name, i || {}); });
        }));
      });
      var wait = root.length ? Promise.race([extra, new Promise(function (r) { setTimeout(function () { r([]); }, 2500); })]) : extra;
      return wait.then(function (more) {
        var un = man.map(function (o) {
          var nm = String(o.name || "").replace(/^[^A-Za-z0-9]+(?=[A-Za-z0-9])/, "").trim();
          return { file: o.file, name: nm || o.file, description: o.description || "", image: o.image || "", official: false };
        });
        var all = more.concat(off).concat(un);
        all.forEach(function (g) { g.id = gameId(g.file); });
        return all;
      });
    });
    return gamesP;
  }
  var statsP = null, stats = { plays: {}, ratings: {}, mine: {} };
  function loadStats(force) {
    if (statsP && !force) return statsP;
    statsP = api("/api/stats", { auth: false }).then(function (j) { stats = j; return j; }).catch(function () { return stats; });
    return statsP;
  }
  function favs() { return lsj("i3favs", []); }
  function isFav(id) { return favs().indexOf(id) >= 0; }
  function toggleFav(id) { var f = favs(), i = f.indexOf(id); if (i >= 0) f.splice(i, 1); else f.unshift(id); ls("i3favs", JSON.stringify(f.slice(0, 300))); return i < 0; }
  function recents() { return lsj("i3recent", []); }
  function addRecent(id) { var r = recents().filter(function (x) { return x !== id; }); r.unshift(id); ls("i3recent", JSON.stringify(r.slice(0, 40))); }

  // in-page player
  // Every button works from the stored game address and swaps the frame for a new one,
  // so it keeps working even if the browser or a device extension won't let the page touch the game frame.
  var playing = null, playUrl = "";
  function safe(fn, what) { return function (e) { try { fn(e); } catch (err) { toast((what || "That button") + " was blocked on this device: " + (err && err.message || err), true); } }; }
  function newFrame(p, url) {
    var old = $("iframe", p), f = document.createElement("iframe");
    f.setAttribute("allow", "autoplay; fullscreen; gamepad; clipboard-write"); f.setAttribute("allowfullscreen", "");
    try { if (old) old.parentNode.replaceChild(f, old); else p.appendChild(f); } catch (e) { try { if (old) old.remove(); } catch (e2) {} p.appendChild(f); }
    if (url) try { f.src = url; } catch (e) { toast("This device blocked the game from loading: " + (e && e.message || e), true); }
    return f;
  }
  function play(g, hash) {
    try { addRecent(g.id); } catch (e) {}
    api("/api/play", { body: { game: g.id }, auth: false }).catch(function () {});
    var p = $("#i3-player");
    if (!p) {
      p = el('<div id="i3-player"><div class="pbar"><button id="pl-back">← Back to site</button><b id="pl-t" style="margin-left:6px"></b><span class="grow"></span>' +
        '<button id="pl-rate">★ Rate</button><button id="pl-re">Restart</button><button id="pl-tab">Open in new tab</button><button id="pl-help">Not loading?</button><button id="pl-dl" title="Save this game as a file">⬇ Download</button><button id="pl-fs">Fullscreen</button></div></div>');
      document.body.appendChild(p);
      $("#pl-back", p).onclick = safe(closePlayer, "Back");
      $("#pl-re", p).onclick = safe(function () { newFrame(p, playUrl); }, "Restart");
      $("#pl-fs", p).onclick = safe(function () { var t = p; (t.requestFullscreen || t.webkitRequestFullscreen || function () {}).call(t); }, "Fullscreen");
      $("#pl-rate", p).onclick = safe(function () { if (playing) rateBox(playing); }, "Rate");
      $("#pl-tab", p).onclick = safe(function () { if (playUrl) window.open(playUrl, "_blank", "noopener"); }, "Open in new tab");
      $("#pl-help", p).onclick = safe(function () { loadHelp(playUrl); }, "Not loading?");
      $("#pl-dl", p).onclick = safe(function () { if (playing) downloadGame(playing); }, "Download");
      document.addEventListener("keydown", function (e) { if (e.key === "Escape" && playing && !document.querySelector(".i3-modal-bg")) closePlayer(); });
    }
    playing = g;
    playUrl = BASE + g.file + (hash ? "#" + hash : "");
    $("#pl-t", p).textContent = g.name;
    p.classList.add("on");
    document.body.style.overflow = "hidden";
    var f = newFrame(p, playUrl);
    try { if (window.I3Chat) I3Chat.setPlaying(g.name); } catch (e) {}
    setTimeout(function () { try { f.focus(); } catch (e) {} }, 300);
  }
  function closePlayer() {
    var p = $("#i3-player"); if (!p) return;
    p.classList.remove("on");
    document.body.style.overflow = "";
    playing = null; playUrl = "";
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen(); } catch (e) {}
    try { var f = $("iframe", p); if (f) f.parentNode.removeChild(f); } catch (e) {}
    try { if (window.I3Chat) I3Chat.setPlaying(""); } catch (e) {}
  }
  // ---------- downloads ----------
  // Save text as a file (works on Chromebooks too: the file lands in Downloads).
  function saveFile(name, text, type) {
    try {
      var b = new Blob([text], { type: type || "text/plain" }), u = URL.createObjectURL(b), a = document.createElement("a");
      a.href = u; a.download = name; a.style.display = "none"; document.body.appendChild(a); a.click();
      setTimeout(function () { a.remove(); URL.revokeObjectURL(u); }, 4000);
      return true;
    } catch (e) { toast("This device blocked the download: " + (e && e.message || e), true); return false; }
  }
  function safeName(n) { return String(n || "game").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_").slice(0, 60) || "game"; }
  // Download a game as one HTML file you can open later from your files. Files it loads by a relative
  // path still come from the site, so the copy points them at the live site with a <base> tag.
  function downloadGame(g) {
    var url = (BASE || SITE) + g.file;
    toast("Getting " + g.name + " ready to download…");
    return fetch(url).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); }).then(function (html) {
      var dir = url.replace(/[^\/]*$/, "");
      var rel = /\s(?:src|href)\s*=\s*["'](?!https?:|data:|blob:|#|\/\/|mailto:|javascript:)[^"'\s>]+\.(?:js|css|png|jpe?g|gif|webp|svg|json|mp3|ogg|wav|glb|gltf|woff2?)["']/i.test(html);
      if (rel && !/<base\s/i.test(html)) html = html.replace(/<head([^>]*)>/i, '<head$1><base href="' + dir + '">');
      var note = "<!-- Downloaded from i372847 games (" + SITE + "). Open this file in your browser to play. Online modes still need the internet. -->\n";
      if (saveFile(safeName(g.name) + ".html", note + html, "text/html")) toast("Saved " + g.name + ". Open it from your Downloads folder.");
    }).catch(function (e) {
      toast("Couldn't download " + g.name + " (" + (e && e.message || e) + "). Opening it in a new tab instead.", true);
      try { window.open(url, "_blank", "noopener"); } catch (e2) {}
    });
  }
  // Back up and restore this site's saved stuff: favorites, recently played, movie list, badges, settings.
  function exportSaves() {
    var o = {}; try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf("i3") === 0 && k !== "i3token") o[k] = localStorage.getItem(k); } } catch (e) {}
    if (!Object.keys(o).length) { toast("Nothing saved on this computer yet. Play, favorite or rate something first.", true); return; }
    saveFile("i372847-backup-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify({ site: "i372847", when: Date.now(), data: o }, null, 1), "application/json");
  }
  function importSaves() {
    var inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json,application/json";
    inp.onchange = function () {
      var f = inp.files && inp.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        try {
          var j = JSON.parse(rd.result), d = j && j.data; if (!d || j.site !== "i372847") throw new Error("not an i372847 backup");
          var n = 0; Object.keys(d).forEach(function (k) { if (k.indexOf("i3") === 0 && k !== "i3token" && typeof d[k] === "string") { ls(k, d[k]); n++; } });
          toast("Restored " + n + " saved items. Reloading…"); setTimeout(function () { location.reload(); }, 900);
        } catch (e) { toast("That file isn't a backup from this site.", true); }
      };
      rd.readAsText(f);
    };
    inp.click();
  }
  function copyText(t, label) {
    (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast((label || "Link") + " copied"); }, function () { prompt2(label || "Link", "Copy this", t); });
  }

  // shown when a game, movie or video stays black
  function loadHelp(url) {
    var m = modal({ title: "Still a black screen?", body:
      '<p>Big games can take 10 to 20 seconds to load on slower laptops, so give it a moment first.</p>' +
      '<p>If it stays black, try <b>Open in new tab</b>. On a school or work Chromebook, the device or its network can block games, movies and videos, and only whoever manages the device can change that.</p>' +
      (url && url !== "about:blank" ? '<p class="nl-help"><a target="_blank" rel="noopener" id="nl-open">Open in new tab</a></p>' : "") });
    var a = $("#nl-open", m.body); if (a) a.href = url;
  }
  function rateBox(g) {
    var mine = (stats.mine || {})[g.id] || 0;
    var m = modal({ title: "Rate " + g.name, body: '<div class="stars" id="rb"></div><p class="muted small" id="rb-t"></p>' });
    var box = $("#rb", m.body);
    for (var i = 1; i <= 5; i++) (function (i) {
      var b = el('<button style="font-size:36px">★</button>');
      b.onclick = function () {
        api("/api/rate", { body: { game: g.id, stars: i }, auth: false }).then(function (j) {
          stats.mine[g.id] = i; stats.ratings[g.id] = { avg: Math.round(j.avg * 10) / 10, n: j.n };
          toast("Thanks for rating!"); m.close();
        }).catch(function (e) { toast(e.message, true); });
      };
      box.appendChild(b);
    })(i);
    function paint(n) { box.querySelectorAll("button").forEach(function (b, k) { b.classList.toggle("on", k < n); }); }
    box.addEventListener("mouseover", function (e) { var k = [].indexOf.call(box.children, e.target); if (k >= 0) paint(k + 1); });
    box.addEventListener("mouseleave", function () { paint(mine); });
    paint(mine);
    $("#rb-t", m.body).textContent = mine ? "You gave it " + mine + " stars." : "Tap a star.";
  }

  // site-wide announcement banner pushed by staff over chat
  function banner(text, by) {
    var b = $("#i3-banner");
    if (!b) return;
    b.innerHTML = "<span></span><button title='Hide'>×</button>";
    b.firstChild.textContent = "📣 " + text + (by ? " — " + by : "");
    b.lastChild.onclick = function () { b.style.display = "none"; };
    b.style.display = "block";
  }

  window.I3 = { API: API, SITE: SITE, BASE: BASE, AVATARS: AVATARS, COLORS: COLORS, ls: ls, lsj: lsj, esc: esc, $: $, el: el, ago: ago, num: num,
    toast: toast, modal: modal, confirm: confirmBox, prompt: prompt2, api: api, token: token, me: function () { return me; }, setMe: setMe,
    onAuth: onAuth, showAuth: showAuth, needAuth: needAuth, logout: logout, refreshMe: refreshMe, avatar: avatar, profileCard: profileCard,
    editProfile: editProfile, level: level, go: go, onPage: onPage, tabBadge: tabBadge, loadGames: loadGames, loadStats: loadStats,
    stats: function () { return stats; }, thumbStyle: thumbStyle, initials: initials, gameId: gameId, favs: favs, isFav: isFav, toggleFav: toggleFav,
    recents: recents, play: play, closePlayer: closePlayer, loadHelp: loadHelp, downloadGame: downloadGame, saveFile: saveFile, exportSaves: exportSaves, importSaves: importSaves, copyText: copyText, rateBox: rateBox, banner: banner, applyTheme: applyTheme };

  function boot() {
    applyTheme(ls("i3theme") || "dark");
    hookTabs();
    renderAcct();
    refreshMe();
    var h = (location.hash || "").replace("#", "");
    if (h && !/=/.test(h) && document.querySelector('.tab[data-page="' + h + '"]')) setTimeout(function () { go(h); }, 0);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
