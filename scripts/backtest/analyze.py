"""Compare what developers did with what the tool would have done, and estimate the difference.

  python3 analyze.py prices_dir steam.json games.json            # pick games, write games.json
  python3 analyze.py prices_dir steam.json games.json schedule.json results.json

Revenue is an index: fitted review rate x price paid. Nobody outside Valve has the real sales.
"""
import csv, datetime as dt, json, os, sys
import numpy as np
from scipy.optimize import minimize

SALES = [("2019-06-25", "2019-07-09"), ("2019-11-26", "2019-12-03"), ("2019-12-19", "2020-01-02"),
         ("2020-01-23", "2020-01-27"), ("2020-06-25", "2020-07-09")]  # end day exclusive
D0 = dt.date(2019, 5, 1)          # whole months only: May 2019 to July 2020
DAYS = [(D0 + dt.timedelta(k)).isoformat() for k in range((dt.date(2020, 8, 1) - D0).days)]
MONTHS = sorted({d[:7] for d in DAYS})
MIDX = np.array([MONTHS.index(d[:7]) for d in DAYS])
SEASON = np.array([any(a <= d < b for a, b in SALES) for d in DAYS])
NDAYS = np.bincount(MIDX)

def prices(folder, appid):
    out, filled = {}, set()
    for r in csv.DictReader(open(os.path.join(folder, f"{appid}.csv"))):
        try: out[r["Date"]] = (float(r["Initialprice"]), float(r["Discount"]) / 100)
        except ValueError: pass
    for k, d in enumerate(DAYS):   # a few days were never collected: carry the previous price, at most 3 days
        if d not in out:
            back = [(dt.date.fromisoformat(d) - dt.timedelta(j)).isoformat() for j in (1, 2, 3)]
            seen = [b for b in back if b in out and b not in filled]
            if seen: out[d] = out[seen[0]]; filled.add(d)
    return out

def release(s):
    for f in ("%b %d, %Y", "%d %b, %Y"):
        try: return dt.datetime.strptime(s or "", f).date().isoformat()
        except ValueError: pass

def reviews(h):
    if not h or h.get("rollup_type") != "month": return None
    m = {dt.datetime.fromtimestamp(x["date"], dt.timezone.utc).strftime("%Y-%m"):
         x["recommendations_up"] + x["recommendations_down"] for x in h["rollups"]}
    return [m.get(k, 0) for k in MONTHS]

def select(folder, steam):
    """Paid indie games out at least 90 days before the test, base price $4.99+, 10+ reviews a month."""
    games, why = [], {}
    def drop(k): why[k] = why.get(k, 0) + 1
    for a, s in steam.items():
        if not s: drop("no longer on the store"); continue
        if "Indie" not in s["gen"] or s["type"] != "game": drop("not an indie game"); continue
        rel, rev = release(s["rel"]), reviews(s.get("h"))
        if not rel or rel > "2019-01-31": drop("released too late or no date"); continue
        if s["free"]: drop("free now"); continue
        if not rev or np.mean(rev) < 10: drop("under 10 reviews a month"); continue
        p = prices(folder, a)
        if any(d not in p for d in DAYS): drop("gaps in price data"); continue
        games.append(dict(appid=int(a), name=s["name"], release=rel, reviews=rev))
    return games, why

def fit(R, S, D, age):
    """Poisson: reviews = game x month x ageing x mean over days of multiplier. Returns the parameters."""
    on = D > 0
    def curve(p):
        mult = np.where(on, np.exp(np.where(SEASON, p[0], p[1]) + p[2] * D), 1.0)
        return np.stack([mult[:, MIDX == m].mean(1) for m in range(len(MONTHS))], 1) * age ** p[3]
    def nll(p):
        M = curve(p); t = np.ones(len(MONTHS))
        for _ in range(25):
            a = R.sum(1) / (M * t).sum(1)
            t = (S[:, None] * R).sum(0) / (S[:, None] * M * a[:, None]).sum(0); t /= t.mean()
        mu = M * t * a[:, None]
        return -(S[:, None] * (R * np.log(mu) - mu)).sum() / S.sum()
    return minimize(nll, [0.5, 0.5, 1.0, -0.5], method="Nelder-Mead", options=dict(xatol=.01, fatol=1e-5, maxiter=300)).x

def index(p, D, P, t_day):
    mult = np.where(D > 0, np.exp(np.where(SEASON, p[0], p[1]) + p[2] * D), 1.0)
    return (mult * t_day * P * (1 - D)).sum(1), (mult * t_day).sum(1)

def main():
    folder, steam, gpath = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]
    if len(sys.argv) == 4:
        g, why = select(folder, steam); json.dump(g, open(gpath, "w")); print(len(g), "games; dropped:", why); return
    G = json.load(open(gpath)); sched = {x["appid"]: x for x in json.load(open(sys.argv[4]))}
    px = [prices(folder, g["appid"]) for g in G]
    P = np.array([[p[d][0] for d in DAYS] for p in px]); A = np.array([[p[d][1] for d in DAYS] for p in px])
    R = np.array([g["reviews"] for g in G], float)
    R = R / R.mean(1, keepdims=True) * 100   # every game counts equally, hits do not dominate
    age = np.array([[(dt.date.fromisoformat(m + "-15") - dt.date.fromisoformat(g["release"])).days / 365 for m in MONTHS] for g in G])
    def plan(k):
        X = np.zeros_like(A)
        for i, g in enumerate(G):
            for c in sched[g["appid"]][k]:
                X[i, [c["start"] <= d <= c["end"] for d in DAYS]] = c["pct"] / 100
        return X
    T = {k: plan(k) for k in ("live", "history")}
    out = dict(games=len(G), facts={}, estimate={})
    ev = []   # actual discounts as (game, in season, depth)
    for i in range(len(G)):
        j = 0
        while j < len(DAYS):
            if A[i, j] > 0:
                k = j
                while k + 1 < len(DAYS) and A[i, k + 1] == A[i, j]: k += 1
                ev.append((i, SEASON[j:k + 1].any(), A[i, j], k - j + 1)); j = k + 1
            else: j += 1
    joined = np.array([[any(A[i, n] > 0 for n, d in enumerate(DAYS) if a <= d < b) for a, b in SALES] for i in range(len(G))])
    f = out["facts"]
    f["seasonal_sales_joined"] = joined.mean(); f["joined_all_five"] = joined.all(1).mean()
    f["discounts_per_game"] = len(ev) / len(G); f["outside_seasonal_share"] = np.mean([not e[1] for e in ev])
    f["off_season_discounts_per_game"] = sum(not e[1] for e in ev) / len(G)
    f["days_discounted_actual"] = (A > 0).mean()
    for k in T: f[f"days_discounted_{k}"] = (T[k] > 0).mean()
    sd = np.array([A[i, SEASON][A[i, SEASON] > 0].mean() if (A[i, SEASON] > 0).any() else np.nan for i in range(len(G))])
    f["median_seasonal_depth_actual"] = np.nanmedian(sd)
    for k in T: f[f"median_seasonal_depth_{k}"] = np.median([T[k][i][T[k][i] > 0].mean() for i in range(len(G))])
    for k in T: f[f"actual_deeper_than_{k}"] = np.mean([s > T[k][i][T[k][i] > 0].mean() + .025 for i, s in enumerate(sd) if s == s])
    S1 = np.ones(len(G)); p = fit(R, S1, A, age); out["fit"] = dict(zip(("seasonal", "off_season", "depth", "ageing"), p))
    rng = np.random.default_rng(2027)
    boots = [fit(R, rng.multinomial(len(G), S1 / len(G)).astype(float), A, age) for _ in range(int(os.environ.get("BOOT", 60)))]
    flat = np.ones(len(DAYS))
    V = dict(T); V["actual_timing_live_depth"] = np.where(A > 0, .2, 0); V["seasonal_only_actual_depth"] = np.where(SEASON, A, 0)
    # V's last two split the gap: depth alone, and dropping off-season discounts alone
    for k, X in V.items():
        def change(q, h=1.0):
            # h: reviews left per discounted copy relative to full price. 0.5 means each review then stands for 2 sales.
            w = lambda D: np.where(D > 0, 1 / h, 1.0)
            a0, u0 = index(q, A, P, flat * w(A)); a1, u1 = index(q, X, P, flat * w(X))
            return a1 / a0 - 1, u1 / u0 - 1
        c, u = change(p); meds = [np.median(change(b)[0]) for b in boots]
        out["estimate"][k] = dict(median_revenue_change=np.median(c), ci=list(np.percentile(meds, [2.5, 97.5])),
            share_better=(c > .02).mean(), share_worse=(c < -.02).mean(), median_units_change=np.median(u),
            p10=np.percentile(c, 10), p90=np.percentile(c, 90),
            if_discount_buyers_review_half_as_often=np.median(change(p, .5)[0]),
            if_discount_buyers_review_a_quarter_as_often=np.median(change(p, .25)[0]))
        out["estimate"][k]["by_usual_depth"] = {
            name: dict(games=int(m.sum()), **{f"review_rate_{h}": [float(np.median(change(p, h)[0][m])), int((change(p, h)[0][m] > .02).sum()),
                                                                   int((change(p, h)[0][m] < -.02).sum())] for h in (1, .5, .25)})
            for name, m in (("under 50%", sd < .5), ("50-69%", (sd >= .5) & (sd < .7)), ("70%+", sd >= .7))}
        for g, x in zip(G, c): g[k] = round(float(x), 3)
    for i, g in enumerate(G):
        g.update(depth=None if sd[i] != sd[i] else round(float(sd[i]), 3), joined=int(joined[i].sum()),
                 off=sum(1 for e in ev if e[0] == i and not e[1]),
                 reviews_per_month=round(float(np.mean(g["reviews"]))))
    out["curve"] = {f"{int(d*100)}": dict(seasonal_units=float(np.exp(p[0] + p[2] * d)), off_units=float(np.exp(p[1] + p[2] * d)),
        seasonal_revenue=float(np.exp(p[0] + p[2] * d) * (1 - d))) for d in (.2, .25, .33, .5, .66, .75, .9)}
    # the same check without assuming a smooth curve: one free multiplier per depth band
    bands = [(0, .345), (.345, .545), (.545, .705), (.705, 1)]
    def banded(w):
        B = [(A > lo) & (A <= hi) for lo, hi in bands]
        share = np.stack([np.stack([b[:, MIDX == m].mean(1) for m in range(len(MONTHS))], 1) for b in B])
        def nll(q):
            M = 1 + np.tensordot(np.exp(q) - 1, share, 1); t = np.ones(len(MONTHS))
            for _ in range(25):
                a = R.sum(1) / (M * t).sum(1)
                t = (w[:, None] * R).sum(0) / (w[:, None] * M * a[:, None]).sum(0); t /= t.mean()
            mu = M * t * a[:, None]
            return -(w[:, None] * (R * np.log(mu) - mu)).sum() / w.sum()
        return np.exp(minimize(nll, [.4, .7, 1, 1.3], method="Nelder-Mead", options=dict(xatol=.01, fatol=1e-5, maxiter=400)).x)
    b0 = banded(S1); bs = np.array([banded(rng.multinomial(len(G), S1 / len(G)).astype(float)) for _ in range(len(boots))])
    out["bands"] = []
    for n, (lo, hi) in enumerate(bands):
        d = A[(A > lo) & (A <= hi)].mean()
        out["bands"].append(dict(band=f"{lo:.0%}-{hi:.0%}", mean_depth=d, units=b0[n], revenue=b0[n] * (1 - d),
                                 revenue_ci=list(np.percentile(bs[:, n] * (1 - d), [2.5, 97.5]))))
    for k, d in (("20", .2), ("50", .5), ("75", .75), ("90", .9)):
        out["curve"][k]["seasonal_revenue_ci"] = list(np.percentile([np.exp(b[0] + b[2] * d) * (1 - d) for b in boots], [2.5, 97.5]))
    out["per_game"] = [{k: v for k, v in g.items() if k != "reviews"} for g in G]
    json.dump(out, open(sys.argv[5], "w"), indent=1, default=float)
    print(json.dumps({k: v for k, v in out.items() if k != "per_game"}, indent=1, default=float))
main()
