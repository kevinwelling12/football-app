"""Season and tie simulations for the match rating research.

For every league match (5 big leagues, Championship, Champions League group / league phase) it simulates the rest of
the season from the table as it stood that morning, then re-ranks the same simulations with the match forced to a home
win, a draw and an away win (common random numbers, so the differences are not noise). From that it records:
  - each club's zone chances before the match and given each result (all clubs in the competition, not just the two),
  - a second, independent batch for the realized swing once the real result is known (the validation target).
Champions League knockout ties are handled exactly per tie (two legs, away goals before 2021-22, extra time, penalties).
Output: out/stakes.parquet-like CSV (one row per match) with raw stake measures; out/swings.json (top moves per match).
"""
import json, sys, numpy as np, pandas as pd
from collections import defaultdict

rng = np.random.default_rng(7)
D = pd.read_csv('out/matches.csv', dtype={'id': str, 'h': str, 'a': str, 'stage': str})
ELO = {int(k): v for k, v in json.load(open('out/elo.json')).items()}
EDAYS = np.array(sorted(ELO))
D['date'] = D.t.str[:10]
D['played'] = D.st.isin(['ft', 'aet', 'pen']) & D.hs.notna()

# Prize values (the same ladder across competitions). Nested zones (title inside top 4) add up on purpose: winning the
# league is worth the title plus the Champions League place.
ZONES = {
  'epl': [('title', 0, 1, 1.0), ('ucl', 0, 4, 0.6), ('eur', 4, 6, 0.25), ('rel', 17, 20, 0.8)],
  'esp': [('title', 0, 1, 1.0), ('ucl', 0, 4, 0.6), ('eur', 4, 6, 0.25), ('rel', 17, 20, 0.8)],
  'ita': [('title', 0, 1, 1.0), ('ucl', 0, 4, 0.6), ('eur', 4, 6, 0.25), ('rel', 17, 20, 0.8)],
  'bl':  [('title', 0, 1, 1.0), ('ucl', 0, 4, 0.6), ('eur', 4, 6, 0.25), ('po', 15, 16, 0.3), ('rel', 16, 18, 0.8)],
  'fra': [('title', 0, 1, 1.0), ('ucl', 0, 3, 0.6), ('ucq', 3, 4, 0.35), ('eur', 4, 6, 0.25), ('po', -3, -2, 0.3), ('rel', -2, None, 0.8)],
  'eng2': [('auto', 0, 2, 0.8), ('po', 0, 6, 0.35), ('rel', 21, 24, 0.4)],
  'uclg': [('r16', 0, 2, 0.5), ('uel', 2, 3, 0.1)],           # group stage to 2023-24
  'uclp': [('top8', 0, 8, 0.2), ('ko', 0, 24, 0.4)],          # league phase from 2024-25
}
# a knockout tie's prize = the value of reaching the next round
KO_PRIZE = {'knockout-round-playoffs': 0.5, 'round-of-16': 0.6, 'quarterfinals': 0.75, 'semifinals': 0.9, 'final': 1.2}

# ---- Elo -> scoring rates, fitted on the walk-forward rates (per competition)
def fit_rates():
  out = {}
  for lg, g in D.groupby('lg'):
    dr = (g.eh - g.ea).values / 400
    X = np.c_[np.ones(len(g)), dr]
    bh = np.linalg.lstsq(X, np.log(g.lh.values), rcond=None)[0]
    ba = np.linalg.lstsq(X, np.log(g.la.values), rcond=None)[0]
    out[lg] = (bh, ba)
  return out
RATES = fit_rates()
def elo_at(day):
  i = np.searchsorted(EDAYS, day, side='right') - 1
  return ELO[int(EDAYS[max(i, 0)])]

def rates_for(lg, hs, as_, elo):
  bh, ba = RATES[lg]
  dr = np.array([(elo.get(h, 1500) - elo.get(a, 1500)) / 400 for h, a in zip(hs, as_)])
  return np.exp(bh[0] + bh[1] * dr), np.exp(ba[0] + ba[1] * dr)

def zone_bounds(z, T):
  _, a, b, w = z
  a = a if a >= 0 else T + a
  b = T if b is None else (b if b >= 0 else T + b)
  return a, b, w

def outcome_draw(lh, la, n, o, u):
  """Scorelines conditional on outcome o (1 home, 0 draw, -1 away) by inverse CDF on uniforms u (common numbers)."""
  k = np.arange(11)
  ph = np.exp(-lh) * lh ** k / np.cumprod(np.r_[1, k[1:]]); pa = np.exp(-la) * la ** k / np.cumprod(np.r_[1, k[1:]])
  g = np.outer(ph, pa)
  H, A = np.meshgrid(k, k, indexing='ij')
  mask = (np.sign(H - A) == o)
  p = (g * mask).ravel(); p /= p.sum()
  idx = np.searchsorted(np.cumsum(p), u * (1 - 1e-12))
  return H.ravel()[idx], A.ravel()[idx]

def sim_competition(lg, zkey, M, N=2000, seed=0):
  """M: matches of one table (league season, or one UCL group / the league phase). Returns per-match stakes rows."""
  r = np.random.default_rng(seed)
  M = M.sort_values('t').reset_index(drop=True)
  teams = sorted(set(M.h) | set(M.a)); T = len(teams); ix = {t: i for i, t in enumerate(teams)}
  Z = [zone_bounds(z, T) for z in ZONES[zkey]]; zn = [z[0] for z in ZONES[zkey]]
  hi = M.h.map(ix).values; ai = M.a.map(ix).values
  rows = []
  for date, day_m in M.groupby('date', sort=True):
    first = day_m.index.min()
    known = M.index[(M.index < first) & M.played.values]
    # current table
    pts = np.zeros(T); gd = np.zeros(T); gf = np.zeros(T)
    for j in known:
      h, a, x, y = hi[j], ai[j], M.hs[j], M['as'][j]
      gf[h] += x; gf[a] += y; gd[h] += x - y; gd[a] += y - x
      pts[h] += 3 if x > y else 1 if x == y else 0; pts[a] += 3 if y > x else 1 if x == y else 0
    rest = np.array([j for j in M.index if j not in set(known)])
    elo = elo_at(int(M.day[first]))
    lh, la = rates_for(lg, M.h.values[rest], M.a.values[rest], elo)
    def batch(sd):
      rr = np.random.default_rng(sd)
      GH = rr.poisson(lh, (N, len(rest))); GA = rr.poisson(la, (N, len(rest)))
      P = np.tile(pts, (N, 1)); G = np.tile(gd, (N, 1)); F = np.tile(gf, (N, 1))
      rows_i = np.arange(N)[:, None]
      hh = hi[rest][None, :].repeat(N, 0); aa = ai[rest][None, :].repeat(N, 0)
      w = (GH > GA) * 3 + (GH == GA); l = (GA > GH) * 3 + (GH == GA)
      np.add.at(P, (rows_i.repeat(len(rest), 1), hh), w); np.add.at(P, (rows_i.repeat(len(rest), 1), aa), l)
      np.add.at(G, (rows_i.repeat(len(rest), 1), hh), GH - GA); np.add.at(G, (rows_i.repeat(len(rest), 1), aa), GA - GH)
      np.add.at(F, (rows_i.repeat(len(rest), 1), hh), GH); np.add.at(F, (rows_i.repeat(len(rest), 1), aa), GA)
      noise = rr.random((N, T))
      return GH, GA, P, G, F, noise
    def zones_of(P, G, F, noise):
      key = P * 1e6 + G * 1e3 + F + noise
      order = np.argsort(-key, axis=1); rank = np.empty_like(order); rank[np.arange(N)[:, None], order] = np.arange(T)[None, :]
      return np.stack([(rank >= a) & (rank < b) for a, b, _ in Z], 2)  # N x T x Zones
    B1 = batch(seed * 1000 + hash(date) % 1000); B2 = batch(seed * 1000 + hash(date) % 1000 + 500)
    for j in day_m.index:
      if j not in set(rest): continue
      k = int(np.where(rest == j)[0][0]); h, a = hi[j], ai[j]
      lhj, laj = lh[k], la[k]
      # outcome probabilities from the dumped walk-forward grid
      po = np.array([M.pH[j], M.pD[j], M.pA[j]])
      cond = {}; cond2 = {}
      u = r.random(N)
      for B, store in ((B1, cond), (B2, cond2)):
        GH, GA, P, G, F, noise = B
        base_h, base_a = GH[:, k], GA[:, k]
        for o in (1, 0, -1):
          x, y = outcome_draw(lhj, laj, N, o, u)
          P2 = P.copy(); G2 = G.copy(); F2 = F.copy()
          def pt(p, q): return (p > q) * 3 + (p == q)
          P2[:, h] += pt(x, y) - pt(base_h, base_a); P2[:, a] += pt(y, x) - pt(base_a, base_h)
          G2[:, h] += (x - y) - (base_h - base_a); G2[:, a] += (y - x) - (base_a - base_h)
          F2[:, h] += x - base_h; F2[:, a] += y - base_a
          store[o] = zones_of(P2, G2, F2, noise).mean(0)  # T x Zones
      C = np.stack([cond[1], cond[0], cond[-1]])        # 3 x T x Z
      Pz = np.tensordot(po, C, 1)                         # T x Z before the match
      dev = C - Pz[None]
      wz = np.array([z[2] for z in Z])
      # leverage formulations
      L_range2 = sum((C[:, s].max(0) - C[:, s].min(0)) @ wz for s in (h, a))
      L_exp2 = sum((po @ np.abs(dev[:, s])) @ wz for s in (h, a))
      L_exp = 0.5 * (po @ np.abs(dev).sum(1)) @ wz           # mass moved, all clubs
      L_sd = 0.5 * np.sqrt(np.tensordot(po, dev ** 2, 1)).sum(0) @ wz        # per-club SD, summed
      # importance formulations (before the match, the two clubs)
      live = 4 * Pz * (1 - Pz)
      I_live = (live[h] + live[a]) @ wz
      I_max = max((live[h] * wz).max(), (live[a] * wz).max())
      soft = np.minimum(1, 20 * np.minimum(Pz, 1 - Pz))   # 1 once a zone is at least 5% either way, 0 when decided
      I_prize = (soft[h] * wz).max() + (soft[a] * wz).max()
      # realized swing, independent batch
      C2 = np.stack([cond2[1], cond2[0], cond2[-1]]); Pz2 = np.tensordot(po, C2, 1)
      if M.played[j]:
        o = int(np.sign(M.hs[j] - M['as'][j])); oi = {1: 0, 0: 1, -1: 2}[o]
        R_real = 0.5 * np.abs(C2[oi] - Pz2).sum(0) @ wz
      else:
        R_real = np.nan
      # biggest moves, for the examples
      sw = []
      for s, side in ((h, 'h'), (a, 'a')):
        for zi, name in enumerate(zn):
          d = C[0, s, zi] - C[2, s, zi]
          if abs(d) >= 0.05: sw.append((side, name, round(float(Pz[s, zi]), 3), round(float(d), 3)))
      rows.append(dict(id=M.id[j], L_range2=L_range2, L_exp2=L_exp2, L_exp=L_exp, L_sd=L_sd, I_live=I_live, I_max=I_max, I_prize=I_prize,
                       R_real=R_real, pz=json.dumps({zn[zi]: [round(float(Pz[h, zi]), 3), round(float(Pz[a, zi]), 3)] for zi in range(len(zn))}), rem=len(rest) / len(M), swings=json.dumps(sw)))
  return rows

def ucl_groups(M):
  """Split a group-stage season into its groups (connected clubs)."""
  par = {}
  def f(x):
    while par.setdefault(x, x) != x: x = par[x]
    return x
  for h, a in zip(M.h, M.a): par[f(h)] = f(a)
  return [M[M.h.map(f) == g] for g in set(map(f, M.h))]

def tie_prob(l1, agg, away_rule, n=40000, seed=1):
  """P(club A goes through). Leg data from A's perspective: l1 = (A goals rate, B rate) for each remaining leg, with venue
  flags. agg = (A goals, B goals, A away goals, B away goals) so far."""
  r = np.random.default_rng(seed)
  a_g, b_g, a_aw, b_aw = [np.full(n, v, float) for v in agg]
  last = None
  for (ra, rb, a_home) in l1:
    x = r.poisson(ra, n); y = r.poisson(rb, n)
    a_g += x; b_g += y
    if a_home: b_aw += y
    else: a_aw += x
    last = (ra, rb, a_home)
  win = a_g > b_g
  tie = a_g == b_g
  if away_rule:
    win |= tie & (a_aw > b_aw); tie &= (a_aw == b_aw)
  # extra time in the last leg (30 min), then penalties
  ra, rb, a_home = last
  x = r.poisson(ra / 3, n); y = r.poisson(rb / 3, n)
  et_win = x > y; et_tie = x == y
  if away_rule:  # away goals in extra time count double for the visitor of the second leg
    et_win |= et_tie & (~np.bool_(a_home)) & (x > 0)
    et_tie &= ~((~np.bool_(a_home)) & (x > 0)) & ~(np.bool_(a_home) & (y > 0))
  pen = r.random(n) < 0.5
  win |= tie & (et_win | (et_tie & pen))
  return win.mean()

def ko_rows(M):
  out = []
  M = M[M.stage.isin(KO_PRIZE)]
  for (season, stage), g in M.groupby(['season', 'stage']):
    pairs = defaultdict(list)
    for j, m in g.iterrows(): pairs[frozenset((m.h, m.a))].append(m)
    for key, legs in pairs.items():
      legs = sorted(legs, key=lambda m: m.t)
      A = legs[0].h; prize = KO_PRIZE[stage]; away_rule = season < 2021
      def leg_rates(m): return (m.lh, m.la, True) if m.h == A else (m.la, m.lh, False)
      agg = [0, 0, 0, 0]
      for li, m in enumerate(legs):
        remaining = [leg_rates(x) for x in legs[li:]]
        # given each result of this leg (representative scorelines drawn from the leg's grid)
        conds = []
        for o in (1, 0, -1):
          x, y = outcome_draw(m.lh, m.la, 4000, o, np.random.default_rng(3).random(4000))
          ps = []
          for xx, yy in list(zip(x, y))[:60]:  # 60 representative scorelines per outcome
            a2 = list(agg)
            ag, bg = (xx, yy) if m.h == A else (yy, xx)
            a2[0] += ag; a2[1] += bg
            if m.h == A: a2[3] += yy
            else: a2[2] += yy
            if li + 1 < len(legs): ps.append(tie_prob([leg_rates(z) for z in legs[li + 1:]], a2, away_rule, n=4000))
            else:
              if a2[0] != a2[1]: ps.append(float(a2[0] > a2[1]))
              elif away_rule and len(legs) == 2 and a2[2] != a2[3]: ps.append(float(a2[2] > a2[3]))
              else: ps.append(_et_pen(m, A))
          conds.append(np.mean(ps))
        po = np.array([m.pH, m.pD, m.pA]); conds = np.array(conds)
        pA = po @ conds  # consistent prior from the same conditional grid
        dev = conds - pA
        live = 4 * pA * (1 - pA)
        row = dict(id=m.id, L_range2=prize * 2 * (conds.max() - conds.min()), L_exp2=prize * 2 * (po @ np.abs(dev)),
                   L_exp=prize * (po @ np.abs(dev)), L_sd=prize * np.sqrt(po @ dev ** 2), I_live=prize * 2 * live, I_max=prize * live, I_prize=prize * 2 * min(1, 20 * min(pA, 1 - pA)), pz=json.dumps({'through': [round(float(pA if m.h == A else 1 - pA), 3), round(float(1 - pA if m.h == A else pA), 3)]}),
                   rem=0.0, swings=json.dumps([('h' if m.h == A else 'a', 'through', round(float(pA), 3), round(float(conds[0] - conds[2]), 3))]))
        if m.played:
          o = int(np.sign(m.hs - m['as'])); row['R_real'] = prize * abs(conds[{1: 0, 0: 1, -1: 2}[o]] - pA)
          ag, bg = (m.hs, m['as']) if m.h == A else (m['as'], m.hs)
          agg[0] += ag; agg[1] += bg
          if m.h == A: agg[3] += m['as']
          else: agg[2] += (m['as'] if m.a == A else 0)
        else: row['R_real'] = np.nan
        out.append(row)
  return out

def _et_pen(m, A):
  """Level after the last leg's 90 minutes: extra time then penalties, from A's side."""
  ra, rb = (m.lh, m.la) if m.h == A else (m.la, m.lh)
  r = np.random.default_rng(5); x = r.poisson(ra / 3, 20000); y = r.poisson(rb / 3, 20000)
  return float(np.mean((x > y) + (x == y) * 0.5))

if __name__ == '__main__':
  only = sys.argv[1:]  # optional league filter
  rows = []
  for lg in ['epl', 'bl', 'esp', 'ita', 'fra', 'eng2']:
    if only and lg not in only: continue
    for season, M in D[(D.lg == lg)].groupby('season'):
      rows += sim_competition(lg, lg, M, seed=season)
      print(lg, season, len(rows), flush=True)
  if not only or 'ucl' in only:
    U = D[D.lg == 'ucl']
    for season, M in U.groupby('season'):
      G = M[M.stage.isna()]
      if season <= 2023:
        for gm in ucl_groups(G): rows += sim_competition('ucl', 'uclg', gm, seed=season)
      elif len(G): rows += sim_competition('ucl', 'uclp', G, seed=season)
      print('ucl', season, len(rows), flush=True)
    rows += ko_rows(U)
  pd.DataFrame(rows).to_csv('out/stakes' + ('_' + '_'.join(only) if only else '') + '.csv', index=False)
  print('done', len(rows))
