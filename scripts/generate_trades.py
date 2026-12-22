# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy", "scikit-learn"]
# ///
"""Simulate one day of options trades, then score them with the method the site
describes. Run: uv run scripts/generate_trades.py

The trades are invented. The isolation forest, its scores, its cuts and the k-means groups are real.
"""
import json
from pathlib import Path

import numpy as np
from sklearn.cluster import KMeans
from sklearn.ensemble import IsolationForest

rng = np.random.default_rng(11)
N, OBVIOUS, SUBTLE = 2000, 26, 14
n, u = N - OBVIOUS - SUBTLE, OBVIOUS

# Ordinary trades: busier at the open and close, mostly small.
time = np.where(rng.random(n) < 0.62, rng.beta(0.75, 0.8, n), rng.random(n))
premium = rng.normal(2.62, 0.24, n)            # log10 dollars
vol_oi = rng.normal(-0.55, 0.32, n)            # log10 volume / open interest
days = np.clip(rng.gamma(2.0, 16, n), 0, 180)  # days to expiry
moneyness = rng.normal(0.03, 0.05, n)          # distance of strike from price

# Obvious unusual trades: large, fast and further from the current price.
# Golden-ratio spacing spreads them evenly, so they do not suggest a false trend.
time = np.r_[time, np.linspace(0.06, 0.96, u) + rng.normal(0, 0.012, u)]
premium = np.r_[premium, 4.0 + 2.0 * ((np.arange(u) * 0.618034 + 0.3) % 1)]
vol_oi = np.r_[vol_oi, rng.normal(0.95, 0.3, u)]
days = np.r_[days, rng.uniform(1, 21, u)]
moneyness = np.r_[moneyness, rng.normal(0.17, 0.06, u)]

# Subtle ones: only a little unusual, so catching them costs false alarms.
s = SUBTLE
time = np.r_[time, rng.uniform(0.05, 0.95, s)]
premium = np.r_[premium, rng.normal(3.25, 0.2, s)]
vol_oi = np.r_[vol_oi, rng.normal(0.1, 0.25, s)]
days = np.r_[days, rng.uniform(1, 21, s)]
moneyness = np.r_[moneyness, rng.normal(0.11, 0.05, s)]

NAMES = ["premium", "volOi", "moneyness"]
X = np.c_[premium, vol_oi, moneyness]
forest = IsolationForest(n_estimators=300, random_state=7).fit(X)
score = -forest.score_samples(X)
order = np.argsort(-score)
# The score is 2^(-E[h] / c(n)), so the average number of cuts each trade needs to be alone falls straight out of it.
n_s = forest.max_samples_
c_n = 2 * (np.log(n_s - 1) + np.euler_gamma) - 2 * (n_s - 1) / n_s
depth = -np.log2(score) * c_n

# Ordinary flow falls into a few kinds. K-means finds them on the same scaled features, plus time to expiry.
F = np.c_[premium, vol_oi, moneyness, np.log1p(days)]
F = (F - F.mean(0)) / F.std(0)
groups = KMeans(n_clusters=4, n_init=10, random_state=7).fit(F)
# Numbered from the smallest trades to the largest, so the numbers mean the same thing on every run.
by_size = np.argsort([premium[groups.labels_ == k].mean() for k in range(4)])
cluster = np.argsort(by_size)[groups.labels_]


def path(tree, i):
    """The cuts one tree makes on its way to trade i, with how many trades remain."""
    t, node, inside, cuts = tree.tree_, 0, np.ones(N, bool), []
    while t.children_left[node] != -1:
        f, at = int(t.feature[node]), float(t.threshold[node])
        below = bool(X[i, f] <= at)
        inside &= (X[:, f] <= at) == below
        node = t.children_left[node] if below else t.children_right[node]
        cuts.append({"axis": f, "at": round(at, 3), "keepBelow": below, "left": int(inside.sum())})
    return cuts


odd = int(order[0])
centre = np.abs((X - np.median(X[:n], 0)) / X[:n].std(0)).max(1)
plain = int(np.argmin(centre))
# A tree that isolates the odd trade completely, and in which the ordinary one stays in a crowd.
best = min(
    (t for t in forest.estimators_ if path(t, odd)[-1]["left"] == 1 and len(path(t, odd)) >= 3),
    key=lambda t: (len(path(t, odd)), -path(t, plain)[-1]["left"]),
)

rank = {int(i): r for r, i in enumerate(order)}
rows = [
    [round(float(time[i]), 3), round(float(premium[i]), 2), round(float(vol_oi[i]), 2),
     int(days[i]), round(float(moneyness[i]), 3), int(i >= n), round(float(depth[i]), 1), int(cluster[i])]
    for i in order
]
out = Path(__file__).parent.parent / "src/data/trades.json"
out.write_text(json.dumps({
    "columns": ["time", "premium", "volOi", "days", "moneyness", "planted", "depth", "cluster"],
    "planted": OBVIOUS + SUBTLE,
    "cuts": {"odd": {"row": rank[odd], "steps": path(best, odd)},
             "plain": {"row": rank[plain], "steps": path(best, plain)},
             # The same tree's cuts for the next most unusual trades, so more than one can be seen to fall out early.
             "next": [{"row": r, "steps": path(best, int(order[r]))} for r in (1, 2, 3, 4)]},
    "rows": rows}, separators=(",", ":")))
hit = np.cumsum([r[5] for r in rows])
print("caught at k:", {k: int(hit[k - 1]) for k in (10, 20, 26, 40, 60, 100)}, "of", OBVIOUS + SUBTLE)
print("cuts to be alone: top", np.round(depth[order[:5]], 1), "median", round(float(np.median(depth)), 1))
print("groups:", [(int(k), int((cluster == k).sum()), round(float(premium[cluster == k].mean()), 2)) for k in range(4)])
print("next ", [len(path(best, int(order[r]))) for r in (1, 2, 3, 4)])
print("odd  ", [(NAMES[c["axis"]], c["at"], c["left"]) for c in path(best, odd)])
print("plain", [(NAMES[c["axis"]], c["at"], c["left"]) for c in path(best, plain)])
