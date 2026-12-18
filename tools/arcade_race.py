"""Add an online score race (I3MP.race) to small arcade games.
Each game: how to start a run, how to read the score, and when the run is over."""
import sys, re
G = {
 'ArenaShooter': dict(title='Arena Shooter', limit=240, corner='bottom-left', panel='top-left',
   ready="state='ready'", go="newGame()", score="score", over="state==='over'", css=".i3r-panel{top:56px!important}", iife=True),
 'BrickBreaker': dict(title='Brick Breaker', limit=240, corner='bottom-left', panel='top-left',
   ready="state='ready'", go="newGame()", score="score", over="state==='over'", css=".i3r-panel{top:56px!important}", iife=True),
 'LaneRunner3D': dict(title='Lane Runner 3D', limit=180, corner='bottom-left', panel='top-right', iife=True,
   ready="reset();state='ready'", go="start()", score="Math.floor(dist||0)", over="state==='dead'", css=""),
 'MazeRunner3D': dict(title='Maze Runner 3D', limit=300, corner='bottom-left', panel='top-right', iife=True,
   ready="level=1;state='ready'", go="begin()", score="(level-1)*1000", over="false", css="",
   pre="var _gen=gen,_seed=1;gen=function(){var R=Math.random,a=(_seed+level*7919)|0;if(race&&race.live)Math.random=function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};try{_gen();}finally{Math.random=R;}};",
   seed="_seed=seed|0;"),
 'DriftRacer3D': dict(title='Drift Racer 3D', limit=240, corner='bottom-left', panel='top-right', iife=True,
   ready="", go="startRace()", score="state==='race'?(lap-1)*1000+Math.round(1000*((lastIdx/N>0.9&&!half)?0:lastIdx/N)):0", over="false", css=""),
 'TowerDefense3D': dict(title='Tower Defense 3D', limit=480, corner='bottom-left', panel='top-right', iife=True,
   ready="", go="reset();state='play';$('ov').style.display='none';ui()", score="(wave||0)*100+(lives||0)", over="state==='lost'", css=".i3r-panel{top:64px!important}"),
 'snake': dict(title='Snake', limit=180, corner='bottom-left', panel='top-left', iife=True,
   ready="", go="start()", score="score||0", over="!alive", css=""),
}
TPL = r"""
/* online score race: everyone starts together, highest score when time runs out wins */
(function(){
 if(!window.I3MP||/[?&](test|thumb)/.test(location.search))return;
 %(cssline)s
 var sent=false,race=null;%(pre)s
 race=I3MP.race({game:'%(id)s',title:'%(title)s',timeLimit:%(limit)d,corner:'%(corner)s',panel:'%(panel)s',
  onStart:function(seed){sent=false;%(seed)stry{%(ready)s}catch(e){}},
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
  c.setdefault('pre','');c.setdefault('seed','');code = TPL % dict(id=gid, cssline=css, **c)
  if '<script id="i3mp"></script>' not in s and '<script id="i3mp">' not in s:
    i = s.find('<script>'); s = s[:i] + '<script id="i3mp"></script>\n' + s[i:]
  if c.get('iife'):
    j = s.rfind('})();'); s = s[:j] + code + s[j:]
  else:
    j = s.rfind('</script>'); s = s[:j] + code + s[j:]
  open(p, 'w', encoding='utf-8').write(s); print('patched', gid)
