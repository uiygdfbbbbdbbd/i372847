# i3hub server

Cloudflare Worker that powers multiplayer, chat, leaderboards and stats for the site.

- URL: https://i3hub.darkgamercolingrummons.workers.dev
- Durable Objects: `Hub` (accounts, chat, friends, DMs, videos), `GameRoom` (one per room code), `Lobby` (public room list)
- D1 database `i3hub`: plays, ratings, scores, comments (`schema.sql`)
- Free plan friendly: WebSocket hibernation, no paid products.

Become the site owner: open Workers & Pages > i3hub > Settings > Variables and Secrets in the
Cloudflare dashboard, copy the value of `OWNER_CLAIM`, then on the site sign in, open Settings and
paste it under "Owner code".

Local test: `npx wrangler dev --local` inside `server/i3hub`.

## Room protocol (for game makers)
Connect `wss://i3hub.darkgamercolingrummons.workers.dev/room/CODE?game=GAMEID&name=NAME`.
Send JSON: `{t:"b",d}` to others, `{t:"a",d}` to all, `{t:"h",d}` to host, `{t:"to",p,d}` to one player,
`{t:"s",k,v}` shared state, `{t:"meta",max,public,started,locked,mode,title}` (host), `{t:"chat",text}`,
`{t:"kick",p}`, `{t:"givehost",p}`, `{t:"ping",c}`.
Receive: `welcome`, `join`, `leave`, `host`, `b`, `h`, `to`, `s`, `meta`, `chat`, `pong`, `error`.
Most games use the small client in `i3mp.js` instead of talking to this directly.
