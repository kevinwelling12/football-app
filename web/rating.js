// Neutral match rating, "Either way" (Kevin picked it 2026-12-15 from research/match-rating/: nine blends tested on
// 24,900 European matches 2017-18 to 2025-26). No Affinity, no favourite clubs: the same number for everyone.
//   Quality         Q: the two clubs' Elo, leaning to the weaker one (power mean, p = -8)
//   Competitiveness C: chance the final margin is a goal or less, from the match grid
//   Leverage        L: how far the result is expected to move every club's chances of each prize (sim.js lev)
//   Importance      I: the biggest prize still open for each side, summed (sim.js ip)
// Each is scaled 0-100 against the reference seasons (1st percentile -> 0, 99.5th -> 100; leverage and importance on a
// log scale), then: stake = (L + I) / 2, show = (Q + C) / 2, Either way = 1 - (1 - stake)(1 - show): big when it
// matters OR when it is elite and even. Shown as a percentile, 0-100: the share of reference matches it beats.
// The research measured leverage as mass moved (L_exp); the app uses the per-club spread (L_sd), which the season
// simulation can estimate without forcing each result, and which ranks matches the same way (Spearman 0.997).
// REF: research/match-rating/make_ref.py. Elo pools other than Europe (MLS + Liga MX, NWSL, USL, national teams) are
// read on the same scale, which treats each pool's average club like the European pool's: a rough match.

// prizes: one ladder everywhere (the research's), nested zones add up (the title is worth the title plus a top-4 place)
const EURO = { title: 1, ucl: 0.6, ucq: 0.35, eur: 0.25, po: 0.3, rel: 0.8 };
const PHASE = { r16: 0.2, ko: 0.4 }; // UEFA league phase: top 8, top 24
const US = { shield: 0.5, bye: 0.25, home: 0.25, po: 0.35, champ: 1 }; // champ = win the play-offs (sim OUT)
export const PRIZE = { epl: EURO, bl: EURO, esp: EURO, ita: EURO, fra: EURO, eng2: { auto: 0.8, po: 0.35, rel: 0.4 },
  ucl: PHASE, uel: PHASE, uecl: PHASE, mls: US, usl: US, nwsl: US, mex: US };
// a knockout tie: the prize is reaching the next round, by how many ties are left at that stage
const ladder = ties => (ties <= 1 ? 1.2 : ties <= 2 ? 0.9 : ties <= 4 ? 0.75 : ties <= 8 ? 0.6 : ties <= 16 ? 0.5 : 0.4);
// the ladder is the research's for the Champions League; other cups are worth less to win than a league title, so
// their ladder is scaled (my call, 2026-12-15, by what winning brings: a European place, a trophy, prize money).
// A league's own play-offs decide its champion: full ladder.
const CUP = { ucl: 1, uel: 0.6, uecl: 0.4, ccc: 0.6, fac: 0.5, flc: 0.35, usoc: 0.35, lcup: 0.35,
  cnl: 0.5, unl: 0.5, wcc: 0.6, wwcq: 0.8 };
export const koPrize = (k, ties) => ladder(ties) * (CUP[k] ?? 1);

const REF = { Q: [1347.04862, 1866.42373], C: [0.3125, 0.73817], L: [-6.21461, -1.32301], I: [-6.21461, 0.69415],
  D: [4.081, 43.08, 50.488, 54.964, 58.542, 61.551, 64.198, 66.803, 69.272, 71.268, 73.038, 74.234, 75.318, 76.42, 77.612, 78.433, 79.144, 79.851, 80.416, 80.838, 81.31, 81.688, 82.051, 82.423, 82.755, 83.01, 83.299, 83.515, 83.777, 84.008, 84.24, 84.44, 84.626, 84.796, 84.982, 85.141, 85.286, 85.453, 85.578, 85.72, 85.853, 85.975, 86.122, 86.257, 86.386, 86.504, 86.631, 86.771, 86.884, 86.989, 87.097, 87.207, 87.315, 87.419, 87.53, 87.636, 87.759, 87.869, 87.976, 88.09, 88.191, 88.307, 88.409, 88.512, 88.599, 88.716, 88.803, 88.889, 88.988, 89.07, 89.145, 89.238, 89.319, 89.393, 89.467, 89.545, 89.617, 89.691, 89.758, 89.83, 89.89, 89.963, 90.029, 90.089, 90.151, 90.21, 90.278, 90.346, 90.418, 90.486, 90.546, 90.605, 90.66, 90.715, 90.763, 90.815, 90.873, 90.928, 90.973, 91.014, 91.061, 91.123, 91.174, 91.229, 91.273, 91.323, 91.38, 91.428, 91.482, 91.526, 91.574, 91.622, 91.669, 91.719, 91.762, 91.807, 91.857, 91.904, 91.958, 92.002, 92.052, 92.097, 92.151, 92.204, 92.249, 92.295, 92.341, 92.385, 92.44, 92.483, 92.529, 92.576, 92.621, 92.667, 92.716, 92.763, 92.816, 92.859, 92.901, 92.952, 92.997, 93.041, 93.081, 93.128, 93.177, 93.232, 93.289, 93.335, 93.39, 93.444, 93.494, 93.533, 93.58, 93.638, 93.692, 93.754, 93.807, 93.853, 93.914, 93.976, 94.035, 94.085, 94.151, 94.205, 94.265, 94.324, 94.39, 94.462, 94.536, 94.598, 94.669, 94.731, 94.803, 94.871, 94.94, 95.017, 95.096, 95.186, 95.269, 95.34, 95.428, 95.53, 95.628, 95.728, 95.839, 95.956, 96.076, 96.187, 96.33, 96.458, 96.598, 96.749, 96.932, 97.103, 97.315, 97.605, 97.871, 98.161, 98.549, 98.985, 100.0] };

export const quality = (a, b) => ((a ** -8 + b ** -8) / 2) ** (-1 / 8);
// P(|home goals - away goals| <= 1) from a scoreline grid (rows home, columns away, width w)
export function closeness(g, w) {
  let s = 0, t = 0;
  for (let h = 0; h < w; h++) for (let a = 0; a < w; a++) { const p = g[h * w + a]; t += p; if (Math.abs(h - a) <= 1) s += p; }
  return t ? s / t : null;
}
// 1 once a prize is at least 5% either way, 0 when decided
export const soft = p => Math.min(1, 20 * Math.min(p, 1 - p));
// a knockout match's stakes from P(side A goes through) given each result (home win, draw, away win) and their chances
export function koStakes(cond, po, prize) {
  const p = cond.reduce((s, c, o) => s + po[o] * c, 0);
  const v = cond.reduce((s, c, o) => s + po[o] * (c - p) ** 2, 0);
  return { L: prize * Math.sqrt(v), I: prize * 2 * soft(p), through: p };
}

const scale = (v, [lo, hi], log) => { const x = log ? Math.log(v + 0.002) : v; return Math.max(0, Math.min(100, 100 * (x - lo) / (hi - lo))); };
function percentile(x) {
  const t = REF.D, n = t.length - 1;
  if (x <= t[0]) return 0; if (x >= t[n]) return 100;
  let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= x) lo = m; else hi = m; }
  return 100 * (lo + (t[hi] > t[lo] ? (x - t[lo]) / (t[hi] - t[lo]) : 0)) / n;
}
// {Q, C, L, I} raw -> { score 0-100, parts 0-100 each, stake, show (0-1), lead: 'stakes' | 'show' | null }
export function rate({ Q, C, L, I }) {
  if ([Q, C, L, I].some(v => v == null || !Number.isFinite(v))) return null;
  const q = scale(Q, REF.Q), c = scale(C, REF.C), l = scale(L, REF.L, true), i = scale(I, REF.I, true);
  const stake = (l + i) / 200, show = (q + c) / 200;
  const score = percentile(100 * (1 - (1 - stake) * (1 - show)));
  return { score, parts: { q, c, l, i }, stake, show, lead: Math.abs(stake - show) < 0.15 ? null : stake > show ? 'stakes' : 'show' };
}
