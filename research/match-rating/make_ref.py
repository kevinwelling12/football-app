"""Lookup constants for the app's Either way rating (web/rating.js REF), from the reference seasons 2017-18 to 2025-26.
The app measures leverage as L_sd (per-club spread, summed over every club): it can be estimated from the app's own
simulation without forcing results, and Either way built on it ranks matches like the L_exp version (Spearman 0.997)."""
import json, numpy as np, pandas as pd
X = pd.read_csv('out/rated.csv', low_memory=False); REF = (X.season <= 2025).values
out = {}
def rng(col, log):
  v = X[col].astype(float).values; v = np.log(v + 0.002) if log else v
  lo, hi = np.percentile(v[REF], 1), np.percentile(v[REF], 99.5)
  out[col] = [round(float(lo), 5), round(float(hi), 5)]
  return np.clip(100 * (v - lo) / (hi - lo), 0, 100)
rQ, rC, rL, rI = rng('Q_soft', False), rng('C_close', False), rng('L_sd', True), rng('I_prize', True)
D = 100 * (1 - (1 - (rL + rI) / 200) * (1 - (rQ + rC) / 200))
qs = np.percentile(D[REF], np.linspace(0, 100, 201))
out['D'] = [round(float(x), 3) for x in qs]
fin = 100 * np.searchsorted(np.sort(D[REF]), D, side='right') / REF.sum()
from scipy.stats import spearmanr
print('rank corr with research Either way:', round(spearmanr(fin, X.D_either)[0], 4))
X['app_either'] = fin; X[['id', 'lg', 'season', 'date', 'name', 'app_either', 'D_either']].to_csv('out/app_either.csv', index=False)
json.dump(out, open('out/rating-ref.json', 'w'))
print(json.dumps({k: v for k, v in out.items() if k != 'D'}), len(out['D']))
