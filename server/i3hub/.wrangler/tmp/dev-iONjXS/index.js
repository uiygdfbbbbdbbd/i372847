var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/hub.js
import { DurableObject } from "cloudflare:workers";

// src/shared.js
var CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
  "access-control-allow-headers": "content-type,authorization",
  "access-control-max-age": "86400"
};
function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS, ...extra }
  });
}
__name(json, "json");
function err(message, status = 400) {
  return json({ ok: false, error: message }, status);
}
__name(err, "err");
async function readJson(req, max = 2e4) {
  const text = await req.text();
  if (text.length > max) throw new Error("Request too large");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Bad JSON");
  }
}
__name(readJson, "readJson");
function now() {
  return Date.now();
}
__name(now, "now");
function randomHex(bytes = 16) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(randomHex, "randomHex");
function randomCode(len = 5) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const a = new Uint8Array(len);
  crypto.getRandomValues(a);
  return [...a].map((b) => chars[b % chars.length]).join("");
}
__name(randomCode, "randomCode");
async function sha256(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(sha256, "sha256");
async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 1e4 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(hashPassword, "hashPassword");
function safeEq(a, b) {
  a = String(a);
  b = String(b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
__name(safeEq, "safeEq");
var BASE_WORDS = [
  "fuck",
  "shit",
  "bitch",
  "cunt",
  "whore",
  "slut",
  "asshole",
  "bastard",
  "pussy",
  "dickhead",
  "nigger",
  "nigga",
  "faggot",
  "fag",
  "retard",
  "kys",
  "porn",
  "rape",
  "rapist",
  "molest",
  "nazi",
  "hitler",
  "cock",
  "penis",
  "vagina",
  "dildo",
  "boobs",
  "tits",
  "cum",
  "nude",
  "nudes",
  "sex",
  "sexy",
  "horny"
];
var LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i" };
function norm(t) {
  return t.toLowerCase().replace(/[013457@$!]/g, (c) => LEET[c] || c);
}
__name(norm, "norm");
function wordList(env) {
  return BASE_WORDS.concat(String(env && env.BLOCKLIST || "").split(",").map((w) => w.trim().toLowerCase()).filter(Boolean));
}
__name(wordList, "wordList");
function isBlocked(text, env) {
  const n = norm(String(text || ""));
  const spaced = " " + n.replace(/[^a-z]+/g, " ") + " ";
  for (const w of wordList(env)) {
    const clean = w.replace(/[^a-z]/g, "");
    if (!clean) continue;
    if (new RegExp(" " + clean + "(s|es|ed|ing|er|ers|y)? ").test(spaced)) return true;
  }
  for (const run of spaced.match(/(?: [a-z]){3,} /g) || []) {
    const joined = run.replace(/ /g, "");
    for (const w of wordList(env)) {
      const clean = w.replace(/[^a-z]/g, "");
      if (clean.length >= 3 && joined.includes(clean)) return true;
    }
  }
  return false;
}
__name(isBlocked, "isBlocked");
function maskText(text, env) {
  return String(text).replace(/[A-Za-z0-9@$!]+/g, (word) => isBlocked(word, env) ? "*".repeat(word.length) : word);
}
__name(maskText, "maskText");
var LINK_RE = /(https?:\/\/[^\s]+|www\.[^\s]+|discord\.gg\/[^\s]+|\b[a-z0-9-]+\.(?:com|net|org|io|gg|xyz|me|co|app|dev|tv|ly|ru|info|site|online|link)\b[^\s]*)/gi;
var ALLOWED_HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "uiygdfbbbbdbbd.github.io", "github.com", "archive.org", "scratch.mit.edu", "wikipedia.org", "en.wikipedia.org"];
function badLink(text) {
  const m = String(text).match(LINK_RE);
  if (!m) return null;
  for (const raw of m) {
    let host = raw.replace(/^https?:\/\//i, "").split(/[\/?#]/)[0].toLowerCase();
    if (!ALLOWED_HOSTS.some((h) => host === h || host.endsWith("." + h))) return raw;
  }
  return null;
}
__name(badLink, "badLink");
var RESERVED = /(admin|moderator|owner|staff|system|official|support|\bmod\b|i3bot|claude)/i;
function cleanName(n) {
  return String(n || "").normalize("NFKC").replace(/[^A-Za-z0-9_.]/g, "").slice(0, 20);
}
__name(cleanName, "cleanName");
function cleanGuestName(n) {
  return String(n || "").normalize("NFKC").replace(/[^\w .\-]/g, "").replace(/\s+/g, " ").trim().slice(0, 18);
}
__name(cleanGuestName, "cleanGuestName");
function clip(s, n) {
  return String(s == null ? "" : s).slice(0, n);
}
__name(clip, "clip");
function ipOf(req) {
  return req.headers.get("CF-Connecting-IP") || "0.0.0.0";
}
__name(ipOf, "ipOf");

// src/hub.js
var AVATARS = ["\u{1F600}", "\u{1F60E}", "\u{1F916}", "\u{1F47E}", "\u{1F431}", "\u{1F436}", "\u{1F98A}", "\u{1F438}", "\u{1F43C}", "\u{1F435}", "\u{1F984}", "\u{1F432}", "\u{1F419}", "\u{1F988}", "\u{1F427}", "\u{1F989}", "\u{1F355}", "\u{1F369}", "\u26BD", "\u{1F3C0}", "\u{1F3AE}", "\u{1F680}", "\u2B50", "\u{1F525}", "\u26A1", "\u{1F308}", "\u{1F48E}", "\u{1F47B}", "\u{1F383}", "\u{1F9E0}", "\u{1F977}", "\u{1F9D9}"];
var COLORS = ["#5865f2", "#57f287", "#fee75c", "#eb459e", "#ed4245", "#f0b232", "#3ba55d", "#00a8fc", "#9b59b6", "#e67e22", "#1abc9c", "#ff73fa"];
var MAX_MSG = 1500;
var PAGE = 50;
var STATUSES = ["online", "idle", "dnd", "invisible"];
var ROLE_RANK = { member: 0, mod: 1, admin: 2, owner: 3 };
function pick(a) {
  return a[Math.floor(Math.random() * a.length)];
}
__name(pick, "pick");
function dmKey(a, b) {
  a = Number(a);
  b = Number(b);
  return a < b ? `d${a}_${b}` : `d${b}_${a}`;
}
__name(dmKey, "dmKey");
function pair(a, b) {
  a = Number(a);
  b = Number(b);
  return a < b ? [a, b] : [b, a];
}
__name(pair, "pair");
var Hub = class extends DurableObject {
  static {
    __name(this, "Hub");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.rate = /* @__PURE__ */ new Map();
    this.typingAt = /* @__PURE__ */ new Map();
    this.lastSent = /* @__PURE__ */ new Map();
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
    if (!this.one("SELECT id FROM servers WHERE id = 1")) {
      const t = now();
      this.sql.exec("INSERT INTO servers(id, name, icon, color, owner, public, invite, description, created) VALUES(1, 'i3 Games', '\u{1F3AE}', '#5865f2', 0, 1, 'i3games', 'The official hangout for the i372847 games site.', ?)", t);
      const chans = [
        ["announcements", "News about the site and new games", "announce", "Info"],
        ["rules", "Be kind. No links to other sites, no personal info, no spam.", "announce", "Info"],
        ["general", "Talk about anything", "text", "Text channels"],
        ["games", "Talk about the games on the site", "text", "Text channels"],
        ["looking-for-group", "Find people to play multiplayer with. Post your room code!", "text", "Text channels"],
        ["videos", "Share YouTube videos", "text", "Text channels"],
        ["suggestions", "Ideas for new games and features", "text", "Text channels"],
        ["bug-reports", "Something broken? Tell us here", "text", "Text channels"],
        ["off-topic", "Anything else", "text", "Text channels"]
      ];
      chans.forEach((c, i) => this.sql.exec("INSERT INTO channels(server, name, topic, pos, kind, category) VALUES(1, ?, ?, ?, ?, ?)", c[0], c[1], i, c[2], c[3]));
      const rules = this.one("SELECT id FROM channels WHERE server = 1 AND name = 'rules'");
      if (rules) {
        this.sql.exec(
          "INSERT INTO messages(chan, author, text, ts) VALUES(?, 0, ?, ?)",
          "c" + rules.id,
          "**Welcome to i3 Games!**\n1. Be kind to everyone.\n2. No swearing, slurs or bullying.\n3. Don't share personal info (real name, address, school, phone).\n4. No links to other sites (YouTube is fine).\n5. No spam.\nUse the flag button on a message to report it.",
          t
        );
      }
    }
  }
  one(q, ...a) {
    const r = [...this.sql.exec(q, ...a)];
    return r[0] || null;
  }
  all(q, ...a) {
    return [...this.sql.exec(q, ...a)];
  }
  // ---------------- users ----------------
  publicUser(u) {
    if (!u) return null;
    return {
      id: u.id,
      name: u.name,
      avatar: u.avatar,
      color: u.color,
      bio: u.bio,
      role: u.role,
      custom: u.custom,
      banner: u.banner,
      created: u.created,
      xp: u.xp || 0,
      status: this.statusOf(u)
    };
  }
  statusOf(u) {
    const online = this.socketsFor(u.id).length > 0;
    if (!online || u.status === "invisible") return "offline";
    return u.status || "online";
  }
  userById(id) {
    return this.one("SELECT * FROM users WHERE id = ?", Number(id));
  }
  isStaff(u) {
    return u && (u.role === "owner" || u.role === "admin");
  }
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
  ipBanned(ip) {
    return !!this.one("SELECT 1 AS x FROM ipbans WHERE ip = ?", ip);
  }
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
    const day = now() - 864e5;
    const recent = this.one("SELECT COUNT(*) AS n FROM users WHERE ip = ? AND created > ?", ipH, day);
    if (recent && recent.n >= 8) return err("Too many new accounts from this network today. Try tomorrow.", 429);
    const salt = randomHex(16);
    const hash = await hashPassword(pass, salt);
    const t = now();
    this.sql.exec(
      "INSERT INTO users(name, pass, salt, avatar, color, created, ip) VALUES(?, ?, ?, ?, ?, ?, ?)",
      name,
      hash,
      salt,
      pick(AVATARS),
      pick(COLORS),
      t,
      ipH
    );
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
    const seen = /* @__PURE__ */ new Map();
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
    const yt = m ? m[1] : /^[A-Za-z0-9_-]{11}$/.test(String(b.url || "")) ? b.url : null;
    if (!yt) return err("Paste a YouTube link.");
    let title = clip(b.title, 100).trim() || "YouTube video";
    if (isBlocked(title, this.env)) return err("That title isn't allowed.");
    const recent = this.one("SELECT COUNT(*) AS n FROM videos WHERE uid = ? AND ts > ?", u.id, now() - 36e5);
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
    const pair2 = new WebSocketPair();
    const [client, server] = Object.values(pair2);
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
    const s = /* @__PURE__ */ new Set();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && a.uid) s.add(a.uid);
    }
    return s;
  }
  sendTo(uid, obj) {
    const s = JSON.stringify(obj);
    for (const ws of this.socketsFor(uid)) {
      try {
        ws.send(s);
      } catch {
      }
    }
  }
  sendWs(ws, obj) {
    try {
      ws.send(JSON.stringify(obj));
    } catch {
    }
  }
  serverMembers(sid) {
    return this.all("SELECT uid FROM members WHERE server = ?", sid).map((r) => r.uid);
  }
  broadcastToServer(sid, obj, onlyUids) {
    const members = new Set(onlyUids || this.serverMembers(sid));
    const s = JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && members.has(a.uid)) {
        try {
          ws.send(s);
        } catch {
        }
      }
    }
  }
  relatedUids(uid) {
    const s = /* @__PURE__ */ new Set([uid]);
    for (const r of this.all("SELECT DISTINCT m2.uid FROM members m1 JOIN members m2 ON m1.server = m2.server WHERE m1.uid = ?", uid)) s.add(r.uid);
    for (const r of this.all("SELECT a, b FROM friends WHERE a = ? OR b = ?", uid, uid)) {
      s.add(r.a);
      s.add(r.b);
    }
    return s;
  }
  broadcastPresence(uid) {
    const u = this.userById(uid);
    if (!u) return;
    const playing = this.socketsFor(uid).map((w) => (w.deserializeAttachment() || {}).playing).find(Boolean) || "";
    const msg = JSON.stringify({ op: "presence", uid, status: this.statusOf(u), playing });
    const rel = this.relatedUids(uid);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && rel.has(a.uid)) {
        try {
          ws.send(msg);
        } catch {
        }
      }
    }
  }
  refreshUser(uid) {
    const u = this.userById(uid);
    if (!u) return;
    const msg = JSON.stringify({ op: "user", user: this.publicUser(u) });
    const rel = this.relatedUids(uid);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && rel.has(a.uid)) {
        try {
          ws.send(msg);
        } catch {
        }
      }
    }
  }
  serverObj(sid, uid) {
    const s = this.one("SELECT * FROM servers WHERE id = ?", sid);
    if (!s) return null;
    const channels = this.all("SELECT id, name, topic, pos, slowmode, kind, category FROM channels WHERE server = ? ORDER BY pos, id", sid);
    const me = uid ? this.one("SELECT role, muted_until, nick FROM members WHERE server = ? AND uid = ?", sid, uid) : null;
    const count = this.one("SELECT COUNT(*) AS n FROM members WHERE server = ?", sid).n;
    return {
      id: s.id,
      name: s.name,
      icon: s.icon,
      color: s.color,
      owner: s.owner,
      public: !!s.public,
      invite: s.invite,
      description: s.description,
      channels,
      myRole: me ? me.role : null,
      mutedUntil: me ? me.muted_until : 0,
      memberCount: count
    };
  }
  readyPayload(u) {
    const servers = this.all("SELECT server FROM members WHERE uid = ? ORDER BY joined", u.id).map((r) => this.serverObj(r.server, u.id)).filter(Boolean);
    const friends = this.all("SELECT * FROM friends WHERE a = ? OR b = ?", u.id, u.id).map((f) => ({
      uid: f.a === u.id ? f.b : f.a,
      status: f.status,
      incoming: f.status === "pending" && f.by !== u.id
    }));
    const dms = this.all("SELECT * FROM dms WHERE a = ? OR b = ? ORDER BY last DESC", u.id, u.id).map((d) => ({ chan: d.chan, uid: d.a === u.id ? d.b : d.a, last: d.last }));
    const blocked = this.all("SELECT target FROM blocks WHERE uid = ?", u.id).map((r) => r.target);
    const users = {};
    for (const id of this.relatedUids(u.id)) {
      const x = this.userById(id);
      if (x) users[id] = this.publicUser(x);
    }
    for (const d of dms) if (!users[d.uid]) {
      const x = this.userById(d.uid);
      if (x) users[d.uid] = this.publicUser(x);
    }
    const playing = {};
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && a.uid && a.playing) playing[a.uid] = a.playing;
    }
    const unread = {};
    const chans = [];
    servers.forEach((s) => s.channels.forEach((c) => chans.push("c" + c.id)));
    dms.forEach((d) => chans.push(d.chan));
    for (const ch of chans) {
      const r = this.one("SELECT last FROM reads WHERE uid = ? AND chan = ?", u.id, ch);
      const last = r ? r.last : 0;
      const n = this.one("SELECT COUNT(*) AS n, MAX(id) AS mx FROM messages WHERE chan = ? AND id > ? AND deleted = 0 AND author != ?", ch, last, u.id);
      if (n && n.n) unread[ch] = Math.min(n.n, 99);
      if (!r && n && n.mx && ch.startsWith("c")) {
        unread[ch] = Math.min(n.n, 5);
      }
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
    if (chan.startsWith("d")) {
      const d = this.one("SELECT a, b FROM dms WHERE chan = ?", chan);
      return d ? [d.a, d.b] : [];
    }
    const c = this.one("SELECT server FROM channels WHERE id = ?", Number(chan.slice(1)));
    return c ? this.serverMembers(c.server) : [];
  }
  sendToUids(uids, obj) {
    const set = new Set(uids);
    const s = JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && set.has(a.uid)) {
        try {
          ws.send(s);
        } catch {
        }
      }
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
    if (this.isStaff(u)) return 4;
    const r = this.memberRole(sid, uid);
    return r == null ? -1 : ROLE_RANK[r] ?? 0;
  }
  rateOk(uid, limit = 6, windowMs = 6e3) {
    const t = now();
    const arr = (this.rate.get(uid) || []).filter((x) => t - x < windowMs);
    if (arr.length >= limit) {
      this.rate.set(uid, arr);
      return false;
    }
    arr.push(t);
    this.rate.set(uid, arr);
    return true;
  }
  async webSocketMessage(ws, raw) {
    const a = ws.deserializeAttachment();
    if (!a || !a.uid) return;
    if (typeof raw !== "string" || raw.length > 8e3) return;
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const u = this.userById(a.uid);
    if (!u || u.banned) {
      this.sendWs(ws, { op: "auth_fail", error: "Banned" });
      try {
        ws.close(4003, "banned");
      } catch {
      }
      return;
    }
    const reply = /* @__PURE__ */ __name((obj) => this.sendWs(ws, { rid: m.rid, ...obj }), "reply");
    const fail = /* @__PURE__ */ __name((text) => reply({ op: "err", error: text }), "fail");
    try {
      const h = this["op_" + m.op];
      if (typeof h !== "function") return fail("Unknown action");
      await h.call(this, u, m, reply, fail, ws);
    } catch (e) {
      fail(e.message || "Error");
    }
  }
  async webSocketClose(ws) {
    this.afterLeave(ws);
  }
  async webSocketError(ws) {
    this.afterLeave(ws);
  }
  afterLeave(ws) {
    const a = ws.deserializeAttachment();
    try {
      ws.close();
    } catch {
    }
    if (a && a.uid) {
      const still = this.ctx.getWebSockets().some((w) => w !== ws && (w.deserializeAttachment() || {}).uid === a.uid && w.readyState === 1);
      if (!still) this.broadcastPresence(a.uid);
    }
  }
  // ---------- ops: messages ----------
  op_ping(u, m, reply) {
    reply({ op: "pong" });
  }
  op_history(u, m, reply, fail) {
    const chan = String(m.chan || "");
    if (!this.canSeeChan(u.id, chan)) return fail("You can't see that channel.");
    const before = Number(m.before) || 1e15;
    const rows = this.all("SELECT * FROM messages WHERE chan = ? AND id < ? ORDER BY id DESC LIMIT ?", chan, before, PAGE).reverse();
    const msgs = rows.map((r) => this.msgObj(r));
    const users = {};
    for (const r of rows) if (!users[r.author] && r.author) {
      const x = this.userById(r.author);
      if (x) users[r.author] = this.publicUser(x);
    }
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
    for (const r of rows) if (!users[r.author] && r.author) {
      const x = this.userById(r.author);
      if (x) users[r.author] = this.publicUser(x);
    }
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
      if (mem && mem.muted_until > now() && !this.isStaff(u)) return fail("You're timed out in this server for " + Math.ceil((mem.muted_until - now()) / 6e4) + " more min.");
      if (c.kind === "announce" && this.rank(sid, u.id) < 1) return fail("Only mods can post in this channel.");
      if (c.slowmode && this.rank(sid, u.id) < 1) {
        const k = u.id + ":" + chan, last = this.lastSent.get(k) || 0;
        if (now() - last < c.slowmode * 1e3) return fail(`Slowmode is on. Wait ${Math.ceil((c.slowmode * 1e3 - (now() - last)) / 1e3)}s.`);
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
    const blockers = new Set(this.all("SELECT uid FROM blocks WHERE target = ?", u.id).map((r) => r.uid));
    recips = recips.filter((x) => !blockers.has(x));
    this.sendToUids(recips, { op: "msg", msg, user: this.publicUser(u), server: sid });
    reply({ op: "sent", id: row.id, nonce: m.nonce });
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
    if (!this.rateOk("r" + u.id, 12, 6e3)) return;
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
    if (m.avatar != null) {
      const av = String(m.avatar);
      if ([...av].length <= 2 && av.length <= 8) {
        sets.push("avatar = ?");
        vals.push(av);
      }
    }
    if (m.color != null && /^#[0-9a-fA-F]{6}$/.test(m.color)) {
      sets.push("color = ?");
      vals.push(m.color);
    }
    if (m.banner != null && /^(#[0-9a-fA-F]{6})?$/.test(m.banner)) {
      sets.push("banner = ?");
      vals.push(m.banner);
    }
    if (m.bio != null) {
      const b = clip(m.bio, 190);
      if (isBlocked(b, this.env) || badLink(b)) return fail("That bio isn't allowed.");
      sets.push("bio = ?");
      vals.push(b);
    }
    if (m.custom != null) {
      const c = clip(m.custom, 60);
      if (isBlocked(c, this.env) || badLink(c)) return fail("That status isn't allowed.");
      sets.push("custom = ?");
      vals.push(c);
    }
    if (m.status != null && STATUSES.includes(m.status)) {
      sets.push("status = ?");
      vals.push(m.status);
    }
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
    const playing = this.socketsFor(x.id).map((w) => (w.deserializeAttachment() || {}).playing).find(Boolean) || "";
    reply({
      op: "user_info",
      user: this.publicUser(x),
      mutual,
      friend: f ? { status: f.status, incoming: f.status === "pending" && f.by !== u.id } : null,
      blocked: !!this.one("SELECT 1 AS x FROM blocks WHERE uid = ? AND target = ?", u.id, x.id),
      playing
    });
  }
  // ---------- ops: friends & DMs ----------
  areFriends(a, b) {
    const f = this.one("SELECT status FROM friends WHERE a = ? AND b = ?", ...pair(a, b));
    return f && f.status === "accepted";
  }
  isBlockedBy(a, b) {
    return !!this.one("SELECT 1 AS x FROM blocks WHERE (uid = ? AND target = ?) OR (uid = ? AND target = ?)", b, a, a, b);
  }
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
    if (!this.rateOk("f" + u.id, 10, 6e4)) return fail("Too many friend requests. Wait a minute.");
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
  op_explore(u, m, reply) {
    reply({ op: "explore", servers: this.exploreList() });
  }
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
    this.sql.exec(
      "INSERT INTO servers(name, icon, color, owner, public, invite, description, created) VALUES(?, ?, ?, ?, ?, ?, ?, ?)",
      name,
      icon,
      color,
      u.id,
      m.public ? 1 : 0,
      invite,
      desc,
      now()
    );
    const sid = this.one("SELECT last_insert_rowid() AS id").id;
    this.sql.exec("INSERT INTO members(server, uid, role, joined) VALUES(?, ?, 'owner', ?)", sid, u.id, now());
    [["general", "Text channels"], ["games", "Text channels"], ["memes", "Text channels"]].forEach((c, i) => this.sql.exec("INSERT INTO channels(server, name, pos, category) VALUES(?, ?, ?, ?)", sid, c[0], i, c[1]));
    const s = this.serverObj(sid, u.id);
    this.sendTo(u.id, { op: "server", server: s });
    reply({ op: "server_created", server: s });
  }
  op_server_join(u, m, reply, fail) {
    let s = null;
    if (m.invite) s = this.one("SELECT * FROM servers WHERE invite = ?", String(m.invite).toLowerCase().replace(/^.*\//, "").trim());
    else if (m.id) {
      s = this.one("SELECT * FROM servers WHERE id = ?", Number(m.id));
      if (s && !s.public) s = null;
    }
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
    for (const id of this.serverMembers(s.id)) {
      const x = this.userById(id);
      if (x) users[id] = this.publicUser(x);
    }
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
    const icon = m.icon != null ? [...String(m.icon)].slice(0, 2).join("") || s.icon : s.icon;
    const color = /^#[0-9a-fA-F]{6}$/.test(m.color || "") ? m.color : s.color;
    const pub = m.public != null ? m.public ? 1 : 0 : s.public;
    let invite = s.invite;
    if (m.newInvite) {
      invite = randomCode(7).toLowerCase();
    }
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
    if (!s || s.owner !== u.id && !this.isStaff(u)) return fail("Only the owner can delete this server.");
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
    for (const r of rows) {
      const x = this.userById(r.uid);
      if (x) users[r.uid] = this.publicUser(x);
      if (s.owner === r.uid) r.role = "owner";
    }
    const playing = {};
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && a.uid && a.playing) playing[a.uid] = a.playing;
    }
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
      this.sql.exec("UPDATE members SET muted_until = ? WHERE server = 1 AND uid = ?", now() + 3650 * 864e5, t);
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
    this.sql.exec("UPDATE members SET muted_until = ? WHERE server = ? AND uid = ?", mins ? now() + mins * 6e4 : 0, sid, t);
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
    this.sql.exec(
      "INSERT INTO channels(server, name, topic, pos, kind, category) VALUES(?, ?, ?, ?, ?, ?)",
      sid,
      name,
      clip(m.topic, 120),
      (n.p || 0) + 1,
      m.kind === "announce" ? "announce" : "text",
      clip(m.category, 30) || "Text channels"
    );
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
      for (const ws of this.socketsFor(t.id)) {
        this.sendWs(ws, { op: "auth_fail", error: "Banned" });
        try {
          ws.close(4003, "banned");
        } catch {
        }
      }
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
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(s);
      } catch {
      }
    }
    this.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES('banner', ?)", JSON.stringify({ text, ts: now() }));
  }
};

// src/rooms.js
import { DurableObject as DurableObject2 } from "cloudflare:workers";
var COLORS2 = ["#ff5c5c", "#4da3ff", "#5be37d", "#ffcf3f", "#c77dff", "#ff8c42", "#3fe0d0", "#ff66c4", "#a3e635", "#f472b6", "#60a5fa", "#fbbf24", "#34d399", "#e879f9", "#fb7185", "#94a3b8"];
var GameRoom = class extends DurableObject2 {
  static {
    __name(this, "GameRoom");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.msgCount = /* @__PURE__ */ new Map();
  }
  players() {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && a.id && ws.readyState === 1) out.push({ ws, ...a });
    }
    return out;
  }
  async meta() {
    return await this.ctx.storage.get("meta") || null;
  }
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname.endsWith("/info")) {
      const meta2 = await this.meta();
      const ps2 = this.players();
      return json({ ok: true, exists: ps2.length > 0, meta: meta2, players: ps2.map((p) => ({ id: p.id, name: p.name })) });
    }
    if (req.headers.get("Upgrade") !== "websocket") return err("expected websocket", 426);
    const code = url.searchParams.get("code") || "";
    const game = clip(url.searchParams.get("game") || "game", 40).replace(/[^\w.\-]/g, "");
    let name = cleanGuestName(url.searchParams.get("name")) || "Player";
    name = maskText(name, this.env);
    let meta = await this.meta();
    const ps = this.players();
    if (!meta || ps.length === 0) {
      meta = { code, game, max: 8, public: url.searchParams.get("public") !== "0", started: false, mode: "", title: "", created: now() };
      await this.ctx.storage.put("meta", meta);
      await this.ctx.storage.delete("state");
      await this.ctx.storage.delete("host");
      await this.ctx.storage.delete("seq");
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    if (meta.game !== game) {
      server.send(JSON.stringify({ t: "error", msg: `That room is playing ${meta.game}, not this game.`, fatal: true }));
      server.close(4e3, "wrong game");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (ps.length >= meta.max) {
      server.send(JSON.stringify({ t: "error", msg: "That room is full.", fatal: true }));
      server.close(4e3, "full");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (meta.locked && ps.length > 0) {
      server.send(JSON.stringify({ t: "error", msg: "That room is locked by the host.", fatal: true }));
      server.close(4e3, "locked");
      return new Response(null, { status: 101, webSocket: client });
    }
    const taken = new Set(ps.map((p) => p.name.toLowerCase()));
    let base = name, n = 2;
    while (taken.has(name.toLowerCase())) name = base.slice(0, 15) + n++;
    let seq = (await this.ctx.storage.get("seq") || 0) + 1;
    await this.ctx.storage.put("seq", seq);
    const usedColors = new Set(ps.map((p) => p.color));
    const color = COLORS2.find((c) => !usedColors.has(c)) || COLORS2[seq % COLORS2.length];
    const me = { id: "p" + seq, name, color, joined: now(), uid: Number(url.searchParams.get("uid")) || 0 };
    server.serializeAttachment(me);
    let host = await this.ctx.storage.get("host");
    if (!host || !ps.some((p) => p.id === host)) {
      host = me.id;
      await this.ctx.storage.put("host", host);
    }
    const state = await this.ctx.storage.get("state") || {};
    server.send(JSON.stringify({
      t: "welcome",
      you: me,
      host,
      meta,
      state,
      players: ps.map((p) => ({ id: p.id, name: p.name, color: p.color })).concat([{ id: me.id, name: me.name, color: me.color }])
    }));
    this.broadcast({ t: "join", p: { id: me.id, name: me.name, color: me.color } }, server);
    this.ctx.waitUntil(this.report());
    return new Response(null, { status: 101, webSocket: client });
  }
  broadcast(obj, except) {
    const s = typeof obj === "string" ? obj : JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) if (ws !== except && ws.readyState === 1) {
      try {
        ws.send(s);
      } catch {
      }
    }
  }
  async report() {
    try {
      const meta = await this.meta();
      if (!meta) return;
      const ps = this.players();
      const host = await this.ctx.storage.get("host");
      const hostP = ps.find((p) => p.id === host);
      const body = ps.length === 0 ? { code: meta.code, closed: true } : {
        code: meta.code,
        game: meta.game,
        players: ps.length,
        max: meta.max,
        public: !!meta.public && !meta.locked,
        started: !!meta.started,
        mode: meta.mode || "",
        title: meta.title || "",
        host: hostP ? hostP.name : ""
      };
      const stub = this.env.LOBBY.get(this.env.LOBBY.idFromName("main"));
      await stub.fetch("https://lobby/update", { method: "POST", body: JSON.stringify(body) });
    } catch (e) {
    }
  }
  async webSocketMessage(ws, raw) {
    const me = ws.deserializeAttachment();
    if (!me) return;
    if (typeof raw !== "string") return;
    if (raw.length > 32768) return;
    const sec = Math.floor(Date.now() / 1e3);
    const mc = this.msgCount.get(me.id);
    if (mc && mc.s === sec) {
      if (++mc.n > 120) return;
    } else this.msgCount.set(me.id, { s: sec, n: 1 });
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const host = await this.ctx.storage.get("host");
    switch (m.t) {
      case "b":
        this.broadcast({ t: "b", f: me.id, d: m.d }, ws);
        break;
      case "a":
        this.broadcast({ t: "b", f: me.id, d: m.d });
        break;
      case "h": {
        const hp = this.players().find((p) => p.id === host);
        if (hp) try {
          hp.ws.send(JSON.stringify({ t: "h", f: me.id, d: m.d }));
        } catch {
        }
        break;
      }
      case "to": {
        const tp = this.players().find((p) => p.id === m.p);
        if (tp) try {
          tp.ws.send(JSON.stringify({ t: "to", f: me.id, d: m.d }));
        } catch {
        }
        break;
      }
      case "s": {
        const k = String(m.k || "").slice(0, 40);
        if (!k) break;
        const state = await this.ctx.storage.get("state") || {};
        if (m.v === null || m.v === void 0) delete state[k];
        else state[k] = m.v;
        if (JSON.stringify(state).length > 1e5) break;
        await this.ctx.storage.put("state", state);
        this.broadcast({ t: "s", k, v: m.v ?? null, f: me.id });
        break;
      }
      case "meta": {
        if (me.id !== host) break;
        const meta = await this.meta() || {};
        if (m.max != null) meta.max = Math.max(1, Math.min(16, Number(m.max) || 8));
        if (m.public != null) meta.public = !!m.public;
        if (m.started != null) meta.started = !!m.started;
        if (m.locked != null) meta.locked = !!m.locked;
        if (m.mode != null) meta.mode = clip(m.mode, 30);
        if (m.title != null) meta.title = maskText(clip(m.title, 40), this.env);
        await this.ctx.storage.put("meta", meta);
        this.broadcast({ t: "meta", meta });
        this.ctx.waitUntil(this.report());
        break;
      }
      case "chat": {
        let text = clip(String(m.text || "").trim(), 200);
        if (!text) break;
        if (badLink(text)) text = "[link removed]";
        text = maskText(text, this.env);
        this.broadcast({ t: "chat", f: me.id, name: me.name, color: me.color, text });
        break;
      }
      case "kick": {
        if (me.id !== host) break;
        const tp = this.players().find((p) => p.id === m.p);
        if (tp) {
          try {
            tp.ws.send(JSON.stringify({ t: "error", msg: "The host removed you from the room.", fatal: true }));
            tp.ws.close(4e3, "kicked");
          } catch {
          }
        }
        break;
      }
      case "givehost": {
        if (me.id !== host) break;
        const tp = this.players().find((p) => p.id === m.p);
        if (tp) {
          await this.ctx.storage.put("host", tp.id);
          this.broadcast({ t: "host", id: tp.id });
          this.ctx.waitUntil(this.report());
        }
        break;
      }
      case "ping":
        try {
          ws.send(JSON.stringify({ t: "pong", c: m.c, now: Date.now() }));
        } catch {
        }
        break;
    }
  }
  async webSocketClose(ws) {
    await this.left(ws);
  }
  async webSocketError(ws) {
    await this.left(ws);
  }
  async left(ws) {
    const me = ws.deserializeAttachment();
    try {
      ws.close();
    } catch {
    }
    if (!me) return;
    const rest = this.players().filter((p) => p.ws !== ws);
    let host = await this.ctx.storage.get("host");
    if (host === me.id) {
      const next = rest.sort((a, b) => a.joined - b.joined)[0];
      host = next ? next.id : null;
      await this.ctx.storage.put("host", host);
    }
    this.broadcast({ t: "leave", id: me.id, host }, ws);
    if (rest.length === 0) {
      const meta = await this.meta();
      await this.ctx.storage.deleteAll();
      const stub = this.env.LOBBY.get(this.env.LOBBY.idFromName("main"));
      if (meta) try {
        await stub.fetch("https://lobby/update", { method: "POST", body: JSON.stringify({ code: meta.code, closed: true }) });
      } catch {
      }
    } else {
      this.ctx.waitUntil(this.report());
    }
  }
};
var Lobby = class extends DurableObject2 {
  static {
    __name(this, "Lobby");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, game TEXT, players INTEGER, max INTEGER, public INTEGER,
      started INTEGER, mode TEXT, title TEXT, host TEXT, updated INTEGER)`);
  }
  prune() {
    this.sql.exec("DELETE FROM rooms WHERE updated < ?", now() - 45 * 6e4);
  }
  list(game) {
    this.prune();
    const q = game ? [...this.sql.exec("SELECT * FROM rooms WHERE public = 1 AND players > 0 AND game = ? ORDER BY started, players DESC, updated DESC LIMIT 100", game)] : [...this.sql.exec("SELECT * FROM rooms WHERE public = 1 AND players > 0 ORDER BY players DESC, updated DESC LIMIT 200")];
    return q;
  }
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/update") {
      const b = await req.json();
      if (!b.code) return json({ ok: true });
      if (b.closed) this.sql.exec("DELETE FROM rooms WHERE code = ?", b.code);
      else this.sql.exec(`INSERT OR REPLACE INTO rooms(code, game, players, max, public, started, mode, title, host, updated)
        VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, b.code, b.game, b.players, b.max, b.public ? 1 : 0, b.started ? 1 : 0, b.mode || "", b.title || "", b.host || "", now());
      return json({ ok: true });
    }
    if (url.pathname === "/api/rooms") {
      const rooms = this.list(url.searchParams.get("game"));
      const counts = {};
      for (const r of this.list(null)) counts[r.game] = (counts[r.game] || 0) + r.players;
      return json({ ok: true, rooms, counts });
    }
    if (url.pathname === "/api/quickmatch") {
      const game = url.searchParams.get("game") || "";
      const r = this.list(game).find((x) => !x.started && x.players < x.max);
      return json({ ok: true, code: r ? r.code : null });
    }
    return err("Not found", 404);
  }
};

// src/index.js
var GAME_ID = /^[\w.\-]{1,60}$/;
async function whoami(env, token) {
  if (!token) return null;
  const hub = env.HUB.get(env.HUB.idFromName("main"));
  const r = await hub.fetch("https://hub/internal/whoami?token=" + encodeURIComponent(token));
  const j = await r.json();
  return j.user;
}
__name(whoami, "whoami");
function bearer(req) {
  const h = req.headers.get("authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7) : "";
}
__name(bearer, "bearer");
var hits = /* @__PURE__ */ new Map();
function throttle(key, limit, ms) {
  const t = Date.now();
  const arr = (hits.get(key) || []).filter((x) => t - x < ms);
  if (arr.length >= limit) {
    hits.set(key, arr);
    return false;
  }
  arr.push(t);
  hits.set(key, arr);
  if (hits.size > 5e3) hits.clear();
  return true;
}
__name(throttle, "throttle");
var src_default = {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const p = url.pathname;
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    try {
      if (p === "/chat") {
        if (req.headers.get("Upgrade") !== "websocket") return err("expected websocket", 426);
        return env.HUB.get(env.HUB.idFromName("main")).fetch(req);
      }
      const rm = p.match(/^\/room\/([A-Za-z0-9]{3,10})(\/info)?$/);
      if (rm) {
        const code = rm[1].toUpperCase();
        const u = new URL(req.url);
        u.searchParams.set("code", code);
        const stub = env.ROOM.get(env.ROOM.idFromName(code));
        if (rm[2]) return stub.fetch("https://room/info");
        if (req.headers.get("Upgrade") !== "websocket") return err("expected websocket", 426);
        return stub.fetch(new Request(u.toString(), req));
      }
      if (p === "/api/rooms" || p === "/api/quickmatch") {
        return env.LOBBY.get(env.LOBBY.idFromName("main")).fetch(req);
      }
      if (p.startsWith("/api/auth/") || p === "/api/me" || p === "/api/owner/claim" || p.startsWith("/api/users/") || p === "/api/online" || p.startsWith("/api/videos") || p === "/api/servers/public") {
        return env.HUB.get(env.HUB.idFromName("main")).fetch(req);
      }
      const db = env.DB;
      const ipH = await sha256("v|" + ipOf(req));
      if (p === "/api/play" && req.method === "POST") {
        const b = await readJson(req);
        const game = String(b.game || "");
        if (!GAME_ID.test(game)) return err("Bad game");
        if (!throttle("play" + ipH + game, 3, 6e5)) return json({ ok: true });
        await db.prepare("INSERT INTO plays(game, n, last) VALUES(?, 1, ?) ON CONFLICT(game) DO UPDATE SET n = n + 1, last = excluded.last").bind(game, now()).run();
        return json({ ok: true });
      }
      if (p === "/api/rate" && req.method === "POST") {
        const b = await readJson(req);
        const game = String(b.game || "");
        const stars = Math.round(Number(b.stars));
        if (!GAME_ID.test(game) || !(stars >= 1 && stars <= 5)) return err("Bad rating");
        await db.prepare("INSERT OR REPLACE INTO ratings(game, voter, stars, ts) VALUES(?, ?, ?, ?)").bind(game, ipH, stars, now()).run();
        const r = await db.prepare("SELECT AVG(stars) AS avg, COUNT(*) AS n FROM ratings WHERE game = ?").bind(game).first();
        return json({ ok: true, avg: r.avg, n: r.n });
      }
      if (p === "/api/stats") {
        const plays = await db.prepare("SELECT game, n FROM plays ORDER BY n DESC LIMIT 1000").all();
        const ratings = await db.prepare("SELECT game, AVG(stars) AS avg, COUNT(*) AS n FROM ratings GROUP BY game").all();
        const mine = await db.prepare("SELECT game, stars FROM ratings WHERE voter = ?").bind(ipH).all();
        const out = { plays: {}, ratings: {}, mine: {} };
        for (const r of plays.results) out.plays[r.game] = r.n;
        for (const r of ratings.results) out.ratings[r.game] = { avg: Math.round(r.avg * 10) / 10, n: r.n };
        for (const r of mine.results) out.mine[r.game] = r.stars;
        return json({ ok: true, ...out }, 200, { "cache-control": "public, max-age=30" });
      }
      if (p === "/api/score" && req.method === "POST") {
        const b = await readJson(req);
        const game = String(b.game || "");
        const score = Number(b.score);
        if (!GAME_ID.test(game) || !isFinite(score) || Math.abs(score) > 1e12) return err("Bad score");
        if (!throttle("score" + ipH, 20, 6e4)) return err("Too many scores, slow down", 429);
        const user = await whoami(env, bearer(req));
        let name = user ? user.name : cleanGuestName(b.name) || "Guest";
        if (isBlocked(name, env)) name = "Guest";
        const board = clip(String(b.board || ""), 30).replace(/[^\w\-]/g, "");
        await db.prepare("INSERT INTO scores(game, board, name, uid, score, ts) VALUES(?, ?, ?, ?, ?, ?)").bind(game, board, name, user ? user.id : 0, score, now()).run();
        const better = await db.prepare("SELECT COUNT(*) AS n FROM scores WHERE game = ? AND board = ? AND score > ?").bind(game, board, score).first();
        return json({ ok: true, rank: better.n + 1 });
      }
      if (p === "/api/scores") {
        const game = url.searchParams.get("game") || "";
        const board = (url.searchParams.get("board") || "").replace(/[^\w\-]/g, "");
        const asc = url.searchParams.get("order") === "asc";
        const lim = Math.min(100, Number(url.searchParams.get("limit")) || 20);
        if (!GAME_ID.test(game)) return err("Bad game");
        const agg = asc ? "MIN" : "MAX";
        const ord = asc ? "ASC" : "DESC";
        const rows = await db.prepare(`SELECT name, ${agg}(score) AS score, MAX(ts) AS ts FROM scores WHERE game = ? AND board = ? GROUP BY name ORDER BY score ${ord} LIMIT ?`).bind(game, board, lim).all();
        return json({ ok: true, scores: rows.results });
      }
      if (p === "/api/leaderboards") {
        const rows = await db.prepare("SELECT game, board, COUNT(*) AS n, MAX(score) AS best FROM scores GROUP BY game, board ORDER BY n DESC LIMIT 100").all();
        return json({ ok: true, boards: rows.results });
      }
      if (p === "/api/comments") {
        const game = String(url.searchParams.get("game") || "");
        if (req.method === "GET") {
          if (!GAME_ID.test(game)) return err("Bad game");
          const rows = await db.prepare("SELECT id, name, text, stars, ts FROM comments WHERE game = ? AND hidden = 0 ORDER BY id DESC LIMIT 60").bind(game).all();
          return json({ ok: true, comments: rows.results });
        }
        if (req.method === "POST") {
          const user = await whoami(env, bearer(req));
          if (!user) return err("Sign in to comment", 401);
          const b = await readJson(req);
          const g = String(b.game || "");
          let text = clip(String(b.text || "").trim(), 400);
          if (!GAME_ID.test(g) || !text) return err("Write something first");
          if (badLink(text)) return err("Links aren't allowed in comments");
          text = maskText(text, env);
          if (!throttle("c" + user.id, 5, 3e5)) return err("You're commenting too fast", 429);
          const stars = Math.max(0, Math.min(5, Math.round(Number(b.stars) || 0)));
          await db.prepare("INSERT INTO comments(game, uid, name, text, stars, ts) VALUES(?, ?, ?, ?, ?, ?)").bind(g, user.id, user.name, text, stars, now()).run();
          return json({ ok: true });
        }
        if (req.method === "DELETE") {
          const user = await whoami(env, bearer(req));
          if (!user) return err("Sign in first", 401);
          const id = Number(url.searchParams.get("id"));
          const c = await db.prepare("SELECT uid FROM comments WHERE id = ?").bind(id).first();
          if (!c) return err("Not found", 404);
          if (c.uid !== user.id && user.role !== "owner" && user.role !== "admin") return err("Not yours", 403);
          await db.prepare("UPDATE comments SET hidden = 1 WHERE id = ?").bind(id).run();
          return json({ ok: true });
        }
      }
      if (p === "/" || p === "/health") return json({ ok: true, service: "i3hub", time: (/* @__PURE__ */ new Date()).toISOString() });
      return err("Not found", 404);
    } catch (e) {
      return err(e.message || "Server error", 500);
    }
  }
};

// ../../../hubtest/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../../hubtest/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-fwsOb0/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// ../../../hubtest/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-fwsOb0/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  GameRoom,
  Hub,
  Lobby,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
