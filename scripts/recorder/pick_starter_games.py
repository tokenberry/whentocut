"""Picks the fixed starter set for the daily recorder. Usage: python3 pick_starter_games.py OUT.json

Rule, chosen before looking at any game: a random sample of paid games tagged Indie, released from
July 2024 to November 2026, self-published, $2.99 or more, with 50 to 3,000 reviews.
"""
import json, random, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

FROM, TO = 1719792000, 1796083200  # 2024-07-01, 2026-12-01
WANTED, PAGES = 150, 60
random.seed(20270101)


def get(url):
    for wait in (3, 10, 0):
        try:
            return json.load(urllib.request.urlopen(url, timeout=30))
        except Exception as e:
            print("retry", e, file=sys.stderr)
            time.sleep(wait)
    raise SystemExit("Steam stopped answering")


def search(start):
    q = dict(tags=492, category1=998, sort_by="Released_DESC", count=100, start=start, infinite=1, cc="us", l="en")
    return get("https://store.steampowered.com/search/results/?" + urllib.parse.urlencode(q))["results_html"]


def items(ids):
    q = {"ids": [{"appid": i} for i in ids], "context": {"language": "english", "country_code": "US"},
         "data_request": {"include_release": True, "include_reviews": True, "include_basic_info": True}}
    url = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" + urllib.parse.quote(json.dumps(q))
    return get(url)["response"].get("store_items", [])


def fits(x):
    info, option = x.get("basic_info", {}), x.get("best_purchase_option", {})
    devs = {d["name"] for d in info.get("developers", [])}
    pubs = {p["name"] for p in info.get("publishers", [])}
    price = int(option.get("original_price_in_cents") or option.get("final_price_in_cents") or 0)
    reviews = x.get("reviews", {}).get("summary_filtered", {}).get("review_count", 0)
    return (FROM <= x.get("release", {}).get("steam_release_date", 0) < TO and not x.get("is_free")
            and devs and pubs <= devs and price >= 299 and 50 <= reviews <= 3000)


def page(start):
    ids = []
    for row in search(start).split("<a ")[1:]:
        appid = re.search(r'data-ds-appid="(\d+)"', row)
        count = re.search(r"of the ([\d,]+) user reviews", row)
        if appid and count and int(count[1].replace(",", "")) >= 50:
            ids.append(int(appid[1]))
    return [x for x in (items(ids) if ids else []) if fits(x)]


starts = random.sample(range(0, 40000, 100), PAGES)
with ThreadPoolExecutor(3) as pool:
    found = {x["appid"]: x["name"] for games in pool.map(page, starts) for x in games}
print(len(found), "games fit", file=sys.stderr)
chosen = sorted(random.sample(sorted(found), min(WANTED, len(found))))
with open(sys.argv[1], "w") as f:
    f.write("[\n" + ",\n".join("  " + json.dumps({"appid": a, "name": found[a]}, ensure_ascii=False) for a in chosen) + "\n]\n")
