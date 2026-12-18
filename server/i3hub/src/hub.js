// Hub: one Durable Object that holds accounts, the Discord-style chat
// (servers, channels, DMs, friends, reactions), presence and the video feed.
import { DurableObject } from "cloudflare:workers";
import {
  json, err, readJson, now, randomHex, randomCode, sha256, hashPassword, safeEq,
  isBlocked, maskText, badLink, RESERVED, cleanName, clip, ipOf,
} from "./shared.js";

const AVATARS = ["😀","😎","🤖","👾","🐱","🐶","🦊","🐸","🐼","🐵","🦄","🐲","🐙","🦈","🐧","🦉","🍕","🍩","⚽","🏀","🎮","🚀","⭐","🔥","⚡","🌈","💎","👻","🎃","🧠","🥷","🧙"];
const COLORS = ["#5865f2","#57f287","#fee75c","#eb459e","#ed4245","#f0b232","#3ba55d","#00a8fc","#9b59b6","#e67e22","#1abc9c","#ff73fa"];
const MAX_MSG = 1500;
const PAGE = 50;
const STATUSES = ["online", "idle", "dnd", "invisible"];
const ROLE_RANK = { member: 0, mod: 1, admin: 2, owner: 3 };

function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
function dmKey(a, b) { a = Number(a); b = Number(b); return a < b ? `d${a}_${b}` : `d${b}_${a}`; }
function pair(a, b) { a = Number(a); b = Number(b); return a < b ? [a, b] : [b, a]; }

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.rate = new Map();      // uid -> [timestamps]
    this.typingAt = new Map();
    this.lastSent = new Map();  // `${uid}:${chan}` -> ts (slowmode)
    this.init();
  }

  // ---------------- schema ----------------
  init() {
    const s = this.sql;
    s.exec(`CREATE TABLE IF NOT EXISTS users(
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE COLLATE NOCASE, pass TEXT, salt TEXT,
      role TEXT DEFAULT 'user', avatar TEXT, color TEXT, bio TEXT DEFAULT '', status TEXT DEFAULT 'online',
      custom TEXT DEFAULT '', banner TEXT DEFAULT '', created INTEGER, banned INTEGER DEFAULT 0, ip TEXT, xp INTEGER DEFAULT 0)`);
    s.exec(`CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, uid INTEGER, created INTEGER)`);
    s.exec(`CREATE TABLE IF NOT EXISTS servers(
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, icon TEXT, color TEXT, owner INTEGER, public INTEGER DEFAULT 1,
      invite TEXT UNIQUE, description TEXT DEFAULT '', created INTEGER)`);
    s.exec(`CREATE TABLE IF NOT EXISTS members(server INTEGER, uid INTEGER, role TEXT DEFAULT 'member', joined INTEGER,
      muted_until INTEGER DEFAULT 0, nick TEXT DEFAULT '', PRIMARY KEY(server, uid))`);
    s.exec(`CREATE INDEX IF NOT EXISTS members_uid ON members(uid)`);
    s.exec(`CREATE TABLE IF NOT EXISTS server_bans(server INTEGER, uid INTEGER, PRIMARY KEY(server, uid))`);
    s.exec(`CREATE TABLE IF NOT EXISTS channels(id INTEGER PRIMARY KEY AUTOINCREMENT, server INTEGER, name TEXT,
      topic TEXT DEFAULT '', pos INTEGER DEFAULT 0, slowmode INTEGER DEFAULT 0, kind TEXT DEFAULT 'text', category TEXT DEFAULT 'Text channels')`);
    s.exec(`CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, chan TEXT, author INTEGER, text TEXT,
      ts INTEGER, edited INTEGER DEFAULT 0, reply INTEGER DEFAULT 0, deleted INTEGER DEFAULT 0, pinned INTEGER DEFAULT 0)`);
    s.exec(`CREATE INDEX IF NOT EXISTS messages_chan ON messages(chan, id)`);
    s.exec(`CREATE TABLE IF NOT EXISTS reactions(msg INTEGER, uid INTEGER, emoji TEXT, PRIMARY KEY(msg, uid, emoji))`);
    s.exec(`CREATE TABLE IF NOT EXISTS friends(a INTEGER, b INTEGER, status TEXT, by INTEGER, ts INTEGER, PRIMARY KEY(a, b))`);
    s.exec(`CREATE TABLE IF NOT EXISTS blocks(uid INTEGER, target INTEGER, PRIMARY KEY(uid, target))`);
    s.exec(`CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY AUTOINCREMENT, reporter INTEGER, msg INTEGER, target INTEGER,
      reason TEXT, ts INTEGER, handled INTEGER DEFAULT 0)`);
    s.exec(`CREATE TABLE IF NOT EXISTS reads(uid INTEGER, chan TEXT, last INTEGER, PRIMARY KEY(uid, chan))`);
    s.exec(`CREATE TABLE IF NOT EXISTS dms(chan TEXT PRIMARY KEY, a INTEGER, b INTEGER, last INTEGER)`);
    s.exec(`CREATE TABLE IF NOT EXISTS videos(id INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER, yt TEXT, title TEXT, ts INTEGER, likes INTEGER DEFAULT 0)`);
    s.exec(`CREATE TABLE IF NOT EXISTS video_likes(video INTEGER, uid INTEGER, PRIMARY KEY(video, uid))`);
    s.exec(`CREATE TABLE IF NOT EXISTS ipbans(ip TEXT PRIMARY KEY, ts INTEGER)`);
    s.exec(`CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT)`);

    // Home server everyone is in.
    if (!this.one("SELECT id FROM servers WHERE id = 1")) {
      const t = now();
      this.sql.exec("INSERT INTO servers(id, name, icon, color, owner, public, invite, description, created) VALUES(1, 'i3 Games', '🎮', '#5865f2', 0, 1, 'i3games', 'The official hangout for the i372847 games site.', ?)", t);
      const chans = [
        ["announcements", "News about the site and new games", "announce", "Info"],
        ["rules", "Be kind. No links to other sites, no personal info, no spam.", "announce", "Info"],
        ["general", "Talk about anything", "text", "Text channels"],
        ["games", "Talk about the games on the site", "text", "Text channels"],
        ["looking-for-group", "Find people to play multiplayer with. Post your room code!", "text", "Text channels"],
        ["videos", "Share YouTube videos", "text", "Text channels"],
        ["suggestions", "Ideas for new games and features", "text", "Text channels"],
        ["bug-reports", "Something broken? Tell us here", "text", "Text channels"],
        ["off-topic", "Anything else", "text", "Text channels"],
      ];
      chans.forEach((c, i) => this.sql.exec("INSERT INTO channels(server, name, topic, pos, kind, category) VALUES(1, ?, ?, ?, ?, ?)", c[0], c[1], i, c[2], c[3]));
      const rules = this.one("SELECT id FROM channels WHERE server = 1 AND name = 'rules'");
      if (rules) {
        this.sql.exec("INSERT INTO messages(chan, author, text, ts) VALUES(?, 0, ?, ?)", "c" + rules.id,
          "**Welcome to i3 Games!**\n1. Be kind to everyone.\n2. No swearing, slurs or bullying.\n3. Don't share personal info (real name, address, school, phone).\n4. No links to other sites (YouTube is fine).\n5. No spam.\nUse the flag button on a message to report it.", t);
      }
    }
  }

  one(q, ...a) { const r = [...this.sql.exec(q, ...a)]; return r[0] || null; }
  all(q, ...a) { return [...this.sql.exec(q, ...a)]; }

  // ---------------- users ----------------
  publicUser(u) {
    if (!u) return null;
    return { id: u.id, name: u.name, avatar: u.avatar, color: u.color, bio: u.bio, role: u.role, custom: u.custom,
      banner: u.banner, created: u.created, xp: u.xp || 0, status: this.statusOf(u) };
  }
  statusOf(u) {
    const online = this.socketsFor(u.id).length > 0;
    if (!online || u.status === "invisible") return "offline";
    return u.status || "online";
  }
  userById(id) { return this.one("SELECT * FROM users WHERE id = ?", Number(id)); }
  isStaff(u) { return u && (u.role === "owner" || u.role === "admin"); }

  async userFromToken(token) {
    if (!token || typeof token !== "string" || token.length > 100) return null;
    const h = await sha256(token);
    const s = this.one("SELECT uid FROM sessions WHERE token = ?", h);
    if (!s) return null;
    const u = this.userById(s.uid);
    if (!u || u.banned) return null;
    return u;
  }

  async newSession(uid) {
    const token = randomHex(24);
    this.sql.exec("INSERT INTO sessions(token, uid, created) VALUES(?, ?, ?)", await sha256(token), uid, now());
    return token;
  }

  // ---------------- HTTP ----------------
  async fetch(req) {
    const url = new URL(req.url);
    const p = url.pathname;
    if (req.headers.get("Upgrade") === "websocket") return this.connect(req, url);
    try {
      if (p === "/api/auth/register" && req.method === "POST") return await this.register(req);
      if (p === "/api/auth/login" && req.method === "POST") return await this.login(req);
      if (p === "/api/auth/logout" && req.method === "POST") return await this.logout(req);
      if (p === "/api/me") {
        const u = await this.userFromToken(this.bearer(req));
        return u ? json({ ok: true, user: this.publicUser(u) }) : err("Not signed in", 401);
      }
      if (p === "/api/owner/claim" && req.method === "POST") return await this.claimOwner(req);
      if (p === "/internal/whoami") {
        const u = await this.userFromToken(url.searchParams.get("token"));
        return json({ user: u ? { id: u.id, name: u.name, role: u.role } : null });
      }
      if (p.startsWith("/api/users/")) {
        const name = decodeURIComponent(p.slice(11));
        const u = this.one("SELECT * FROM users WHERE name = ?", name);
        return u ? json({ ok: true, user: this.publicUser(u) }) : err("No such user", 404);
      }
      if (p === "/api/online") return json({ ok: true, ...this.onlineSummary() });
      if (p === "/api/videos") {
        if (req.method === "GET") return json({ ok: true, videos: this.videoList(url.searchParams.get("sort")) });
        if (req.method === "POST") return await this.videoPost(req);
      }
      if (p === "/api/videos/like" && req.method === "POST") return await this.videoLike(req);
      if (p === "/api/videos/delete" && req.method === "POST") return await this.videoDelete(req);
      if (p === "/api/servers/public") return json({ ok: true, servers: this.exploreList() });
      return err("Not found", 404);
    } catch (e) {
      return err(e.message || "Server error", 500);
    }
  }

  bearer(req) {
    const h = req.headers.get("authorization") || "";
    return h.startsWith("Bearer ") ? h.slice(7) : "";
  }

  ipBanned(ip) { return !!this.one("SELECT 1 AS x FROM ipbans WHERE ip = ?", ip); }

  async register(req) {
    const b = await readJson(req);
    const ipH = await sha256("ip|" + ipOf(req));
    if (this.ipBanned(ipH)) return err("This network is banned.", 403);
    const name = cleanName(b.name);
    const pass = String(b.password || "");
    if (name.length < 3) return err("Username must be 3 to 20 letters, numbers, _ or .");
    if (RESERVED.test(name) || isBlocked(name, this.env)) return err("That username isn't allowed.");
    if (pass.length < 6 || pass.length > 100) return err("Password must be at least 6 characters.");
    if (this.one("SELECT id FROM users WHERE name = ?", name)) return err("That username is taken.");
    // Limit accounts per network per day.
    const day = now() - 86400000;
    const recent = this.one("SELECT COUNT(*) AS n FROM users WHERE ip = ? AND created > ?", ipH, day);
    if (recent && recent.n >= 8) return err("Too many new accounts from this network today. Try tomorrow.", 429);
    const salt = randomHex(16);
    const hash = await hashPassword(pass, salt);
    const t = now();
    this.sql.exec("INSERT INTO users(name, pass, salt, avatar, color, created, ip) VALUES(?, ?, ?, ?, ?, ?, ?)",
      name, hash, salt, pick(AVATARS), pick(COLORS), t, ipH);
    const u = this.one("SELECT * FROM users WHERE name = ?", name);
    this.sql.exec("INSERT OR IGNORE INTO members(server, uid, role, joined) VALUES(1, ?, 'member', ?)", u.id, t);
    const token = await this.newSession(u.id);
    this.broadcastToServer(1, { op: "member_join", server: 1, user: this.publicUser(u), role: "member" });
    return json({ ok: true, token, user: this.publicUser(u) });
  }

  async login(req) {
    const b = await readJson(req);
    const u = this.one("SELECT * FROM users WHERE name = ?", cleanName(b.name));
    if (!u) return err("Wrong username or password.", 401);
    const hash = await hashPassword(String(b.password || ""), u.salt);
    if (!safeEq(hash, u.pass)) return err("Wrong username or password.", 401);
    if (u.banned) return err("This account is banned.", 403);
    const token = await this.newSession(u.id);
    return json({ ok: true, token, user: this.publicUser(u) });
  }

  async logout(req) {
    const t = this.bearer(req);
    if (t) this.sql.exec("DELETE FROM sessions WHERE token = ?", await sha256(t));
    return json({ ok: true });
  }

  async claimOwner(req) {
    const u = await this.userFromToken(this.bearer(req));
    if (!u) return err("Sign in first.", 401);
    const b = await readJson(req);
    const code = String(this.env.OWNER_CLAIM || "");
    if (code.length < 8 || !safeEq(String(b.code || ""), code)) return err("Wrong owner code.", 403);
    this.sql.exec("UPDATE users SET role = 'owner' WHERE id = ?", u.id);
    this.sql.exec("UPDATE servers SET owner = ? WHERE id = 1", u.id);
    this.sql.exec("INSERT OR REPLACE INTO members(server, uid, role, joined) VALUES(1, ?, 'owner', ?)", u.id, now());
    this.refreshUser(u.id);
    this.broadcastToServer(1, { op: "server", server: this.serverObj(1, null) });
    return json({ ok: true });
  }

  onlineSummary() {
    const seen = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a || !a.uid) continue;
      if (!seen.has(a.uid)) seen.set(a.uid, a.playing || "");
      else if (a.playing) seen.set(a.uid, a.playing);
    }
    const playing = {};
    for (const g of seen.values()) if (g) playing[g] = (playing[g] || 0) + 1;
    const users = this.one("SELECT COUNT(*) AS n FROM users").n;
    return { online: seen.size, playing, users };
  }

  // ---------------- videos ----------------
  videoList(sort) {
    const order = sort === "top" ? "v.likes DESC, v.id DESC" : "v.id DESC";
    return this.all(`SELECT v.id, v.yt, v.title, v.ts, v.likes, u.name AS by FROM videos v LEFT JOIN users u ON u.id = v.uid ORDER BY ${order} LIMIT 120`);
  }
  async videoPost(req) {
    const u = await this.userFromToken(this.bearer(req));
    if (!u) return err("Sign in to share videos.", 401);
    const b = await readJson(req);
    const m = String(b.url || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
    const yt = m ? m[1] : (/^[A-Za-z0-9_-]{11}$/.test(String(b.url || "")) ? b.url : null);
    if (!yt) return err("Paste a YouTube link.");
    let title = clip(b.title, 100).trim() || "YouTube video";
    if (isBlocked(title, this.env)) return err("That title isn't allowed.");
    const recent = this.one("SELECT COUNT(*) AS n FROM videos WHERE uid = ? AND ts > ?", u.id, now() - 3600000);
    if (recent.n >= 10 && !this.isStaff(u)) return err("You can share up to 10 videos an hour.", 429);
    if (this.one("SELECT id FROM videos WHERE yt = ?", yt)) return err("Someone already shared that video.");
    this.sql.exec("INSERT INTO videos(uid, yt, title, ts) VALUES(?, ?, ?, ?)", u.id, yt, title, now());
    return json({ ok: true, videos: this.videoList() });
  }
  async videoLike(req) {
    const u = await this.userFromToken(this.bearer(req));
    if (!u) return err("Sign in to like videos.", 401);
    const b = await readJson(req);
    const id = Number(b.id);
    if (this.one("SELECT 1 AS x FROM video_likes WHERE video = ? AND uid = ?", id, u.id)) {
      this.sql.exec("DELETE FROM video_likes WHERE video = ? AND uid = ?", id, u.id);
      this.sql.exec("UPDATE videos SET likes = MAX(0, likes - 1) WHERE id = ?", id);
    } else {
      this.sql.exec("INSERT INTO video_likes(video, uid) VALUES(?, ?)", id, u.id);
      this.sql.exec("UPDATE videos SET likes = likes + 1 WHERE id = ?", id);
    }
    const v = this.one("SELECT likes FROM videos WHERE id = ?", id);
    return json({ ok: true, likes: v ? v.likes : 0 });
  }
  async videoDelete(req) {
    const u = await this.userFromToken(this.bearer(req));
    if (!u) return err("Sign in first.", 401);
    const b = await readJson(req);
    const v = this.one("SELECT * FROM videos WHERE id = ?", Number(b.id));
    if (!v) return err("Not found", 404);
    if (v.uid !== u.id && !this.isStaff(u)) return err("You can only remove your own videos.", 403);
    this.sql.exec("DELETE FROM videos WHERE id = ?", v.id);
    this.sql.exec("DELETE FROM video_likes WHERE video = ?", v.id);
    return json({ ok: true });
  }

  // ---------------- websockets ----------------
  async connect(req, url) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const u = await this.userFromToken(url.searchParams.get("token"));
    const ipH = await sha256("ip|" + ipOf(req));
    this.ctx.acceptWebSocket(server);
    if (!u || this.ipBanned(ipH)) {
      server.send(JSON.stringify({ op: "auth_fail", error: u ? "Banned" : "Please sign in again." }));
      server.close(4001, "auth");
      return new Response(null, { status: 101, webSocket: client });
    }
    const wasOnline = this.socketsFor(u.id).length > 0;
    server.serializeAttachment({ uid: u.id, playing: "" });
    server.send(JSON.stringify(this.readyPayload(u)));
    if (!wasOnline) this.broadcastPresence(u.id);
    return new Response(null, { status: 101, webSocket: client });
  }

  socketsFor(uid) {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && a.uid === uid) out.push(ws);
    }
    return out;
  }
  onlineUids() {
    const s = new Set();
    for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a && a.uid) s.add(a.uid); }
    return s;
  }
  sendTo(uid, obj) {
    const s = JSON.stringify(obj);
    for (const ws of this.socketsFor(uid)) { try { ws.send(s); } catch {} }
  }
  sendWs(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch {} }
  serverMembers(sid) { return this.all("SELECT uid FROM members WHERE server = ?", sid).map((r) => r.uid); }
  broadcastToServer(sid, obj, onlyUids) {
    const members = new Set(onlyUids || this.serverMembers(sid));
    const s = JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && members.has(a.uid)) { try { ws.send(s); } catch {} }
    }
  }
  relatedUids(uid) {
    const s = new Set([uid]);
    for (const r of this.all("SELECT DISTINCT m2.uid FROM members m1 JOIN members m2 ON m1.server = m2.server WHERE m1.uid = ?", uid)) s.add(r.uid);
    for (const r of this.all("SELECT a, b FROM friends WHERE a = ? OR b = ?", uid, uid)) { s.add(r.a); s.add(r.b); }
    return s;
  }
  broadcastPresence(uid) {
    const u = this.userById(uid);
    if (!u) return;
    const playing = (this.socketsFor(uid).map((w) => (w.deserializeAttachment() || {}).playing).find(Boolean)) || "";
    const msg = JSON.stringify({ op: "presence", uid, status: this.statusOf(u), playing });
    const rel = this.relatedUids(uid);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && rel.has(a.uid)) { try { ws.send(msg); } catch {} }
    }
  }
  refreshUser(uid) {
    const u = this.userById(uid);
    if (!u) return;
    const msg = JSON.stringify({ op: "user", user: this.publicUser(u) });
    const rel = this.relatedUids(uid);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && rel.has(a.uid)) { try { ws.send(msg); } catch {} }
    }
  }

  serverObj(sid, uid) {
    const s = this.one("SELECT * FROM servers WHERE id = ?", sid);
    if (!s) return null;
    const channels = this.all("SELECT id, name, topic, pos, slowmode, kind, category FROM channels WHERE server = ? ORDER BY pos, id", sid);
    const me = uid ? this.one("SELECT role, muted_until, nick FROM members WHERE server = ? AND uid = ?", sid, uid) : null;
    const count = this.one("SELECT COUNT(*) AS n FROM members WHERE server = ?", sid).n;
    return { id: s.id, name: s.name, icon: s.icon, color: s.color, owner: s.owner, public: !!s.public, invite: s.invite,
      description: s.description, channels, myRole: me ? me.role : null, mutedUntil: me ? me.muted_until : 0, memberCount: count };
  }

  readyPayload(u) {
    const servers = this.all("SELECT server FROM members WHERE uid = ? ORDER BY joined", u.id).map((r) => this.serverObj(r.server, u.id)).filter(Boolean);
    const friends = this.all("SELECT * FROM friends WHERE a = ? OR b = ?", u.id, u.id).map((f) => ({
      uid: f.a === u.id ? f.b : f.a, status: f.status, incoming: f.status === "pending" && f.by !== u.id,
    }));
    const dms = this.all("SELECT * FROM dms WHERE a = ? OR b = ? ORDER BY last DESC", u.id, u.id).map((d) => ({ chan: d.chan, uid: d.a === u.id ? d.b : d.a, last: d.last }));
    const blocked = this.all("SELECT target FROM blocks WHERE uid = ?", u.id).map((r) => r.target);
    const users = {};
    for (const id of this.relatedUids(u.id)) { const x = this.userById(id); if (x) users[id] = this.publicUser(x); }
    for (const d of dms) if (!users[d.uid]) { const x = this.userById(d.uid); if (x) users[d.uid] = this.publicUser(x); }
    // playing status for online users
    const playing = {};
    for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a && a.uid && a.playing) playing[a.uid] = a.playing; }
    // unread counts
    const unread = {};
    const chans = [];
    servers.forEach((s) => s.channels.forEach((c) => chans.push("c" + c.id)));
    dms.forEach((d) => chans.push(d.chan));
    for (const ch of chans) {
      const r = this.one("SELECT last FROM reads WHERE uid = ? AND chan = ?", u.id, ch);
      const last = r ? r.last : 0;
      const n = this.one("SELECT COUNT(*) AS n, MAX(id) AS mx FROM messages WHERE chan = ? AND id > ? AND deleted = 0 AND author != ?", ch, last, u.id);
      if (n && n.n) unread[ch] = Math.min(n.n, 99);
      if (!r && n && n.mx && ch.startsWith("c")) { /* first visit: only show a few */ unread[ch] = Math.min(n.n, 5); }
    }
    const mentions = {};
    const nameLike = "%@" + u.name + "%";
    for (const ch of chans) {
      const r = this.one("SELECT last FROM reads WHERE uid = ? AND chan = ?", u.id, ch);
      const m = this.one("SELECT COUNT(*) AS n FROM messages WHERE chan = ? AND id > ? AND deleted = 0 AND text LIKE ?", ch, r ? r.last : 0, nameLike);
      if (m && m.n) mentions[ch] = m.n;
    }
    return { op: "ready", me: { ...this.publicUser(u), statusPref: u.status }, servers, friends, dms, blocked, users, playing, unread, mentions, online: [...this.onlineUids()] };
  }

  canSeeChan(uid, chan) {
    if (chan.startsWith("d")) {
      const d = this.one("SELECT * FROM dms WHERE chan = ?", chan);
      return d && (d.a === uid || d.b === uid);
    }
    const c = this.one("SELECT server FROM channels WHERE id = ?", Number(chan.slice(1)));
    if (!c) return false;
    return !!this.one("SELECT 1 AS x FROM members WHERE server = ? AND uid = ?", c.server, uid);
  }

  chanRecipients(chan) {
    if (chan.startsWith("d")) { const d = this.one("SELECT a, b FROM dms WHERE chan = ?", chan); return d ? [d.a, d.b] : []; }
    const c = this.one("SELECT server FROM channels WHERE id = ?", Number(chan.slice(1)));
    return c ? this.serverMembers(c.server) : [];
  }

  sendToUids(uids, obj) {
    const set = new Set(uids);
    const s = JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && set.has(a.uid)) { try { ws.send(s); } catch {} }
    }
  }

  msgObj(m) {
    const reacts = {};
    for (const r of this.all("SELECT emoji, uid FROM reactions WHERE msg = ?", m.id)) (reacts[r.emoji] = reacts[r.emoji] || []).push(r.uid);
    let reply = null;
    if (m.reply) {
      const r = this.one("SELECT id, author, text, deleted FROM messages WHERE id = ?", m.reply);
      if (r) reply = { id: r.id, author: r.author, text: r.deleted ? "(deleted)" : clip(r.text, 120) };
    }
    return { id: m.id, chan: m.chan, author: m.author, text: m.deleted ? "" : m.text, ts: m.ts, edited: m.edited, deleted: !!m.deleted, pinned: !!m.pinned, reacts, reply };
  }

  memberRole(sid, uid) {
    const u = this.userById(uid);
    if (u && (u.role === "owner" || u.role === "admin") && sid === 1) return "owner";
    const m = this.one("SELECT role FROM members WHERE server = ? AND uid = ?", sid, uid);
    if (!m) return null;
    const s = this.one("SELECT owner FROM servers WHERE id = ?", sid);
    if (s && s.owner === uid) return "owner";
    return m.role;
  }
  rank(sid, uid) {
    const u = this.userById(uid);
    if (this.isStaff(u)) return 4; // site staff outrank everyone
    const r = this.memberRole(sid, uid);
    return r == null ? -1 : ROLE_RANK[r] ?? 0;
  }

  rateOk(uid, limit = 6, windowMs = 6000) {
    const t = now();
    const arr = (this.rate.get(uid) || []).filter((x) => t - x < windowMs);
    if (arr.length >= limit) { this.rate.set(uid, arr); return false; }
    arr.push(t); this.rate.set(uid, arr);
    return true;
  }

  async webSocketMessage(ws, raw) {
    const a = ws.deserializeAttachment();
    if (!a || !a.uid) return;
    if (typeof raw !== "string" || raw.length > 8000) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    const u = this.userById(a.uid);
    if (!u || u.banned) { this.sendWs(ws, { op: "auth_fail", error: "Banned" }); try { ws.close(4003, "banned"); } catch {} return; }
    const reply = (obj) => this.sendWs(ws, { rid: m.rid, ...obj });
    const fail = (text) => reply({ op: "err", error: text });
    try {
      const h = this["op_" + m.op];
      if (typeof h !== "function") return fail("Unknown action");
      await h.call(this, u, m, reply, fail, ws);
    } catch (e) {
      fail(e.message || "Error");
    }
  }

  async webSocketClose(ws) { this.afterLeave(ws); }
  async webSocketError(ws) { this.afterLeave(ws); }
  afterLeave(ws) {
    const a = ws.deserializeAttachment();
    try { ws.close(); } catch {}
    if (a && a.uid) {
      const still = this.ctx.getWebSockets().some((w) => w !== ws && (w.deserializeAttachment() || {}).uid === a.uid && w.readyState === 1);
      if (!still) this.broadcastPresence(a.uid);
    }
  }

  // ---------- ops: messages ----------
  op_ping(u, m, reply) { reply({ op: "pong" }); }

  op_history(u, m, reply, fail) {
    const chan = String(m.chan || "");
    if (!this.canSeeChan(u.id, chan)) return fail("You can't see that channel.");
    const before = Number(m.before) || 1e15;
    const rows = this.all("SELECT * FROM messages WHERE chan = ? AND id < ? ORDER BY id DESC LIMIT ?", chan, before, PAGE).reverse();
    const msgs = rows.map((r) => this.msgObj(r));
    const users = {};
    for (const r of rows) if (!users[r.author] && r.author) { const x = this.userById(r.author); if (x) users[r.author] = this.publicUser(x); }
    reply({ op: "history", chan, msgs, users, more: rows.length === PAGE });
  }

  op_pins(u, m, reply, fail) {
    const chan = String(m.chan || "");
    if (!this.canSeeChan(u.id, chan)) return fail("You can't see that channel.");
    const rows = this.all("SELECT * FROM messages WHERE chan = ? AND pinned = 1 AND deleted = 0 ORDER BY id DESC LIMIT 50", chan);
    reply({ op: "pins", chan, msgs: rows.map((r) => this.msgObj(r)) });
  }

  op_search(u, m, reply, fail) {
    const chan = String(m.chan || "");
    const q = clip(m.q, 60).trim();
    if (!q) return reply({ op: "search", msgs: [] });
    if (!this.canSeeChan(u.id, chan)) return fail("You can't see that channel.");
    const rows = this.all("SELECT * FROM messages WHERE chan = ? AND deleted = 0 AND text LIKE ? ORDER BY id DESC LIMIT 40", chan, "%" + q.replace(/[%_]/g, "") + "%");
    const users = {};
    for (const r of rows) if (!users[r.author] && r.author) { const x = this.userById(r.author); if (x) users[r.author] = this.publicUser(x); }
    reply({ op: "search", msgs: rows.map((r) => this.msgObj(r)), users });
  }

  op_send(u, m, reply, fail) {
    const chan = String(m.chan || "");
    let text = String(m.text || "").replace(/\r/g, "").trim();
    if (!text) return;
    if (text.length > MAX_MSG) return fail(`Messages can be up to ${MAX_MSG} characters.`);
    if (!this.canSeeChan(u.id, chan)) return fail("You can't post there.");
    if (!this.rateOk(u.id) && !this.isStaff(u)) return fail("Slow down a little.");
    let sid = 0;
    if (chan.startsWith("c")) {
      const c = this.one("SELECT * FROM channels WHERE id = ?", Number(chan.slice(1)));
      sid = c.server;
      const mem = this.one("SELECT * FROM members WHERE server = ? AND uid = ?", sid, u.id);
      if (mem && mem.muted_until > now() && !this.isStaff(u)) return fail("You're timed out in this server for " + Math.ceil((mem.muted_until - now()) / 60000) + " more min.");
      if (c.kind === "announce" && this.rank(sid, u.id) < 1) return fail("Only mods can post in this channel.");
      if (c.slowmode && this.rank(sid, u.id) < 1) {
        const k = u.id + ":" + chan, last = this.lastSent.get(k) || 0;
        if (now() - last < c.slowmode * 1000) return fail(`Slowmode is on. Wait ${Math.ceil((c.slowmode * 1000 - (now() - last)) / 1000)}s.`);
        this.lastSent.set(k, now());
      }
    } else {
      const d = this.one("SELECT * FROM dms WHERE chan = ?", chan);
      const other = d.a === u.id ? d.b : d.a;
      if (!this.areFriends(u.id, other)) return fail("You can only message friends.");
      if (this.isBlockedBy(u.id, other)) return fail("You can't message this person.");
    }
    const bad = badLink(text);
    if (bad && !this.isStaff(u)) return fail("Links to other sites aren't allowed. YouTube links are fine.");
    text = maskText(text, this.env);
    const reply_to = Number(m.reply) || 0;
    const t = now();
    this.sql.exec("INSERT INTO messages(chan, author, text, ts, reply) VALUES(?, ?, ?, ?, ?)", chan, u.id, text, t, reply_to);
    const row = this.one("SELECT * FROM messages WHERE id = last_insert_rowid()");
    this.sql.exec("INSERT OR REPLACE INTO reads(uid, chan, last) VALUES(?, ?, ?)", u.id, chan, row.id);
    if (chan.startsWith("d")) this.sql.exec("UPDATE dms SET last = ? WHERE chan = ?", t, chan);
    this.sql.exec("UPDATE users SET xp = xp + 1 WHERE id = ?", u.id);
    const msg = this.msgObj(row);
    let recips = this.chanRecipients(chan);
    // People who blocked the author don't get the live event.
    const blockers = new Set(this.all("SELECT uid FROM blocks WHERE target = ?", u.id).map((r) => r.uid));
    recips = recips.filter((x) => !blockers.has(x));
    this.sendToUids(recips, { op: "msg", msg, user: this.publicUser(u), server: sid });
    reply({ op: "sent", id: row.id, nonce: m.nonce });
    // prune very old messages occasionally
    if (row.id % 500 === 0) this.sql.exec("DELETE FROM messages WHERE chan = ? AND id < (SELECT id FROM messages WHERE chan = ? ORDER BY id DESC LIMIT 1 OFFSET 5000)", chan, chan);
  }

  msgAndPerm(u, id) {
    const msg = this.one("SELECT * FROM messages WHERE id = ?", Number(id));
    if (!msg || msg.deleted) return { msg: null };
    let mod = this.isStaff(u);
    if (msg.chan.startsWith("c")) {
      const c = this.one("SELECT server FROM channels WHERE id = ?", Number(msg.chan.slice(1)));
      if (c && this.rank(c.server, u.id) >= 1) mod = true;
    }
    return { msg, mod, own: msg.author === u.id };
  }

  op_edit(u, m, reply, fail) {
    const { msg, own } = this.msgAndPerm(u, m.id);
    if (!msg || !own) return fail("You can only edit your own messages.");
    let text = String(m.text || "").trim();
    if (!text || text.length > MAX_MSG) return fail("Bad message.");
    if (badLink(text) && !this.isStaff(u)) return fail("Links to other sites aren't allowed.");
    text = maskText(text, this.env);
    this.sql.exec("UPDATE messages SET text = ?, edited = ? WHERE id = ?", text, now(), msg.id);
    this.sendToUids(this.chanRecipients(msg.chan), { op: "msg_edit", id: msg.id, chan: msg.chan, text, edited: now() });
  }

  op_delete(u, m, reply, fail) {
    const { msg, own, mod } = this.msgAndPerm(u, m.id);
    if (!msg || !(own || mod)) return fail("You can't delete that.");
    this.sql.exec("UPDATE messages SET deleted = 1, text = '' WHERE id = ?", msg.id);
    this.sql.exec("DELETE FROM reactions WHERE msg = ?", msg.id);
    this.sendToUids(this.chanRecipients(msg.chan), { op: "msg_del", id: msg.id, chan: msg.chan });
  }

  op_pin(u, m, reply, fail) {
    const { msg, mod } = this.msgAndPerm(u, m.id);
    const dm = msg && msg.chan.startsWith("d");
    if (!msg || !(mod || dm)) return fail("Only mods can pin messages.");
    const pinned = msg.pinned ? 0 : 1;
    this.sql.exec("UPDATE messages SET pinned = ? WHERE id = ?", pinned, msg.id);
    this.sendToUids(this.chanRecipients(msg.chan), { op: "msg_pin", id: msg.id, chan: msg.chan, pinned: !!pinned });
  }

  op_react(u, m, reply, fail) {
    const msg = this.one("SELECT * FROM messages WHERE id = ?", Number(m.id));
    if (!msg || msg.deleted || !this.canSeeChan(u.id, msg.chan)) return fail("Can't react to that.");
    const emoji = String(m.emoji || "");
    if (!emoji || emoji.length > 16 || /[<>]/.test(emoji)) return fail("Bad emoji.");
    if (!this.rateOk("r" + u.id, 12, 6000)) return;
    const has = this.one("SELECT 1 AS x FROM reactions WHERE msg = ? AND uid = ? AND emoji = ?", msg.id, u.id, emoji);
    if (has) this.sql.exec("DELETE FROM reactions WHERE msg = ? AND uid = ? AND emoji = ?", msg.id, u.id, emoji);
    else {
      const distinct = this.one("SELECT COUNT(DISTINCT emoji) AS n FROM reactions WHERE msg = ?", msg.id).n;
      if (distinct >= 20) return fail("Too many reactions on this message.");
      this.sql.exec("INSERT INTO reactions(msg, uid, emoji) VALUES(?, ?, ?)", msg.id, u.id, emoji);
    }
    const users = this.all("SELECT uid FROM reactions WHERE msg = ? AND emoji = ?", msg.id, emoji).map((r) => r.uid);
    this.sendToUids(this.chanRecipients(msg.chan), { op: "react", id: msg.id, chan: msg.chan, emoji, users });
  }

  op_typing(u, m) {
    const chan = String(m.chan || "");
    const k = u.id + chan;
    if (now() - (this.typingAt.get(k) || 0) < 2500) return;
    this.typingAt.set(k, now());
    if (!this.canSeeChan(u.id, chan)) return;
    this.sendToUids(this.chanRecipients(chan).filter((x) => x !== u.id), { op: "typing", chan, uid: u.id });
  }

  op_read(u, m) {
    const chan = String(m.chan || "");
    const id = Number(m.id) || 0;
    if (!this.canSeeChan(u.id, chan)) return;
    this.sql.exec("INSERT INTO reads(uid, chan, last) VALUES(?, ?, ?) ON CONFLICT(uid, chan) DO UPDATE SET last = MAX(last, excluded.last)", u.id, chan, id);
  }

  op_report(u, m, reply, fail) {
    const msg = this.one("SELECT * FROM messages WHERE id = ?", Number(m.id));
    if (!msg || !this.canSeeChan(u.id, msg.chan)) return fail("Can't report that.");
    this.sql.exec("INSERT INTO reports(reporter, msg, target, reason, ts) VALUES(?, ?, ?, ?, ?)", u.id, msg.id, msg.author, clip(m.reason, 200), now());
    reply({ op: "notice", text: "Thanks, the report was sent to the site staff." });
    const staff = this.all("SELECT id FROM users WHERE role IN ('owner','admin')").map((r) => r.id);
    this.sendToUids(staff, { op: "report_new" });
  }

  // ---------- ops: profile ----------
  op_profile(u, m, reply, fail) {
    const sets = [];
    const vals = [];
    if (m.avatar != null) { const av = String(m.avatar); if ([...av].length <= 2 && av.length <= 8) { sets.push("avatar = ?"); vals.push(av); } }
    if (m.color != null && /^#[0-9a-fA-F]{6}$/.test(m.color)) { sets.push("color = ?"); vals.push(m.color); }
    if (m.banner != null && /^(#[0-9a-fA-F]{6})?$/.test(m.banner)) { sets.push("banner = ?"); vals.push(m.banner); }
    if (m.bio != null) { const b = clip(m.bio, 190); if (isBlocked(b, this.env) || badLink(b)) return fail("That bio isn't allowed."); sets.push("bio = ?"); vals.push(b); }
    if (m.custom != null) { const c = clip(m.custom, 60); if (isBlocked(c, this.env) || badLink(c)) return fail("That status isn't allowed."); sets.push("custom = ?"); vals.push(c); }
    if (m.status != null && STATUSES.includes(m.status)) { sets.push("status = ?"); vals.push(m.status); }
    if (m.password != null) return fail("Change your password from the account page.");
    if (!sets.length) return;
    this.sql.exec(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`, ...vals, u.id);
    this.refreshUser(u.id);
    this.broadcastPresence(u.id);
    reply({ op: "ok" });
  }

  async op_password(u, m, reply, fail) {
    const old = await hashPassword(String(m.old || ""), u.salt);
    if (!safeEq(old, u.pass)) return fail("Current password is wrong.");
    const np = String(m.new || "");
    if (np.length < 6 || np.length > 100) return fail("New password must be at least 6 characters.");
    const salt = randomHex(16);
    this.sql.exec("UPDATE users SET pass = ?, salt = ? WHERE id = ?", await hashPassword(np, salt), salt, u.id);
    reply({ op: "notice", text: "Password changed." });
  }

  op_presence(u, m, reply, fail, ws) {
    const a = ws.deserializeAttachment() || {};
    a.playing = clip(m.playing, 60);
    ws.serializeAttachment(a);
    this.broadcastPresence(u.id);
  }

  op_user(u, m, reply, fail) {
    const x = this.userById(m.id) || this.one("SELECT * FROM users WHERE name = ?", String(m.name || ""));
    if (!x) return fail("No such user.");
    const mutual = this.all("SELECT s.id, s.name, s.icon FROM members a JOIN members b ON a.server = b.server JOIN servers s ON s.id = a.server WHERE a.uid = ? AND b.uid = ?", u.id, x.id);
    const f = this.one("SELECT * FROM friends WHERE a = ? AND b = ?", ...pair(u.id, x.id));
    const playing = (this.socketsFor(x.id).map((w) => (w.deserializeAttachment() || {}).playing).find(Boolean)) || "";
    reply({ op: "user_info", user: this.publicUser(x), mutual, friend: f ? { status: f.status, incoming: f.status === "pending" && f.by !== u.id } : null,
      blocked: !!this.one("SELECT 1 AS x FROM blocks WHERE uid = ? AND target = ?", u.id, x.id), playing });
  }

  // ---------- ops: friends & DMs ----------
  areFriends(a, b) { const f = this.one("SELECT status FROM friends WHERE a = ? AND b = ?", ...pair(a, b)); return f && f.status === "accepted"; }
  isBlockedBy(a, b) { return !!this.one("SELECT 1 AS x FROM blocks WHERE (uid = ? AND target = ?) OR (uid = ? AND target = ?)", b, a, a, b); }

  op_friend_request(u, m, reply, fail) {
    const x = this.one("SELECT * FROM users WHERE name = ?", cleanName(m.name)) || this.userById(m.uid);
    if (!x || x.banned) return fail("No user with that name.");
    if (x.id === u.id) return fail("That's you!");
    if (this.isBlockedBy(u.id, x.id)) return fail("You can't add this person.");
    const [a, b] = pair(u.id, x.id);
    const f = this.one("SELECT * FROM friends WHERE a = ? AND b = ?", a, b);
    if (f && f.status === "accepted") return fail("You're already friends.");
    if (f && f.status === "pending" && f.by === x.id) return this.op_friend_accept(u, { uid: x.id }, reply, fail);
    if (f) return fail("Friend request already sent.");
    if (!this.rateOk("f" + u.id, 10, 60000)) return fail("Too many friend requests. Wait a minute.");
    this.sql.exec("INSERT INTO friends(a, b, status, by, ts) VALUES(?, ?, 'pending', ?, ?)", a, b, u.id, now());
    this.sendTo(u.id, { op: "friend", uid: x.id, status: "pending", incoming: false, user: this.publicUser(x) });
    this.sendTo(x.id, { op: "friend", uid: u.id, status: "pending", incoming: true, user: this.publicUser(u) });
    reply({ op: "notice", text: `Friend request sent to ${x.name}.` });
  }

  op_friend_accept(u, m, reply, fail) {
    const x = this.userById(m.uid);
    if (!x) return fail("No such user.");
    const [a, b] = pair(u.id, x.id);
    const f = this.one("SELECT * FROM friends WHERE a = ? AND b = ?", a, b);
    if (!f || f.status !== "pending" || f.by === u.id) return fail("No request to accept.");
    this.sql.exec("UPDATE friends SET status = 'accepted', ts = ? WHERE a = ? AND b = ?", now(), a, b);
    this.sendTo(u.id, { op: "friend", uid: x.id, status: "accepted", user: this.publicUser(x) });
    this.sendTo(x.id, { op: "friend", uid: u.id, status: "accepted", user: this.publicUser(u) });
  }

  op_friend_remove(u, m) {
    const [a, b] = pair(u.id, Number(m.uid));
    this.sql.exec("DELETE FROM friends WHERE a = ? AND b = ?", a, b);
    this.sendTo(u.id, { op: "friend", uid: Number(m.uid), status: "none" });
    this.sendTo(Number(m.uid), { op: "friend", uid: u.id, status: "none" });
  }

  op_block(u, m, reply) {
    const t = Number(m.uid);
    if (!t || t === u.id) return;
    if (m.unblock) this.sql.exec("DELETE FROM blocks WHERE uid = ? AND target = ?", u.id, t);
    else {
      this.sql.exec("INSERT OR IGNORE INTO blocks(uid, target) VALUES(?, ?)", u.id, t);
      const [a, b] = pair(u.id, t);
      this.sql.exec("DELETE FROM friends WHERE a = ? AND b = ?", a, b);
      this.sendTo(t, { op: "friend", uid: u.id, status: "none" });
      this.sendTo(u.id, { op: "friend", uid: t, status: "none" });
    }
    reply({ op: "blocked", uid: t, blocked: !m.unblock });
  }

  op_dm_open(u, m, reply, fail) {
    const x = this.userById(m.uid);
    if (!x) return fail("No such user.");
    if (!this.areFriends(u.id, x.id)) return fail("You can only DM friends. Send a friend request first.");
    if (this.isBlockedBy(u.id, x.id)) return fail("You can't message this person.");
    const chan = dmKey(u.id, x.id);
    const [a, b] = pair(u.id, x.id);
    if (!this.one("SELECT chan FROM dms WHERE chan = ?", chan)) this.sql.exec("INSERT INTO dms(chan, a, b, last) VALUES(?, ?, ?, ?)", chan, a, b, now());
    reply({ op: "dm", chan, uid: x.id, user: this.publicUser(x) });
    this.sendTo(x.id, { op: "dm", chan, uid: u.id, user: this.publicUser(u), quiet: true });
  }

  // ---------- ops: servers ----------
  exploreList() {
    return this.all(`SELECT s.id, s.name, s.icon, s.color, s.description, s.invite, (SELECT COUNT(*) FROM members m WHERE m.server = s.id) AS members
      FROM servers s WHERE s.public = 1 ORDER BY members DESC LIMIT 60`);
  }
  op_explore(u, m, reply) { reply({ op: "explore", servers: this.exploreList() }); }

  op_server_create(u, m, reply, fail) {
    const name = clip(m.name, 40).trim();
    if (name.length < 2) return fail("Server name is too short.");
    if (isBlocked(name, this.env) || badLink(name)) return fail("That name isn't allowed.");
    const owned = this.one("SELECT COUNT(*) AS n FROM servers WHERE owner = ?", u.id).n;
    if (owned >= 5 && !this.isStaff(u)) return fail("You can own up to 5 servers.");
    const icon = [...String(m.icon || "")].slice(0, 2).join("") || name[0].toUpperCase();
    const color = /^#[0-9a-fA-F]{6}$/.test(m.color || "") ? m.color : pick(COLORS);
    let invite = randomCode(7).toLowerCase();
    while (this.one("SELECT id FROM servers WHERE invite = ?", invite)) invite = randomCode(7).toLowerCase();
    const desc = clip(m.description, 200);
    if (isBlocked(desc, this.env) || badLink(desc)) return fail("That description isn't allowed.");
    this.sql.exec("INSERT INTO servers(name, icon, color, owner, public, invite, description, created) VALUES(?, ?, ?, ?, ?, ?, ?, ?)",
      name, icon, color, u.id, m.public ? 1 : 0, invite, desc, now());
    const sid = this.one("SELECT last_insert_rowid() AS id").id;
    this.sql.exec("INSERT INTO members(server, uid, role, joined) VALUES(?, ?, 'owner', ?)", sid, u.id, now());
    [["general", "Text channels"], ["games", "Text channels"], ["memes", "Text channels"]].forEach((c, i) =>
      this.sql.exec("INSERT INTO channels(server, name, pos, category) VALUES(?, ?, ?, ?)", sid, c[0], i, c[1]));
    const s = this.serverObj(sid, u.id);
    this.sendTo(u.id, { op: "server", server: s });
    reply({ op: "server_created", server: s });
  }

  op_server_join(u, m, reply, fail) {
    let s = null;
    if (m.invite) s = this.one("SELECT * FROM servers WHERE invite = ?", String(m.invite).toLowerCase().replace(/^.*\//, "").trim());
    else if (m.id) { s = this.one("SELECT * FROM servers WHERE id = ?", Number(m.id)); if (s && !s.public) s = null; }
    if (!s) return fail("That invite doesn't work.");
    if (this.one("SELECT 1 AS x FROM server_bans WHERE server = ? AND uid = ?", s.id, u.id)) return fail("You're banned from that server.");
    if (this.one("SELECT 1 AS x FROM members WHERE server = ? AND uid = ?", s.id, u.id)) return fail("You're already in that server.");
    const n = this.one("SELECT COUNT(*) AS n FROM members WHERE uid = ?", u.id).n;
    if (n >= 50) return fail("You can be in up to 50 servers.");
    this.sql.exec("INSERT INTO members(server, uid, role, joined) VALUES(?, ?, 'member', ?)", s.id, u.id, now());
    this.broadcastToServer(s.id, { op: "member_join", server: s.id, user: this.publicUser(u), role: "member" });
    const obj = this.serverObj(s.id, u.id);
    this.sendTo(u.id, { op: "server", server: obj });
    const users = {};
    for (const id of this.serverMembers(s.id)) { const x = this.userById(id); if (x) users[id] = this.publicUser(x); }
    reply({ op: "server_joined", server: obj, users });
  }

  op_server_leave(u, m, reply, fail) {
    const sid = Number(m.id);
    if (sid === 1) return fail("You can't leave the home server.");
    const s = this.one("SELECT * FROM servers WHERE id = ?", sid);
    if (!s) return fail("No such server.");
    if (s.owner === u.id) return fail("You own this server. Delete it instead, or give it to someone else.");
    this.sql.exec("DELETE FROM members WHERE server = ? AND uid = ?", sid, u.id);
    this.sendTo(u.id, { op: "server_gone", id: sid });
    this.broadcastToServer(sid, { op: "member_leave", server: sid, uid: u.id });
  }

  op_server_update(u, m, reply, fail) {
    const sid = Number(m.id);
    if (this.rank(sid, u.id) < 2) return fail("Only server admins can change settings.");
    const s = this.one("SELECT * FROM servers WHERE id = ?", sid);
    if (!s) return fail("No such server.");
    const name = m.name != null ? clip(m.name, 40).trim() : s.name;
    const desc = m.description != null ? clip(m.description, 200) : s.description;
    if (name.length < 2 || isBlocked(name, this.env) || isBlocked(desc, this.env) || badLink(desc) || badLink(name)) return fail("That isn't allowed.");
    const icon = m.icon != null ? ([...String(m.icon)].slice(0, 2).join("") || s.icon) : s.icon;
    const color = /^#[0-9a-fA-F]{6}$/.test(m.color || "") ? m.color : s.color;
    const pub = m.public != null ? (m.public ? 1 : 0) : s.public;
    let invite = s.invite;
    if (m.newInvite) { invite = randomCode(7).toLowerCase(); }
    this.sql.exec("UPDATE servers SET name = ?, description = ?, icon = ?, color = ?, public = ?, invite = ? WHERE id = ?", name, desc, icon, color, pub, invite, sid);
    this.pushServer(sid);
  }

  pushServer(sid) {
    for (const uid of this.serverMembers(sid)) this.sendTo(uid, { op: "server", server: this.serverObj(sid, uid) });
  }

  op_server_delete(u, m, reply, fail) {
    const sid = Number(m.id);
    if (sid === 1) return fail("The home server can't be deleted.");
    const s = this.one("SELECT * FROM servers WHERE id = ?", sid);
    if (!s || (s.owner !== u.id && !this.isStaff(u))) return fail("Only the owner can delete this server.");
    const members = this.serverMembers(sid);
    const chans = this.all("SELECT id FROM channels WHERE server = ?", sid);
    for (const c of chans) this.sql.exec("DELETE FROM messages WHERE chan = ?", "c" + c.id);
    this.sql.exec("DELETE FROM channels WHERE server = ?", sid);
    this.sql.exec("DELETE FROM members WHERE server = ?", sid);
    this.sql.exec("DELETE FROM servers WHERE id = ?", sid);
    this.sendToUids(members, { op: "server_gone", id: sid });
  }

  op_members(u, m, reply, fail) {
    const sid = Number(m.id);
    if (!this.one("SELECT 1 AS x FROM members WHERE server = ? AND uid = ?", sid, u.id)) return fail("Not a member.");
    const rows = this.all("SELECT m.uid, m.role, m.nick, m.muted_until FROM members m WHERE m.server = ? LIMIT 2000", sid);
    const users = {};
    const s = this.one("SELECT owner FROM servers WHERE id = ?", sid);
    for (const r of rows) { const x = this.userById(r.uid); if (x) users[r.uid] = this.publicUser(x); if (s.owner === r.uid) r.role = "owner"; }
    const playing = {};
    for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a && a.uid && a.playing) playing[a.uid] = a.playing; }
    reply({ op: "members", server: sid, members: rows, users, playing });
  }

  op_member_role(u, m, reply, fail) {
    const sid = Number(m.server), t = Number(m.uid);
    const role = ["member", "mod", "admin"].includes(m.role) ? m.role : null;
    if (!role) return fail("Bad role.");
    if (this.rank(sid, u.id) < 2 || this.rank(sid, t) >= this.rank(sid, u.id)) return fail("You can't change that member's role.");
    if (role === "admin" && this.rank(sid, u.id) < 3) return fail("Only the owner can make admins.");
    this.sql.exec("UPDATE members SET role = ? WHERE server = ? AND uid = ?", role, sid, t);
    this.broadcastToServer(sid, { op: "member_role", server: sid, uid: t, role });
    this.sendTo(t, { op: "server", server: this.serverObj(sid, t) });
  }

  op_member_kick(u, m, reply, fail) {
    const sid = Number(m.server), t = Number(m.uid);
    if (sid === 1 && !m.ban) return fail("Use a timeout or ban in the home server.");
    if (this.rank(sid, u.id) < 1 || this.rank(sid, t) >= this.rank(sid, u.id)) return fail("You can't remove that member.");
    if (m.ban) this.sql.exec("INSERT OR IGNORE INTO server_bans(server, uid) VALUES(?, ?)", sid, t);
    if (sid === 1 && m.ban) {
      // Home server ban = mute forever (they stay a member so their account still works for games).
      this.sql.exec("UPDATE members SET muted_until = ? WHERE server = 1 AND uid = ?", now() + 3650 * 86400000, t);
      this.sendTo(t, { op: "server", server: this.serverObj(1, t) });
      return reply({ op: "notice", text: "Banned from chatting in the home server." });
    }
    this.sql.exec("DELETE FROM members WHERE server = ? AND uid = ?", sid, t);
    this.sendTo(t, { op: "server_gone", id: sid });
    this.broadcastToServer(sid, { op: "member_leave", server: sid, uid: t });
  }

  op_member_timeout(u, m, reply, fail) {
    const sid = Number(m.server), t = Number(m.uid);
    const mins = Math.max(0, Math.min(10080, Number(m.minutes) || 0));
    if (this.rank(sid, u.id) < 1 || this.rank(sid, t) >= this.rank(sid, u.id)) return fail("You can't time out that member.");
    this.sql.exec("UPDATE members SET muted_until = ? WHERE server = ? AND uid = ?", mins ? now() + mins * 60000 : 0, sid, t);
    this.sendTo(t, { op: "server", server: this.serverObj(sid, t) });
    reply({ op: "notice", text: mins ? `Timed out for ${mins} min.` : "Timeout removed." });
  }

  op_channel_create(u, m, reply, fail) {
    const sid = Number(m.server);
    if (this.rank(sid, u.id) < 2) return fail("Only server admins can add channels.");
    const name = clip(m.name, 30).toLowerCase().replace(/[^a-z0-9\-_]+/g, "-").replace(/^-+|-+$/g, "");
    if (!name || isBlocked(name, this.env)) return fail("Bad channel name.");
    const n = this.one("SELECT COUNT(*) AS n, MAX(pos) AS p FROM channels WHERE server = ?", sid);
    if (n.n >= 40) return fail("Up to 40 channels per server.");
    this.sql.exec("INSERT INTO channels(server, name, topic, pos, kind, category) VALUES(?, ?, ?, ?, ?, ?)", sid, name, clip(m.topic, 120),
      (n.p || 0) + 1, m.kind === "announce" ? "announce" : "text", clip(m.category, 30) || "Text channels");
    this.pushServer(sid);
  }

  op_channel_update(u, m, reply, fail) {
    const c = this.one("SELECT * FROM channels WHERE id = ?", Number(m.id));
    if (!c || this.rank(c.server, u.id) < 2) return fail("Only server admins can edit channels.");
    const name = m.name != null ? clip(m.name, 30).toLowerCase().replace(/[^a-z0-9\-_]+/g, "-").replace(/^-+|-+$/g, "") || c.name : c.name;
    const topic = m.topic != null ? clip(m.topic, 120) : c.topic;
    if (isBlocked(name + " " + topic, this.env) || badLink(topic)) return fail("That isn't allowed.");
    const slow = m.slowmode != null ? Math.max(0, Math.min(600, Number(m.slowmode) || 0)) : c.slowmode;
    const kind = m.kind === "announce" || m.kind === "text" ? m.kind : c.kind;
    const pos = m.pos != null ? Number(m.pos) || 0 : c.pos;
    this.sql.exec("UPDATE channels SET name = ?, topic = ?, slowmode = ?, kind = ?, pos = ? WHERE id = ?", name, topic, slow, kind, pos, c.id);
    this.pushServer(c.server);
  }

  op_channel_delete(u, m, reply, fail) {
    const c = this.one("SELECT * FROM channels WHERE id = ?", Number(m.id));
    if (!c || this.rank(c.server, u.id) < 2) return fail("Only server admins can delete channels.");
    if (this.one("SELECT COUNT(*) AS n FROM channels WHERE server = ?", c.server).n <= 1) return fail("A server needs at least one channel.");
    this.sql.exec("DELETE FROM channels WHERE id = ?", c.id);
    this.sql.exec("DELETE FROM messages WHERE chan = ?", "c" + c.id);
    this.pushServer(c.server);
  }

  // ---------- ops: site staff ----------
  op_admin_reports(u, m, reply, fail) {
    if (!this.isStaff(u)) return fail("Staff only.");
    const rows = this.all(`SELECT r.id, r.reason, r.ts, r.msg, r.target, ru.name AS reporter, tu.name AS target_name, msg.text, msg.chan
      FROM reports r LEFT JOIN users ru ON ru.id = r.reporter LEFT JOIN users tu ON tu.id = r.target LEFT JOIN messages msg ON msg.id = r.msg
      WHERE r.handled = 0 ORDER BY r.id DESC LIMIT 100`);
    reply({ op: "admin_reports", reports: rows });
  }
  op_admin_resolve(u, m, reply, fail) {
    if (!this.isStaff(u)) return fail("Staff only.");
    this.sql.exec("UPDATE reports SET handled = 1 WHERE id = ?", Number(m.id));
    this.op_admin_reports(u, m, reply, fail);
  }
  op_admin_ban(u, m, reply, fail) {
    if (!this.isStaff(u)) return fail("Staff only.");
    const t = this.userById(m.uid) || this.one("SELECT * FROM users WHERE name = ?", String(m.name || ""));
    if (!t || t.role === "owner") return fail("Can't ban that user.");
    const banned = m.unban ? 0 : 1;
    this.sql.exec("UPDATE users SET banned = ? WHERE id = ?", banned, t.id);
    if (banned) {
      this.sql.exec("DELETE FROM sessions WHERE uid = ?", t.id);
      if (m.ip && t.ip) this.sql.exec("INSERT OR IGNORE INTO ipbans(ip, ts) VALUES(?, ?)", t.ip, now());
      if (m.wipe) {
        for (const r of this.all("SELECT id, chan FROM messages WHERE author = ? AND deleted = 0 ORDER BY id DESC LIMIT 500", t.id)) {
          this.sql.exec("UPDATE messages SET deleted = 1, text = '' WHERE id = ?", r.id);
          this.sendToUids(this.chanRecipients(r.chan), { op: "msg_del", id: r.id, chan: r.chan });
        }
      }
      for (const ws of this.socketsFor(t.id)) { this.sendWs(ws, { op: "auth_fail", error: "Banned" }); try { ws.close(4003, "banned"); } catch {} }
    } else if (t.ip) this.sql.exec("DELETE FROM ipbans WHERE ip = ?", t.ip);
    reply({ op: "notice", text: `${t.name} was ${banned ? "banned" : "unbanned"}.` });
  }
  op_admin_role(u, m, reply, fail) {
    if (u.role !== "owner") return fail("Owner only.");
    const t = this.one("SELECT * FROM users WHERE name = ?", String(m.name || ""));
    if (!t || t.id === u.id) return fail("No such user.");
    const role = m.role === "admin" ? "admin" : "user";
    this.sql.exec("UPDATE users SET role = ? WHERE id = ?", role, t.id);
    this.refreshUser(t.id);
    reply({ op: "notice", text: `${t.name} is now ${role === "admin" ? "a site admin" : "a regular user"}.` });
  }
  op_admin_announce(u, m, reply, fail) {
    if (!this.isStaff(u)) return fail("Staff only.");
    const text = clip(m.text, 300).trim();
    if (!text) return;
    const s = JSON.stringify({ op: "banner", text, by: u.name });
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(s); } catch {} }
    this.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES('banner', ?)", JSON.stringify({ text, ts: now() }));
  }
}
