# Neutral match rating (research)

Research for a new match rating that ignores team fandom and affinity. Nothing here is wired into the app.

## Four ingredients

- Quality: how good both clubs are, from Elo, using a soft minimum so the weaker side counts more (power mean, p = -8).
- Competitiveness: chance the final margin is one goal or less, from the Dixon-Coles score grid. Beat entropy, rating gap and win ratio on close-finish AUC (0.593).
- Leverage: how much the result is expected to move every club's chances of title, Europe, relegation, playoffs or knockout progress, weighted by prize size. Season simulation, 2,000 runs per match, common random numbers for each forced result. Best match to realized swing (Spearman 0.765 vs 0.693 for the app's current range measure).
- Importance: the biggest prize still live for each side, summed. Keeps final-day deciders high even when one side is a heavy favourite.

## Candidates tried (9)

Equal by rank, equal by range, expert weights ("Balanced"), geometric, either way ("stakes OR show"), stakes x show, prize ladder, PCA weights, learned from US TV picks, learned from realized drama ("Stakes-led").

Tests: big-match average and floor on 15 famous matches, dead-rubber average (645 matches), Spearman with realized swing on an independent simulation batch, AUC for US national-TV picks (EPL and others, 2024+).

## Short list

| | Big avg | Lowest big | Dead rubbers | Realized rho | TV AUC |
|---|---|---|---|---|---|
| Balanced (Q .25, C .15, L .35, I .25) | 97 | 91 | 1.6 | .61 | .70 |
| Either way: 100(1-(1-stake)(1-show)) | 99 | 97 | 2.2 | .65 | .65 |
| Stakes-led (ridge on drama, ~95% leverage) | 97 | 64 | 1.5 | .77 | .65 |

Final ratings are percentiles (0-100) against all matches from 2017-18 to 2025-26.

## Run

    node dump.mjs                     # walk-forward ratings -> out/matches.csv
    PYTHONHASHSEED=0 python3 stakes.py epl bl   # (and esp ita, fra eng2, ucl)
    python3 analysis.py               # candidates, tests -> out/rated.csv, out/report.json
    python3 charts.py <dir>           # four PNGs

Needs numpy, scipy, pandas, scikit-learn, matplotlib. Large outputs in out/ are git-ignored.
