// node --test test/
// Checks the two rules that must never be wrong: clinched/eliminated claims hold in every possible finish, and the
// season simulation orders a finished table exactly like the table does (tiebreakers, head-to-head included).
import test from 'node:test';
import assert from 'node:assert/strict';
import { statuses } from '../web/clinch.js';
import { simulate, standings, labelPostseason } from '../web/sim.js';
import { rng, grid, advance } from '../web/engine.js';

const ZONES = [{ key: 'title', from: 1, to: 1 }, { key: 'top2', from: 1, to: 2 }, { key: 'mid', from: 3, to: 4 }, { key: 'bot', from: 5, to: 6 }];
const league = (n, matches) => ({ key: 't', teams: Array.from({ length: n }, (_, i) => ({ n: 'Club ' + i, s: 'C' + i, A: 1, D: 1, g: '' })),
  matches, base: [1.5, 1.2], P: { rho: 0, drawK: 1, mktW: 0 } });
const day = k => new Date(Date.UTC(2026, 0, 1 + k)).toISOString();

// a double round robin among n clubs, the last `left` matches still to play, earlier ones with random scores
function randomSeason(r, n, left) {
  const ms = []; let k = 0;
  for (let h = 0; h < n; h++) for (let a = 0; a < n; a++) if (h !== a) ms.push({ id: 'm' + k, t: day(k++), h, a, st: 'pre', lh: 1.4, la: 1.1 });
  ms.sort(() => r() - 0.5).forEach((m, i) => { m.t = day(i); });
  for (const m of ms.slice(0, ms.length - left)) Object.assign(m, { st: 'ft', hs: Math.floor(r() * 3), as: Math.floor(r() * 3) });
  return ms;
}

test('clinched and eliminated hold in every finish (brute force)', () => {
  const r = rng(1);
  for (const tiebreak of [['pts', 'gd', 'gf'], ['pts', 'w', 'gd', 'gf']]) {
    const rules = { tiebreak, zones: ZONES }, wins = tiebreak[1] === 'w';
    for (let trial = 0; trial < 300; trial++) {
      const ms = randomSeason(r, 6, 3 + (trial % 4)), L = league(6, ms), st = statuses(L, rules, ms);
      const rem = ms.filter(m => m.st !== 'ft');
      const pts0 = Array(6).fill(0), w0 = Array(6).fill(0);
      for (const m of ms) if (m.st === 'ft') { if (m.hs > m.as) { pts0[m.h] += 3; w0[m.h]++; } else if (m.hs < m.as) { pts0[m.a] += 3; w0[m.a]++; } else { pts0[m.h]++; pts0[m.a]++; } }
      for (let c = 0; c < 3 ** rem.length; c++) {
        const pts = pts0.slice(), w = w0.slice();
        rem.forEach((m, j) => { const o = Math.floor(c / 3 ** j) % 3; if (o === 0) { pts[m.h] += 3; w[m.h]++; } else if (o === 2) { pts[m.a] += 3; w[m.a]++; } else { pts[m.h]++; pts[m.a]++; } });
        for (let t = 0; t < 6; t++) {
          // places t can end up in this finish, whatever the tiebreakers we can't know (goal difference)
          let best = 1, worst = 1;
          for (let i = 0; i < 6; i++) if (i !== t) {
            const above = pts[i] > pts[t] || (wins && pts[i] === pts[t] && w[i] > w[t]);
            const level = pts[i] === pts[t] && (!wins || w[i] === w[t]);
            if (above) { best++; worst++; } else if (level) worst++;
          }
          for (const z of ZONES) {
            const s = st[z.key][t], why = `${tiebreak} trial ${trial} club ${t} ${z.key} finish ${c}: places ${best}-${worst}`;
            if (s === 'in') assert.ok(best >= z.from && worst <= z.to, 'claimed in, ' + why);
            if (s === 'out') assert.ok(best > z.to || worst < z.from, 'claimed out, ' + why);
          }
        }
      }
    }
  }
});

test('the simulation orders a finished table like the table, head-to-head included', () => {
  // A (0) and B (1) level on points; B has the better goal difference, A won both meetings: A must be above B
  const res = [[0, 1, 1, 0], [1, 0, 0, 1], [0, 2, 0, 0], [2, 0, 0, 0], [1, 2, 5, 0], [2, 1, 0, 0], [0, 3, 0, 0], [3, 0, 0, 0], [1, 3, 5, 0], [3, 1, 0, 1], [2, 3, 0, 0], [3, 2, 0, 0]];
  const ms = res.map(([h, a, hs, as], k) => ({ id: 'm' + k, t: day(k), h, a, hs, as, st: 'ft' }));
  const rules = { tiebreak: ['pts', 'h2h', 'gd', 'gf'], h2hComplete: true, zones: [{ key: 'title', from: 1, to: 1 }] };
  const L = league(4, ms), table = standings(L, ms, rules).rows, sim = simulate(L, rules, ms, { sims: 50 });
  assert.equal(table[0].pts, table[1].pts); assert.ok(table[1].gd > table[0].gd);
  assert.equal(table[0].pos, 1); assert.equal(sim.teams[0].zone.title, 1);

  // random finished seasons: wherever the table's order doesn't come down to the name, the simulation must match it
  const r = rng(2);
  for (const tiebreak of [['pts', 'h2h', 'gd', 'gf'], ['pts', 'gd', 'h2h', 'gf'], ['pts', 'gd', 'gf', 'h2h', 'awayGf'], ['pts', 'w', 'gd', 'gf']]) {
    const rules = { tiebreak, h2hComplete: true, zones: [{ key: 'title', from: 1, to: 1 }] };
    for (let trial = 0; trial < 100; trial++) {
      const ms = randomSeason(r, 6, 0), L = league(6, ms), rows = standings(L, ms, rules).rows, sim = simulate(L, rules, ms, { sims: 20 });
      for (const row of rows) { const p = sim.teams[row.i].pos; if (p.some(x => x === 1)) assert.equal(p[row.pos], 1, `${tiebreak} trial ${trial} club ${row.i}`); }
    }
  }
});

test('MLS 2027 sprint season: eight playoff places a conference, four hosts, one champion', async () => {
  const { LEAGUES, useSeason } = await import('../web/leagues.js');
  useSeason('mls', 2027);
  const rules = LEAGUES.mls;
  // two conferences of 15, each club plays its 14 conference opponents once, nothing played yet
  const teams = Array.from({ length: 30 }, (_, i) => ({ n: 'Club ' + i, s: 'C' + i, A: 1 + (i % 7) / 20, D: 1, g: i < 15 ? 'Eastern' : 'Western' }));
  const ms = []; let k = 0;
  for (let h = 0; h < 30; h++) for (let a = h + 1; a < 30; a++) if (teams[h].g === teams[a].g) ms.push({ id: 'm' + k, t: day(k++ % 80), h: (h + a) % 2 ? h : a, a: (h + a) % 2 ? a : h, st: 'pre', lh: 1.4, la: 1.1 });
  assert.equal(ms.length, 210);
  const L = { key: 'mls', teams, matches: ms, base: [1.5, 1.2], P: { rho: 0, drawK: 1, mktW: 0 } };
  const sim = simulate(L, rules, ms, { sims: 400 });
  const sum = (f, from, to) => sim.teams.slice(from, to).reduce((s, t) => s + f(t), 0);
  for (const [from, to] of [[0, 15], [15, 30]]) {
    assert.ok(Math.abs(sum(t => t.zone.po, from, to) - 8) < 1e-9);
    assert.ok(Math.abs(sum(t => t.zone.home, from, to) - 4) < 1e-9);
    assert.ok(Math.abs(sum(t => t.rounds.final, from, to) - 1) < 1e-9); // one conference champion each
  }
  assert.ok(Math.abs(sum(t => t.zone.shield, 0, 30) - 1) < 1e-9);
  assert.ok(Math.abs(sum(t => t.rounds.champ, 0, 30) - 1) < 1e-9);
});

test('away goals: a level aggregate goes to the side with more away goals, then a coin flip', () => {
  const g = grid(1.3, 1.3);
  // first leg 1-1: the second leg's home side has an away goal, so 0-0 sends it through
  assert.ok(advance(g, 1.3, 1.3, { et: false, carry: [1, 1], away: [1, 0] }) > advance(g, 1.3, 1.3, { et: false, carry: [1, 1] }));
  // first leg 0-0: any score draw in the second leg goes to the away side, so the home side is below a half
  assert.ok(advance(g, 1.3, 1.3, { et: false, away: [0, 0] }) < 0.5);
  // with no away goals at all (0-0, 0-0) it is a coin flip: the home side's chance equals the plain case
  assert.equal(advance(grid(0.001, 0.001), 0.001, 0.001, { et: false, away: [0, 0] }).toFixed(2), '0.50');
});

test('a postseason game with no stage label (a cup final) is labelled final, league games are not', () => {
  const ms = [{ id: 'a', t: day(1), h: 0, a: 1 }, { id: 'b', t: day(5), h: 0, a: 2, stage: 'conference-final' }, { id: 'c', t: day(9), h: 0, a: 3 }];
  const out = labelPostseason(ms);
  assert.equal(out[0].stage, undefined);
  assert.equal(out[1].stage, 'conference-final');
  assert.equal(out[2].stage, 'final');
  const none = ms.slice(0, 1); assert.equal(labelPostseason(none), none);
});
