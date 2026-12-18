"""Writes site/root.json: the games in the repo root with their .info data, so the site
can list them without calling the GitHub API. Run after adding a game to the root."""
import json, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP = {"index.html", "games.html", "start.html", "browser2.html", "404.html"}
out = []
for f in sorted(os.listdir(ROOT)):
    if not re.search(r"\.html?$", f, re.I) or f.lower() in SKIP: continue
    b = re.sub(r"\.html?$", "", f, flags=re.I)
    g = {"file": f, "name": re.sub(r"[-_]+", " ", b).title()}
    p = os.path.join(ROOT, b + ".info")
    if os.path.exists(p):
        try:
            i = json.load(open(p, encoding="utf-8"))
            g["name"] = i.get("name") or b
            for k in ("description", "image", "multiplayer", "players", "tags", "category"):
                if i.get(k): g[k] = i[k]
        except Exception as e:
            print("bad info", p, e)
    out.append(g)
json.dump(out, open(os.path.join(ROOT, "site", "root.json"), "w", encoding="utf-8"), indent=0, ensure_ascii=False)
print(len(out), "root games")
