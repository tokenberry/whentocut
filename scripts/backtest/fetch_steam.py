"""Draw 600 games at random from the price files and fetch genre, release date and monthly review counts.

  python3 fetch_steam.py prices_dir steam.json

Takes about 15 minutes: Steam limits how fast its store can be queried.
"""
import csv, glob, json, os, random, sys, time, urllib.request

folder, out = sys.argv[1:3]
STORE = "https://store.steampowered.com"

def get(url):
    for _ in range(6):
        try: return json.load(urllib.request.urlopen(url, timeout=30))
        except Exception as e:
            print(url, e); time.sleep(60 if "429" in str(e) or "403" in str(e) else 5)

ids = []
for f in glob.glob(os.path.join(folder, "*.csv")):
    base = []
    for r in csv.DictReader(open(f)):
        try: base.append(float(r["Initialprice"]))
        except ValueError: pass
    if len(base) >= 490 and min(base) >= 4.99: ids.append(int(os.path.basename(f)[:-4]))
ids.sort(); random.Random(2027).shuffle(ids); ids = ids[:600]

done = json.load(open(out)) if os.path.exists(out) else {}
for a in ids:
    if str(a) in done: continue
    t = time.time(); rec = None
    d = ((get(f"{STORE}/api/appdetails?appids={a}&cc=us&l=en&filters=basic,genres,release_date") or {}).get(str(a)) or {})
    if d.get("success") and d.get("data"):
        d = d["data"]
        rec = dict(name=d["name"], type=d["type"], free=d.get("is_free"), rel=d.get("release_date", {}).get("date"),
                   gen=[g["description"] for g in d.get("genres", [])])
        if "Indie" in rec["gen"]: rec["h"] = (get(f"{STORE}/appreviewhistogram/{a}?l=english") or {}).get("results")
    done[str(a)] = rec; json.dump(done, open(out, "w"))
    time.sleep(max(0, 1.55 - (time.time() - t)))
