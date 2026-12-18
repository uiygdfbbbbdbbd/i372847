#!/usr/bin/env python3
"""Add the online money race to the tycoon games (run once per game).

The race starts everyone on a fresh copy of the game, turns saving off,
and puts the player's own save back when the race ends or they leave.
"""
import sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
GAMES = {
  'AirportTycoon': dict(title='Airport Tycoon', thing='airport', earned='G.life.earned', after="M.afterLoad()", toast="UI.toast(m, 'gold')"),
  'RestaurantEmpire': dict(title='Restaurant Empire', thing='restaurants', earned='G.lifetime.earned', after="afterLoad()", toast="UI.toast(m, 'good')"),
  'StoreTycoon': dict(title='Store Tycoon', thing='stores', earned='G.lifetime.earned', after="afterLoad()", toast="UI.toast(m, 'good')"),
  'MallEmpire': dict(title='Mall Empire', thing='mall', earned='G.lifetime', after="afterLoad('Online race')", toast="UI.toast(m, '', 'good', 4000)"),
}
TPL = '''
  // ---------- online money race (i3mp) ----------
  if (window.I3MP) (function () {
    var backup = null, base = 0, race = null;
    var css = document.createElement('style'); css.textContent = '.i3r-panel{top:64px!important}'; document.head.appendChild(css);
    function earned() { return +(%(earned)s) || 0; }
    function say(m) { try { %(toast)s; } catch (e) { } }
    function restore(m) {
      if (backup == null) return;
      try { deserialize(backup); } catch (e) { console.error(e); }
      backup = null; M.noSave = false;
      try { %(after)s; } catch (e) { console.error(e); }
      say(m);
    }
    race = I3MP.race({
      game: '%(game)s', title: '%(title)s money race', timeLimit: 480, corner: 'bottom-left', panel: 'top-right',
      onStart: function () {
        if (backup == null) backup = serialize();
        M.noSave = true;
        var st = G && G.settings; newGame(); if (st) G.settings = st;
        try { %(after)s; } catch (e) { console.error(e); }
        base = earned();
        say('Online race: everyone starts fresh. Earn the most money in 8 minutes! Your own %(thing)s come back when it ends.');
      },
      onEnd: function () { setTimeout(function () { if (!race.live) restore('Race over. Back to your own %(thing)s.'); }, 8000); },
      onLeave: function () { restore('You left the race. Back to your own %(thing)s.'); }
    });
    setInterval(function () { if (race.live && !race.dead && backup != null && G) race.update(Math.max(0, Math.round(earned() - base))); }, 1000);
  })();
'''
for name in sys.argv[1:]:
    cfg = dict(GAMES[name], game=name)
    p = root / (name + '.html'); s = p.read_text()
    if 'online money race (i3mp)' in s: print('already', name); continue
    i = s.index('var Main = (function () {')
    j = s.index('\n  return M;\n', i)
    s = s[:j] + TPL % cfg + s[j:]
    k = s.index('\n<script>\n')
    s = s[:k] + '\n<script id="i3mp"></script>' + s[k:]
    p.write_text(s); print('patched', name)
