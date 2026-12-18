/* i3mp.js — tiny multiplayer client for i372847 games.
   Talks to the i3hub Cloudflare Worker. Games inline a copy of this file so they
   still work when opened through about:blank, blob: or data:.

   const room = await I3MP.lobby({ game: "NeonTanks", title: "Neon Tanks", max: 8, min: 2 });
   room.on("b", (data, from) => {...});   // messages from other players
   room.send(data); room.sendAll(data); room.toHost(data); room.to(id, data);
   room.isHost, room.me, room.players, room.state, room.setState(k, v)
   room.on("join"|"leave"|"host"|"state"|"meta"|"chat"|"start"|"close", fn)
*/
(function (root) {
  "use strict";
  var API = root.I3MP_API || "https://i3hub.darkgamercolingrummons.workers.dev";
  var WS = API.replace(/^http/, "ws");
  var SITE = "https://uiygdfbbbbdbbd.github.io/i372847/";

  function ls(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; }
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function defaultName() {
    var acct = null;
    try { acct = JSON.parse(ls("i3user") || "null"); } catch (e) {}
    if (acct && acct.name) return acct.name;
    var n = ls("i3name");
    if (n) return n;
    n = "Player" + Math.floor(100 + Math.random() * 900);
    ls("i3name", n);
    return n;
  }
  function roomFromUrl() {
    try {
      var m = (location.hash + "&" + location.search).match(/room=([A-Za-z0-9]{3,10})/);
      if (m) return m[1].toUpperCase();
    } catch (e) {}
    try { var r = sessionStorage.getItem("i3joinroom"); if (r) { sessionStorage.removeItem("i3joinroom"); return r; } } catch (e) {}
    return null;
  }
  function newCode() {
    var c = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = "";
    for (var i = 0; i < 5; i++) s += c[Math.floor(Math.random() * c.length)];
    return s;
  }

  // ---------------- Room ----------------
  function Room(opts) {
    this.game = opts.game;
    this.code = opts.code;
    this.name = opts.name;
    this.handlers = {};
    this.players = [];
    this.state = {};
    this.meta = {};
    this.me = null;
    this.hostId = null;
    this.ping = 0;
    this.closed = false;
    this.started = false;
  }
  Room.prototype.on = function (ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); return this; };
  Room.prototype.off = function (ev, fn) { var h = this.handlers[ev] || []; var i = h.indexOf(fn); if (i >= 0) h.splice(i, 1); };
  Room.prototype.emit = function (ev) {
    var args = Array.prototype.slice.call(arguments, 1);
    (this.handlers[ev] || []).slice().forEach(function (fn) { try { fn.apply(null, args); } catch (e) { console.error(e); } });
  };
  Object.defineProperty(Room.prototype, "isHost", { get: function () { return !!this.me && this.me.id === this.hostId; } });
  Room.prototype.player = function (id) { for (var i = 0; i < this.players.length; i++) if (this.players[i].id === id) return this.players[i]; return null; };
  Room.prototype._send = function (o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); };
  Room.prototype.send = function (d) { this._send({ t: "b", d: d }); };
  Room.prototype.sendAll = function (d) { this._send({ t: "a", d: d }); };
  Room.prototype.toHost = function (d) { if (this.isHost) { var self = this; setTimeout(function () { self.emit("h", d, self.me.id); }, 0); } else this._send({ t: "h", d: d }); };
  Room.prototype.to = function (id, d) { if (this.me && id === this.me.id) { var self = this; setTimeout(function () { self.emit("to", d, id); }, 0); } else this._send({ t: "to", p: id, d: d }); };
  Room.prototype.setState = function (k, v) { this.state[k] = v; this._send({ t: "s", k: k, v: v }); };
  Room.prototype.setMeta = function (m) { m.t = "meta"; this._send(m); };
  Room.prototype.chat = function (text) { this._send({ t: "chat", text: text }); };
  Room.prototype.kick = function (id) { this._send({ t: "kick", p: id }); };
  Room.prototype.giveHost = function (id) { this._send({ t: "givehost", p: id }); };
  Room.prototype.start = function (extra) {
    if (!this.isHost) return;
    this.setMeta({ started: true });
    this.sendAll({ _start: true, extra: extra || null, players: this.players });
  };
  Room.prototype.leave = function () { this.closed = true; try { this.ws.close(); } catch (e) {} clearInterval(this._pingT); };
  Room.prototype.inviteText = function () { return "Join my " + (this.title || this.game) + " room on i372847: code " + this.code; };

  Room.prototype.connect = function () {
    var self = this;
    return new Promise(function (resolve, reject) {
      var url = WS + "/room/" + self.code + "?game=" + encodeURIComponent(self.game) + "&name=" + encodeURIComponent(self.name) +
        (self.isPrivate ? "&public=0" : "");
      var ws;
      try { ws = new WebSocket(url); } catch (e) { reject(e); return; }
      self.ws = ws;
      var welcomed = false;
      var to = setTimeout(function () { if (!welcomed) { try { ws.close(); } catch (e) {} reject(new Error("Couldn't reach the game server. Your network may block it.")); } }, 9000);
      ws.onmessage = function (e) {
        var m; try { m = JSON.parse(e.data); } catch (x) { return; }
        switch (m.t) {
          case "welcome":
            welcomed = true; clearTimeout(to);
            self.me = m.you; self.hostId = m.host; self.players = m.players; self.state = m.state || {}; self.meta = m.meta || {};
            self.started = !!self.meta.started;
            self._pingT = setInterval(function () { self._send({ t: "ping", c: Date.now() }); }, 3000);
            resolve(self);
            break;
          case "error":
            clearTimeout(to);
            self.emit("error", m.msg);
            if (!welcomed) reject(new Error(m.msg));
            break;
          case "join": self.players.push(m.p); self.emit("join", m.p); self.emit("players", self.players); break;
          case "leave":
            self.players = self.players.filter(function (p) { return p.id !== m.id; });
            var hostChanged = m.host && m.host !== self.hostId;
            self.hostId = m.host;
            self.emit("leave", m.id); self.emit("players", self.players);
            if (hostChanged) self.emit("host", m.host);
            break;
          case "host": self.hostId = m.id; self.emit("host", m.id); self.emit("players", self.players); break;
          case "b":
            if (m.d && m.d._start) { self.started = true; self.emit("start", m.d.extra, m.f); break; }
            if (m.d && m.d._end) { self.started = false; self.emit("end", m.d.extra, m.f); break; }
            self.emit("b", m.d, m.f); self.emit("message", m.d, m.f); break;
          case "h": self.emit("h", m.d, m.f); break;
          case "to": self.emit("to", m.d, m.f); break;
          case "s": if (m.v === null) delete self.state[m.k]; else self.state[m.k] = m.v; self.emit("state", m.k, m.v, m.f); break;
          case "meta": self.meta = m.meta; self.emit("meta", m.meta); break;
          case "chat": self.emit("chat", m); break;
          case "pong": self.ping = Date.now() - m.c; self.emit("ping", self.ping); break;
        }
      };
      ws.onclose = function () { clearInterval(self._pingT); if (!welcomed) { clearTimeout(to); reject(new Error("Couldn't connect to the room.")); } else if (!self.closed) self.emit("close"); };
      ws.onerror = function () {};
    });
  };
  Room.prototype.end = function (extra) { if (this.isHost) { this.setMeta({ started: false }); this.sendAll({ _end: true, extra: extra || null }); } };

  // ---------------- API helpers ----------------
  function api(path, opts) {
    return fetch(API + path, opts).then(function (r) { return r.json(); });
  }
  function listRooms(game) { return api("/api/rooms?game=" + encodeURIComponent(game)).then(function (j) { return j.rooms || []; }); }
  function join(game, code, opts) {
    opts = opts || {};
    var r = new Room({ game: game, code: code.toUpperCase(), name: opts.name || defaultName() });
    r.isPrivate = !!opts.private;
    r.title = opts.title;
    return r.connect();
  }
  function submitScore(game, score, opts) {
    opts = opts || {};
    var tok = ls("i3token");
    return api("/api/score", { method: "POST", headers: Object.assign({ "content-type": "application/json" }, tok ? { authorization: "Bearer " + tok } : {}),
      body: JSON.stringify({ game: game, score: score, name: opts.name || defaultName(), board: opts.board || "" }) }).catch(function () { return {}; });
  }
  function topScores(game, opts) {
    opts = opts || {};
    return api("/api/scores?game=" + encodeURIComponent(game) + "&board=" + encodeURIComponent(opts.board || "") + (opts.asc ? "&order=asc" : "") + "&limit=" + (opts.limit || 10))
      .then(function (j) { return j.scores || []; }).catch(function () { return []; });
  }

  // ---------------- Lobby UI ----------------
  var CSS = "" +
    ".i3mp-ov{position:fixed;inset:0;z-index:2147483000;background:rgba(8,10,20,.82);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#e8eaf0}" +
    ".i3mp-box{width:min(560px,94vw);max-height:92vh;overflow:auto;background:#1b1d2a;border:1px solid #2e3248;border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.5);padding:22px}" +
    ".i3mp-box h2{margin:0 0 4px;font-size:22px}.i3mp-sub{color:#9aa0b8;margin:0 0 16px}" +
    ".i3mp-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0}" +
    ".i3mp-in{flex:1;min-width:120px;background:#11131d;border:1px solid #33384f;border-radius:8px;color:#fff;padding:9px 11px;font:inherit;outline:none}" +
    ".i3mp-in:focus{border-color:#6c7cff}" +
    ".i3mp-b{background:#2a2e44;border:1px solid #3a3f5c;color:#fff;border-radius:8px;padding:9px 14px;font:inherit;cursor:pointer;font-weight:600}" +
    ".i3mp-b:hover{background:#353a57}.i3mp-b.p{background:#5865f2;border-color:#5865f2}.i3mp-b.p:hover{background:#4752c4}.i3mp-b.g{background:#23a55a;border-color:#23a55a}" +
    ".i3mp-b:disabled{opacity:.5;cursor:default}" +
    ".i3mp-list{background:#11131d;border:1px solid #2a2e44;border-radius:10px;max-height:220px;overflow:auto;margin-top:8px}" +
    ".i3mp-item{display:flex;align-items:center;gap:10px;padding:9px 12px;border-bottom:1px solid #22253a}.i3mp-item:last-child{border-bottom:0}" +
    ".i3mp-item .n{flex:1}.i3mp-muted{color:#8a90a8;font-size:12px}" +
    ".i3mp-code{font:700 26px ui-monospace,Menlo,Consolas,monospace;letter-spacing:4px;color:#fff;background:#11131d;border:1px dashed #4b5280;border-radius:10px;padding:6px 14px}" +
    ".i3mp-dot{width:12px;height:12px;border-radius:50%;display:inline-block}" +
    ".i3mp-err{color:#ff7b7b;min-height:1.3em;margin-top:6px}" +
    ".i3mp-chatlog{height:110px;overflow:auto;background:#11131d;border:1px solid #2a2e44;border-radius:8px;padding:6px 9px;font-size:13px}" +
    ".i3mp-tag{font-size:11px;background:#5865f2;border-radius:4px;padding:1px 5px;margin-left:6px}" +
    ".i3mp-sep{display:flex;align-items:center;gap:10px;color:#6f758f;font-size:12px;margin:14px 0 4px}.i3mp-sep:before,.i3mp-sep:after{content:'';flex:1;height:1px;background:#2a2e44}" +
    ".i3mp-hud{position:fixed;right:10px;bottom:10px;z-index:2147482000;font:12px system-ui,sans-serif;color:#fff;display:flex;flex-direction:column;align-items:flex-end;gap:6px;pointer-events:none}" +
    ".i3mp-hud .c{background:rgba(10,12,22,.7);border-radius:8px;padding:5px 9px;max-width:300px;pointer-events:auto}" +
    ".i3mp-hud input{pointer-events:auto;background:rgba(10,12,22,.85);border:1px solid #3a3f5c;color:#fff;border-radius:8px;padding:6px 9px;width:240px;font:inherit}";

  function injectCss() {
    if (document.getElementById("i3mp-css")) return;
    var s = document.createElement("style"); s.id = "i3mp-css"; s.textContent = CSS; document.head.appendChild(s);
  }
  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstChild; }

  // Shows the lobby and resolves with a Room once the host starts the game.
  // opts: game, title, max, min, solo (adds a "Play solo" button that resolves with null),
  //       startImmediately (resolve as soon as you're in a room, no waiting screen), modes: [..]
  function lobby(opts) {
    injectCss();
    opts = opts || {};
    var game = opts.game, title = opts.title || game, max = opts.max || 8, min = opts.min || 2;
    return new Promise(function (resolve) {
      var ov = el('<div class="i3mp-ov"><div class="i3mp-box"></div></div>');
      document.body.appendChild(ov);
      var box = ov.firstChild;
      var room = null, refreshT = null;

      function close(result) { clearInterval(refreshT); ov.remove(); resolve(result); }
      function showErr(m) { var e = box.querySelector(".i3mp-err"); if (e) e.textContent = m || ""; }
      function nameVal() { var n = (box.querySelector("#i3mp-name") || {}).value || defaultName(); n = n.trim().slice(0, 18) || defaultName(); ls("i3name", n); return n; }

      function home() {
        clearInterval(refreshT);
        box.innerHTML =
          '<h2>' + esc(title) + '</h2><p class="i3mp-sub">Play online with friends or anyone. Up to ' + max + ' players.</p>' +
          '<div class="i3mp-row"><input id="i3mp-name" class="i3mp-in" maxlength="18" placeholder="Your name"></div>' +
          '<div class="i3mp-row"><button class="i3mp-b p" id="i3mp-quick">⚡ Quick match</button><button class="i3mp-b" id="i3mp-create">＋ Create room</button>' +
          '<label class="i3mp-muted"><input type="checkbox" id="i3mp-priv"> private</label>' +
          (opts.solo ? '<button class="i3mp-b" id="i3mp-solo">Play solo</button>' : "") + '</div>' +
          '<div class="i3mp-row"><input id="i3mp-code" class="i3mp-in" maxlength="8" placeholder="Room code" style="text-transform:uppercase;max-width:160px"><button class="i3mp-b" id="i3mp-join">Join</button></div>' +
          '<div class="i3mp-err"></div>' +
          '<div class="i3mp-sep">Open rooms</div><div class="i3mp-list" id="i3mp-rooms"><div class="i3mp-item i3mp-muted">Loading…</div></div>';
        box.querySelector("#i3mp-name").value = defaultName();
        box.querySelector("#i3mp-quick").onclick = quick;
        box.querySelector("#i3mp-create").onclick = function () { enter(newCode(), box.querySelector("#i3mp-priv").checked); };
        box.querySelector("#i3mp-join").onclick = function () { var c = box.querySelector("#i3mp-code").value.trim(); if (c) enter(c); };
        box.querySelector("#i3mp-code").onkeydown = function (e) { if (e.key === "Enter") box.querySelector("#i3mp-join").click(); };
        if (opts.solo) box.querySelector("#i3mp-solo").onclick = function () { close(null); };
        loadRooms();
        refreshT = setInterval(loadRooms, 5000);
      }

      function loadRooms() {
        var list = box.querySelector("#i3mp-rooms");
        if (!list) return;
        listRooms(game).then(function (rooms) {
          if (!box.querySelector("#i3mp-rooms")) return;
          if (!rooms.length) { list.innerHTML = '<div class="i3mp-item i3mp-muted">No open rooms yet. Create one!</div>'; return; }
          list.innerHTML = "";
          rooms.forEach(function (r) {
            var it = el('<div class="i3mp-item"><span class="n"><b></b> <span class="i3mp-muted"></span></span><span class="i3mp-muted"></span><button class="i3mp-b">Join</button></div>');
            it.querySelector("b").textContent = (r.title || (r.host ? r.host + "'s room" : r.code));
            it.querySelector(".n .i3mp-muted").textContent = r.mode ? "· " + r.mode : "";
            it.children[1].textContent = r.players + "/" + r.max + (r.started ? " · playing" : "");
            var btn = it.querySelector("button");
            if (r.players >= r.max) btn.disabled = true;
            btn.onclick = function () { enter(r.code); };
            list.appendChild(it);
          });
        }).catch(function () { list.innerHTML = '<div class="i3mp-item i3mp-muted">Can\'t reach the game server right now.</div>'; });
      }

      function quick() {
        showErr("Finding a room…");
        api("/api/quickmatch?game=" + encodeURIComponent(game)).then(function (j) { enter(j.code || newCode()); })
          .catch(function () { showErr("Can't reach the game server. Your network may block it."); });
      }

      function enter(code, priv) {
        var n = nameVal();
        showErr("Connecting…");
        join(game, code, { name: n, private: priv, title: title }).then(function (r) {
          room = r;
          room.title = title;
          if (room.isHost) room.setMeta({ max: max, public: !priv, title: n + "'s room" });
          if (room.started && opts.joinInProgress !== false) { close(room); return; }
          if (opts.startImmediately) { close(room); return; }
          waiting();
        }).catch(function (e) { showErr(e.message || "Couldn't join."); });
      }

      function waiting() {
        clearInterval(refreshT);
        box.innerHTML =
          '<h2>' + esc(title) + '</h2><p class="i3mp-sub">Share this code so friends can join:</p>' +
          '<div class="i3mp-row"><span class="i3mp-code">' + esc(room.code) + '</span><button class="i3mp-b" id="i3mp-copy">Copy</button>' +
          '<span class="i3mp-muted" id="i3mp-ping"></span></div>' +
          '<div class="i3mp-sep">Players</div><div class="i3mp-list" id="i3mp-players"></div>' +
          (opts.modes ? '<div class="i3mp-row" id="i3mp-modes"></div>' : "") +
          '<div class="i3mp-sep">Room chat</div><div class="i3mp-chatlog" id="i3mp-log"></div>' +
          '<div class="i3mp-row"><input class="i3mp-in" id="i3mp-say" maxlength="200" placeholder="Say something"></div>' +
          '<div class="i3mp-row"><button class="i3mp-b g" id="i3mp-start">▶ Start game</button><button class="i3mp-b" id="i3mp-leave">Leave</button><span class="i3mp-muted" id="i3mp-wait"></span></div>' +
          '<div class="i3mp-err"></div>';
        var log = box.querySelector("#i3mp-log");
        box.querySelector("#i3mp-copy").onclick = function () {
          try { navigator.clipboard.writeText(room.code); this.textContent = "Copied"; } catch (e) {}
        };
        box.querySelector("#i3mp-leave").onclick = function () { room.leave(); room = null; home(); };
        box.querySelector("#i3mp-start").onclick = function () {
          if (room.players.length < min) { showErr("Need at least " + min + " players."); return; }
          room.start(room.state.mode ? { mode: room.state.mode } : null);
        };
        box.querySelector("#i3mp-say").onkeydown = function (e) { if (e.key === "Enter" && this.value.trim()) { room.chat(this.value.trim()); this.value = ""; } };
        if (opts.modes) {
          var mb = box.querySelector("#i3mp-modes");
          opts.modes.forEach(function (md) {
            var b = el('<button class="i3mp-b"></button>'); b.textContent = md; b.dataset.m = md;
            b.onclick = function () { if (room.isHost) { room.setState("mode", md); room.setMeta({ mode: md }); } };
            mb.appendChild(b);
          });
          if (room.isHost && !room.state.mode) { room.setState("mode", opts.modes[0]); room.setMeta({ mode: opts.modes[0] }); }
        }
        function render() {
          var pl = box.querySelector("#i3mp-players");
          if (!pl) return;
          pl.innerHTML = "";
          room.players.forEach(function (p) {
            var it = el('<div class="i3mp-item"><span class="i3mp-dot"></span><span class="n"></span></div>');
            it.firstChild.style.background = p.color;
            it.children[1].textContent = p.name + (room.me && p.id === room.me.id ? " (you)" : "");
            if (p.id === room.hostId) it.children[1].appendChild(el('<span class="i3mp-tag">HOST</span>'));
            if (room.isHost && p.id !== room.me.id) {
              var k = el('<button class="i3mp-b" style="padding:3px 8px;font-size:12px">Kick</button>');
              k.onclick = function () { room.kick(p.id); };
              it.appendChild(k);
            }
            pl.appendChild(it);
          });
          var st = box.querySelector("#i3mp-start");
          st.style.display = room.isHost ? "" : "none";
          box.querySelector("#i3mp-wait").textContent = room.isHost ? room.players.length + "/" + max + " players" : "Waiting for the host to start…";
          if (opts.modes) [].forEach.call(box.querySelectorAll("#i3mp-modes button"), function (b) {
            b.className = "i3mp-b" + (room.state.mode === b.dataset.m ? " p" : ""); b.disabled = !room.isHost;
          });
        }
        room.on("players", render); room.on("host", render); room.on("state", render);
        room.on("ping", function (ms) { var p = box.querySelector("#i3mp-ping"); if (p) p.textContent = ms + " ms"; });
        room.on("chat", function (m) {
          if (!log.isConnected) return;
          var line = document.createElement("div");
          var b = document.createElement("b"); b.style.color = m.color; b.textContent = m.name + ": ";
          line.appendChild(b); line.appendChild(document.createTextNode(m.text));
          log.appendChild(line); log.scrollTop = 1e9;
        });
        room.on("start", function () { if (ov.isConnected) close(room); });
        room.on("error", function (msg) { showErr(msg); });
        room.on("close", function () { if (ov.isConnected) { showErr("Disconnected."); setTimeout(home, 1200); } });
        render();
      }

      var auto = roomFromUrl();
      home();
      if (auto) { box.querySelector("#i3mp-code").value = auto; enter(auto); }
    });
  }

  // Small in-game overlay: player list, ping and chat (press Enter or T to chat).
  function hud(room, opts) {
    injectCss();
    opts = opts || {};
    var h = el('<div class="i3mp-hud"><div class="c" id="i3mp-hud-info"></div><div id="i3mp-hud-log" style="display:flex;flex-direction:column;align-items:flex-end;gap:4px"></div></div>');
    document.body.appendChild(h);
    var info = h.querySelector("#i3mp-hud-info"), logEl = h.querySelector("#i3mp-hud-log");
    function upd() { info.textContent = "Room " + room.code + " · " + room.players.length + " players · " + room.ping + " ms"; }
    room.on("players", upd); room.on("ping", upd); upd();
    function line(text, color) {
      var d = el('<div class="c"></div>'); d.textContent = text; if (color) d.style.borderLeft = "3px solid " + color;
      logEl.appendChild(d); setTimeout(function () { d.remove(); }, 8000);
      while (logEl.children.length > 6) logEl.firstChild.remove();
    }
    room.on("chat", function (m) { line(m.name + ": " + m.text, m.color); });
    room.on("join", function (p) { line(p.name + " joined", p.color); });
    room.on("leave", function (id) { line("A player left"); });
    room.on("close", function () { line("Disconnected from the room", "#f55"); });
    var input = null;
    if (opts.chat !== false) {
      window.addEventListener("keydown", function (e) {
        if (input) return;
        if ((e.key === "Enter" || e.key === "t" || e.key === "T") && !/input|textarea/i.test((e.target || {}).tagName || "")) {
          e.preventDefault(); e.stopPropagation();
          input = el('<input maxlength="200" placeholder="Chat… (Enter to send, Esc to close)">');
          h.appendChild(input); input.focus();
          input.onkeydown = function (ev) {
            ev.stopPropagation();
            if (ev.key === "Enter") { if (input.value.trim()) room.chat(input.value.trim()); input.remove(); input = null; }
            else if (ev.key === "Escape") { input.remove(); input = null; }
          };
          input.onkeyup = function (ev) { ev.stopPropagation(); };
          input.onblur = function () { if (input) { input.remove(); input = null; } };
        }
      }, true);
    }
    return { el: h, line: line, remove: function () { h.remove(); } };
  }

  root.I3MP = { API: API, SITE: SITE, lobby: lobby, join: join, listRooms: listRooms, hud: hud, newCode: newCode,
    defaultName: defaultName, submitScore: submitScore, topScores: topScores, Room: Room };
})(typeof window !== "undefined" ? window : this);
