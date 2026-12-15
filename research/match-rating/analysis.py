"""Components, candidate ratings and their tests. Reads out/matches.csv and out/stakes_*.csv; writes out/rated.csv and
import warnings; warnings.filterwarnings("ignore")
out/report.json, which charts.py turns into pictures."""
import glob, json, numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from scipy.stats import spearmanr, rankdata

D = pd.read_csv('out/matches.csv', dtype={'id': str, 'h': str, 'a': str, 'stage': str})
S = pd.concat([pd.read_csv(f, dtype={'id': str}) for f in glob.glob('out/stakes_*.csv')]).drop_duplicates('id')
NM = json.load(open('out/teams.json'))
X = D.merge(S, on='id', how='inner')
X = X[~X.stage.fillna('').str.contains('qualif|prelim|^playoffs$')]
X['date'] = X.t.str[:10]
X['name'] = X.h.map(NM).fillna(X.h) + ' v ' + X.a.map(NM).fillna(X.a)
X['played'] = X.st.isin(['ft', 'aet', 'pen']) & X.hs.notna()
for c in ('eh', 'ea'): X.loc[X[c] < 900, c] = 1400
X = X.reset_index(drop=True)
REFI = X.index[X.season <= 2025]  # complete seasons = the reference distribution for percentiles
rep = {}

# ---------------- component formulations
def pmean(a, b, p): return ((a ** p + b ** p) / 2) ** (1 / p)
Q = {
  'Q_mean': (X.eh + X.ea) / 2,
  'Q_min': np.minimum(X.eh, X.ea),
  'Q_soft': pmean(X.eh, X.ea, -8.0),   # leans to the weaker side
  'Q_max': np.maximum(X.eh, X.ea),
}
pH, pD, pA = X.pH, X.pD, X.pA
ent = -(pH * np.log(pH) + pD * np.log(pD) + pA * np.log(pA)) / np.log(3)
C = {'C_diff': 1 - (pH - pA).abs(), 'C_ent': ent, 'C_close': X.pClose, 'C_ratio': np.minimum(pH, pA) / np.maximum(pH, pA)}
L = {k: X[k] for k in ('L_range2', 'L_exp2', 'L_exp', 'L_sd')}
I = {k: X[k] for k in ('I_live', 'I_max', 'I_prize')}
for dct in (Q, C, L, I):
  for k, v in dct.items(): X[k] = v.values

def pct(col):
  """0-100 percentile against the reference seasons (what the app would store as a lookup table)."""
  r = np.sort(X.loc[REFI, col].values)
  return 100 * np.searchsorted(r, X[col].values, side='right') / len(r)

# ---------------- tests of each component
P = X[X.played & (X.season <= 2025)]
gd = (P.hs - P['as']).abs()
close = (gd <= 1).astype(int)
rep['competitiveness'] = {k: {'auc_close_finish': round(roc_auc_score(close, P[k]), 4),
                              'auc_draw': round(roc_auc_score((gd == 0).astype(int), P[k]), 4)} for k in C}
Lp = P[P.R_real.notna()]
rep['leverage'] = {k: {'spearman_realized': round(spearmanr(Lp[k], Lp.R_real)[0], 4),
                       'top10pct_capture': round(Lp.R_real[Lp[k] >= Lp[k].quantile(.9)].sum() / Lp.R_real.sum(), 4)} for k in L}
rep['importance'] = {k: {'spearman_realized': round(spearmanr(Lp[k], Lp.R_real)[0], 4)} for k in I}

# TV picks: national linear TV in the US vs streaming only, where ESPN lists channels (2024-25 on)
def tv_label(row):
  tv = str(row.tv)
  if row.lg == 'epl': return 1 if any(c in tv for c in ('NBC;', 'NBC"', 'USA Net', 'NBCSN')) or tv.strip('"') == 'NBC' else 0
  if row.lg in ('bl', 'esp'): return 1 if any(c in tv for c in ('ESPN2', 'ABC', 'ESPN;', 'ESPN"')) and not tv.startswith('"ESPN+') else 0
  if row.lg in ('ita', 'ucl'): return 1 if 'CBS' in tv else 0
  return np.nan
X['tv1'] = [tv_label(r) if r.season >= 2024 and isinstance(r.tv, str) and r.tv.strip('"') else np.nan for r in X.itertuples()]
X.loc[(X.lg == 'epl') & (X.tv.fillna('').str.contains('NBC;|^"NBC"$|NBC"$')) & ~X.tv.fillna('').str.contains('NBCSN'), 'tvNBC'] = 1
T = X[X.tv1.notna()]
rep['tv_counts'] = T.groupby('lg').tv1.agg(['count', 'sum']).astype(int).to_dict('index')
def auc_by_lg(col, data=T):
  out = {}
  for lg, g in data.groupby('lg'):
    if g.tv1.nunique() == 2: out[lg] = round(roc_auc_score(g.tv1, g[col]), 3)
  return out
for grp in (Q, C, L, I): 
  for k in grp: rep.setdefault('tv_auc_components', {})[k] = auc_by_lg(k)

# ---------------- choose one formulation per component (documented in the report)
pick = {'Q': 'Q_soft', 'C': 'C_close', 'L': 'L_exp', 'I': 'I_prize'}
rep['picked'] = pick
def rng01(col, log=False):
  """0-100 by range: the 1st percentile of the reference seasons -> 0, the 99.5th -> 100 (log scale for stakes)."""
  v = X[col].astype(float); v = np.log(v + 0.002) if log else v
  lo, hi = np.percentile(v[REFI], 1), np.percentile(v[REFI], 99.5)
  return (100 * (v - lo) / (hi - lo)).clip(0, 100)
for k, col in pick.items():
  X['p' + k] = pct(col)
  X['r' + k] = rng01(col, log=k in 'LI')
comp = ['pQ', 'pC', 'pL', 'pI']; rcomp = ['rQ', 'rC', 'rL', 'rI']
rep['component_corr'] = X.loc[REFI, comp].corr(method='spearman').round(2).to_dict()

def to100(v):
  r = np.sort(v.loc[REFI].values)
  return pd.Series(100 * np.searchsorted(r, v.values, side='right') / len(r), index=v.index)
cand, weights = {}, {}
def wsum(cols, w): w = np.array(w, float); w /= w.sum(); return (X[cols] * w).sum(axis=1)
cand['A_equal'] = wsum(comp, [1, 1, 1, 1]); weights['A_equal'] = [.25] * 4
cand['A2_equal_range'] = wsum(rcomp, [1, 1, 1, 1])
EXP = [.25, .15, .35, .25]
cand['A3_expert_range'] = wsum(rcomp, EXP); weights['A3_expert_range'] = EXP
cand['B_geometric'] = np.exp(np.log(X[rcomp].clip(5, 100)).mean(axis=1))
stake = (X.rL + X.rI) / 200; show = (X.rQ + X.rC) / 200
cand['D_either'] = 100 * (1 - (1 - stake) * (1 - show))   # big if it matters OR if it is elite and even
cand['E_stakes_x_show'] = 100 * np.sqrt(stake * show)
show2 = (0.65 * X.rQ + 0.35 * X.rC) / 100; stake2 = (0.6 * X.rL + 0.4 * X.rI) / 100
cand['G_ladder'] = 100 * (0.6 * np.maximum(stake2, show2) + 0.4 * np.minimum(stake2, show2))  # the stronger side counts more
Z = (X.loc[REFI, rcomp] - X.loc[REFI, rcomp].mean()) / X.loc[REFI, rcomp].std()
w, v = np.linalg.eigh(np.cov(Z.T.values)); pc = np.abs(v[:, -1]); pc /= pc.sum()
rep['pca_weights'] = dict(zip(rcomp, pc.round(3))); weights['F_pca'] = list(pc.round(3))
cand['F_pca'] = (X[rcomp] * pc).sum(axis=1)
# learned 1: national-TV picks (EPL, 2024-25 on), seasons held out
E = X[(X.lg == 'epl') & X.tv1.notna()]
oos = []
for s_ in sorted(E.season.unique()):
  tr, te = E[E.season != s_], E[E.season == s_]
  m = LogisticRegression().fit(tr[rcomp] / 100, tr.tv1)
  oos.append((int(s_), round(roc_auc_score(te.tv1, m.decision_function(te[rcomp] / 100)), 3)))
m = LogisticRegression().fit(E[rcomp] / 100, E.tv1)
wl = np.clip(m.coef_[0], 0, None); wl = wl / wl.sum()
rep['learned_tv_weights'] = dict(zip(rcomp, wl.round(3))); rep['learned_tv_raw_coef'] = dict(zip(rcomp, m.coef_[0].round(3)))
rep['learned_tv_oos_auc_by_season'] = oos; weights['C_learned_tv'] = list(wl.round(3))
cand['C_learned_tv'] = (X[rcomp] * wl).sum(axis=1)
# learned 2: what actually happened. Target = the realized swing in season outcomes (log), a close finish and how much
# both sides attacked (shots on target): a match that turned out to matter, stay tight and be lively. Seasons held out.
H = X[X.played & (X.season <= 2025) & X.R_real.notna()].copy()
sot = H.sot.fillna('') if 'sot' in H else None
def z(v): return (v - v.mean()) / v.std()
H['drama'] = z(np.log(H.R_real + 0.002)) + z(((H.hs - H['as']).abs() <= 1).astype(float)) + z(np.log1p(H.hs + H['as']))
from sklearn.linear_model import Ridge
r2 = []
for s_ in sorted(H.season.unique()):
  tr, te = H[H.season != s_], H[H.season == s_]
  mm = Ridge(alpha=1.0).fit(tr[rcomp] / 100, tr.drama)
  r2.append((int(s_), round(spearmanr(mm.predict(te[rcomp] / 100), te.drama)[0], 3)))
mm = Ridge(alpha=1.0).fit(H[rcomp] / 100, H.drama)
wd = np.clip(mm.coef_, 0, None); wd = wd / wd.sum()
rep['learned_drama_weights'] = dict(zip(rcomp, wd.round(3))); rep['learned_drama_raw'] = dict(zip(rcomp, mm.coef_.round(3)))
rep['learned_drama_oos_spearman'] = r2; weights['H_learned_drama'] = list(wd.round(3))
cand['H_learned_drama'] = (X[rcomp] * wd).sum(axis=1)
H_ids = set(H.id)
for k, v in cand.items(): X[k] = to100(pd.Series(v, index=X.index))
CANDS = list(cand)

# what drives each candidate: standardized regression of the candidate on the four components (shares of |beta|)
drv = {}
Zc = (X.loc[REFI, rcomp] - X.loc[REFI, rcomp].mean()) / X.loc[REFI, rcomp].std()
for k in CANDS:
  y = X.loc[REFI, k]; y = (y - y.mean()) / y.std()
  b = np.linalg.lstsq(np.c_[np.ones(len(Zc)), Zc.values], y.values, rcond=None)[0][1:]
  b = np.abs(b); drv[k] = dict(zip(['Quality', 'Competitiveness', 'Leverage', 'Importance'], (b / b.sum()).round(3)))
rep['drivers'] = drv

# ---------------- candidate tests
P = X[X.played & (X.season <= 2025)]
Lp = P[P.R_real.notna()].copy()
Lp['drama'] = H.set_index('id').loc[Lp.id, 'drama'].values
T = X[X.tv1.notna()]
res = {}
for k in CANDS:
  e = T[T.lg == 'epl']; o = T[T.lg != 'epl']
  res[k] = {'tv_auc_epl': round(roc_auc_score(e.tv1, e[k]), 3), 'tv_auc_other': round(roc_auc_score(o.tv1, o[k]), 3),
            'spearman_realized_swing': round(spearmanr(Lp[k], Lp.R_real)[0], 3),
            'spearman_drama': round(spearmanr(Lp[k], Lp.drama)[0], 3),
            'auc_close_finish': round(roc_auc_score((P.hs - P['as']).abs() <= 1, P[k]), 3)}
rep['candidates'] = res
rep['candidate_rank_corr'] = X.loc[REFI, CANDS].corr(method='kendall').round(2).to_dict()

# dead rubbers: league matches with nothing left for either side (every zone chance < 1% or > 99%)
X['dead'] = (X.I_prize < 0.01) & (X.lg.isin(['epl', 'bl', 'esp', 'ita', 'fra', 'eng2']))
rep['dead_rubber_mean'] = {k: round(X.loc[X.dead & (X.season <= 2025), k].mean(), 1) for k in CANDS}
rep['n_dead'] = int((X.dead & (X.season <= 2025)).sum())

# known matches
KNOWN = [
  ('2019-05-12', 'Brighton', 'Man City', 'EPL title, final day'), ('2022-05-22', 'Man City', 'Aston Villa', 'EPL title, final day'),
  ('2019-01-03', 'Man City', 'Liverpool', 'EPL title race, January'), ('2023-04-26', 'Man City', 'Arsenal', 'EPL title race'),
  ('2019-04-06', 'Bayern', 'Dortmund', 'BL title race'), ('2023-05-27', 'Dortmund', 'Mainz', 'BL title, final day'),
  ('2022-05-22', 'Sassuolo', 'AC Milan', 'Serie A title, final day'), ('2021-05-22', 'Valladolid', 'Atl Madrid', 'La Liga title, final day'),
  ('2021-05-23', 'Angers', 'Lille', 'Ligue 1 title, final day'), ('2019-05-07', 'Liverpool', 'Barcelona', 'UCL semi, 2nd leg'),
  ('2022-05-04', 'Real Madrid', 'Man City', 'UCL semi, 2nd leg'), ('2019-06-01', 'Spurs', 'Liverpool', 'UCL final'),
  ('2024-06-01', 'Dortmund', 'Real Madrid', 'UCL final'), ('2025-05-31', 'PSG', 'Internazionale', 'UCL final'),
  ('2021-05-29', 'Man City', 'Chelsea', 'UCL final'),
]
def find(date, h, a):
  m = X[(X.date == date) & X.h.map(NM).fillna('').str.contains(h, case=False) & X.a.map(NM).fillna('').str.contains(a, case=False)]
  if not len(m): m = X[(X.date == date) & X.name.str.contains(h.split()[0], case=False)]
  return m.head(1)
known = []
for date, h, a, why in KNOWN:
  m = find(date, h, a)
  if len(m): known.append({'id': m.id.iloc[0], 'match': m.name.iloc[0], 'date': date, 'why': why, **{k: round(float(m[k].iloc[0]), 1) for k in CANDS + comp + rcomp}})
  else: known.append({'match': f'{h} v {a}', 'date': date, 'why': why, 'missing': True})
rep['known'] = known

X.to_csv('out/rated.csv', index=False)
json.dump(rep, open('out/report.json', 'w'), indent=1, default=str)
print(json.dumps({k: rep[k] for k in rep if k not in ('known', 'candidate_rank_corr', 'tv_auc_components')}, default=str))
for k in known: print(k)
