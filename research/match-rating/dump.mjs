// Walk-forward match probabilities and pre-match Elo for the European competitions, plus weekly Elo snapshots,
// for the match rating research (research/match-rating). Leak-free: a match only sees matches before its week.
// Usage: node research/match-rating/dump.mjs  -> research/match-rating/out/matches.csv, elo.json
import fs from 'node:fs';
import { loadPool, played } from '../../scripts/lib/history.mjs';
import { Elo, fitShotModel, fitStrength, rates } from '../../scripts/lib/ratings.mjs';
import { grid, outcomes, W, KMAX } from '../../web/engine.js';

const params = JSON.parse(fs.readFileSync('model/params.json', 'utf8')).eur;
const P = params.P, rho = params.rho, drawK = params.drawK;
const OUT = new Set(['epl', 'bl', 'esp', 'ita', 'fra', 'eng2', 'ucl', 'uel', 'uecl', 'fac', 'flc']);
const FROM = 2017;
const { matches, teams } = loadPool('eur');
const sm = fitShotModel(matches.filter(m => m.season < FROM));
const elo = new Elo();
const rows = [], snaps = {};
const lgClubs = {}; // clubs seen per tracked league-season
for (const m of matches) if (OUT.has(m.lg)) (lgClubs[m.lg] ||= new Set()).add(m.h);
const test = matches.filter(m => OUT.has(m.lg) && m.season >= FROM);
let i = 0, ei = 0;
const t0 = Date.now();
for (let day = Math.floor(test[0].d); i < test.length; day += 7) {
  while (ei < matches.length && matches[ei].d < day) elo.add(matches[ei++]);
  const fit = fitStrength(matches, day, P, elo.R, sm);
  // weekly Elo snapshot for clubs of the tracked leagues
  const s = {}; for (const lg of ['epl', 'bl', 'esp', 'ita', 'fra', 'eng2', 'ucl', 'uel', 'uecl']) for (const t of lgClubs[lg] || []) if (elo.R[t] != null) s[t] = Math.round(elo.R[t]);
  snaps[day] = s;
  while (i < test.length && test[i].d < day + 7) {
    const m = test[i++];
    const [lh, la] = rates(fit, m, elo.R, P);
    const g = grid(lh, la, rho, drawK), r = outcomes(g);
    let close = 0; for (let h = 0; h <= KMAX; h++) for (let a = 0; a <= KMAX; a++) if (Math.abs(h - a) <= 1) close += g[h * W + a];
    rows.push([m.id, m.lg, m.season, m.t, m.stage || '', m.leg || '', m.n ? 1 : 0, m.h, m.a, m.hs ?? '', m.as ?? '', m.st, m.so ? m.so.join('-') : '',
      Math.round(elo.R[m.h] ?? 0), Math.round(elo.R[m.a] ?? 0), lh.toFixed(4), la.toFixed(4), r.H.toFixed(4), r.D.toFixed(4), r.A.toFixed(4), close.toFixed(4),
      JSON.stringify(m.tv || '').replace(/,/g, ';'), day]);
  }
  if (day % 70 === 0) console.log(new Date(day * 864e5).toISOString().slice(0, 10), rows.length, ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
fs.mkdirSync('research/match-rating/out', { recursive: true });
const head = 'id,lg,season,t,stage,leg,n,h,a,hs,as,st,so,eh,ea,lh,la,pH,pD,pA,pClose,tv,day';
fs.writeFileSync('research/match-rating/out/matches.csv', head + '\n' + rows.map(r => r.join(',')).join('\n'));
fs.writeFileSync('research/match-rating/out/elo.json', JSON.stringify(snaps));
const names = {}; for (const t in teams) names[t] = teams[t].s || teams[t].n;
fs.writeFileSync('research/match-rating/out/teams.json', JSON.stringify(names));
console.log('done', rows.length);
