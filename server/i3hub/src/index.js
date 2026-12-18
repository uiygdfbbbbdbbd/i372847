// i3hub: backend for the i372847 games site.
//  - /chat               Discord-style chat (WebSocket, Hub Durable Object)
//  - /room/CODE          multiplayer game room relay (WebSocket, GameRoom Durable Object)
//  - /api/rooms          public room list and quick match (Lobby Durable Object)
//  - /api/play, /api/rate, /api/stats, /api/score(s), /api/comments   (D1 database)
//  - /api/auth/*, /api/me, /api/videos ...                          (Hub)
import { Hub } from "./hub.js";
import { GameRoom, Lobby } from "./rooms.js";
import { CORS, json, err, readJson, sha256, ipOf, clip, isBlocked, maskText, badLink, cleanGuestName, now } from "./shared.js";

export { Hub, GameRoom, Lobby };

const GAME_ID = /^[\w.\-]{1,60}$/;

async function whoami(env, token) {
  if (!token) return null;
  const hub = env.HUB.get(env.HUB.idFromName("main"));
  const r = await hub.fetch("https://hub/internal/whoami?token=" + encodeURIComponent(token));
  const j = await r.json();
  return j.user;
}

function bearer(req) {
  const h = req.headers.get("authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7) : "";
}

// in-memory per-isolate throttle (best effort)
const hits = new Map();
function throttle(key, limit, ms) {
  const t = Date.now();
  const arr = (hits.get(key) || []).filter((x) => t - x < ms);
  if (arr.length >= limit) { hits.set(key, arr); return false; }
  arr.push(t); hits.set(key, arr);
  if (hits.size > 5000) hits.clear();
  return true;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const p = url.pathname;
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

    try {
      // ---- realtime ----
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

      // ---- hub (accounts, chat data, videos) ----
      if (p.startsWith("/api/auth/") || p === "/api/me" || p === "/api/owner/claim" || p.startsWith("/api/users/") ||
          p === "/api/online" || p.startsWith("/api/videos") || p === "/api/servers/public") {
        return env.HUB.get(env.HUB.idFromName("main")).fetch(req);
      }

      // ---- D1: plays, ratings, scores, comments ----
      const db = env.DB;
      const ipH = await sha256("v|" + ipOf(req));

      if (p === "/api/play" && req.method === "POST") {
        const b = await readJson(req);
        const game = String(b.game || "");
        if (!GAME_ID.test(game)) return err("Bad game");
        if (!throttle("play" + ipH + game, 3, 600000)) return json({ ok: true });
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
        if (!throttle("score" + ipH, 20, 60000)) return err("Too many scores, slow down", 429);
        const user = await whoami(env, bearer(req));
        let name = user ? user.name : cleanGuestName(b.name) || "Guest";
        if (isBlocked(name, env)) name = "Guest";
        const board = clip(String(b.board || ""), 30).replace(/[^\w\-]/g, "");
        await db.prepare("INSERT INTO scores(game, board, name, uid, score, ts) VALUES(?, ?, ?, ?, ?, ?)")
          .bind(game, board, name, user ? user.id : 0, score, now()).run();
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
        const rows = await db.prepare(`SELECT name, ${agg}(score) AS score, MAX(ts) AS ts FROM scores WHERE game = ? AND board = ? GROUP BY name ORDER BY score ${ord} LIMIT ?`)
          .bind(game, board, lim).all();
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
          if (!throttle("c" + user.id, 5, 300000)) return err("You're commenting too fast", 429);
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

      if (p === "/" || p === "/health") return json({ ok: true, service: "i3hub", time: new Date().toISOString() });
      return err("Not found", 404);
    } catch (e) {
      return err(e.message || "Server error", 500);
    }
  },
};
