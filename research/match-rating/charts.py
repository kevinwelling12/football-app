"""Pictures for the match rating short list -> /mnt/project-files/match-rating/ (and out/)."""
import json, sys, numpy as np, pandas as pd, matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
R = json.load(open('out/report.json'))
X = pd.read_csv('out/rated.csv', dtype={'id': str}, low_memory=False)
BG, T1, T2, GRID = '#191919', '#efefef', '#9c9c9c', '#333333'
S1, S2, S3, S4 = '#338ced', '#e76624', '#00a888', '#d28e05'
plt.rcParams.update({'figure.facecolor': BG, 'axes.facecolor': BG, 'text.color': T1, 'axes.labelcolor': T2, 'xtick.color': T2,
                     'ytick.color': T1, 'axes.edgecolor': GRID, 'font.size': 11, 'font.family': 'DejaVu Sans'})
NAMES = {'A3_expert_range': 'Balanced', 'D_either': 'Either way', 'H_learned_drama': 'Stakes-led (learned)',
         'G_ladder': 'Ladder', 'A2_equal_range': 'Equal weights', 'A_equal': 'Equal weights, by rank',
         'F_pca': 'Data shape (PCA)', 'B_geometric': 'All four needed', 'E_stakes_x_show': 'Stakes × show',
         'C_learned_tv': 'Broadcaster picks (learned)'}
SHORT = ['A3_expert_range', 'D_either', 'H_learned_drama']
ORDER = SHORT + ['G_ladder', 'A2_equal_range', 'A_equal', 'F_pca', 'B_geometric', 'E_stakes_x_show', 'C_learned_tv']
known = [k for k in R['known'] if not k.get('missing')]

# ---------- 1. scorecard
cols = [('Big matches\n(avg of 15)', lambda k: np.mean([m[k] for m in known]), True, '{:.0f}'),
        ('Lowest big\nmatch', lambda k: min(m[k] for m in known), True, '{:.0f}'),
        ('Dead rubbers\n(avg, lower better)', lambda k: R['dead_rubber_mean'][k], False, '{:.1f}'),
        ('Predicts what\nturned out to matter', lambda k: R['candidates'][k]['spearman_realized_swing'], True, '{:.2f}'),
        ('Matches US TV picks\n(other leagues)', lambda k: R['candidates'][k]['tv_auc_other'], True, '{:.2f}'),
        ('Matches US TV picks\n(Premier League)', lambda k: R['candidates'][k]['tv_auc_epl'], True, '{:.2f}')]
V = np.array([[f(k) for _, f, _, _ in cols] for k in ORDER])
score = np.zeros_like(V)
for j, (_, _, hi, _) in enumerate(cols):
  r = pd.Series(V[:, j]).rank(ascending=not hi, method='average').values  # 1 = best
  score[:, j] = 1 - (r - 1) / (len(ORDER) - 1)
cmap = LinearSegmentedColormap.from_list('b', ['#222a33', '#1f5fa8', '#5aa6f2'])
fig, ax = plt.subplots(figsize=(11.5, 6.4))
ax.imshow(score, cmap=cmap, aspect='auto', vmin=0, vmax=1)
for i in range(len(ORDER)):
  for j, (_, _, _, fmt) in enumerate(cols):
    ax.text(j, i, fmt.format(V[i, j]), ha='center', va='center', color=T1, fontsize=11, fontweight='bold' if i < 3 else 'normal')
ax.set_xticks(range(len(cols)), [c[0] for c in cols], fontsize=9.5, color=T2); ax.xaxis.tick_top()
ax.set_yticks(range(len(ORDER)), [('★ ' if k in SHORT else '') + NAMES[k] for k in ORDER])
for t, k in zip(ax.get_yticklabels(), ORDER): t.set_color(T1 if k in SHORT else T2)
ax.axhline(2.5, color=T2, lw=1.2)
for s in ax.spines.values(): s.set_visible(False)
ax.tick_params(length=0)
ax.set_xticks(np.arange(-.5, len(cols)), minor=True); ax.set_yticks(np.arange(-.5, len(ORDER)), minor=True)
ax.grid(which='minor', color=BG, lw=2)
fig.text(0.01, 0.02, 'Brighter = better than the other formulas on that test. Ratings are 0-100 against every match from 2017-18 to 2025-26 '
         '(Premier League, Bundesliga, La Liga, Serie A, Ligue 1, Championship, Champions League; 24,900 matches).', fontsize=8.5, color=T2, wrap=True)
fig.suptitle('Ten match rating formulas, six tests  (★ = short list)', x=0.01, ha='left', fontsize=14, fontweight='bold', y=0.99)
fig.tight_layout(rect=(0, 0.04, 1, 0.95)); fig.savefig(f'{OUT}/1-scorecard.png', dpi=160); plt.close()

# ---------- 2. known big matches + dead rubbers
lab = [f"{m['match']}  ·  {m['why']}" for m in known]
fig, (ax, bx) = plt.subplots(2, 1, figsize=(11.5, 7.6), gridspec_kw={'height_ratios': [len(known), 1.6]})
ys = np.arange(len(known))[::-1]
MK = list(zip(SHORT, (S1, S2, S3), ('o', 's', 'D'), (-0.22, 0, 0.22)))
for k, c, mk, off in MK:
  ax.scatter([m[k] for m in known], ys + off, s=58, color=c, marker=mk, edgecolor=BG, linewidth=2, label=NAMES[k], zorder=3)
  bx.scatter(R['dead_rubber_mean'][k], off, s=58, color=c, marker=mk, edgecolor=BG, linewidth=2, zorder=3)
ax.set_yticks(ys, lab, fontsize=9.5); ax.set_xlim(60, 100.8); ax.set_xticks([60, 70, 80, 90, 100])
bx.set_yticks([0], [f"Dead rubbers: nothing left for either club (avg of {R['n_dead']})"], fontsize=9.5)
bx.set_xlim(-1, 101); bx.set_ylim(-0.6, 0.6); bx.set_xticks([0, 25, 50, 75, 100])
for a_ in (ax, bx):
  a_.grid(axis='x', color=GRID, lw=0.8); a_.set_axisbelow(True)
  for s_ in ('top', 'right', 'left'): a_.spines[s_].set_visible(False)
  a_.tick_params(axis='y', length=0)
ax.legend(loc='lower center', bbox_to_anchor=(0.5, 1.0), ncol=3, frameon=False, fontsize=10.5)
ax.set_xlabel('Rating, 60 to 100 shown (0-100 = share of all 24,900 matches it beats)')
bx.set_xlabel('Rating, full 0-100 scale')
fig.suptitle('Famous big matches should land near 100, dead rubbers near 0', x=0.01, ha='left', fontsize=14, fontweight='bold')
fig.tight_layout(rect=(0, 0, 1, 0.95)); fig.savefig(f'{OUT}/2-known-matches.png', dpi=160); plt.close()

# ---------- 3. what drives each formula
fig, ax = plt.subplots(figsize=(11.5, 5.6))
parts = ['Quality', 'Competitiveness', 'Leverage', 'Importance']; cs = [S1, S2, S3, S4]
for i, k in enumerate(ORDER[::-1]):
  left = 0
  for p, c in zip(parts, cs):
    w = R['drivers'][k][p] * 100
    ax.barh(i, w - 0.4, left=left + 0.2, color=c, height=0.62)
    if w >= 7: ax.text(left + w / 2, i, f'{w:.0f}', ha='center', va='center', color=BG, fontsize=9, fontweight='bold')
    left += w
ax.set_yticks(range(len(ORDER)), [('★ ' if k in SHORT else '') + NAMES[k] for k in ORDER[::-1]])
for t, k in zip(ax.get_yticklabels(), ORDER[::-1]): t.set_color(T1 if k in SHORT else T2)
ax.set_xlim(0, 100); ax.set_xticks([0, 25, 50, 75, 100], ['0%', '25%', '50%', '75%', '100%'])
for s in ('top', 'right', 'left'): ax.spines[s].set_visible(False)
ax.tick_params(axis='y', length=0)
handles = [plt.Rectangle((0, 0), 1, 1, color=c) for c in cs]
ax.legend(handles, parts, loc='lower center', bbox_to_anchor=(0.5, 1.0), ncol=4, frameon=False)
fig.suptitle('What moves each rating (share of the effect)', x=0.01, ha='left', fontsize=14, fontweight='bold')
fig.text(0.01, 0.01, 'Share of each part in a standardized regression of the rating on the four parts. Leverage and importance overlap, '
         'so importance often shows less here than its weight.', fontsize=8.5, color=T2)
fig.tight_layout(rect=(0, 0.03, 1, 0.93)); fig.savefig(f'{OUT}/3-drivers.png', dpi=160); plt.close()

# ---------- 4. this week, three ways (rank slopegraph)
U = X[(X.date >= '2026-12-16') & (X.date <= '2026-12-22')].copy()
U['avg'] = U[SHORT].mean(axis=1)
top = U.sort_values('avg', ascending=False).head(12).copy()
for k in SHORT: top['r_' + k] = U[k].rank(ascending=False, method='first').reindex(top.index)
fig, ax = plt.subplots(figsize=(11.5, 7))
xs = [0, 1, 2]
LG = {'epl': 'PL', 'bl': 'BL', 'esp': 'LL', 'ita': 'SA', 'fra': 'L1', 'eng2': 'EFL', 'ucl': 'UCL'}
for _, m in top.iterrows():
  ranks = [m['r_' + k] for k in SHORT]
  ax.plot(xs, ranks, color=T2, lw=1.4, alpha=0.7, zorder=1)
  for x, k, c in zip(xs, SHORT, (S1, S2, S3)):
    ax.scatter(x, m['r_' + k], s=80, color=c, edgecolor=BG, linewidth=2, zorder=3)
  ax.text(-0.08, ranks[0], f"{m['name']} ({LG[m.lg]})  {m[SHORT[0]]:.0f}", ha='right', va='center', fontsize=9.5)
  ax.text(2.08, ranks[2], f"{m[SHORT[2]]:.0f}  {m['name']}", ha='left', va='center', fontsize=9.5, color=T2)
ax.set_xticks(xs, [NAMES[k] for k in SHORT], fontsize=11)
for t, c in zip(ax.get_xticklabels(), (S1, S2, S3)): t.set_color(T1)
ax.xaxis.tick_top(); ax.set_xlim(-1.35, 3.35); ax.invert_yaxis(); ax.set_yticks([])
for s in ax.spines.values(): s.set_visible(False)
ax.tick_params(length=0)
fig.suptitle('Next weekend (Dec 18-21): where each formula ranks the top 12', x=0.01, ha='left', fontsize=14, fontweight='bold')
fig.text(0.01, 0.01, f'Rank among the {len(U)} league matches that week in the leagues tested (higher on the page = better). Numbers are each '
         'formula\'s 0-100 rating.', fontsize=8.5, color=T2)
fig.tight_layout(rect=(0, 0.03, 1, 0.95)); fig.savefig(f'{OUT}/4-next-weekend.png', dpi=160); plt.close()
print('ok')
