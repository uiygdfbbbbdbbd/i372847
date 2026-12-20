#!/usr/bin/env python3
"""Copy i3fx.js (sounds, records, confetti) into games.

Games are often opened through about:blank / blob: / data: pages, where a
relative <script src="i3fx.js"> can't load. So each multiplayer game carries
its own copy between <script id="i3fx"> and </script>.

Usage: python3 tools/inline_mp.py            # updates every game that has the tag
       python3 tools/inline_mp.py Game.html  # just these files
"""
import pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent.parent
lib = (root / "i3fx.js").read_text()
pat = re.compile(r'(<script id="i3fx">)(.*?)(</script>)', re.S)
files = [root / f for f in sys.argv[1:]] or sorted(root.glob("*.html"))
for f in files:
    s = f.read_text()
    if '<script id="i3fx">' not in s:
        continue
    n = pat.sub(lambda m: m.group(1) + "\n" + lib + "\n" + m.group(3), s, count=1)
    if n != s:
        f.write_text(n)
        print("updated", f.name)
