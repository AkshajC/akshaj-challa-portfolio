# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy", "scikit-learn"]
# ///
"""Simulate one day of options trades, then score them with the two methods
the site describes. Run: uv run scripts/generate_trades.py

The trades are invented. The isolation forest and k-means results are real.
"""
import json
from pathlib import Path

import numpy as np
from sklearn.cluster import KMeans
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler

rng = np.random.default_rng(11)
N, UNUSUAL = 2000, 26
n = N - UNUSUAL

# Ordinary trades: busier at the open and close, mostly small.
time = np.where(rng.random(n) < 0.62, rng.beta(0.75, 0.8, n), rng.random(n))
premium = rng.normal(2.62, 0.20, n)            # log10 dollars
vol_oi = rng.normal(-0.55, 0.32, n)            # log10 volume / open interest
days = np.clip(rng.gamma(2.0, 16, n), 0, 180)  # days to expiry
moneyness = rng.normal(0.03, 0.05, n)          # distance of strike from price

# Unusual trades: large, fast and further from the current price.
u = UNUSUAL
# Golden-ratio spacing spreads them evenly, so they do not suggest a false trend.
u_time = np.linspace(0.5, 0.96, u) + rng.normal(0, 0.012, u)
time = np.r_[time, u_time]
premium = np.r_[premium, 4.0 + 2.0 * ((np.arange(u) * 0.618034 + 0.3) % 1)]
vol_oi = np.r_[vol_oi, rng.normal(0.95, 0.3, u)]
days = np.r_[days, rng.uniform(1, 21, u)]
moneyness = np.r_[moneyness, rng.normal(0.17, 0.06, u)]

X = StandardScaler().fit_transform(np.c_[premium, vol_oi, days, moneyness])
score = -IsolationForest(n_estimators=300, random_state=7).fit(X).score_samples(X)
cluster = KMeans(n_clusters=4, n_init=10, random_state=7).fit_predict(X)

# Most unusual first, so "flag the top k" is just the first k rows.
rows = [
    [round(float(time[i]), 3), round(float(premium[i]), 2), round(float(vol_oi[i]), 2),
     int(days[i]), round(float(moneyness[i]), 2), int(cluster[i])]
    for i in np.argsort(-score)
]
out = Path(__file__).parent.parent / "src/data/trades.json"
out.write_text(json.dumps(
    {"columns": ["time", "premium", "volOi", "days", "moneyness", "cluster"], "rows": rows},
    separators=(",", ":")))
top = np.argsort(-score)[:20]
print(f"{len(rows)} trades, {out.stat().st_size/1024:.0f} KB; "
      f"{int((top >= n).sum())} of the top 20 were planted as unusual; "
      f"premium range {premium.min():.2f} to {premium.max():.2f}")
