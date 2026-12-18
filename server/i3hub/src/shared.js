// Shared helpers for the i3hub Worker.

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
  "access-control-allow-headers": "content-type,authorization",
  "access-control-max-age": "86400",
};

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS, ...extra },
  });
}

export function err(message, status = 400) {
  return json({ ok: false, error: message }, status);
}

export async function readJson(req, max = 20000) {
  const text = await req.text();
  if (text.length > max) throw new Error("Request too large");
  if (!text) return {};
  try { return JSON.parse(text); } catch { throw new Error("Bad JSON"); }
}

export function now() { return Date.now(); }

export function randomHex(bytes = 16) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomCode(len = 5) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const a = new Uint8Array(len);
  crypto.getRandomValues(a);
  return [...a].map((b) => chars[b % chars.length]).join("");
}

export async function sha256(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 10000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEq(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ---------- text filter ----------
const BASE_WORDS = [
  "fuck", "shit", "bitch", "cunt", "whore", "slut", "asshole", "bastard", "pussy", "dickhead",
  "nigger", "nigga", "faggot", "fag", "retard", "kys", "porn", "rape", "rapist", "molest", "nazi", "hitler",
  "cock", "penis", "vagina", "dildo", "boobs", "tits", "cum", "nude", "nudes", "sex", "sexy", "horny",
];
const LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i" };
function norm(t) { return t.toLowerCase().replace(/[013457@$!]/g, (c) => LEET[c] || c); }

export function wordList(env) {
  return BASE_WORDS.concat(String((env && env.BLOCKLIST) || "").split(",").map((w) => w.trim().toLowerCase()).filter(Boolean));
}

export function isBlocked(text, env) {
  const n = norm(String(text || ""));
  const spaced = " " + n.replace(/[^a-z]+/g, " ") + " ";
  for (const w of wordList(env)) {
    const clean = w.replace(/[^a-z]/g, "");
    if (!clean) continue;
    if (new RegExp(" " + clean + "(s|es|ed|ing|er|ers|y)? ").test(spaced)) return true;
  }
  // s p a c e d   o u t letters
  for (const run of spaced.match(/(?: [a-z]){3,} /g) || []) {
    const joined = run.replace(/ /g, "");
    for (const w of wordList(env)) {
      const clean = w.replace(/[^a-z]/g, "");
      if (clean.length >= 3 && joined.includes(clean)) return true;
    }
  }
  return false;
}

export function maskText(text, env) {
  // Replace blocked words with asterisks, keep everything else.
  return String(text).replace(/[A-Za-z0-9@$!]+/g, (word) => (isBlocked(word, env) ? "*".repeat(word.length) : word));
}

// Links: only allow YouTube, this site and a few safe hosts.
const LINK_RE = /(https?:\/\/[^\s]+|www\.[^\s]+|discord\.gg\/[^\s]+|\b[a-z0-9-]+\.(?:com|net|org|io|gg|xyz|me|co|app|dev|tv|ly|ru|info|site|online|link)\b[^\s]*)/gi;
const ALLOWED_HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "uiygdfbbbbdbbd.github.io", "github.com", "archive.org", "scratch.mit.edu", "wikipedia.org", "en.wikipedia.org"];

export function badLink(text) {
  const m = String(text).match(LINK_RE);
  if (!m) return null;
  for (const raw of m) {
    let host = raw.replace(/^https?:\/\//i, "").split(/[\/?#]/)[0].toLowerCase();
    if (!ALLOWED_HOSTS.some((h) => host === h || host.endsWith("." + h))) return raw;
  }
  return null;
}

export const RESERVED = /(admin|moderator|owner|staff|system|official|support|\bmod\b|i3bot|claude)/i;

export function cleanName(n) {
  return String(n || "").normalize("NFKC").replace(/[^A-Za-z0-9_.]/g, "").slice(0, 20);
}

export function cleanGuestName(n) {
  return String(n || "").normalize("NFKC").replace(/[^\w .\-]/g, "").replace(/\s+/g, " ").trim().slice(0, 18);
}

export function clip(s, n) { return String(s == null ? "" : s).slice(0, n); }

export function ipOf(req) {
  return req.headers.get("CF-Connecting-IP") || "0.0.0.0";
}
