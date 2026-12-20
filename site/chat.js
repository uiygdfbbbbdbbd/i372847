/* Discord-style chat client for the i3hub Worker (servers, channels, DMs, friends, reactions, replies, mod tools). */
(function () {
  "use strict";
  var I = window.I3, $ = I.$, el = I.el, esc = I.esc;
  var WS_URL = I.API.replace(/^http/, "ws") + "/chat";

  var S = null;            // state from "ready"
  var ws = null, rid = 0, pending = {}, tries = 0, timer = 0, pingT = 0, wantOpen = false, connected = false, lastPlaying = "";
  var cur = { view: "home", sid: 0, chan: "", ftab: "online" }, firstReady = false;
  var msgs = {}, more = {}, members = {}, typing = {}, replyTo = null, showMembers = I.ls("dcMembers") !== "0" && window.innerWidth > 1000;
  var root = null;

  // ---------- helpers ----------
  function U(id) { return (S && S.users[id]) || { id: id, name: "Unknown", avatar: "?", color: "#555" }; }
  function server(id) { return S ? S.servers.filter(function (s) { return s.id === id; })[0] : null; }
  function chanObj(key) {
    if (!S || !key) return null;
    if (key[0] === "d") { var d = S.dms.filter(function (x) { return x.chan === key; })[0]; return d ? { dm: true, chan: key, uid: d.uid } : null; }
    var id = Number(key.slice(1));
    for (var i = 0; i < S.servers.length; i++) for (var j = 0; j < S.servers[i].channels.length; j++) if (S.servers[i].channels[j].id === id) return Object.assign({ server: S.servers[i] }, S.servers[i].channels[j]);
    return null;
  }
  function staff() { return S && (S.me.role === "owner" || S.me.role === "admin"); }
  function rankIn(s) { if (staff()) return 4; var r = s && s.myRole; return r === "owner" ? 3 : r === "admin" ? 2 : r === "mod" ? 1 : 0; }
  function statusOf(uid) { var u = U(uid); if (!S.online.has(uid)) return "offline"; return u.status === "invisible" ? "offline" : u.status || "online"; }
  function isFriend(uid) { return S.friends.some(function (f) { return f.uid === uid && f.status === "accepted"; }); }
  function timeStr(ts) { return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  function dayStr(ts) {
    var d = new Date(ts), t = new Date(), y = new Date(Date.now() - 864e5);
    if (d.toDateString() === t.toDateString()) return "Today";
    if (d.toDateString() === y.toDateString()) return "Yesterday";
    return d.toLocaleDateString([], { year: "numeric", month: "long", day: "numeric" });
  }
  function fullTime(ts) { var d = new Date(ts); return (d.toDateString() === new Date().toDateString() ? "Today at " : d.toLocaleDateString() + " ") + timeStr(ts); }
  function beep() {
    if (I.ls("dcSound") === "0") return;
    try {
      var A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      var a = beep.ctx || (beep.ctx = new A()), o = a.createOscillator(), g = a.createGain();
      o.frequency.value = 880; o.type = "sine"; g.gain.setValueAtTime(0.0001, a.currentTime);
      g.gain.exponentialRampToValueAtTime(0.12, a.currentTime + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.25);
      o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + 0.3);
    } catch (e) {}
  }

  // ---------- connection ----------
  function send(o) {
    return new Promise(function (res, rej) {
      if (!ws || ws.readyState !== 1) return rej(new Error("Not connected to chat."));
      o.rid = ++rid;
      pending[o.rid] = { res: res, rej: rej, t: setTimeout(function () { delete pending[o.rid]; res(null); }, 6000) };
      ws.send(JSON.stringify(o));
    });
  }
  function fire(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
  function connect() {
    clearTimeout(timer); clearInterval(pingT);
    if (!I.token()) { S = null; render(); return; }
    if (ws) { try { ws.onclose = null; ws.close(); } catch (e) {} }
    setBar("Connecting to chat…");
    try { ws = new WebSocket(WS_URL + "?token=" + encodeURIComponent(I.token())); } catch (e) { setBar("Could not connect."); return; }
    ws.onopen = function () { tries = 0; pingT = setInterval(function () { fire({ op: "ping" }); }, 25000); };
    ws.onmessage = function (ev) { var m; try { m = JSON.parse(ev.data); } catch (e) { return; } try { handle(m); } catch (e) { console.error(e); } };
    ws.onclose = function (e) {
      connected = false; clearInterval(pingT);
      if (e && e.code === 4003) { setBar("This account is banned."); return; }
      if (!wantOpen || !I.token()) return;
      tries++; var wait = Math.min(20000, 1000 * tries * tries);
      setBar("Lost connection. Reconnecting in " + Math.round(wait / 1000) + "s…");
      timer = setTimeout(connect, wait);
    };
  }
  function setBar(t) { var b = root && $(".dc-status", root); if (b) { b.textContent = t || ""; b.style.display = t ? "block" : "none"; } }

  function handle(m) {
    if (m.rid && pending[m.rid]) {
      var p = pending[m.rid]; delete pending[m.rid]; clearTimeout(p.t);
      if (m.op === "err") { p.rej(new Error(m.error)); I.toast(m.error, true); return; }
      p.res(m);
    } else if (m.op === "err") { I.toast(m.error, true); return; }
    switch (m.op) {
      case "ready":
        S = m; S.online = new Set(m.online || []); S.unread = m.unread || {}; S.mentions = m.mentions || {}; S.playing = m.playing || {};
        S.users[m.me.id] = m.me; connected = true; setBar("");
        msgs = {}; more = {}; members = {};
        I.setMe(Object.assign({}, m.me));
        if (cur.view === "server" && !server(cur.sid)) { cur.view = "home"; cur.chan = ""; }
        if (cur.chan && !chanObj(cur.chan)) cur.chan = "";
        if (lastPlaying) fire({ op: "presence", playing: lastPlaying });
        // first visit with no friends or DMs yet: open the main server's #general instead of an empty friends page
        if (cur.view === "home" && !cur.chan && !firstReady && !(S.friends || []).length && !(S.dms || []).length && S.servers && S.servers.length) { firstReady = true; selectServer(S.servers[0].id); badges(); break; }
        firstReady = true;
        render(); if (cur.chan) openChan(cur.chan, true);
        badges();
        break;
      case "auth_fail":
        setBar(""); connected = false; I.toast(m.error === "Banned" ? "This account is banned." : "Please sign in again.", true);
        if (m.error !== "Banned") I.setMe(null, null);
        S = null; wantOpen = false; render(); break;
      case "pong": break;
      case "notice": I.toast(m.text); break;
      case "banner": I.banner(m.text, m.by); break;
      case "msg": onMsg(m); break;
      case "msg_edit": patchMsg(m.chan, m.id, function (x) { x.text = m.text; x.edited = m.edited; }); break;
      case "msg_del": if (msgs[m.chan]) { msgs[m.chan] = msgs[m.chan].filter(function (x) { return x.id !== m.id; }); if (m.chan === cur.chan) renderMsgs(); } break;
      case "msg_pin": patchMsg(m.chan, m.id, function (x) { x.pinned = m.pinned; }); break;
      case "react": patchMsg(m.chan, m.id, function (x) { if (m.users.length) x.reacts[m.emoji] = m.users; else delete x.reacts[m.emoji]; }); break;
      case "typing": (typing[m.chan] = typing[m.chan] || {})[m.uid] = Date.now(); if (m.chan === cur.chan) renderTyping(); break;
      case "presence":
        if (S.users[m.uid]) S.users[m.uid].status = m.status;
        if (m.status === "offline") S.online.delete(m.uid); else S.online.add(m.uid);
        S.playing[m.uid] = m.playing || "";
        lazy(); break;
      case "user": S.users[m.user.id] = Object.assign(S.users[m.user.id] || {}, m.user); if (m.user.id === S.me.id) { S.me = Object.assign(S.me, m.user); I.setMe(Object.assign({}, S.me)); } lazy(); break;
      case "friend":
        if (m.user) S.users[m.uid] = m.user;
        S.friends = S.friends.filter(function (f) { return f.uid !== m.uid; });
        if (m.status !== "none") S.friends.push({ uid: m.uid, status: m.status, incoming: !!m.incoming });
        if (m.status === "pending" && m.incoming) { beep(); I.toast(U(m.uid).name + " sent you a friend request"); }
        if (m.status === "accepted") I.toast("You and " + U(m.uid).name + " are now friends");
        badges(); lazy(); break;
      case "blocked":
        S.blocked = S.blocked.filter(function (x) { return x !== m.uid; }); if (m.blocked) S.blocked.push(m.uid);
        lazy(); break;
      case "dm":
        if (m.user) S.users[m.uid] = m.user;
        if (!S.dms.some(function (d) { return d.chan === m.chan; })) S.dms.unshift({ chan: m.chan, uid: m.uid, last: Date.now() });
        if (!m.quiet) { cur.view = "home"; render(); openChan(m.chan); } else lazy();
        break;
      case "server":
        var i = S.servers.findIndex(function (s) { return s.id === m.server.id; });
        if (i >= 0) S.servers[i] = m.server; else S.servers.push(m.server);
        if (cur.view === "server" && cur.sid === m.server.id && cur.chan && !chanObj(cur.chan)) cur.chan = "";
        lazy(); break;
      case "server_gone":
        S.servers = S.servers.filter(function (s) { return s.id !== m.id; });
        if (cur.sid === m.id && cur.view === "server") { cur.view = "home"; cur.chan = ""; I.toast("You are no longer in that server."); }
        render(); break;
      case "member_join":
        S.users[m.user.id] = m.user;
        if (members[m.server]) { members[m.server].members.push({ uid: m.user.id, role: m.role }); }
        var sj = server(m.server); if (sj) sj.memberCount++;
        if (m.server === cur.sid) renderMembers(); break;
      case "member_leave":
        if (members[m.server]) members[m.server].members = members[m.server].members.filter(function (x) { return x.uid !== m.uid; });
        var sl = server(m.server); if (sl) sl.memberCount = Math.max(0, sl.memberCount - 1);
        if (m.server === cur.sid) renderMembers(); break;
      case "member_role":
        if (members[m.server]) members[m.server].members.forEach(function (x) { if (x.uid === m.uid) x.role = m.role; });
        if (m.server === cur.sid) renderMembers(); break;
      case "report_new": if (staff()) I.toast("New report waiting in the staff panel"); break;
    }
  }
  var lazyT = 0;
  function lazy() { clearTimeout(lazyT); lazyT = setTimeout(function () { renderRail(); renderSide(); renderMembers(); if (cur.view === "home" && !cur.chan) renderFriends(); renderHead(); badges(); }, 60); }

  function onMsg(m) {
    var msg = m.msg; S.users[m.user.id] = m.user;
    if (S.blocked.indexOf(msg.author) >= 0) return;
    if (msgs[msg.chan]) msgs[msg.chan].push(msg);
    if (msg.chan[0] === "d") { var d = S.dms.filter(function (x) { return x.chan === msg.chan; })[0]; if (d) { d.last = msg.ts; S.dms.sort(function (a, b) { return b.last - a.last; }); } }
    var mine = msg.author === S.me.id;
    var viewing = msg.chan === cur.chan && pageActive() && !document.hidden;
    var mention = !mine && new RegExp("@" + S.me.name.replace(/\./g, "\\.") + "\\b", "i").test(msg.text);
    if (msg.chan === cur.chan) { renderMsgs(true); if (typing[msg.chan]) { delete typing[msg.chan][msg.author]; renderTyping(); } }
    if (viewing) fire({ op: "read", chan: msg.chan, id: msg.id });
    else if (!mine) {
      S.unread[msg.chan] = (S.unread[msg.chan] || 0) + 1;
      if (mention || msg.chan[0] === "d") { S.mentions[msg.chan] = (S.mentions[msg.chan] || 0) + 1; beep(); }
    }
    lazy();
  }
  function patchMsg(chan, id, f) {
    var list = msgs[chan]; if (!list) return;
    list.forEach(function (x) { if (x.id === id) f(x); });
    if (chan === cur.chan) renderMsgs();
  }
  function pageActive() { var p = $("#page-chat"); return p && p.classList.contains("active"); }
  function badges() {
    if (!S) { I.tabBadge("chat", 0); return; }
    var n = 0; for (var k in S.mentions) n += S.mentions[k];
    n += S.friends.filter(function (f) { return f.incoming; }).length;
    I.tabBadge("chat", n);
  }

  // ---------- layout ----------
  function build() {
    var pg = $("#page-chat");
    pg.innerHTML = '<div class="dc nav-open"><div class="dc-status"></div><nav class="dc-rail"></nav><aside class="dc-side"><div class="dc-sh"></div><div class="dc-list"></div><div class="dc-me"></div></aside>' +
      '<section class="dc-main"><header class="dc-head"></header><div class="dc-body"><div class="dc-col"></div><aside class="dc-mem"></aside></div></section></div>';
    root = $(".dc", pg);
  }
  function render() {
    if (!root) return;
    if (!S) {
      root.innerHTML = '<div class="dc-status"></div><div class="dc-gate"><div><div style="font-size:56px">💬</div><h3>Chat with everyone on the site</h3>' +
        '<p>Join servers, make your own, add friends and send DMs. You need a free account so people know who they are talking to.</p>' +
        (I.token() ? '<p class="muted">Connecting…</p>' : '<button class="btn pri" id="dc-in" style="padding:10px 24px">Sign in or create an account</button>') +
        '<p class="small muted" style="margin-top:18px">Be kind. No spam, no bullying, no sharing personal info. Links are limited to safe sites. Breaking the rules gets accounts banned.</p></div></div>';
      var b = $("#dc-in", root); if (b) b.onclick = function () { I.showAuth("Sign in to use chat."); };
      if (I.token()) setBar("Connecting to chat…");
      return;
    }
    if (!$(".dc-rail", root)) { var pg = $("#page-chat"); build(); }
    root.classList.toggle("mem-open", showMembers);
    renderRail(); renderSide(); renderMe(); renderHead(); renderCol(); renderMembers();
  }

  function renderRail() {
    var r = $(".dc-rail", root); if (!r || !S) return;
    r.innerHTML = "";
    var dmUnread = 0; S.dms.forEach(function (d) { dmUnread += S.mentions[d.chan] || 0; });
    dmUnread += S.friends.filter(function (f) { return f.incoming; }).length;
    var home = el('<button class="dc-ic home" title="Direct messages"><span class="pip" style="display:none"></span>💬</button>');
    if (cur.view === "home") { home.classList.add("on"); $(".pip", home).style.display = ""; }
    if (dmUnread) home.appendChild(el('<span class="bdg">' + dmUnread + "</span>"));
    home.onclick = function () { cur.view = "home"; cur.chan = ""; root.classList.add("nav-open"); render(); };
    r.appendChild(home); r.appendChild(el('<div class="dc-sep"></div>'));
    S.servers.forEach(function (s) {
      var b = el('<button class="dc-ic"><span class="pip" style="display:none"></span></button>');
      b.title = s.name; b.appendChild(document.createTextNode(s.icon || s.name[0]));
      b.style.background = s.color || ""; if (/^[A-Za-z0-9]{1,2}$/.test(s.icon || "")) b.style.fontSize = "17px";
      var unread = false, ment = 0;
      s.channels.forEach(function (c) { if (S.unread["c" + c.id]) unread = true; ment += S.mentions["c" + c.id] || 0; });
      if (cur.view === "server" && cur.sid === s.id) { b.classList.add("on"); $(".pip", b).style.display = ""; }
      else if (unread) $(".pip", b).style.display = "";
      if (ment) b.appendChild(el('<span class="bdg">' + ment + "</span>"));
      b.onclick = function () { selectServer(s.id); };
      r.appendChild(b);
    });
    var add = el('<button class="dc-ic add" title="Add a server">+</button>'); add.onclick = addServer; r.appendChild(add);
    var ex = el('<button class="dc-ic add" title="Explore public servers" style="font-size:20px">🧭</button>'); ex.onclick = explore; r.appendChild(ex);
    if (staff()) { var st = el('<button class="dc-ic add" title="Staff tools" style="font-size:20px">🛡️</button>'); st.onclick = staffPanel; r.appendChild(st); }
  }
  function selectServer(id) {
    var s = server(id); if (!s) return;
    cur.view = "server"; cur.sid = id;
    var last = I.ls("dcLast" + id);
    var ch = s.channels.filter(function (c) { return "c" + c.id === last; })[0] || s.channels.filter(function (c) { return c.name === "general"; })[0] || s.channels.filter(function (c) { return c.kind !== "announce"; })[0] || s.channels[0];
    cur.chan = ch ? "c" + ch.id : "";
    render();
    if (cur.chan) openChan(cur.chan);
    if (!members[id]) loadMembers(id);
  }

  function renderSide() {
    var head = $(".dc-sh", root), list = $(".dc-list", root); if (!head || !S) return;
    list.innerHTML = "";
    if (cur.view === "home") {
      head.innerHTML = '<input class="i3-in" placeholder="Find a friend or chat" style="padding:5px 8px;font-size:13px">';
      head.style.cursor = "default"; head.onclick = null;
      var q = $("input", head); q.oninput = function () { filterDMs(q.value); };
      var fr = el('<div class="dc-ch' + (!cur.chan ? " on" : "") + '"><span class="h">👋</span><span class="nm">Friends</span></div>');
      var pend = S.friends.filter(function (f) { return f.incoming; }).length;
      if (pend) fr.appendChild(el('<span class="mb">' + pend + "</span>"));
      fr.onclick = function () { cur.chan = ""; root.classList.remove("nav-open"); render(); };
      list.appendChild(fr);
      list.appendChild(el('<div class="dc-cat"><span class="grow">Direct messages</span><button title="New message">+</button></div>'));
      $(".dc-cat button", list).onclick = newDM;
      if (!S.dms.length) list.appendChild(el('<div class="small muted" style="padding:6px 8px">Add a friend, then send them a message.</div>'));
      S.dms.forEach(function (d) {
        var u = U(d.uid);
        var c = el('<div class="dc-ch" data-n=""><span>' + I.avatar(u, "", statusOf(d.uid)) + '</span><div style="min-width:0;flex:1"><div class="nm"></div><div class="sub"></div></div></div>');
        c.dataset.n = u.name.toLowerCase();
        $(".nm", c).textContent = u.name; $(".sub", c).textContent = S.playing[d.uid] ? "Playing " + S.playing[d.uid] : u.custom || "";
        if (cur.chan === d.chan) c.classList.add("on");
        if (S.unread[d.chan]) { c.classList.add("unread"); c.appendChild(el('<span class="mb">' + S.unread[d.chan] + "</span>")); }
        c.onclick = function () { openChan(d.chan); };
        list.appendChild(c);
      });
      return;
    }
    var s = server(cur.sid); if (!s) return;
    head.innerHTML = '<span class="nm"></span><span>⌄</span>'; $(".nm", head).textContent = s.name;
    head.style.cursor = "pointer"; head.onclick = function (e) { serverMenu(s, e); };
    var cats = {}, order = [];
    s.channels.forEach(function (c) { var k = c.category || "Text channels"; if (!cats[k]) { cats[k] = []; order.push(k); } cats[k].push(c); });
    order.forEach(function (k) {
      var ct = el('<div class="dc-cat"><span class="grow"></span></div>'); $("span", ct).textContent = k;
      if (rankIn(s) >= 2) { var p = el('<button title="Add channel">+</button>'); p.onclick = function () { createChannel(s, k); }; ct.appendChild(p); }
      list.appendChild(ct);
      cats[k].forEach(function (c) {
        var key = "c" + c.id;
        var d = el('<div class="dc-ch"><span class="h">' + (c.kind === "announce" ? "📢" : "#") + '</span><span class="nm"></span></div>');
        $(".nm", d).textContent = c.name;
        if (cur.chan === key) d.classList.add("on");
        if (S.unread[key] && cur.chan !== key) d.classList.add("unread");
        if (S.mentions[key] && cur.chan !== key) d.appendChild(el('<span class="mb">' + S.mentions[key] + "</span>"));
        if (rankIn(s) >= 2) { var g = el('<button class="gear" title="Edit channel">⚙️</button>'); g.onclick = function (e) { e.stopPropagation(); editChannel(s, c); }; d.appendChild(g); }
        d.onclick = function () { openChan(key); };
        list.appendChild(d);
      });
    });
  }
  function filterDMs(q) { q = q.toLowerCase(); $(".dc-list", root).querySelectorAll(".dc-ch[data-n]").forEach(function (c) { c.style.display = !q || c.dataset.n.indexOf(q) >= 0 ? "" : "none"; }); }

  function renderMe() {
    var b = $(".dc-me", root); if (!b || !S) return;
    var u = S.me;
    b.innerHTML = '<div class="who">' + I.avatar(u, "", connected ? (u.statusPref === "invisible" ? "offline" : u.statusPref || "online") : "offline") + '<div style="min-width:0"><div class="n1"></div><div class="n2"></div></div></div>' +
      '<button class="dc-ib" title="Sound">' + (I.ls("dcSound") === "0" ? "🔕" : "🔔") + '</button><button class="dc-ib" title="Settings">⚙️</button>';
    $(".n1", b).textContent = u.name;
    $(".n2", b).textContent = lastPlaying ? "Playing " + lastPlaying : u.custom || ({ online: "Online", idle: "Idle", dnd: "Do not disturb", invisible: "Invisible" }[u.statusPref] || "Online");
    $(".who", b).onclick = function (e) { statusMenu(e); };
    var bs = b.querySelectorAll(".dc-ib");
    bs[0].onclick = function () { I.ls("dcSound", I.ls("dcSound") === "0" ? "1" : "0"); renderMe(); };
    bs[1].onclick = function () { I.editProfile(); };
  }
  function statusMenu(e) {
    menu(e, [["🟢 Online", function () { setStatus("online"); }], ["🌙 Idle", function () { setStatus("idle"); }], ["⛔ Do not disturb", function () { setStatus("dnd"); }],
      ["⚫ Invisible", function () { setStatus("invisible"); }], null, ["✏️ Edit profile", I.editProfile], ["📋 Copy my username", function () { copy(S.me.name); }], null, ["Sign out", I.logout, "red"]]);
  }
  function setStatus(st) { send({ op: "profile", status: st }).then(function () { S.me.statusPref = st; renderMe(); }); }

  function renderHead() {
    var h = $(".dc-head", root); if (!h || !S) return;
    var back = '<button class="dc-ib back" title="Back">☰</button>';
    if (cur.view === "home" && !cur.chan) {
      h.innerHTML = back + '<span class="t">👋 Friends</span><div class="dc-ftabs" style="margin-left:12px"></div>';
      var t = $(".dc-ftabs", h);
      [["online", "Online"], ["all", "All"], ["pending", "Pending"], ["blocked", "Blocked"], ["add", "Add friend"]].forEach(function (x) {
        var b = el("<button></button>"); b.textContent = x[1]; if (x[0] === "add") b.className = "addf"; if (cur.ftab === x[0]) b.classList.add("on");
        if (x[0] === "pending") { var n = S.friends.filter(function (f) { return f.incoming; }).length; if (n) b.textContent += " (" + n + ")"; }
        b.onclick = function () { cur.ftab = x[0]; renderHead(); renderFriends(); };
        t.appendChild(b);
      });
    } else {
      var c = chanObj(cur.chan);
      if (!c) { h.innerHTML = back; }
      else if (c.dm) {
        var u = U(c.uid);
        h.innerHTML = back + I.avatar(u, "sm", statusOf(c.uid)) + '<span class="t" style="cursor:pointer"></span><span class="tp"></span>';
        $(".t", h).textContent = u.name; $(".t", h).onclick = function (e) { userPop(c.uid, e); };
        $(".tp", h).textContent = S.playing[c.uid] ? "🎮 Playing " + S.playing[c.uid] : u.custom || "";
      } else {
        h.innerHTML = back + '<span style="font-size:22px;color:var(--dm)">' + (c.kind === "announce" ? "📢" : "#") + '</span><span class="t"></span><span class="tp"></span>';
        $(".t", h).textContent = c.name; $(".tp", h).textContent = c.topic || (c.slowmode ? "Slowmode " + c.slowmode + "s" : "");
      }
      if (c) {
        h.appendChild(el('<button class="dc-ib" title="Pinned messages">📌</button>')).onclick = function (e) { pins(e); };
        h.appendChild(el('<button class="dc-ib" title="Download the messages loaded in this chat as a text file">⬇</button>')).onclick = function () {
          var list = msgs[cur.chan] || [], nm = c.dm ? U(c.uid).name : "#" + c.name;
          if (!list.length) { I.toast("No messages to save yet."); return; }
          var lines = list.map(function (x) { return "[" + new Date(x.ts).toLocaleString() + "] " + U(x.author).name + ": " + (x.text || (x.deleted ? "(deleted)" : "")); });
          I.saveFile(("chat_" + nm).replace(/[^\w\- #]+/g, "").replace(/[\s#]+/g, "_") + ".txt", "Chat log: " + nm + "\nSaved " + new Date().toLocaleString() + "\n\n" + lines.join("\n"), "text/plain");
        };
        if (!c.dm) { var mb = el('<button class="dc-ib' + (showMembers ? " on" : "") + '" title="Member list">👥</button>'); mb.onclick = function () { showMembers = !showMembers; I.ls("dcMembers", showMembers ? "1" : "0"); root.classList.toggle("mem-open", showMembers); renderHead(); renderMembers(); }; h.appendChild(mb); }
        var si = el('<input placeholder="Search">'); si.onkeydown = function (e) { if (e.key === "Enter" && si.value.trim()) search(si.value.trim(), e); }; h.appendChild(si);
      }
    }
    var bk = $(".back", h); if (bk) bk.onclick = function () { root.classList.add("nav-open"); };
  }

  function renderCol() {
    var col = $(".dc-col", root); if (!col) return;
    if (cur.view === "home" && !cur.chan) { col.innerHTML = '<div class="dc-friends"></div>'; renderFriends(); return; }
    col.innerHTML = '<div class="dc-msgs"></div><div class="dc-comp"></div>';
    renderComposer();
    var box = $(".dc-msgs", col);
    box.onscroll = function () { if (box.scrollTop < 40 && more[cur.chan] && !box.dataset.loading) loadOlder(); };
  }

  // ---------- friends ----------
  function renderFriends() {
    var box = root && $(".dc-friends", root); if (!box || !S) return;
    box.innerHTML = "";
    if (cur.ftab === "add") {
      box.innerHTML = '<h3 style="margin:0 0 6px;color:var(--dh)">Add friend</h3><p class="muted" style="margin:0 0 12px">Type their exact username.</p>' +
        '<div class="row"><input class="i3-in" id="af" maxlength="20" placeholder="Username" style="flex:1;max-width:420px"><button class="btn pri" id="afb">Send friend request</button></div>' +
        '<h3 style="margin:28px 0 8px;color:var(--dh)">Find people in servers</h3><p class="muted">Click anyone in a server member list or in chat to see their profile and add them.</p>';
      var go = function () { var n = $("#af", box).value.trim(); if (!n) return; send({ op: "friend_request", name: n }).then(function () { $("#af", box).value = ""; }); };
      $("#afb", box).onclick = go; $("#af", box).onkeydown = function (e) { if (e.key === "Enter") go(); };
      return;
    }
    var list;
    if (cur.ftab === "blocked") list = S.blocked.map(function (id) { return { uid: id, status: "blocked" }; });
    else if (cur.ftab === "pending") list = S.friends.filter(function (f) { return f.status === "pending"; });
    else list = S.friends.filter(function (f) { return f.status === "accepted" && (cur.ftab === "all" || statusOf(f.uid) !== "offline"); });
    list.sort(function (a, b) { return U(a.uid).name.localeCompare(U(b.uid).name); });
    box.appendChild(el('<div class="dc-cat" style="padding-left:0">' + esc({ online: "Online", all: "All friends", pending: "Pending", blocked: "Blocked" }[cur.ftab]) + " — " + list.length + "</div>"));
    if (!list.length) box.appendChild(el('<div class="empty">' + ({ online: "No friends online right now.", all: "No friends yet. Use Add friend to send a request.", pending: "No pending requests.", blocked: "You haven't blocked anyone." }[cur.ftab]) + "</div>"));
    list.forEach(function (f) {
      var u = U(f.uid);
      var r = el('<div class="dc-fr">' + I.avatar(u, "mid", statusOf(f.uid)) + '<div class="grow"><div class="n1"></div><div class="n2"></div></div></div>');
      $(".n1", r).textContent = u.name;
      $(".n2", r).textContent = f.status === "pending" ? (f.incoming ? "Incoming friend request" : "Outgoing friend request") : f.status === "blocked" ? "Blocked" : S.playing[f.uid] ? "Playing " + S.playing[f.uid] : u.custom || { online: "Online", idle: "Idle", dnd: "Do not disturb", offline: "Offline" }[statusOf(f.uid)];
      function b(label, fn, cls) { var x = el('<button class="btn sm ' + (cls || "") + '"></button>'); x.textContent = label; x.onclick = function (e) { e.stopPropagation(); fn(); }; r.appendChild(x); }
      if (f.status === "accepted") { b("💬 Message", function () { send({ op: "dm_open", uid: f.uid }); }); b("Remove", function () { I.confirm("Remove " + u.name + " as a friend?", "Remove", true).then(function (ok) { if (ok) fire({ op: "friend_remove", uid: f.uid }); }); }); }
      else if (f.status === "pending" && f.incoming) { b("Accept", function () { fire({ op: "friend_accept", uid: f.uid }); }, "pri"); b("Ignore", function () { fire({ op: "friend_remove", uid: f.uid }); }); }
      else if (f.status === "pending") b("Cancel", function () { fire({ op: "friend_remove", uid: f.uid }); });
      else if (f.status === "blocked") b("Unblock", function () { send({ op: "block", uid: f.uid, unblock: true }); });
      r.onclick = function (e) { userPop(f.uid, e); };
      box.appendChild(r);
    });
  }
  function newDM() {
    var fr = S.friends.filter(function (f) { return f.status === "accepted"; });
    if (!fr.length) { cur.chan = ""; cur.ftab = "add"; render(); I.toast("Add a friend first, then you can message them."); return; }
    var m = I.modal({ title: "Message a friend", body: '<div id="nd"></div>' });
    fr.forEach(function (f) {
      var u = U(f.uid), r = el('<div class="dc-fr" style="cursor:pointer">' + I.avatar(u, "mid", statusOf(f.uid)) + '<div class="grow n1"></div></div>');
      $(".n1", r).textContent = u.name; r.onclick = function () { m.close(); send({ op: "dm_open", uid: f.uid }); };
      $("#nd", m.body).appendChild(r);
    });
  }

  // ---------- channels & messages ----------
  function openChan(key, force) {
    var c = chanObj(key); if (!c) return;
    if (!c.dm) { cur.view = "server"; cur.sid = c.server.id; I.ls("dcLast" + c.server.id, key); } else cur.view = "home";
    var changed = cur.chan !== key;
    cur.chan = key; replyTo = null;
    root.classList.remove("nav-open");
    if (window.innerWidth <= 1000 && showMembers) { showMembers = false; root.classList.remove("mem-open"); }
    delete S.unread[key]; delete S.mentions[key];
    renderRail(); renderSide(); renderHead(); renderCol(); renderMembers(); badges();
    if (!msgs[key] || force) {
      $(".dc-msgs", root).innerHTML = '<div class="dc-sys">Loading messages…</div>';
      send({ op: "history", chan: key }).then(function (r) {
        if (!r) return;
        Object.assign(S.users, r.users || {});
        msgs[key] = r.msgs; more[key] = r.more;
        if (cur.chan === key) { renderMsgs(true); markRead(); }
      }).catch(function () {});
    } else { renderMsgs(true); markRead(); }
    if (changed) { var ta = $(".dc-box textarea", root); if (ta && window.innerWidth > 760) ta.focus(); }
  }
  function markRead() { var l = msgs[cur.chan]; if (l && l.length) fire({ op: "read", chan: cur.chan, id: l[l.length - 1].id }); }
  function loadOlder() {
    var box = $(".dc-msgs", root), list = msgs[cur.chan]; if (!list || !list.length) return;
    box.dataset.loading = "1";
    var key = cur.chan, h0 = box.scrollHeight;
    send({ op: "history", chan: key, before: list[0].id }).then(function (r) {
      delete box.dataset.loading;
      if (!r || cur.chan !== key) return;
      Object.assign(S.users, r.users || {});
      msgs[key] = r.msgs.concat(msgs[key]); more[key] = r.more;
      renderMsgs(); box.scrollTop = box.scrollHeight - h0;
    }).catch(function () { delete box.dataset.loading; });
  }

  var LINK = /https?:\/\/[^\s<]+[^\s<.,:;"')\]!?]/g;
  var ALLOWED = ["youtube.com", "youtu.be", "uiygdfbbbbdbbd.github.io", "github.com", "archive.org", "scratch.mit.edu", "wikipedia.org"];
  function okHost(u) { var h = u.replace(/^https?:\/\//i, "").split(/[\/?#]/)[0].toLowerCase(); return ALLOWED.some(function (a) { return h === a || h.slice(-a.length - 1) === "." + a; }); }
  function fmt(text) {
    var s = esc(text), blocks = [];
    s = s.replace(/```(?:\w+\n)?([\s\S]*?)```/g, function (_, c) { blocks.push("<pre>" + c.replace(/^\n/, "") + "</pre>"); return "\u0000" + (blocks.length - 1) + "\u0000"; });
    s = s.replace(/`([^`\n]+)`/g, function (_, c) { blocks.push("<code>" + c + "</code>"); return "\u0000" + (blocks.length - 1) + "\u0000"; });
    s = s.replace(LINK, function (u) { var raw = u.replace(/&amp;/g, "&"); if (!okHost(raw)) return u; blocks.push('<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + "</a>"); return "\u0000" + (blocks.length - 1) + "\u0000"; });
    s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/__(.+?)__/g, "<u>$1</u>").replace(/(^|[^\w*])\*([^*\n]+)\*(?!\w)/g, "$1<i>$2</i>")
      .replace(/~~(.+?)~~/g, "<s>$1</s>").replace(/\|\|(.+?)\|\|/g, '<span class="sp">$1</span>')
      .replace(/^&gt; (.*)$/gm, "<blockquote>$1</blockquote>")
      .replace(/(^|\s)@([A-Za-z0-9_.]{3,20})/g, function (_, a, n) { return a + '<span class="mn" data-n="' + n + '">@' + n + "</span>"; });
    s = s.replace(/\u0000(\d+)\u0000/g, function (_, i) { return blocks[i]; });
    return s;
  }
  function onlyEmoji(t) { return t.length <= 12 && /^(\p{Extended_Pictographic}|\uFE0F|\u200D|\s)+$/u.test(t); }

  function renderMsgs(stick) {
    var box = root && $(".dc-msgs", root); if (!box) return;
    var list = msgs[cur.chan]; if (!list) return;
    var atBottom = stick || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    var c = chanObj(cur.chan); if (!c) return;
    box.innerHTML = "";
    if (!more[cur.chan]) {
      var w;
      if (c.dm) { var u = U(c.uid); w = el('<div class="dc-welcome">' + I.avatar(u, "big") + '<h3></h3><p></p></div>'); $("h3", w).textContent = u.name; $("p", w).textContent = "This is the start of your messages with " + u.name + "."; }
      else { w = el('<div class="dc-welcome"><div class="big">#</div><h3></h3><p></p></div>'); $("h3", w).textContent = "Welcome to #" + c.name + "!"; $("p", w).textContent = "This is the start of the #" + c.name + " channel." + (c.topic ? " " + c.topic : ""); }
      box.appendChild(w);
    } else box.appendChild(el('<div class="dc-more muted small">Scroll up for older messages</div>'));
    var prev = null, frag = document.createDocumentFragment(), meRe = new RegExp("@" + S.me.name.replace(/\./g, "\\.") + "\\b", "i");
    list.forEach(function (m) {
      if (S.blocked.indexOf(m.author) >= 0) { prev = null; return; }
      if (!prev || new Date(prev.ts).toDateString() !== new Date(m.ts).toDateString()) { frag.appendChild(el('<div class="dc-day"><span>' + esc(dayStr(m.ts)) + "</span></div>")); prev = null; }
      var first = !prev || prev.author !== m.author || m.ts - prev.ts > 7 * 60000 || m.reply;
      frag.appendChild(msgEl(m, first, meRe));
      prev = m;
    });
    box.appendChild(frag);
    if (atBottom) box.scrollTop = box.scrollHeight;
  }
  function msgEl(m, first, meRe) {
    var u = U(m.author);
    var d = el('<div class="dc-m' + (first ? " first" : "") + '"></div>');
    d.dataset.id = m.id;
    if (meRe.test(m.text) && m.author !== S.me.id) d.classList.add("ment");
    var h = "";
    if (m.reply) h += '<div class="rp">' + I.avatar(U(m.reply.author), "sm") + "<b></b><span></span></div>";
    if (first) {
      h += I.avatar(u, "") + '<div class="hd"><span class="au"></span>' + (u.role === "owner" ? '<span class="tag" style="background:#f23f43">Owner</span>' : u.role === "admin" ? '<span class="tag">Admin</span>' : "") +
        '<span class="tm"></span></div>';
    } else h += '<span class="st"></span>';
    h += '<div class="tx"></div><div class="rx"></div><div class="tools"></div>';
    d.innerHTML = h;
    if (m.reply) {
      $(".rp b", d).textContent = U(m.reply.author).name; $(".rp span", d).textContent = m.reply.text;
      $(".rp", d).onclick = function () { jump(m.reply.id); };
    }
    if (first) {
      $(".au", d).textContent = u.name; $(".au", d).style.color = u.color || "";
      $(".tm", d).textContent = fullTime(m.ts); $(".tm", d).title = new Date(m.ts).toLocaleString();
      $(".au", d).onclick = function (e) { userPop(m.author, e); };
      $(".av", d).onclick = function (e) { userPop(m.author, e); };
    } else { $(".st", d).textContent = timeStr(m.ts); }
    var tx = $(".tx", d);
    tx.innerHTML = fmt(m.text) + (m.edited ? '<span class="ed" title="' + esc(new Date(m.edited).toLocaleString()) + '">(edited)</span>' : "") + (m.pinned ? '<span class="pin">📌</span>' : "");
    if (onlyEmoji(m.text)) tx.classList.add("big");
    tx.querySelectorAll(".sp").forEach(function (s) { s.onclick = function () { s.classList.add("open"); }; });
    tx.querySelectorAll(".mn").forEach(function (s) { s.style.cursor = "pointer"; s.onclick = function (e) { var x = findUser(s.dataset.n); if (x) userPop(x.id, e); }; });
    embeds(m.text, d);
    var rx = $(".rx", d);
    Object.keys(m.reacts || {}).forEach(function (e) {
      var us = m.reacts[e]; if (!us.length) return;
      var b = el("<button><span></span></button>"); b.insertBefore(document.createTextNode(e), b.firstChild);
      $("span", b).textContent = us.length; if (us.indexOf(S.me.id) >= 0) b.classList.add("me");
      b.title = us.slice(0, 10).map(function (id) { return U(id).name; }).join(", ");
      b.onclick = function () { fire({ op: "react", id: m.id, emoji: e }); };
      rx.appendChild(b);
    });
    var tools = $(".tools", d), c = chanObj(cur.chan), mod = c && (c.dm || rankIn(c.server) >= 1), mine = m.author === S.me.id;
    function tb(icon, title, fn) { var b = el("<button></button>"); b.textContent = icon; b.title = title; b.onclick = function (e) { e.stopPropagation(); fn(e); }; tools.appendChild(b); }
    tb("👍", "React 👍", function () { fire({ op: "react", id: m.id, emoji: "👍" }); });
    tb("😂", "React 😂", function () { fire({ op: "react", id: m.id, emoji: "😂" }); });
    tb("🙂", "Add reaction", function (e) { picker(e, function (em) { fire({ op: "react", id: m.id, emoji: em }); }); });
    tb("↩️", "Reply", function () { replyTo = m; renderComposer(); $(".dc-box textarea", root).focus(); });
    if (mine) tb("✏️", "Edit", function () { editMsg(m); });
    tb("⋯", "More", function (e) {
      var items = [["📋 Copy text", function () { copy(m.text); }], ["↩️ Reply", function () { replyTo = m; renderComposer(); }]];
      if (mod || (c && c.dm)) items.push([m.pinned ? "📌 Unpin" : "📌 Pin message", function () { fire({ op: "pin", id: m.id }); }]);
      if (mine) items.push(["✏️ Edit", function () { editMsg(m); }]);
      if (!mine) items.push(["🚩 Report message", function () { report(m); }]);
      if (mine || mod) items.push(null, ["🗑️ Delete message", function () { delMsg(m); }, "red"]);
      menu(e, items);
    });
    return d;
  }
  function findUser(name) { name = String(name).toLowerCase(); for (var k in S.users) if (S.users[k].name.toLowerCase() === name) return S.users[k]; return null; }
  function embeds(text, d) {
    var yt = text.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:\S*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/);
    if (yt) {
      var e = el('<div class="dc-yt"><div class="small muted">YouTube</div><div class="th">▶</div></div>');
      $(".th", e).style.backgroundImage = "url('https://i.ytimg.com/vi/" + yt[1] + "/hqdefault.jpg')";
      $(".th", e).onclick = function () { var f = el('<iframe allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>'); f.src = "https://www.youtube-nocookie.com/embed/" + yt[1] + "?autoplay=1"; $(".th", e).replaceWith(f); };
      d.insertBefore(e, $(".rx", d));
    }
    var gi = text.match(/uiygdfbbbbdbbd\.github\.io\/i372847\/(?:([\w.\-\/]+?)\.html)?#(?:room=([A-Za-z0-9]{3,10})|game=([\w.\-]+))/);
    if (gi) {
      I.loadGames().then(function (all) {
        var id = gi[3] || I.gameId((gi[1] || "") + ".html"), g = all.filter(function (x) { return x.id === id; })[0]; if (!g) return;
        var e = el('<div class="dc-inv"><div class="gthumb" style="' + I.thumbStyle(g) + '"></div><div class="grow"><div class="small muted"></div><b></b></div><button class="btn pri sm"></button></div>');
        $(".muted", e).textContent = gi[2] ? "Game invite · room " + gi[2] : "Game"; $("b", e).textContent = g.name;
        $("button", e).textContent = gi[2] ? "Join" : "Play";
        $("button", e).onclick = function () { I.play(g, gi[2] ? "room=" + gi[2] : ""); };
        d.insertBefore(e, $(".rx", d));
      });
    }
  }
  function jump(id) {
    var n = root.querySelector('.dc-m[data-id="' + id + '"]');
    if (!n) { I.toast("That message is further up. Scroll up to load it."); return; }
    n.scrollIntoView({ block: "center", behavior: "smooth" }); n.classList.add("hl"); setTimeout(function () { n.classList.remove("hl"); }, 1600);
  }
  function editMsg(m) {
    var d = root.querySelector('.dc-m[data-id="' + m.id + '"] .tx'); if (!d) return;
    d.innerHTML = '<div class="dc-box" style="margin:4px 0"><textarea rows="1"></textarea></div><div class="small muted">Enter to save · Esc to cancel</div>';
    var ta = $("textarea", d); ta.value = m.text; ta.focus(); autosize(ta);
    ta.onkeydown = function (e) {
      if (e.key === "Escape") renderMsgs();
      else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); var v = ta.value.trim(); if (!v) return delMsg(m); if (v !== m.text) fire({ op: "edit", id: m.id, text: v }); renderMsgs(); }
    };
    ta.oninput = function () { autosize(ta); };
  }
  function delMsg(m) { I.confirm("Delete this message?", "Delete", true).then(function (ok) { if (ok) fire({ op: "delete", id: m.id }); }); }
  function report(m) {
    I.prompt("Report message", "What is wrong with it? The site staff will look at it.", "", { max: 200, ok: "Report", placeholder: "Spam, bullying, rude…" })
      .then(function (r) { if (r !== null) send({ op: "report", id: m.id, reason: r }); });
  }
  function copy(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { I.toast("Copied"); }, function () { I.prompt("Copy", "", t); }); }

  // ---------- composer ----------
  function autosize(ta) { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, window.innerHeight * 0.4) + "px"; }
  var typingSent = 0;
  function renderComposer() {
    var comp = root && $(".dc-comp", root); if (!comp) return;
    var c = chanObj(cur.chan); if (!c) { comp.innerHTML = ""; return; }
    var keep = $("textarea", comp) ? $("textarea", comp).value : I.ls("dcDraft" + cur.chan) || "";
    var locked = "", s = c.server;
    if (!c.dm && c.kind === "announce" && rankIn(s) < 1) locked = "Only mods can post in this channel.";
    if (!c.dm && s.mutedUntil > Date.now() && !staff()) locked = "You are timed out here until " + new Date(s.mutedUntil).toLocaleString() + ".";
    if (c.dm && !isFriend(c.uid)) locked = "You can only message friends.";
    comp.innerHTML = (replyTo ? '<div class="dc-replybar">Replying to <b></b><span class="grow"></span><button class="dc-ib" title="Cancel reply">✕</button></div>' : "") +
      '<div class="dc-box"><button class="dc-ib" title="Emoji" style="font-size:20px">😀</button><textarea rows="1" maxlength="1500"></textarea><button class="dc-ib" title="Invite to a game" style="font-size:18px">🎮</button><button class="dc-ib" title="Send" style="font-size:18px">➤</button></div><div class="dc-typing"></div><span class="dc-cc"></span>';
    var ta = $("textarea", comp), btns = comp.querySelectorAll(".dc-box .dc-ib");
    if (replyTo) { $(".dc-replybar b", comp).textContent = U(replyTo.author).name; $(".dc-replybar button", comp).onclick = function () { replyTo = null; renderComposer(); }; }
    ta.placeholder = locked || (c.dm ? "Message @" + U(c.uid).name : "Message #" + c.name);
    ta.disabled = !!locked; ta.value = locked ? "" : keep; autosize(ta);
    btns[0].onclick = function (e) { picker(e, function (em) { insert(ta, em); }); };
    btns[1].onclick = function (e) { gameInvite(ta, e); };
    btns[2].onclick = function () { submit(ta); };
    var cc = $(".dc-cc", comp);
    ta.oninput = function () {
      autosize(ta); I.ls("dcDraft" + cur.chan, ta.value);
      var n = ta.value.length; cc.textContent = n > 1200 ? 1500 - n : ""; cc.classList.toggle("bad", n > 1500);
      if (Date.now() - typingSent > 3000 && ta.value.trim()) { typingSent = Date.now(); fire({ op: "typing", chan: cur.chan }); }
      autocomplete(ta);
    };
    ta.onkeydown = function (e) {
      var ac = $(".dc-ac", comp);
      if (ac && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Tab" || (e.key === "Enter" && ac.querySelector(".on")))) {
        var items = [].slice.call(ac.children), i = items.findIndex(function (x) { return x.classList.contains("on"); });
        if (e.key === "ArrowDown") i = (i + 1) % items.length; else if (e.key === "ArrowUp") i = (i - 1 + items.length) % items.length; else { e.preventDefault(); items[Math.max(0, i)].click(); return; }
        e.preventDefault(); items.forEach(function (x, k) { x.classList.toggle("on", k === i); }); return;
      }
      if (e.key === "Escape") { if (ac) ac.remove(); else if (replyTo) { replyTo = null; renderComposer(); } return; }
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(ta); return; }
      if (e.key === "ArrowUp" && !ta.value) {
        var l = (msgs[cur.chan] || []).filter(function (x) { return x.author === S.me.id; }); if (l.length) { e.preventDefault(); editMsg(l[l.length - 1]); }
      }
    };
    renderTyping();
  }
  function insert(ta, t) { var a = ta.selectionStart || ta.value.length; ta.value = ta.value.slice(0, a) + t + ta.value.slice(ta.selectionEnd || a); ta.focus(); ta.selectionStart = ta.selectionEnd = a + t.length; ta.oninput(); }
  var pollN = 0;
  function submit(ta) {
    var t = ta.value.trim(); if (!t || ta.disabled) return;
    if (t === "/shrug") t = "¯\\_(ツ)_/¯"; else if (t.indexOf("/shrug ") === 0) t = t.slice(7) + " ¯\\_(ツ)_/¯";
    else if (t === "/tableflip") t = "(╯°□°)╯︵ ┻━┻"; else if (t === "/unflip") t = "┬─┬ ノ( ゜-゜ノ)";
    else if (t.indexOf("/me ") === 0) t = "*" + t.slice(4) + "*";
    else if (t.indexOf("/spoiler ") === 0) t = "||" + t.slice(9) + "||";
    else if (/^\/roll(\s+\d{1,4})?$/.test(t)) { var sd = Math.max(2, Math.min(1000, +(t.split(/\s+/)[1] || 6))); t = "🎲 rolled a " + (1 + Math.floor(Math.random() * sd)) + " (1 to " + sd + ")"; }
    else if (t === "/flip") t = "🪙 flipped a coin: " + (Math.random() < 0.5 ? "heads" : "tails");
    else if (t.indexOf("/8ball") === 0) { var A8 = ["Yes.", "No.", "Maybe.", "Ask again later.", "Definitely.", "No way.", "Signs point to yes.", "Very doubtful.", "Without a doubt.", "Don't count on it."]; t = "🎱 " + (t.slice(6).trim() ? "\"" + t.slice(6).trim() + "\" " : "") + A8[Math.floor(Math.random() * A8.length)]; }
    else if (t.indexOf("/rps ") === 0) { var pk = t.slice(5).trim().toLowerCase(), RPS = ["rock", "paper", "scissors"]; if (RPS.indexOf(pk) < 0) { I.toast("Try /rps rock, /rps paper or /rps scissors", true); return; } var bt = RPS[Math.floor(Math.random() * 3)], wn = pk === bt ? "tie!" : (RPS.indexOf(pk) - RPS.indexOf(bt) + 3) % 3 === 1 ? "I win!" : "the bot wins!"; t = "✊ rock paper scissors: I picked " + pk + ", the bot picked " + bt + ". " + wn.charAt(0).toUpperCase() + wn.slice(1); }
    else if (t.indexOf("/pick ") === 0) { var opts = t.slice(6).split(/\s*(?:,|\bor\b)\s*/i).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 20); if (opts.length < 2) { I.toast("Try /pick pizza, tacos, burgers", true); return; } t = "🤔 picking from " + opts.join(", ") + "... " + opts[Math.floor(Math.random() * opts.length)] + "!"; }
    else if (t === "/game") { var PG = ["Putt Party", "Hot Potato", "Quad Pong", "Kart Dash", "Blast Maze", "Snowball Brawl", "Hex Drop", "Gobble Hole", "Sumo Bumpers", "Paint Panic", "Reflex Rumble", "Letter Bomb", "Brain Buzz", "Keyboard Blitz", "Doodle Guess", "Neon Tanks", "Fleet Strike", "Mega Tac Toe"]; t = "🎮 Game night pick: " + PG[Math.floor(Math.random() * PG.length)] + "! Who's in?"; }
    else if (t.indexOf("/poll ") === 0) { var pq = t.slice(6), qi = pq.indexOf("?"), pqs = qi >= 0 ? pq.slice(0, qi + 1).trim() : "", po = (qi >= 0 ? pq.slice(qi + 1) : pq).split(/\s*,\s*/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 6); if (!pqs || po.length < 2) { I.toast("Try /poll Pizza or tacos? pizza, tacos", true); return; } var KC = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣"]; pollN = po.length; t = "📊 Poll: " + pqs + "\n" + po.map(function (x, k) { return KC[k] + " " + x; }).join("\n") + "\nReact with a number to vote!"; }
    else if (t === "/help") { I.toast("Commands: /roll 20, /flip, /8ball question, /rps rock, /pick a, b, c, /poll Question? a, b, /game, /shrug, /tableflip, /unflip, /me text, /spoiler text"); return; }
    if (t.length > 1500) { I.toast("Messages can be up to 1500 characters.", true); return; }
    var key = cur.chan, rep = replyTo, pn = pollN; pollN = 0;
    send({ op: "send", chan: key, text: t, reply: rep ? rep.id : 0 }).then(function (r) { if (pn && r && r.id) ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣"].slice(0, pn).forEach(function (em, k) { setTimeout(function () { fire({ op: "react", id: r.id, emoji: em }); }, 150 * k); }); }, function () { if (cur.chan === key && !ta.value) { ta.value = t; ta.oninput(); } });
    ta.value = ""; I.ls("dcDraft" + key, null); replyTo = null; typingSent = 0;
    if (rep) renderComposer(); else { autosize(ta); var ac = $(".dc-ac", root); if (ac) ac.remove(); }
  }
  function autocomplete(ta) {
    var comp = $(".dc-comp", root), old = $(".dc-ac", comp); if (old) old.remove();
    var pre = ta.value.slice(0, ta.selectionStart), m = pre.match(/(?:^|\s)@([A-Za-z0-9_.]{0,20})$/);
    if (!m) return;
    var q = m[1].toLowerCase(), pool = [];
    var c = chanObj(cur.chan);
    if (c && c.dm) pool = [c.uid, S.me.id]; else if (c && members[c.server.id]) pool = members[c.server.id].members.map(function (x) { return x.uid; });
    else for (var k in S.users) pool.push(Number(k));
    var hits = pool.map(U).filter(function (u) { return u.name.toLowerCase().indexOf(q) === 0; }).slice(0, 8);
    if (!hits.length) return;
    var box = el('<div class="dc-ac"></div>');
    hits.forEach(function (u, i) {
      var r = el("<div>" + I.avatar(u, "sm") + "<span></span></div>"); $("span", r).textContent = u.name; if (!i) r.classList.add("on");
      r.onmousedown = function (e) { e.preventDefault(); };
      r.onclick = function () { var a = ta.selectionStart; ta.value = ta.value.slice(0, a - m[1].length) + u.name + " " + ta.value.slice(a); ta.focus(); box.remove(); ta.oninput(); };
      box.appendChild(r);
    });
    comp.appendChild(box);
  }
  function renderTyping() {
    var t = root && $(".dc-typing", root); if (!t) return;
    var now = Date.now(), who = [], o = typing[cur.chan] || {};
    for (var k in o) if (now - o[k] < 6000 && Number(k) !== S.me.id) who.push(U(Number(k)).name);
    t.innerHTML = !who.length ? "" : who.length > 3 ? "Several people are typing…" : who.map(function (n) { return "<b>" + esc(n) + "</b>"; }).join(", ") + (who.length > 1 ? " are" : " is") + " typing…";
  }
  setInterval(function () { if (root && S && cur.chan) renderTyping(); }, 2000);
  function gameInvite(ta, e) {
    I.loadGames().then(function (all) {
      var mp = all.filter(function (g) { return g.multiplayer; });
      var items = mp.map(function (g) { return ["🎮 " + g.name, function () {
        var code = ""; var c = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; for (var i = 0; i < 5; i++) code += c[Math.floor(Math.random() * c.length)];
        insert(ta, "Come play " + g.name + " with me! " + I.SITE + g.file + "#room=" + code + " ");
        submit(ta);
        I.play(g, "room=" + code);
      }]; });
      menu(e, [["Invite people to a new game room:", function () {}]].concat([null]).concat(items));
    });
  }

  // ---------- members ----------
  function loadMembers(sid) {
    return send({ op: "members", id: sid }).then(function (r) {
      if (!r) return; Object.assign(S.users, r.users || {}); Object.assign(S.playing, r.playing || {});
      members[sid] = { members: r.members }; if (cur.sid === sid) renderMembers();
    }).catch(function () {});
  }
  function renderMembers() {
    var box = root && $(".dc-mem", root); if (!box || !S) return;
    var c = chanObj(cur.chan);
    if (cur.view !== "server" || !c || c.dm || !showMembers) { box.style.display = "none"; return; }
    box.style.display = "";
    var mem = members[cur.sid];
    if (!mem) { box.innerHTML = '<div class="dc-cat">Members</div><div class="small muted" style="padding:8px">Loading…</div>'; loadMembers(cur.sid); return; }
    box.innerHTML = "";
    var groups = { owner: [], admin: [], mod: [], online: [], offline: [] };
    mem.members.forEach(function (x) {
      var st = statusOf(x.uid);
      if (st === "offline") groups.offline.push(x);
      else if (x.role === "owner" || U(x.uid).role === "owner") groups.owner.push(x);
      else if (x.role === "admin") groups.admin.push(x); else if (x.role === "mod") groups.mod.push(x); else groups.online.push(x);
    });
    [["owner", "Owner"], ["admin", "Admins"], ["mod", "Mods"], ["online", "Online"], ["offline", "Offline"]].forEach(function (g) {
      var l = groups[g[0]]; if (!l.length) return;
      l.sort(function (a, b) { return U(a.uid).name.localeCompare(U(b.uid).name); });
      box.appendChild(el('<div class="dc-cat">' + g[1] + " — " + l.length + "</div>"));
      l.slice(0, 300).forEach(function (x) {
        var u = U(x.uid), st = statusOf(x.uid);
        var r = el('<div class="dc-mu' + (st === "offline" ? " off" : "") + '">' + I.avatar(u, "", st) + '<div><div class="n1"></div><div class="n2"></div></div></div>');
        $(".n1", r).textContent = u.name; $(".n1", r).style.color = x.role === "owner" ? "#f0b232" : x.role === "admin" ? "#f23f43" : x.role === "mod" ? "#3ba55d" : "";
        $(".n2", r).textContent = S.playing[x.uid] ? "Playing " + S.playing[x.uid] : u.custom || "";
        r.onclick = function (e) { userPop(x.uid, e); };
        box.appendChild(r);
      });
    });
  }

  // ---------- popouts & menus ----------
  function place(node, e) {
    document.body.appendChild(node);
    var x = e && e.clientX != null ? e.clientX : innerWidth / 2, y = e && e.clientY != null ? e.clientY : innerHeight / 3;
    var w = node.offsetWidth, h = node.offsetHeight;
    node.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + "px";
    node.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + "px";
    setTimeout(function () {
      function off(ev) { if (!node.contains(ev.target)) { node.remove(); document.removeEventListener("mousedown", off, true); document.removeEventListener("keydown", esc2, true); } }
      function esc2(ev) { if (ev.key === "Escape") { node.remove(); document.removeEventListener("mousedown", off, true); document.removeEventListener("keydown", esc2, true); } }
      document.addEventListener("mousedown", off, true); document.addEventListener("keydown", esc2, true);
    }, 0);
  }
  function menu(e, items) {
    document.querySelectorAll(".dc-menu").forEach(function (x) { x.remove(); });
    var m = el('<div class="dc-menu"></div>');
    items.forEach(function (it) {
      if (!it) { m.appendChild(el("<hr>")); return; }
      var b = el("<button></button>"); b.textContent = it[0]; if (it[2]) b.className = it[2];
      b.onclick = function () { m.remove(); it[1](); };
      m.appendChild(b);
    });
    place(m, e);
  }
  var EMO = {
    "😀": "😀😃😄😁😆😅🤣😂🙂🙃😉😊😇🥰😍🤩😘😋😛😜🤪😝🤗🤭🤫🤔🤐🤨😐😑😶😏😒🙄😬😌😔😪🤤😴😷🤒🤕🥵🥶🥴😵🤯🤠🥳😎🤓🧐😕😟🙁😮😯😲😳🥺😦😧😨😰😥😢😭😱😖😣😞😓😩😫🥱😤😡😠🤬😈👿💀👻👽🤖💩",
    "👍": "👍👎👊✊🤛🤜👏🙌👐🤲🤝🙏✌️🤞🤟🤘👌🤏👈👉👆👇☝️✋🤚🖐️🖖👋🤙💪🦾👀🧠",
    "❤️": "❤️🧡💛💚💙💜🖤🤍🤎💔❣️💕💞💓💗💖💘💝💯💢💥💫💦💨🔥✨⭐🌟⚡🌈☀️🌙❄️",
    "🎮": "🎮🕹️👾🎲♟️🎯🏆🥇🥈🥉⚽🏀🏈⚾🎾🏐🏓🥊🛹🚀🛸✈️🚗🏎️🏁🎵🎶🎧🎤🎬📺💻📱⌨️🖱️💡🔧🔨⚔️🛡️🏹💣🧨",
    "🍕": "🍕🍔🍟🌭🥪🌮🌯🍿🍩🍪🎂🍰🧁🍫🍬🍭🍦🍉🍓🍒🍌🍎🥑🥤🧃☕🍵🧋",
    "🐱": "🐱🐶🐭🐹🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🙈🙉🙊🐔🐧🐦🦆🦅🦉🐺🐴🦄🐝🐛🦋🐌🐢🐍🦖🐙🦈🐳🐬🐟🦀"
  };
  function picker(e, cb) {
    document.querySelectorAll(".dc-picker").forEach(function (x) { x.remove(); });
    var p = el('<div class="dc-picker"><div class="cats"></div><div class="emoji-grid"></div></div>');
    var keys = Object.keys(EMO), recent = I.lsj("dcEmoRecent", []);
    function show(k) {
      var g = $(".emoji-grid", p); g.innerHTML = "";
      var list = k === "🕘" ? recent : Array.from(EMO[k].matchAll(/\p{Extended_Pictographic}(\uFE0F)?(\u200D\p{Extended_Pictographic}\uFE0F?)*/gu), function (x) { return x[0]; });
      list.forEach(function (em) { var b = el("<button></button>"); b.textContent = em; b.onclick = function () { recent = [em].concat(recent.filter(function (x) { return x !== em; })).slice(0, 24); I.ls("dcEmoRecent", JSON.stringify(recent)); p.remove(); cb(em); }; g.appendChild(b); });
      p.querySelectorAll(".cats button").forEach(function (b) { b.classList.toggle("on", b.textContent === k); });
    }
    (recent.length ? ["🕘"] : []).concat(keys).forEach(function (k) { var b = el("<button></button>"); b.textContent = k; b.onclick = function () { show(k); }; $(".cats", p).appendChild(b); });
    place(p, e); show(recent.length ? "🕘" : keys[0]);
  }
  function userPop(uid, e) {
    document.querySelectorAll(".dc-pop").forEach(function (x) { x.remove(); });
    send({ op: "user", id: uid }).then(function (r) {
      if (!r) return;
      var u = r.user; S.users[u.id] = Object.assign(S.users[u.id] || {}, u);
      var extra = (r.playing ? '<div class="small" style="margin-top:6px">🎮 Playing <b></b></div>' : "") +
        (r.mutual && r.mutual.length ? '<div class="small muted" style="margin-top:6px">' + r.mutual.length + " mutual server" + (r.mutual.length > 1 ? "s" : "") + "</div>" : "");
      var p = el('<div class="dc-pop">' + I.profileCard(Object.assign({}, u, { status: statusOf(u.id) }), extra).replace("max-width:340px", "max-width:none") + '<div class="acts"></div></div>');
      if (r.playing) $("b", $(".small", p)) && (p.querySelector(".small b").textContent = r.playing);
      var a = $(".acts", p);
      function b(label, fn, cls) { var x = el('<button class="btn sm ' + (cls || "") + '"></button>'); x.textContent = label; x.onclick = function () { p.remove(); fn(); }; a.appendChild(x); }
      if (u.id === S.me.id) b("Edit profile", I.editProfile, "pri");
      else {
        var f = r.friend;
        if (f && f.status === "accepted") b("💬 Message", function () { send({ op: "dm_open", uid: u.id }); }, "pri");
        else if (f && f.incoming) b("Accept friend request", function () { fire({ op: "friend_accept", uid: u.id }); }, "pri");
        else if (f) b("Request sent", function () {});
        else if (!r.blocked) b("➕ Add friend", function () { send({ op: "friend_request", uid: u.id }); }, "pri");
        b(r.blocked ? "Unblock" : "Block", function () {
          if (r.blocked) send({ op: "block", uid: u.id, unblock: true });
          else I.confirm("Block " + u.name + "? You won't see their messages and they can't DM you.", "Block", true).then(function (ok) { if (ok) send({ op: "block", uid: u.id }).then(function () { renderMsgs(); }); });
        });
        var c = chanObj(cur.chan);
        if (c && !c.dm && cur.view === "server" && rankIn(c.server) >= 1) b("🛡️ Mod", function () { modMenu(c.server, u, e); });
        if (staff()) b("🔨 Site ban", function () { siteBan(u); }, "red");
      }
      place(p, e);
    });
  }
  function modMenu(s, u, e) {
    var items = [["⏱️ Time out 5 minutes", function () { timeout(s, u, 5); }], ["⏱️ Time out 1 hour", function () { timeout(s, u, 60); }], ["⏱️ Time out 1 day", function () { timeout(s, u, 1440); }],
      ["✅ Remove timeout", function () { timeout(s, u, 0); }], null];
    if (rankIn(s) >= 2) items.push(["Make member", function () { fire({ op: "member_role", server: s.id, uid: u.id, role: "member" }); }], ["Make mod", function () { fire({ op: "member_role", server: s.id, uid: u.id, role: "mod" }); }]);
    if (rankIn(s) >= 3) items.push(["Make admin", function () { fire({ op: "member_role", server: s.id, uid: u.id, role: "admin" }); }]);
    items.push(null);
    if (s.id !== 1) items.push(["👢 Kick from server", function () { I.confirm("Kick " + u.name + " from " + s.name + "?", "Kick", true).then(function (ok) { if (ok) fire({ op: "member_kick", server: s.id, uid: u.id }); }); }, "red"]);
    items.push(["🔨 Ban from server", function () { I.confirm("Ban " + u.name + " from " + s.name + "?", "Ban", true).then(function (ok) { if (ok) send({ op: "member_kick", server: s.id, uid: u.id, ban: true }); }); }, "red"]);
    menu(e, items);
  }
  function timeout(s, u, mins) { send({ op: "member_timeout", server: s.id, uid: u.id, minutes: mins }); }
  function siteBan(u) {
    var m = I.modal({ title: "Ban " + u.name + " from the whole site", body: '<p class="muted">They get signed out and can\'t sign in again.</p><label><input type="checkbox" id="sb-w"> Also delete their last 500 messages</label><label><input type="checkbox" id="sb-i"> Also block their network from making accounts</label>',
      foot: [{ label: "Cancel", click: function (m) { m.close(); } }, { label: "Ban", cls: "red", click: function (m) { send({ op: "admin_ban", uid: u.id, wipe: $("#sb-w", m.body).checked, ip: $("#sb-i", m.body).checked }); m.close(); } }] });
  }

  function pins(e) {
    send({ op: "pins", chan: cur.chan }).then(function (r) {
      if (!r) return;
      var p = el('<div class="dc-pop" style="width:420px;padding:12px"><div style="font-weight:700;margin-bottom:8px">📌 Pinned messages</div><div class="pl"></div></div>');
      if (!r.msgs.length) $(".pl", p).innerHTML = '<div class="muted small">No pinned messages here yet.</div>';
      r.msgs.forEach(function (m) { $(".pl", p).appendChild(miniMsg(m, p)); });
      place(p, e);
    });
  }
  function search(q, e) {
    send({ op: "search", chan: cur.chan, q: q }).then(function (r) {
      if (!r) return; Object.assign(S.users, r.users || {});
      var p = el('<div class="dc-pop" style="width:420px;padding:12px"><div style="font-weight:700;margin-bottom:8px"></div><div class="pl"></div></div>');
      $("div", p).textContent = r.msgs.length + " result" + (r.msgs.length === 1 ? "" : "s") + " for \u201c" + q + "\u201d";
      r.msgs.forEach(function (m) { $(".pl", p).appendChild(miniMsg(m, p)); });
      place(p, e);
    });
  }
  function miniMsg(m, pop) {
    var u = U(m.author), d = el('<div class="cm2" style="margin-bottom:6px;cursor:pointer"><b></b><span class="muted"></span><div></div></div>');
    $("b", d).textContent = u.name; $(".muted", d).textContent = fullTime(m.ts); $("div", d).innerHTML = fmt(m.text);
    d.onclick = function () { pop.remove(); jump(m.id); };
    return d;
  }

  // ---------- servers ----------
  function serverMenu(s, e) {
    var r = rankIn(s), items = [["📨 Invite people", function () { invite(s); }]];
    if (r >= 2) items.push(["⚙️ Server settings", function () { serverSettings(s); }], ["➕ Create channel", function () { createChannel(s, "Text channels"); }]);
    items.push(["🔔 Mark all as read", function () { s.channels.forEach(function (c) { delete S.unread["c" + c.id]; delete S.mentions["c" + c.id]; }); render(); }]);
    if (s.id !== 1 && s.owner !== S.me.id) items.push(null, ["🚪 Leave server", function () { I.confirm("Leave " + s.name + "?", "Leave", true).then(function (ok) { if (ok) fire({ op: "server_leave", id: s.id }); }); }, "red"]);
    if (s.id !== 1 && (s.owner === S.me.id || staff())) items.push(null, ["🗑️ Delete server", function () { I.confirm("Delete " + s.name + " and all of its messages? This can't be undone.", "Delete server", true).then(function (ok) { if (ok) fire({ op: "server_delete", id: s.id }); }); }, "red"]);
    menu(e, items);
  }
  function invite(s) {
    var m = I.modal({ title: "Invite friends to " + s.name, body: '<p class="muted">Send them this invite code. They can join with the + button in chat.</p><div class="row"><input class="i3-in" readonly style="flex:1;font-family:var(--mono)"><button class="btn pri">Copy</button></div>' +
      (s.public ? '<p class="small muted">This server is public, so people can also find it in Explore.</p>' : "") });
    $("input", m.body).value = s.invite; $("button", m.body).onclick = function () { copy(s.invite); };
  }
  function addServer() {
    var m = I.modal({ title: "Add a server", body: '<div class="i3-tabs"><button class="on" data-t="new">Create my own</button><button data-t="join">Join with an invite</button></div><div id="as"></div>' });
    function tab(t) {
      m.body.querySelectorAll(".i3-tabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.t === t); });
      var box = $("#as", m.body);
      if (t === "new") {
        box.innerHTML = '<label>Server name</label><input class="i3-in" id="as-n" maxlength="40" placeholder="My cool server"><label>Icon (one emoji, optional)</label><input class="i3-in" id="as-i" maxlength="8" placeholder="🎮">' +
          '<label>Description</label><input class="i3-in" id="as-d" maxlength="200"><label style="text-transform:none;font-weight:400"><input type="checkbox" id="as-p"> List it in Explore so anyone can join</label><div class="i3-err"></div><button class="btn pri" style="width:100%;padding:10px;margin-top:8px">Create server</button>';
        $("button.pri", box).onclick = function () {
          send({ op: "server_create", name: $("#as-n", box).value, icon: $("#as-i", box).value, description: $("#as-d", box).value, public: $("#as-p", box).checked })
            .then(function (r) { if (r && r.server) { m.close(); setTimeout(function () { selectServer(r.server.id); }, 100); } }).catch(function (e) { $(".i3-err", box).textContent = e.message; });
        };
      } else {
        box.innerHTML = '<label>Invite code</label><input class="i3-in" id="as-c" maxlength="60" placeholder="abc1234"><div class="i3-err"></div><button class="btn pri" style="width:100%;padding:10px;margin-top:8px">Join server</button>' +
          '<p class="muted small" style="margin-top:12px">No invite? Try <a href="#" id="as-x">Explore public servers</a>.</p>';
        $("button.pri", box).onclick = function () { joinInvite($("#as-c", box).value, m, box); };
        $("#as-x", box).onclick = function (e) { e.preventDefault(); m.close(); explore(); };
      }
    }
    m.body.querySelectorAll(".i3-tabs button").forEach(function (b) { b.onclick = function () { tab(b.dataset.t); }; });
    tab("new");
  }
  function joinInvite(code, m, box) {
    send({ op: "server_join", invite: String(code).trim() }).then(function (r) {
      if (r && r.server) { Object.assign(S.users, r.users || {}); if (m) m.close(); setTimeout(function () { selectServer(r.server.id); }, 100); }
    }).catch(function (e) { if (box) $(".i3-err", box).textContent = e.message; });
  }
  function explore() {
    var m = I.modal({ title: "Explore public servers", cls: "wide", body: '<div class="olist" id="ex"><div class="muted">Loading…</div></div>' });
    send({ op: "explore" }).then(function (r) {
      var box = $("#ex", m.body); box.innerHTML = "";
      if (!r || !r.servers.length) { box.innerHTML = '<div class="muted">No public servers yet. Make one and tick "List it in Explore".</div>'; return; }
      r.servers.forEach(function (s) {
        var mine = !!server(s.id);
        var c = el('<div class="ocard"><div class="dc-ic" style="cursor:default"></div><div class="grow"><div class="on1"></div><div class="on2"></div><div class="small muted"></div></div><button class="btn sm pri"></button></div>');
        $(".dc-ic", c).textContent = s.icon || s.name[0]; $(".dc-ic", c).style.background = s.color;
        $(".on1", c).textContent = s.name; $(".on2", c).textContent = s.members + " member" + (s.members === 1 ? "" : "s"); $(".small", c).textContent = s.description || "";
        var b = $("button", c); b.textContent = mine ? "Open" : "Join";
        b.onclick = function () { if (mine) { m.close(); selectServer(s.id); } else send({ op: "server_join", id: s.id }).then(function (r) { if (r && r.server) { Object.assign(S.users, r.users || {}); m.close(); setTimeout(function () { selectServer(r.server.id); }, 100); } }); };
        box.appendChild(c);
      });
    });
  }
  function createChannel(s, cat) {
    var m = I.modal({ title: "Create channel", body: '<label>Channel name</label><input class="i3-in" id="cc-n" maxlength="30" placeholder="new-channel"><label>Category</label><input class="i3-in" id="cc-c" maxlength="30"><label>Topic</label><input class="i3-in" id="cc-t" maxlength="120">' +
      '<label style="text-transform:none;font-weight:400"><input type="checkbox" id="cc-a"> Announcement channel (only mods can post)</label>',
      foot: [{ label: "Cancel", click: function (m) { m.close(); } }, { label: "Create", cls: "pri", click: function (m) {
        send({ op: "channel_create", server: s.id, name: $("#cc-n", m.body).value, category: $("#cc-c", m.body).value, topic: $("#cc-t", m.body).value, kind: $("#cc-a", m.body).checked ? "announce" : "text" });
        m.close();
      } }] });
    $("#cc-c", m.body).value = cat || "Text channels";
  }
  function editChannel(s, c) {
    var m = I.modal({ title: "Edit #" + c.name, body: '<label>Name</label><input class="i3-in" id="ec-n" maxlength="30"><label>Topic</label><input class="i3-in" id="ec-t" maxlength="120">' +
      '<label>Slowmode</label><select class="i3-in" id="ec-s"><option value="0">Off</option><option value="5">5 seconds</option><option value="10">10 seconds</option><option value="30">30 seconds</option><option value="60">1 minute</option><option value="300">5 minutes</option></select>' +
      '<label>Position</label><input class="i3-in" id="ec-p" type="number"><label style="text-transform:none;font-weight:400"><input type="checkbox" id="ec-a"> Announcement channel (only mods can post)</label>',
      foot: [{ label: "Delete channel", cls: "red", click: function (m) { I.confirm("Delete #" + c.name + " and its messages?", "Delete", true).then(function (ok) { if (ok) { fire({ op: "channel_delete", id: c.id }); m.close(); } }); } },
             { label: "Save", cls: "pri", click: function (m) { send({ op: "channel_update", id: c.id, name: $("#ec-n", m.body).value, topic: $("#ec-t", m.body).value, slowmode: Number($("#ec-s", m.body).value), pos: Number($("#ec-p", m.body).value), kind: $("#ec-a", m.body).checked ? "announce" : "text" }); m.close(); } }] });
    $("#ec-n", m.body).value = c.name; $("#ec-t", m.body).value = c.topic || ""; $("#ec-s", m.body).value = String(c.slowmode || 0); $("#ec-p", m.body).value = c.pos || 0; $("#ec-a", m.body).checked = c.kind === "announce";
    if (!$("#ec-s", m.body).value) $("#ec-s", m.body).value = "0";
  }
  function serverSettings(s) {
    var m = I.modal({ title: s.name + " settings", cls: "wide", body: '<div class="i3-tabs"><button class="on" data-t="o">Overview</button><button data-t="m">Members</button></div><div id="ss"></div>' });
    function tab(t) {
      m.body.querySelectorAll(".i3-tabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.t === t); });
      var box = $("#ss", m.body);
      if (t === "o") {
        box.innerHTML = '<label>Name</label><input class="i3-in" id="ss-n" maxlength="40"><label>Icon</label><input class="i3-in" id="ss-i" maxlength="8"><label>Color</label><div class="swatches" id="ss-c"></div>' +
          '<label>Description</label><textarea class="i3-in" id="ss-d" maxlength="200"></textarea><label style="text-transform:none;font-weight:400"><input type="checkbox" id="ss-p"> Public (listed in Explore)</label>' +
          '<div class="row" style="margin-top:12px"><span class="muted small grow">Invite code: <b id="ss-inv"></b></span><button class="btn sm" id="ss-r">Make a new invite code</button></div>' +
          '<div style="text-align:right;margin-top:14px"><button class="btn pri" id="ss-s">Save changes</button></div>';
        $("#ss-n", box).value = s.name; $("#ss-i", box).value = s.icon || ""; $("#ss-d", box).value = s.description || ""; $("#ss-p", box).checked = !!s.public; $("#ss-inv", box).textContent = s.invite;
        var color = s.color;
        I.COLORS.forEach(function (c) { var b = el('<button style="background:' + c + '"></button>'); if (c === color) b.classList.add("on"); b.onclick = function () { color = c; $("#ss-c", box).querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); }); }; $("#ss-c", box).appendChild(b); });
        $("#ss-r", box).onclick = function () { fire({ op: "server_update", id: s.id, newInvite: true }); I.toast("New invite code made. The old one stops working."); m.close(); };
        $("#ss-s", box).onclick = function () { fire({ op: "server_update", id: s.id, name: $("#ss-n", box).value, icon: $("#ss-i", box).value, description: $("#ss-d", box).value, public: $("#ss-p", box).checked, color: color }); I.toast("Saved"); m.close(); };
      } else {
        box.innerHTML = '<div class="muted">Loading…</div>';
        loadMembers(s.id).then(function () {
          var mem = members[s.id]; box.innerHTML = '<input class="i3-in" placeholder="Search members" id="ss-q" style="margin-bottom:8px"><div id="ss-l"></div>';
          function draw(q) {
            var l = $("#ss-l", box); l.innerHTML = "";
            mem.members.filter(function (x) { return !q || U(x.uid).name.toLowerCase().indexOf(q) >= 0; }).slice(0, 200).forEach(function (x) {
              var u = U(x.uid), r = el('<div class="dc-fr">' + I.avatar(u, "", statusOf(x.uid)) + '<div class="grow"><div class="n1"></div><div class="n2"></div></div></div>');
              $(".n1", r).textContent = u.name; $(".n2", r).textContent = x.role + (x.muted_until > Date.now() ? " · timed out" : "");
              if (x.uid !== S.me.id && x.role !== "owner") { var b = el('<button class="btn sm">Manage</button>'); b.onclick = function (e) { modMenu(s, u, e); }; r.appendChild(b); }
              l.appendChild(r);
            });
          }
          $("#ss-q", box).oninput = function (e) { draw(e.target.value.toLowerCase()); }; draw("");
        });
      }
    }
    m.body.querySelectorAll(".i3-tabs button").forEach(function (b) { b.onclick = function () { tab(b.dataset.t); }; });
    tab("o");
  }

  // ---------- site staff ----------
  function staffPanel() {
    var m = I.modal({ title: "Staff tools", cls: "wide", body: '<div class="i3-tabs"><button class="on" data-t="r">Reports</button><button data-t="b">Ban or unban</button><button data-t="a">Announcement</button>' + (S.me.role === "owner" ? '<button data-t="s">Site admins</button>' : "") + '</div><div id="sp"></div>' });
    function tab(t) {
      m.body.querySelectorAll(".i3-tabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.t === t); });
      var box = $("#sp", m.body);
      if (t === "r") {
        box.innerHTML = '<div class="muted">Loading…</div>';
        send({ op: "admin_reports" }).then(function (r) { drawReports(box, r); });
      } else if (t === "b") {
        box.innerHTML = '<label>Username</label><input class="i3-in" id="sp-u" maxlength="20"><label style="text-transform:none;font-weight:400"><input type="checkbox" id="sp-w"> Delete their last 500 messages</label><label style="text-transform:none;font-weight:400"><input type="checkbox" id="sp-i"> Block their network from making accounts</label>' +
          '<div class="row" style="margin-top:12px"><button class="btn red" id="sp-ban">Ban</button><button class="btn" id="sp-un">Unban</button></div>';
        $("#sp-ban", box).onclick = function () { send({ op: "admin_ban", name: $("#sp-u", box).value.trim(), wipe: $("#sp-w", box).checked, ip: $("#sp-i", box).checked }); };
        $("#sp-un", box).onclick = function () { send({ op: "admin_ban", name: $("#sp-u", box).value.trim(), unban: true }); };
      } else if (t === "a") {
        box.innerHTML = '<p class="muted">Shows a banner at the top of the site for everyone who is online right now.</p><textarea class="i3-in" id="sp-t" maxlength="300"></textarea><button class="btn pri" id="sp-s" style="margin-top:8px">Send to everyone</button>';
        $("#sp-s", box).onclick = function () { var t = $("#sp-t", box).value.trim(); if (t) { fire({ op: "admin_announce", text: t }); I.toast("Sent"); } };
      } else if (t === "s") {
        box.innerHTML = '<p class="muted">Site admins can ban people, see reports and moderate every server.</p><label>Username</label><input class="i3-in" id="sp-a" maxlength="20"><div class="row" style="margin-top:12px"><button class="btn pri" id="sp-mk">Make site admin</button><button class="btn" id="sp-rm">Remove admin</button></div>';
        $("#sp-mk", box).onclick = function () { send({ op: "admin_role", name: $("#sp-a", box).value.trim(), role: "admin" }); };
        $("#sp-rm", box).onclick = function () { send({ op: "admin_role", name: $("#sp-a", box).value.trim(), role: "user" }); };
      }
    }
    function drawReports(box, r) {
      box.innerHTML = "";
      if (!r || !r.reports.length) { box.innerHTML = '<div class="empty">No open reports. 🎉</div>'; return; }
      r.reports.forEach(function (x) {
        var d = el('<div class="cm2" style="margin-bottom:8px"><div><b class="t"></b> <span class="muted"></span></div><div class="msg" style="margin:6px 0;padding:6px;background:var(--d0);border-radius:4px"></div><div class="small muted rs"></div><div class="row" style="margin-top:6px"></div></div>');
        $(".t", d).textContent = x.target_name || "?"; $(".muted", d).textContent = "reported by " + (x.reporter || "?") + " · " + I.ago(x.ts);
        $(".msg", d).textContent = x.text || "(message already deleted)"; $(".rs", d).textContent = x.reason ? "Reason: " + x.reason : "";
        var row = $(".row", d);
        function b(l, fn, cls) { var y = el('<button class="btn sm ' + (cls || "") + '"></button>'); y.textContent = l; y.onclick = fn; row.appendChild(y); }
        b("Dismiss", function () { send({ op: "admin_resolve", id: x.id }).then(function (r2) { drawReports(box, r2); }); });
        if (x.text) b("Delete message", function () { fire({ op: "delete", id: x.msg }); send({ op: "admin_resolve", id: x.id }).then(function (r2) { drawReports(box, r2); }); });
        b("Ban user", function () { siteBan({ id: x.target, name: x.target_name }); }, "red");
        box.appendChild(d);
      });
    }
    m.body.querySelectorAll(".i3-tabs button").forEach(function (b) { b.onclick = function () { tab(b.dataset.t); }; });
    tab("r");
  }

  // ---------- public API & boot ----------
  function start() {
    if (!root) build();
    wantOpen = true;
    document.body.classList.add("dc-on");
    if (!S && I.token() && (!ws || ws.readyState > 1)) connect();
    render();
    if (S && cur.chan) { delete S.unread[cur.chan]; delete S.mentions[cur.chan]; markRead(); badges(); renderSide(); renderRail(); }
  }
  I.onPage("chat", start);
  document.querySelectorAll(".tab").forEach(function (t) { if (t.dataset.page !== "chat") t.addEventListener("click", function () { document.body.classList.remove("dc-on"); }); });
  I.onAuth(function (me) {
    if (!me) { if (ws) { try { ws.onclose = null; ws.close(); } catch (e) {} } ws = null; S = null; connected = false; render(); badges(); return; }
    if (!ws || ws.readyState > 1) { wantOpen = true; connect(); }
  });
  document.addEventListener("visibilitychange", function () { if (!document.hidden && S && cur.chan && pageActive()) { delete S.unread[cur.chan]; delete S.mentions[cur.chan]; markRead(); lazy(); } });
  // Stay connected in the background once signed in, so friends see you online and mentions show a badge.
  function boot() { build(); render(); if (I.token()) { wantOpen = true; connect(); } }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else setTimeout(boot, 0);

  window.I3Chat = { send: send, connected: function () { return connected; }, reconnect: function () { msgs = {}; connect(); },
    setPlaying: function (g) { lastPlaying = g || ""; fire({ op: "presence", playing: lastPlaying }); if (root && S) renderMe(); }, state: function () { return S; }, cur: cur };
})();
