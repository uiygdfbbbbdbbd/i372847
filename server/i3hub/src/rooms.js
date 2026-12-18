// Multiplayer game rooms and the public room list.
import { DurableObject } from "cloudflare:workers";
import { json, err, now, maskText, badLink, cleanGuestName, clip } from "./shared.js";

const COLORS = ["#ff5c5c", "#4da3ff", "#5be37d", "#ffcf3f", "#c77dff", "#ff8c42", "#3fe0d0", "#ff66c4", "#a3e635", "#f472b6", "#60a5fa", "#fbbf24", "#34d399", "#e879f9", "#fb7185", "#94a3b8"];

// One DO per room code. It relays messages between players and keeps a small shared state.
export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.msgCount = new Map();
  }

  players() {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && a.id && ws.readyState === 1) out.push({ ws, ...a });
    }
    return out;
  }

  async meta() { return (await this.ctx.storage.get("meta")) || null; }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname.endsWith("/info")) {
      const meta = await this.meta();
      const ps = this.players();
      return json({ ok: true, exists: ps.length > 0, meta, players: ps.map((p) => ({ id: p.id, name: p.name })) });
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
      await this.setHost(null);
      await this.ctx.storage.delete("seq");
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    if (meta.game !== game) {
      server.send(JSON.stringify({ t: "error", msg: `That room is playing ${meta.game}, not this game.`, fatal: true }));
      server.close(4000, "wrong game");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (ps.length >= meta.max) {
      server.send(JSON.stringify({ t: "error", msg: "That room is full.", fatal: true }));
      server.close(4000, "full");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (meta.locked && ps.length > 0) {
      server.send(JSON.stringify({ t: "error", msg: "That room is locked by the host.", fatal: true }));
      server.close(4000, "locked");
      return new Response(null, { status: 101, webSocket: client });
    }
    // unique names
    const taken = new Set(ps.map((p) => p.name.toLowerCase()));
    let base = name, n = 2;
    while (taken.has(name.toLowerCase())) name = base.slice(0, 15) + n++;
    let seq = ((await this.ctx.storage.get("seq")) || 0) + 1;
    await this.ctx.storage.put("seq", seq);
    const usedColors = new Set(ps.map((p) => p.color));
    const color = COLORS.find((c) => !usedColors.has(c)) || COLORS[seq % COLORS.length];
    const me = { id: "p" + seq, name, color, joined: now(), uid: Number(url.searchParams.get("uid")) || 0 };
    server.serializeAttachment(me);
    let host = await this.getHost();
    if (!host || !ps.some((p) => p.id === host)) { host = me.id; await this.setHost(host); }
    const state = (await this.ctx.storage.get("state")) || {};
    server.send(JSON.stringify({ t: "welcome", you: me, host, meta, state,
      players: ps.map((p) => ({ id: p.id, name: p.name, color: p.color })).concat([{ id: me.id, name: me.name, color: me.color }]) }));
    this.broadcast({ t: "join", p: { id: me.id, name: me.name, color: me.color } }, server);
    this.ctx.waitUntil(this.report());
    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(obj, except) {
    const s = typeof obj === "string" ? obj : JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) if (ws !== except && ws.readyState === 1) { try { ws.send(s); } catch {} }
  }

  async report() {
    try {
      const meta = await this.meta();
      if (!meta) return;
      const ps = this.players();
      const host = await this.getHost();
      const hostP = ps.find((p) => p.id === host);
      const body = ps.length === 0 ? { code: meta.code, closed: true } : {
        code: meta.code, game: meta.game, players: ps.length, max: meta.max, public: !!meta.public && !meta.locked,
        started: !!meta.started, mode: meta.mode || "", title: meta.title || "", host: hostP ? hostP.name : "",
      };
      const stub = this.env.LOBBY.get(this.env.LOBBY.idFromName("main"));
      await stub.fetch("https://lobby/update", { method: "POST", body: JSON.stringify(body) });
    } catch (e) {}
  }

  async getHost() {
    if (this._host === undefined) this._host = (await this.ctx.storage.get("host")) || null;
    return this._host;
  }
  async setHost(id) {
    this._host = id || null;
    if (id) await this.ctx.storage.put("host", id); else await this.ctx.storage.delete("host");
  }

  async webSocketMessage(ws, raw) {
    const me = ws.deserializeAttachment();
    if (!me) return;
    if (typeof raw !== "string") return;
    if (raw.length > 32768) return;
    // simple flood control: 120 messages per second per player
    const sec = Math.floor(Date.now() / 1000);
    const mc = this.msgCount.get(me.id);
    if (mc && mc.s === sec) { if (++mc.n > 120) return; } else this.msgCount.set(me.id, { s: sec, n: 1 });
    let m; try { m = JSON.parse(raw); } catch { return; }
    const host = await this.getHost();
    switch (m.t) {
      case "b": // broadcast to everyone else
        this.broadcast({ t: "b", f: me.id, d: m.d }, ws);
        break;
      case "a": // broadcast to everyone including me
        this.broadcast({ t: "b", f: me.id, d: m.d });
        break;
      case "h": { // to host only
        const hp = this.players().find((p) => p.id === host);
        if (hp) try { hp.ws.send(JSON.stringify({ t: "h", f: me.id, d: m.d })); } catch {}
        break;
      }
      case "to": { // to one player
        const tp = this.players().find((p) => p.id === m.p);
        if (tp) try { tp.ws.send(JSON.stringify({ t: "to", f: me.id, d: m.d })); } catch {}
        break;
      }
      case "s": { // shared state key
        const k = String(m.k || "").slice(0, 40);
        if (!k) break;
        const state = (await this.ctx.storage.get("state")) || {};
        if (m.v === null || m.v === undefined) delete state[k]; else state[k] = m.v;
        if (JSON.stringify(state).length > 100000) break;
        await this.ctx.storage.put("state", state);
        this.broadcast({ t: "s", k, v: m.v ?? null, f: me.id });
        break;
      }
      case "meta": { // host changes room settings
        if (me.id !== host) break;
        const meta = (await this.meta()) || {};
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
        if (tp) { try { tp.ws.send(JSON.stringify({ t: "error", msg: "The host removed you from the room.", fatal: true })); tp.ws.close(4000, "kicked"); } catch {} }
        break;
      }
      case "givehost": {
        if (me.id !== host) break;
        const tp = this.players().find((p) => p.id === m.p);
        if (tp) { await this.setHost(tp.id); this.broadcast({ t: "host", id: tp.id }); this.ctx.waitUntil(this.report()); }
        break;
      }
      case "ping":
        try { ws.send(JSON.stringify({ t: "pong", c: m.c, now: Date.now() })); } catch {}
        break;
    }
  }

  async webSocketClose(ws) { await this.left(ws); }
  async webSocketError(ws) { await this.left(ws); }

  async left(ws) {
    const me = ws.deserializeAttachment();
    try { ws.close(); } catch {}
    if (!me) return;
    const rest = this.players().filter((p) => p.ws !== ws);
    let host = await this.getHost();
    if (host === me.id) {
      const next = rest.sort((a, b) => a.joined - b.joined)[0];
      host = next ? next.id : null;
      await this.setHost(host);
    }
    this.broadcast({ t: "leave", id: me.id, host }, ws);
    if (rest.length === 0) {
      const meta = await this.meta();
      await this.ctx.storage.deleteAll();
      this._host = null;
      const stub = this.env.LOBBY.get(this.env.LOBBY.idFromName("main"));
      if (meta) try { await stub.fetch("https://lobby/update", { method: "POST", body: JSON.stringify({ code: meta.code, closed: true }) }); } catch {}
    } else {
      this.ctx.waitUntil(this.report());
    }
  }
}

// Keeps the list of public rooms so people can browse and quick-match.
export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, game TEXT, players INTEGER, max INTEGER, public INTEGER,
      started INTEGER, mode TEXT, title TEXT, host TEXT, updated INTEGER)`);
  }
  prune() { this.sql.exec("DELETE FROM rooms WHERE updated < ?", now() - 45 * 60000); }
  list(game) {
    this.prune();
    const q = game
      ? [...this.sql.exec("SELECT * FROM rooms WHERE public = 1 AND players > 0 AND game = ? ORDER BY started, players DESC, updated DESC LIMIT 100", game)]
      : [...this.sql.exec("SELECT * FROM rooms WHERE public = 1 AND players > 0 ORDER BY players DESC, updated DESC LIMIT 200")];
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
}
