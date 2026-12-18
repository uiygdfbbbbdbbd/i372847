"""Add an online score race (I3MP.race) to small arcade games.
Each game: how to start a run, how to read the score, and when the run is over."""
import sys, re
G = {
 'ArenaShooter': dict(title='Arena Shooter', limit=240, corner='bottom-left', panel='top-left',
   ready="state='ready'", go="newGame()", score="score", over="state==='over'", css=".i3r-panel{top:56px!important}", iife=True),
 'BrickBreaker': dict(title='Brick Breaker', limit=240, corner='bottom-left', panel='top-left',
   ready="state='ready'", go="newGame()", score="score", over="state==='over'", css=".i3r-panel{top:56px!important}", iife=True),
 'snake': dict(title='Snake', limit=180, corner='bottom-left', panel='top-left', iife=True,
   ready="", go="start()", score="score||0", over="!alive", css=""),
}
TPL = r"""
/* online score race: everyone starts together, highest score when time runs out wins */
(function(){
 if(!window.I3MP||/[?&](test|thumb)/.test(location.search))return;
 %(cssline)s
 var sent=false,race=I3MP.race({game:'%(id)s',title:'%(title)s',timeLimit:%(limit)d,corner:'%(corner)s',panel:'%(panel)s',
  onStart:function(){sent=false;try{%(ready)s}catch(e){}},
  onGo:function(){sent=false;%(go)s;},
  onTimeUp:function(){}});
 setInterval(function(){if(!race.live||sent)return;var s=Math.round(+(%(score)s)||0);
  if(%(over)s){sent=true;race.over(s);}else race.update(s);},250);
})();
"""
for gid in (sys.argv[1:] or G):
  c = G[gid]; p = gid + '.html'; s = open(p, encoding='utf-8').read()
  if 'I3MP.race' in s.split('<script id="i3mp">')[-1] and 'online score race' in s: print('already', gid); continue
  css = ("var st=document.createElement('style');st.textContent=%r;document.head.appendChild(st);" % c['css']) if c['css'] else ''
  code = TPL % dict(id=gid, cssline=css, **c)
  if '<script id="i3mp"></script>' not in s and '<script id="i3mp">' not in s:
    i = s.find('<script>'); s = s[:i] + '<script id="i3mp"></script>\n' + s[i:]
  if c.get('iife'):
    j = s.rfind('})();'); s = s[:j] + code + s[j:]
  else:
    j = s.rfind('</script>'); s = s[:j] + code + s[j:]
  open(p, 'w', encoding='utf-8').write(s); print('patched', gid)
