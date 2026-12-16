// League views: tables, matches, brackets, scenarios, match importance, knockouts, the neutral rating (moved from app.js).
import { LEAGUES, CUPS, INTL, ALL } from '../leagues.js';
import { isPlayed, decidedWinner, standings, regular, matchWinner } from '../sim.js';
import { store } from '../store.js';
import { statuses } from '../clinch.js';
import { advance, W, outcomes, grid as dcGrid } from '../engine.js';
import * as RT from '../rating.js';
import { D, SIM, SIMS, TRAITS, affOf, affinity, aheadOf, crest, dayKey, dayLabel, esc, favIds, fmtTime, gridFor, liveLabel, matchesOf, pct, pctTxt, probsFor, route, runSim, strengthRows, toneVar, ui, whyLine } from './core.js';
import { champion, diaryDays, diaryRow, matchRow, nextMatch, postOut, widestZone } from './home.js';
import { viewLeagueElo } from './clubs.js';
import { clubLabel, miniTable, stakesBlock } from './sheets.js';

// ------------------------------------------------------------------ League views
function viewLeague() {
  if (route.lg === 'cups') return viewCups();
  if (route.lg === 'intl') return viewIntl();
  const k = route.lg, L = D[k]; if (!L) return '<div class="spinner">Loading…</div>';
  runSim(k);
  if (route.sub === 'matches') return viewMatches(k);
  if (route.sub === 'scenarios') return viewScenarios(k);
  if (route.sub === 'bracket' && BRACKET[LEAGUES[k].playoffs?.type]) return viewBracket(k);
  if (route.sub === 'affinity') return viewLeagueAffinity(k);
  if (route.sub === 'elo') return viewLeagueElo(k);
  return viewTable(k);
}

// a list of one competition's matches as diary rows, in date order
function drows(k, ms) {
  const fav = favIds(), L = D[k];
  const xs = ms.map(m => ({ k, m, mine: fav.has(L.teams[m.h].id) || fav.has(L.teams[m.a].id), dk: dayKey(m.t) })).sort((a, b) => a.m.t.localeCompare(b.m.t));
  return xs.length ? diaryDays(xs, false, xs[0].dk.slice(0, 7)) : '<div class="empty small">None</div>';
}
// Cups page: each domestic cup's current round (the next one, or the last played), your clubs' ties first
const stageName = st => { const x = (st || '').replace(/^rd-of/, 'round-of').replace(/-+/g, ' ').replace(/finals$/, 'final').replace(/quarterfinal/, 'quarter-final').replace(/semifinal/, 'semi-final'); return x ? x[0].toUpperCase() + x.slice(1) : ''; };
function viewCups() {
  const fav = favIds();
  return CUPS.map(c => {
    const L = D[c], head = `<div class="section"><h2>${LEAGUES[c].name}</h2>`;
    if (!L) return `${head}</div><div class="card"><div class="empty small">No matches published yet.</div></div>`;
    const ms = matchesOf(c), next = ms.find(m => !isPlayed(m) && m.st !== 'canc' && m.st !== 'ppd'), last = ms.filter(isPlayed).at(-1);
    // a league phase (Leagues Cup) has no stage: its matches within three days of the next (or last) one
    const at = next || last, stage = at?.stage, round = ms.filter(m => m.stage === stage && (stage || Math.abs(Date.parse(m.t) - Date.parse(at.t)) < 3 * 864e5));
    const mine = m => fav.has(L.teams[m.h].id) || fav.has(L.teams[m.a].id);
    round.sort((a, b) => mine(b) - mine(a) || a.t.localeCompare(b.t));
    const fw = !next && stage === 'final' && last ? decidedWinner(L, ms, last.h, last.a) : null, won = fw != null ? `won by ${esc(L.teams[fw].s)}` : '';
    return `${head}<span class="aside">${esc(stage ? stageName(stage) : LEAGUES[c].phase && at ? 'League phase' : '')}${won ? ', ' + won : ''}</span></div><div class="dlist">${drows(c, round)}</div>`;
  }).join('') + `<p class="note">Your clubs' ties also show on Your season and on their club pages. Chances are for 90 minutes; a tie's chance to go through is on its match sheet.</p>`;
}

// Internationals page: each competition's current round (friendlies: the next ones worth a look), your teams first,
// and the group tables where there is a group phase
function groupTables(k) {
  const L = D[k], rules = LEAGUES[k], st = standings(L, matchesOf(k), rules), fav = favIds();
  const gs = st.groups.filter(g => g.name && g.idx.some(i => st.rows[i].p));
  gs.sort((a, b) => b.idx.some(i => fav.has(L.teams[i].id)) - a.idx.some(i => fav.has(L.teams[i].id)) || a.name.localeCompare(b.name));
  return gs.map(g => `<div class="block"><h4>${esc(g.name)}</h4><table><tr><th>#</th><th class="club">Team</th><th>P</th><th>GD</th><th>Pts</th></tr>${g.idx.map(i => st.rows[i]).sort((a, b) => a.pos - b.pos).map(r => {
    const t = L.teams[r.i];
    return `<tr class="click${fav.has(t.id) ? ' me' : ''}" data-club="${k}:${r.i}"><td class="pos">${r.pos}</td><td class="club"><div class="cl">${crest(t)}<span>${esc(t.s)}</span></div></td><td>${r.p}</td><td>${r.gd > 0 ? '+' : ''}${r.gd}</td><td class="pts">${r.pts}</td></tr>`;
  }).join('')}</table></div>`).join('');
}
function viewIntl() {
  const fav = favIds(), now = Date.now();
  const mineIn = k => (D[k]?.teams || []).some(t => fav.has(t.id));
  const order = [...INTL].sort((a, b) => mineIn(b) - mineIn(a));
  return order.map(k => {
    const L = D[k], rules = LEAGUES[k], head = `<div class="section"><h2>${esc(rules.name)}</h2>`;
    if (!L) return `${head}</div><div class="card"><div class="empty small">No matches published yet.</div></div>`;
    const ms = matchesOf(k), mine = m => fav.has(L.teams[m.h].id) || fav.has(L.teams[m.a].id);
    if (rules.friendly) { // the next ten: your teams first, then the strongest pairings
      const up = ms.filter(m => !isPlayed(m) && m.st !== 'canc' && Date.parse(m.t) > now - 3 * 36e5);
      const str = m => Math.min(L.teams[m.h].elo, L.teams[m.a].elo);
      const pick = [...up.filter(mine), ...up.filter(m => !mine(m)).sort((a, b) => str(b) - str(a))].slice(0, 10).sort((a, b) => a.t.localeCompare(b.t));
      const last = ms.filter(m => isPlayed(m) && mine(m)).slice(-3).reverse();
      return `${head}<span class="aside">${up.length} coming up</span></div><div class="dlist">${pick.length ? drows(k, pick) : '<div class="empty small">None scheduled</div>'}</div>`
        + (last.length ? `<p class="dlabel">Recent</p><div class="dlist">${drows(k, last)}</div>` : '');
    }
    const next = ms.find(m => !isPlayed(m) && m.st !== 'canc' && m.st !== 'ppd'), last = ms.filter(isPlayed).at(-1);
    // a group phase that's over with nothing scheduled yet: just the tables
    const stage = (next || last)?.stage, round = !stage && !next ? [] : ms.filter(m => m.stage === stage && (stage || !isPlayed(m) || Date.parse(m.t) > now - 10 * 864e5));
    round.sort((a, b) => mine(b) - mine(a) || a.t.localeCompare(b.t));
    const label = stage ? stageName(stage.replace(/^.*---/, '')) : next ? 'Group phase' : 'Groups finished';
    const tables = rules.groups ? groupTables(k) : '';
    if (!round.length && tables) return `${head}<span class="aside">${esc(label)}</span></div><div class="card">${tables}</div>`;
    return `${head}<span class="aside">${esc(label)}</span></div><div class="dlist">${drows(k, round.slice(0, 16))}</div>`
      + (tables ? `<details class="card groups"${!stage && next ? ' open' : ''}><summary>Group tables</summary>${tables}</details>` : '');
  }).join('') + `<p class="note">Your teams' matches also show on Your season and on their team pages. Chances are for 90 minutes; a knockout tie's chance to go through is on its match sheet. National-team ratings come from every international since 2016 (World Cups, qualifiers, continental cups, Nations Leagues, friendlies), men and women on separate scales.</p>`;
}
// Team pages and sheets: Overview (next match, what's at stake, chances, last result) · Matches · Table · About
// (Kevin, 2026-11-19: one screen each instead of one long scroll). The tab is kept while switching teams.
// Season diary: Season (what it means, the next match, results and fixtures, chances) · Table · About
const CSUBS = [['overview', 'Season'], ['table', 'Table'], ['about', 'About']];
const clubSub = () => (CSUBS.some(([x]) => x === ui.csub) ? ui.csub : 'overview');
const subTabs = sub => `<nav class="dsub">${CSUBS.map(([x, n]) => `<button data-csub="${x}" class="${sub === x ? 'on' : ''}">${n}</button>`).join('')}</nav>`;
// A team page's head: on your team's page (Clubs tab) a slab in its kit colours with the tabs on it; else the plain head
function teamHead(t, line, page, sub) {
  const on = favIds().has(t.id);
  const star = `<button class="tfollow${on ? ' on' : ''}" data-star="${t.id}" aria-pressed="${on}">${on ? 'Following' : 'Follow'}</button>`;
  return `<div class="thead"><div class="thead-top">${crest(t, 'xl')}${star}</div><h2 class="sheet-title">${esc(t.nat ? clubLabel(t, []) : t.n)}</h2><p class="mwhen">${line}</p></div>${subTabs(sub)}`;
}
// Overview's first block: the next match, big, with its win / draw / loss chances (a tap opens the match sheet)
function nextBlock(id, home) {
  const nm = nextMatch(id); if (!nm) return '';
  const { k, m, i } = nm, L = D[k], me = m.h === i, opp = L.teams[me ? m.a : m.h];
  if (m.st === 'live' || !m.lh) return `<div class="block"><h4>Next</h4><div class="dlist">${diaryRow({ k, m, mine: false, dk: dayKey(m.t) }, true, false)}</div></div>`;
  const p = probsFor(L, m), w = me ? p.H : p.A, l = me ? p.A : p.H, r = x => Math.round(x * 100);
  return `<button class="block nextm" data-match="${k}:${m.id}"><h4>Next: ${me ? 'v' : 'at'} ${esc(opp.s)}</h4><p class="nwhen">${esc(dayLabel(dayKey(m.t)))}, ${fmtTime(m.t)}, ${esc(LEAGUES[k].name)}</p>
    <div class="tri-labels"><span><b>${r(w)}%</b>Win</span><span><b>${r(p.D)}%</b>Draw</span><span><b>${r(l)}%</b>Loss</span></div></button>`;
}
// A team's season as diary rows: its last five results, a Today line, its next six matches, every competition
function teamDiary(t) {
  const all = [], today = dayKey(Date.now());
  for (const k of ALL) {
    const j = D[k]?.teams.findIndex(x => x.id === t.id); if (j == null || j < 0) continue;
    for (const m of aheadOf(k)) if ((m.h === j || m.a === j) && m.st !== 'canc') all.push({ k, m, mine: false, dk: dayKey(m.t) });
  }
  all.sort((a, b) => a.m.t.localeCompare(b.m.t));
  const past = all.filter(x => isPlayed(x.m)).slice(-5), ahead = all.filter(x => !isPlayed(x.m) && (x.dk >= today || x.m.st === 'live')).slice(0, 6);
  if (!past.length && !ahead.length) return '';
  return `<div class="block"><h4>Results and fixtures</h4><div class="dlist">${diaryDays(past, false, null)}<div class="dtoday"><span>Today</span></div>${ahead.length ? diaryDays(ahead, false, past.length ? past.at(-1).dk.slice(0, 7) : today.slice(0, 7)) : '<div class="empty small">Nothing scheduled yet.</div>'}</div></div>`;
}
// The season on one line (concept B, 2026-12-01): the last ten results in the league as squares (won solid, drew grey,
// lost hollow), a line for today, then the next five matches as bars as tall as the chance to win; the last result below
function seasonStrip(t, k) {
  const L = D[k], i = L.teams.findIndex(x => x.id === t.id); if (i < 0) return '';
  const ms = aheadOf(k).filter(m => m.h === i || m.a === i).sort((a, b) => a.t.localeCompare(b.t));
  const res = m => { const me = m.h === i, f = me ? m.hs : m.as, g = me ? m.as : m.hs; if (m.so) return (me ? m.so[0] > m.so[1] : m.so[1] > m.so[0]) ? 'W' : 'L'; return f > g ? 'W' : f < g ? 'L' : 'D'; };
  const played = ms.filter(isPlayed), next = ms.filter(m => !isPlayed(m) && m.st !== 'canc' && m.st !== 'ppd' && m.st !== 'live').slice(0, 5);
  if (!played.length && !next.length) return '';
  const n = { W: 0, D: 0, L: 0 }; for (const m of played) n[res(m)]++;
  const word = { W: 'Won', D: 'Drew', L: 'Lost' };
  const sq = played.slice(-10).map(m => `<i class="${res(m)}" title="${word[res(m)]} ${m.h === i ? m.hs : m.as}–${m.h === i ? m.as : m.hs} ${m.h === i ? 'vs' : 'at'} ${esc(L.teams[m.h === i ? m.a : m.h].s)}"></i>`).join('');
  const bars = next.map(m => { const me = m.h === i, o = L.teams[me ? m.a : m.h], p = m.lh ? probsFor(L, m) : null, w = p ? (me ? p.H : p.A) : 0;
    return `<span class="f" title="${me ? 'vs' : 'at'} ${esc(o.s)}${p ? `: ${Math.round(w * 100)}% to win` : ''}"><u style="height:${Math.round(w * 44)}px"></u>${me ? '' : '@'}${esc(o.a)}</span>`; }).join('');
  const lm = played.at(-1);
  const last = lm ? `<button class="last-row" data-match="${k}:${lm.id}">Last: ${word[res(lm)]} ${lm.h === i ? lm.hs : lm.as}–${lm.h === i ? lm.as : lm.hs}${lm.so ? ` (${lm.h === i ? lm.so[0] : lm.so[1]}–${lm.h === i ? lm.so[1] : lm.so[0]} pens)` : ''} ${lm.h === i ? 'vs' : 'at'} ${esc(L.teams[lm.h === i ? lm.a : lm.h].s)}</button>` : '';
  return `<div class="block"><h4>${esc(LEAGUES[k].name)}: last ${Math.min(10, played.length)}${next.length ? `, next ${next.length}` : ''}</h4><div class="strip${next.length ? '' : ' past'}">${sq}${next.length ? `<i class="now"></i>${bars}` : ''}</div>
    <div class="key"><span><i class="W"></i>Won ${n.W}</span><span><i class="D"></i>Drew ${n.D}</span><span><i class="L"></i>Lost ${n.L}</span>${next.length ? '<span>Bars: chance to win</span>' : ''}</div>${last}</div>`;
}
// A national team: rating, its competitions' groups, its schedule across them
function nationBody(k, i, page = false) {
  const t = D[k].teams[i], fav = favIds(), b = D[k].base, avg = (b[0] + b[1]) / 2, sub = clubSub();
  let html = teamHead(t, `${t.nat === 'w' ? "Women's" : "Men's"} national team, rated ${t.elo}`, page, sub);
  if (sub === 'overview') return html + nextBlock(t.id, null) + stakesBlock(t.id) + teamDiary(t);
  if (sub === 'table') {
    let tb = '';
    for (const c of INTL) {
      if (!LEAGUES[c].groups || !D[c]) continue;
      const j = D[c].teams.findIndex(x => x.id === t.id); if (j < 0 || !D[c].teams[j].g) continue;
      tb += miniTable(c, j);
    }
    return html + (tb || `<div class="empty small">${esc(t.s)} isn't in a group phase right now.</div>`);
  }
  return html + `<div class="block"><h4>Strength</h4><div class="kv">${strengthRows(t, avg)}</div></div>`;
}

// ------------------------------------------------------------------ Bracket (USL, NWSL, MLS play-offs; UEFA knockouts)
// A tie is two slots. A slot is a seed (0-based place), {top: i} (the half's i-th seeded club), {pre: i} (the winner of
// the group's i-th preliminary tie: MLS wild card, UEFA knockout play-off) or {t: [round, index]} (an earlier tie's
// winner). key: the simulation round reached by winning that round's ties (sim.js bracket marks), for the chances shown.
const W_ = (r, i) => ({ t: [r, i] });
const SEMIS = [[W_(0, 0), W_(0, 1)], [W_(0, 2), W_(0, 3)]];
const BRACKET = {
  usl: { conf: true, rounds: [
    { name: 'Quarter-finals', key: 'csf', ties: [[0, 7], [3, 4], [1, 6], [2, 5]] },
    { name: 'Semi-finals', key: 'cf', ties: SEMIS },
    { name: 'Conference final', key: 'final', ties: [[W_(1, 0), W_(1, 1)]] }] },
  nwsl: { conf: false, rounds: [
    { name: 'Quarter-finals', key: 'sf', ties: [[0, 7], [3, 4], [1, 6], [2, 5]] },
    { name: 'Semi-finals', key: 'final', ties: SEMIS },
    { name: 'Final', key: 'champ', ties: [[W_(1, 0), W_(1, 1)]] }] },
  mls: { conf: true, pre: { name: 'Wild card', key: 'r1', ties: () => [[7, 8]] }, rounds: [
    { name: 'Round One', key: 'csf', ties: [[0, { pre: 0 }], [3, 4], [1, 6], [2, 5]] },
    { name: 'Semi-finals', key: 'cf', ties: SEMIS },
    { name: 'Conference final', key: 'final', ties: [[W_(1, 0), W_(1, 1)]] }] },
  // UEFA cups: two halves, each with one club of every top pair (1/2, 3/4, 5/6, 7/8) and the matching knockout
  // play-off winners; the draw decides which, so until then one half is shown with 1, 8, 4, 5 and the other with
  // 2, 7, 3, 6 (play-offs 9/10 v 23/24 ... 15/16 v 17/18 likewise split)
  ucl: { halves: [
    { name: 'Path of No. 1', tops: [0, 7, 3, 4], pre: [[15, 16], [8, 23], [12, 19], [11, 20]] },
    { name: 'Path of No. 2', tops: [1, 6, 2, 5], pre: [[14, 17], [9, 22], [13, 18], [10, 21]] }],
    pre: { name: 'Knockout play-offs', key: 'r16' }, final: { key: 'champ', reach: 'final', neutral: true }, rounds: [
    { name: 'Round of 16', key: 'qf', ties: [[{ top: 0 }, { pre: 0 }], [{ top: 1 }, { pre: 1 }], [{ top: 2 }, { pre: 2 }], [{ top: 3 }, { pre: 3 }]] },
    { name: 'Quarter-finals', key: 'sf', ties: SEMIS },
    { name: 'Semi-finals', key: 'final', ties: [[W_(1, 0), W_(1, 1)]] }] },
};
// The winner of the matches played so far between x and y in the knockouts (best of three counts games; two legs
// count goals), or null
const tieWinner = (k, x, y) => decidedWinner(D[k], matchesOf(k), x, y);
const tieMatches = (k, a, b) => (a == null || b == null ? [] : matchesOf(k).filter(m => m.stage && ((m.h === a && m.a === b) || (m.h === b && m.a === a))).sort((x, y) => x.t.localeCompare(y.t)));
function viewBracket(k) {
  const L = D[k], rules = LEAGUES[k], B = BRACKET[rules.playoffs.type], S = SIM[k]?.sim, fav = favIds();
  const st = standings(L, matchesOf(k), rules), regDone = !regular(matchesOf(k)).some(m => !isPlayed(m) && m.st !== 'canc');
  const order = gi => gi.map(i => st.rows[i]).sort((a, b) => a.pos - b.pos).map(r => r.i);
  const all = order(st.groups.flatMap(g => g.idx));
  let groups = B.halves ? B.halves.map(h => ({ ...h, seeds: all }))
    : B.conf ? st.groups.map(g => ({ name: g.name, seeds: order(g.idx) })) : [{ name: '', seeds: all }];
  if (B.conf) groups.sort((a, b) => b.seeds.slice(0, 9).some(i => fav.has(L.teams[i].id)) - a.seeds.slice(0, 9).some(i => fav.has(L.teams[i].id)));
  const reach = (i, key) => S?.teams[i]?.rounds?.[key];
  const seedOf = new Map(); for (const g of groups) g.seeds.forEach((i, n) => seedOf.set(i, n + 1));
  const known = i => ({ team: i, cands: [i] });
  const winnerSlot = (T, key) => ({ team: T.winner, cands: T.winner != null ? [T.winner] : T.slots.flatMap(x => x.cands), key });
  const mkTie = (slots, key) => { const [a, b] = slots.map(x => x.team), match = tieMatches(k, a, b); return { slots, match, key, winner: match.length ? tieWinner(k, a, b) : null }; };
  // resolve every tie of one group (conference, half or the whole league)
  const solve = g => {
    const pre = B.pre ? (g.pre || B.pre.ties()).map(([x, y]) => mkTie([known(g.seeds[x]), known(g.seeds[y])], B.pre.key)) : [];
    const res = [];
    const slot = sl => typeof sl === 'number' ? known(g.seeds[sl]) : sl.top != null ? known(g.seeds[g.tops[sl.top]])
      : sl.pre != null ? winnerSlot(pre[sl.pre], B.pre.key) : winnerSlot(res[sl.t[0]][sl.t[1]], B.rounds[sl.t[0]].key);
    B.rounds.forEach((R, r) => { res[r] = R.ties.map(tie => mkTie(tie.map(slot), R.key)); });
    return { pre, res };
  };
  // one line of a tie box: a known club (seed, crest, abbreviation, score or chance to win the tie) or, before it's
  // known, the likeliest club to get there (faint, with that chance)
  const line = (x, T) => {
    const isKnown = x.team != null;
    const i = isKnown ? x.team : x.cands.slice().sort((p, q) => (reach(q, x.key) ?? 0) - (reach(p, x.key) ?? 0))[0];
    if (i == null) return `<div class="bl tbd">TBD</div>`;
    const t = L.teams[i], ms = T.match, live = ms.find(m => m.st === 'live');
    const goals = m => (m.h === i ? m.hs : m.as);
    let v = '';
    if (live) v = `<span class="live">${ms.filter(m => isPlayed(m) || m.st === 'live').reduce((n, m) => n + goals(m), 0)}</span>`;
    else if (T.winner != null) {
      const last = ms.filter(isPlayed).at(-1);
      v = ms.some(m => m.series) ? String(ms.filter(m => matchWinner(m) === i).length)
        : `${ms.filter(isPlayed).reduce((n, m) => n + goals(m), 0)}${last?.so ? `<small>(${last.h === i ? last.so[0] : last.so[1]})</small>` : ''}`;
    } else if (isKnown) { const p = reach(i, T.key); v = p == null ? '' : pctTxt(p); }
    else { const p = reach(i, x.key); v = p == null ? '' : `<span class="faint">${pctTxt(p)}</span>`; }
    const cls = [isKnown ? '' : 'tbd', T.winner != null ? (T.winner === i ? 'win' : 'lose') : '', fav.has(t.id) ? 'me' : ''].join(' ');
    return `<div class="bl ${cls}"><span class="sd">${seedOf.get(i) ?? ''}</span>${crest(t)}<span class="ab">${esc(t.a || t.s)}</span><span class="v">${v}</span></div>`;
  };
  const short = t => { const l = dayLabel(dayKey(t)); return /^(Today|Tomorrow|Yesterday)$/.test(l) ? l : `${new Date(t).toLocaleDateString([], { weekday: 'short' })} ${new Date(t).getDate()}`; };
  const box = T => {
    const m = T.match.find(m => !isPlayed(m)) || T.match.at(-1);
    const when = m && !isPlayed(m) && m.st !== 'live' ? `<div class="bw">${esc(short(m.t))} · ${fmtTime(m.t)}</div>` : '';
    return `<div class="bx${m ? ' click' : ''}"${m ? ` data-match="${k}:${m.id}"` : ''}>${line(T.slots[0], T)}${line(T.slots[1], T)}${when}</div>`;
  };
  let html = regDone ? '' : `<p class="note" style="margin-top:4px">${B.halves ? "The league phase isn't over" : "The regular season isn't over"}: seeds as the table stands now, chances from the simulation.</p>`;
  if (LEAGUES[k].guess) html += `<p class="note">${esc(LEAGUES[k].guess)}</p>`;
  const finals = [];
  for (const g of groups) {
    const { pre, res } = solve(g);
    if (groups.length > 1) html += `<div class="section"><h2>${esc(g.name)}</h2></div>`;
    if (pre.length === 1) html += `<div class="wild"><span class="small muted">${esc(B.pre.name)}</span>${box(pre[0])}</div>`;
    else if (pre.length) html += `<div class="bhead" style="grid-template-columns:1fr"><span>${esc(B.pre.name)}</span></div><div class="bpre">${pre.map(box).join('')}</div>`;
    html += `<div class="bracket"><div class="bhead">${B.rounds.map(R => `<span>${esc(R.name)}</span>`).join('')}</div><div class="bgrid">`
      + res.map((ties, r) => ties.map((T, n) => `<div class="bcell" style="grid-column:${r + 1};grid-row:${n * (4 / ties.length) + 1} / span ${4 / ties.length}">${box(T)}</div>`).join('')).join('')
      + '</div></div>';
    finals.push(res.at(-1)[0]);
  }
  if (groups.length > 1) { // the final: the winners of the two conferences or halves
    const F = B.final || { key: 'champ', reach: 'final' };
    html += `<div class="section"><h2>Final</h2></div><div class="bfinal">${box(mkTie(finals.map(T => winnerSlot(T, F.reach)), F.key))}</div>`;
  }
  const pct_ = regDone ? "a club's chance to win that tie" : "a club's chance to reach the next round, from the simulated seasons (seeds can still change)";
  html += `<p class="note">${B.halves ? 'The draw decides which club of each pair (1/2, 3/4, 5/6, 7/8) and which matching play-off winner goes into each half; until then the halves are shown as 1, 8, 4, 5 and 2, 7, 3, 6. In a half the 1/2 tie meets the 7/8 tie in the quarter-finals, so 1 and 2 can only meet in the final. Two legs, a single final.' : 'Fixed bracket, no reseeding; the higher seed hosts.'} Percentages: ${pct_}; faint: the likeliest club to reach a slot not yet decided, and its chance. Tap a tie for its match.</p>`;
  return html;
}

function viewMatches(k) {
  // Season diary: the league's results above a Today line, its fixtures below (next season's too, sync L.next)
  const fav = favIds(), L = D[k], today = dayKey(Date.now());
  const items = aheadOf(k).filter(m => m.st !== 'canc').map(m => ({ k, m, mine: fav.has(L.teams[m.h].id) || fav.has(L.teams[m.a].id), dk: dayKey(m.t) }))
    .sort((a, b) => a.m.t.localeCompare(b.m.t));
  if (!items.length) return '<div class="empty">No matches yet.</div>';
  const played = items.filter(x => isPlayed(x.m)), pdays = [...new Set(played.map(x => x.dk))];
  const keep = pdays.slice(ui.dEarlier ? -12 : -2), past = played.filter(x => keep.includes(x.dk));
  let ahead = items.filter(x => !isPlayed(x.m) && (x.dk >= today || x.m.st === 'live'));
  const adays = [...new Set(ahead.map(x => x.dk))]; ahead = ahead.filter(x => adays.slice(0, ui.dLater ? 14 : 4).includes(x.dk));
  const earlier = !ui.dEarlier && pdays.length > 2 ? '<button class="dmore" data-dmore="earlier">Show earlier results</button>' : '';
  const later = !ui.dLater && adays.length > 4 ? '<button class="dmore" data-dmore="later">Show more days</button>' : '';
  const todayLine = `<div class="dtoday"><span>Today, ${esc(new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }))}</span></div>`;
  return (past.length ? `<div class="dlist">${earlier}<p class="dlabel">Results</p>${diaryDays(past, false, null)}</div>` : '')
    + todayLine + (ahead.length ? `<div class="dlist">${diaryDays(ahead, true, past.length ? past.at(-1).dk.slice(0, 7) : today.slice(0, 7))}${later}</div>` : '<div class="empty">No fixtures published yet.</div>');
}

function zoneColor(rules, pos, scope) {
  for (const z of rules.zones) if ((z.scope || 'all') === scope && pos >= z.from && pos <= z.to && z.key !== 'title' && z.key !== 'shield') return toneVar(z.tone);
  for (const z of rules.zones) if ((z.scope || 'all') === scope && pos >= z.from && pos <= z.to) return toneVar(z.tone);
  return 'transparent';
}

// Clinched/eliminated tag for a club (proofs only, from clinch.js via the worker): the best place it has locked in,
// relegated or safe, or out of the post-season. Null when nothing is proven.
const WON = { title: 'Champions', shield: 'Shield', auto: 'Promoted', po: 'In' }, PLACE = { ucl: 'UCL', ucq: 'UCL qual.', eur: 'Europe' };
function clinchTag(rules, R, i) {
  const st = key => R?.status?.[key]?.[i], zs = rules.zones;
  const up = zs.filter(z => z.tone !== 'bad' && z.tone !== 'warn'), down = zs.filter(z => z.tone === 'bad' || z.tone === 'warn');
  const rel = down.find(z => z.tone === 'bad' && st(z.key) === 'in');
  if (rel) return { text: 'Relegated', tone: 'bad' };
  const won = up.find(z => st(z.key) === 'in');
  if (won) return { text: WON[won.key] || PLACE[won.key] || won.short, tone: won.tone };
  const pl = down.find(z => z.tone === 'warn' && st(z.key) === 'in');
  if (pl) return { text: 'Play-off', tone: 'warn' };
  // out of the post-season (playoff leagues and cups): eliminated from the widest place that goes on
  const widest = widestZone(rules);
  if (widest && (rules.playoffs || rules.cup) && st(widest.key) === 'out') return { text: 'Out', tone: 'out' };
  if (down.length && down.every(z => st(z.key) === 'out')) return { text: 'Safe', tone: 'out' };
  return null;
}
const tagHtml = t => (t ? `<span class="ctag ${t.tone}">${esc(t.text)}</span>` : '');

// Table (Kit room, 2026-12-01: the Race tab folded in): standings with one chance column, picked from the league's
// Race columns (ui.tchance per league; default the one most in doubt for your club); zones as labelled dashed lines;
// your club's row in its kit colours
function viewTable(k) {
  const L = D[k], rules = LEAGUES[k], ms = matchesOf(k), S = SIM[k]?.sim, R = S ? SIM[k] : null, fav = favIds();
  // Live: matches in progress counted at their current score ("as it stands"); only offered while one is on
  const liveNow = regular(ms).filter(m => m.st === 'live' && m.hs != null);
  const mode = ui.tableMode === 'live' && !liveNow.length ? 'now' : ui.tableMode, live = mode === 'live';
  const before = standings(L, ms, rules);
  const st = live ? standings(L, ms.map(m => (m.st === 'live' && m.hs != null ? { ...m, st: 'ft' } : m)), rules) : before;
  const playing = new Map(liveNow.flatMap(m => [[m.h, m], [m.a, m]]));
  const scope = rules.groups ? 'group' : 'all', proj = mode === 'proj' && S;
  const tbtn = (m, label) => `<button data-tmode="${m}" class="${(m === 'proj' ? proj : m === mode && !proj) ? 'on' : ''}">${label}</button>`;
  let html = `<div class="section"><h2>${proj ? 'Projected finish' : live ? 'As it stands' : 'Standings'}</h2><span class="toggle">${tbtn('now', 'Now')}${liveNow.length ? tbtn('live', '<span class="live-dot"></span>Live') : ''}${tbtn('proj', 'Projected')}</span></div>`;
  const cols = rules.columns, ch = S && !proj ? chanceCol(k) : null;
  if (ch) html += `<div class="chance-pick"><span class="small muted">Chance of</span><span class="toggle">${cols.map(c => `<button data-tchance="${k}:${c}" class="${c === ch ? 'on' : ''}">${esc(colLabel(rules, c))}</button>`).join('')}</span></div>`;
  const favRows = L.teams.filter(t => fav.has(t.id));
  if (favRows.length && L.teams.length > 12) html += `<div class="jump">${favRows.map(t => `<button data-jump="row-${k}-${t.id}">${crest(t)}${esc(t.s)} ↓</button>`).join('')}</div>`;
  for (const g of st.groups) {
    let rows = g.idx.map(i => st.rows[i]);
    if (proj) rows = rows.slice().sort((a, b) => S.teams[a.i].avgPos - S.teams[b.i].avgPos);
    else rows.sort((a, b) => a.pos - b.pos);
    const n = rows.length, ncol = proj ? 5 : ch ? 11 : 10;
    // zone lines: below a zone that starts at the top or sits in the top half, above one in the bottom half
    const after = new Map();
    for (const z of rules.zones) {
      if ((z.scope || 'all') !== scope || z.key === 'title' || z.key === 'shield') continue;
      const below = z.from === 1 || (z.to < n && z.from <= n / 2), at = below ? z.to : z.from - 1;
      if (at >= 1 && at < n && !after.has(at)) after.set(at, z.label);
    }
    const zl = pos => (after.has(pos) ? `<tr class="zl"><td colspan="${ncol}"><span>${esc(after.get(pos))}</span></td></tr>` : '');
    const head = proj
      ? `<tr><th>#</th><th class="club">${esc(g.name || 'Club')}</th><th>Pts</th><th class="wide">Range</th><th>Avg</th></tr>`
      : `<tr><th>#</th><th class="club">${esc(g.name || 'Club')}</th><th class="wide">P</th><th class="wide">W</th><th class="wide">D</th><th class="wide">L</th><th class="wide">GF</th><th class="wide">GA</th><th>GD</th><th>Pts</th>${ch ? `<th>${esc(colLabel(rules, ch))}</th>` : ''}</tr>`;
    const body = rows.map((r, x) => {
      const pos = x + 1, t = L.teams[r.i], T = S?.teams[r.i], kit = false;
      const cls = `click${fav.has(t.id) ? ' me' : ''}${kit ? ' kit' : ''}`, kst = kit ? ` style="--kit:${kit[0]};--ink:${kit[1]}"` : '';
      let extra = '';
      if (live) {
        const m = playing.get(r.i), move = before.rows[r.i].pos - r.pos;
        if (move) extra += `<span class="move ${move > 0 ? 'up' : 'down'}">${move > 0 ? '▲' : '▼'}${Math.abs(move)}</span>`;
        if (m) extra += `<span class="live-pill">${m.h === r.i ? m.hs : m.as}–${m.h === r.i ? m.as : m.hs} ${esc(liveLabel(m, ''))}</span>`;
      }
      const name = `<td class="club"><div class="cl">${crest(t, '', kit)}<span>${esc(t.s)}</span>${live ? '' : tagHtml(clinchTag(rules, R, r.i))}${extra}</div></td>`;
      const rid = fav.has(t.id) ? ` id="row-${k}-${t.id}"` : '';
      if (proj) return `<tr class="${cls}"${kst}${rid} data-club="${k}:${r.i}"><td class="pos">${pos}</td>${name}<td class="pts">${Math.round(T.pts)}</td><td class="wide muted">${T.ptsRange[0]}–${T.ptsRange[1]}</td><td class="muted">${T.avgPos.toFixed(1)}</td></tr>${zl(pos)}`;
      return `<tr class="${cls}"${kst}${rid} data-club="${k}:${r.i}"><td class="pos">${pos}</td>${name}<td class="wide">${r.p}</td><td class="wide">${r.w}</td><td class="wide">${r.d}</td><td class="wide">${r.l}</td><td class="wide">${r.gf}</td><td class="wide">${r.ga}</td><td class="gd">${r.gd > 0 ? '+' : ''}${r.gd}</td><td class="pts">${r.pts}</td>${ch ? chanceCell(k, r.i, ch) : ''}</tr>${zl(pos)}`;
    }).join('');
    html += `<div class="card" style="margin-bottom:10px"><table>${head}${body}</table></div>`;
  }
  if (R && Object.values(R.status).some(z => Object.keys(z).length)) html += `<p class="note">Tags are proven, not simulated: "In" = play-off place clinched, "Out" = eliminated, "Top 4" and the like = clinched at least that place.</p>`;
  if (proj) html += `<p class="note">Average points and the likely range (80% of ${SIMS.toLocaleString()} simulated seasons), ordered by average finish.</p>`;
  else if (live) html += `<p class="note">${liveNow.length} match${liveNow.length > 1 ? 'es' : ''} in progress counted at the current score. Arrows: places moved since kickoff.</p>`;
  else if (!S) html += '<p class="note">Running simulations…</p>';
  if (ch) html += `<p class="note">Percent chance from ${SIMS.toLocaleString()} simulated seasons. ✓ = clinched, – = eliminated (proven, not simulated). ${S.rounds.length ? "Post-season brackets follow the competition's format; higher seeds host. " : ''}Match odds blend our model with ${blendLabel(L)}.</p>`;
  if (rules.note) html += `<p class="note">${L.tour ? `${esc(L.tour)} table. ` : ''}${esc(rules.note)}</p>`;
  return html;
}
// the chance column shown: the one picked, else the one most in doubt for your clubs here, else the second (Top 4 and the like)
function chanceCol(k) {
  const rules = LEAGUES[k], cols = rules.columns, S = SIM[k].sim, fav = favIds();
  if (cols.includes(ui.tchance[k])) return ui.tchance[k];
  const val = (i, c) => (rules.zones.some(z => z.key === c) ? S.teams[i].zone[c] : S.teams[i].rounds[c] ?? 0);
  const mine = D[k].teams.map((t, i) => i).filter(i => fav.has(D[k].teams[i].id));
  let best = null;
  for (const i of mine) for (const c of cols) { const d = Math.abs(val(i, c) - 0.5); if (val(i, c) > 0.005 && val(i, c) < 0.995 && (!best || d < best.d)) best = { c, d }; }
  return best?.c || cols[1] || cols[0];
}
// one Race cell: the chance, or ✓ / – when proven
function chanceCell(k, i, c) {
  const rules = LEAGUES[k], R = SIM[k], T = R.sim.teams[i];
  const isZone = rules.zones.some(z => z.key === c), champ = c === 'champ' ? champion(k) : null;
  const p = isZone ? T.zone[c] : T.rounds[c] ?? 0, status = isZone ? R.status[c]?.[i] : champ != null ? (champ === i ? 'in' : 'out') : postOut(k, i) ? 'out' : null;
  return `<td class="pct${!status && (p < 0.05) ? ' lo' : ''}">${pct(p, status)}</td>`;
}

const colLabel = (rules, key) => rules.zones.find(z => z.key === key)?.short || { champ: 'Win', up: 'Up' }[key] || key;
// post-season outcomes in words
const roundName = (rules, key) => ({ up: 'Promotion', final: rules.playoffs?.type === 'efl' ? 'Reach the play-off final' : 'Reach the final',
  champ: rules.playoffs?.type === 'ucl' ? 'Win the competition' : rules.playoffs?.type === 'efl' ? 'Win the play-offs' : 'Win the title' }[key] || key);

// ---- match importance / match of the week
const fixInfo = (k, id) => SIM[k]?.sim?.fixtures.find(f => f.id === id);
const zoneName = (k, key) => LEAGUES[k].zones.find(z => z.key === key)?.label || roundName(LEAGUES[k], key);
function stakeLine(k, m, s) {
  const t = D[k].teams[s.side ? m.a : m.h], win = s.side ? s.A : s.H, loss = s.side ? s.H : s.A;
  return { team: t, zone: zoneName(k, s.key), win, draw: s.D, loss };
}
// pick = highest blend of importance (vs the best in the set) and closeness; locked once the chosen match kicks off.
// With your clubs in the competition (Today: in any league on the day) importance is how much the result moves your
// clubs' chances (sim fixtures[].fav), whether or not they play in it; with none, how much it matters to both sides.
// stakes: 0-10, the match's importance against the biggest remaining match in that competition (same measure)
const favImp = f => f?.fav?.imp ?? 0;
function stakesOf(k, f, fav) {
  const all = SIM[k]?.sim?.fixtures || [], v = fav ? favImp(f) : f.imp;
  const mx = Math.max(...all.map(x => (fav ? favImp(x) : x.imp)), 1e-9);
  return Math.max(0, Math.min(10, Math.round(10 * v / mx)));
}
function featured(list, lockKey) {
  const scored = list.map(([k, m]) => { const f = fixInfo(k, m.id); if (!f) return null; const p = f.p; return { k, m, f, close: 1 - Math.abs(p[0] - p[2]) }; }).filter(Boolean);
  const fav = scored.some(x => favImp(x.f) > 0);
  const stored = store.get().motw?.[lockKey];
  if (stored) {
    const hit = list.find(([k, m]) => `${k}:${m.id}` === stored);
    if (hit && (Date.parse(hit[1].t) <= Date.now() || isPlayed(hit[1]) || hit[1].st === 'live')) {
      const f = fixInfo(hit[0], hit[1].id), hf = favImp(f) > 0;
      return { k: hit[0], m: hit[1], f, locked: true, fav: hf, stakes: f ? stakesOf(hit[0], f, hf) : null };
    }
  }
  if (!scored.length) return null;
  const imp = x => (fav ? favImp(x.f) : x.f.imp), mx = Math.max(...scored.map(imp)) || 1;
  for (const x of scored) x.score = (fav ? 0.85 : 0.75) * imp(x) / mx + (fav ? 0.15 : 0.25) * x.close;
  const best = scored.sort((a, b) => b.score - a.score)[0], id = `${best.k}:${best.m.id}`;
  best.fav = fav; best.stakes = stakesOf(best.k, best.f, fav);
  // saved only near kickoff, when it is about to lock: earlier the pick moves with every simulation and odds update,
  // and each save would rerun the simulations and write to the cloud
  if (stored !== id && Date.parse(best.m.t) - Date.now() < 3 * 36e5) setTimeout(() => store.set(s => {
    const mw = s.motw || (s.motw = {}); mw[lockKey] = id;
    for (const key in mw) { const w = +key.split(':').pop(); if (w > 1e12 && w < Date.now() - 56 * 864e5) delete mw[key]; } // weeks over 8 weeks ago
  }), 0);
  return best;
}
function featureCard(title, x) {
  if (!x) return '';
  let why = '';
  const b = x.fav ? x.f?.fav?.best : null;
  if (b) {
    // your club's biggest move: "with a win / a loss" when it plays, otherwise by who wins
    const t = D[x.k].teams[b.t], zone = zoneName(x.k, b.key).toLowerCase(), h = D[x.k].teams[x.m.h], a = D[x.k].teams[x.m.a];
    const parts = b.t === x.m.h ? [[b.H, 'with a win'], [b.A, 'with a loss']] : b.t === x.m.a ? [[b.A, 'with a win'], [b.H, 'with a loss']]
      : [[b.H, `if ${h.s} win`], [b.D, 'with a draw'], [b.A, `if ${a.s} win`]];
    why = `${esc(t.s)}: ${esc(zone)} ${parts.filter(p => p[0] != null).map(([p, w]) => `${pctTxt(p)} ${esc(w)}`).join(', ')}`;
  } else {
    const s = x.f?.swings?.[0], line = s ? stakeLine(x.k, x.m, s) : null;
    if (line) why = `${esc(line.team.s)}: ${esc(line.zone.toLowerCase())} ${pctTxt(line.win)} with a win, ${pctTxt(line.loss)} with a loss`;
  }
  const meter = false && x.stakes != null ? `<span class="stakes" title="Stakes ${x.stakes} of 10${x.fav ? ' for your clubs' : ''}"><i style="width:${x.stakes * 10}%"></i></span><span class="tiny muted">${x.stakes}/10</span>` : '';
  return `<div class="section"><h2>${title}</h2><span class="aside">${meter}${LEAGUES[x.k].tag}</span></div><div class="card">${matchRow(x.k, x.m, { withDay: true })}${why ? `<div class="small muted" style="padding:0 16px 12px 82px">${why}</div>` : ''}</div>`;
}

const blendLabel = L => `the betting line where there is one (${Math.round(L.P.mktW * 100)}% market)`;

// Every club in the league by Affinity (your clubs ranked with the rest, on traits alone)
function viewLeagueAffinity(k) {
  const L = D[k], fav = favIds(), A = affinity();
  if (!Object.keys(TRAITS).length) return '<div class="spinner">Loading…</div>';
  const rest = [], none = [];
  L.teams.forEach((t, i) => { if (!TRAITS[t.id]) none.push([i, t]); else rest.push([i, t, affOf(t.id)]); });
  rest.sort((a, b) => b[2] - a[2]);
  const row = ([i, t, v], n) => {
    const why = (fav.has(t.id) ? 'your club · traits only · ' : '') + whyLine(t.id);
    const grp = LEAGUES[k].groups && t.g ? ` <span class="faint tiny">${esc(t.g.replace(/ern$/, ''))}</span>` : '';
    return `<tr class="click${fav.has(t.id) ? ' me' : ''}" data-club="${k}:${i}"><td class="pos">${n + 1}</td><td class="club"><div class="cl">${crest(t)}<span>${esc(t.n)}${grp}<br><span class="muted tiny">${esc(why)}</span></span></div></td><td class="pts">${Math.round(v)}</td></tr>`;
  };
  let html = `<div class="section"><h2>Affinity</h2><span class="aside">${A.n ? `learned from ${A.n} of your picks` : 'no picks yet'}</span></div>
    <div class="card"><table><tr><th>#</th><th class="club">Club</th><th>Affinity</th></tr>${rest.map(row).join('')}</table></div>`;
  if (none.length) html += `<p class="note">No research yet for ${none.length > 4 ? `${none.length} clubs` : esc(none.map(([, t]) => t.n).join(', '))}${none.length === L.teams.length ? ': Affinity shows up here once it\'s in' : ''}.</p>`;
  html += `<p class="note">The chance you'd pick each club over a typical one, from your picks. Tap a club for the evidence; tune it on the Clubs page.</p>`;
  return html;
}

function viewScenarios(k) {
  const L = D[k], rules = LEAGUES[k], R = SIM[k]?.sim ? SIM[k] : null; if (!R) return '<div class="spinner">Working out scenarios…</div>';
  const fav = favIds(), S = R.sim;
  let html = '';
  // Live: current scores as finals, proven again (exact, ~6 ms, so no worker): what would be settled if they ended now
  const ms = matchesOf(k), liveNow = regular(ms).filter(m => m.st === 'live' && m.hs != null), live = liveNow.length && ui.tableMode !== 'now';
  if (liveNow.length) html += `<div class="section"><h2>${live ? 'If it ends like this' : 'This round'}</h2><span class="toggle">${[['now', 'Now'], ['live', '<span class="live-dot"></span>Live']].map(([m, n]) => `<button data-tmode="${m}" class="${(m === 'live') === !!live ? 'on' : ''}">${n}</button>`).join('')}</span></div>`;
  if (live) {
    const end = statuses(L, rules, ms.map(m => (m.st === 'live' && m.hs != null ? { ...m, st: 'ft' } : m)));
    const playing = new Map(liveNow.flatMap(m => [[m.h, m], [m.a, m]]));
    const rows = rules.zones.flatMap(z => Object.entries(end[z.key] || {}).filter(([t, v]) => R.status[z.key]?.[t] !== v).map(([t, v]) => ({ t: +t, v, z })))
      .sort((a, b) => fav.has(L.teams[b.t].id) - fav.has(L.teams[a.t].id) || rules.zones.indexOf(a.z) - rules.zones.indexOf(b.z));
    html += rows.length ? '<div class="card row-gap">' + rows.map(({ t, v, z }) => {
      const team = L.teams[t], m = playing.get(t), bad = z.tone === 'bad';
      const score = m ? `${m.h === t ? m.hs : m.as}–${m.h === t ? m.as : m.hs} ${m.h === t ? 'vs' : 'at'} ${esc(L.teams[m.h === t ? m.a : m.h].s)}, ${esc(liveLabel(m, ''))}` : 'not playing';
      return `<div class="scen"><h3>${crest(team)}${esc(team.s)}${fav.has(team.id) ? ' <span class="faint">★</span>' : ''}</h3>
        <ul><li><span class="k ${v === 'in' ? 'in' : 'out'}">${v === 'in' ? (bad ? 'DOWN' : 'IN') : (bad ? 'SAFE' : 'OUT')}</span><span>${esc(z.label)} · ${score}</span></li></ul></div>`;
    }).join('') + '</div>' : '<div class="card empty">Nothing would be decided at these scores.</div>';
    html += '<p class="note">Live scores counted as finals, then proven the same way as clinched places.</p>';
  }
  // this round
  const items = R.scen.map(x => ({ ...x, team: L.teams[x.t], zone: rules.zones.find(z => z.key === x.z), p: S.teams[x.t].zone[x.z] }))
    // worth showing: your clubs, a clinch that's in play, or an elimination that would matter (any chance left, or the
    // club's last way to stay alive: already proven out of every other place it could play for)
    .filter(x => x.zone && (fav.has(x.team.id) || (Object.keys(x.s.clinch).length && x.p > 0.02) || (Object.keys(x.s.elim).length && (x.p > 0.03
      || (x.zone.tone !== 'bad' && x.zone.tone !== 'warn' && rules.zones.every(z => z === x.zone || z.tone === 'bad' || z.tone === 'warn' || R.status[z.key]?.[x.t] === 'out'))))))
    .sort((a, b) => L.byId.get(a.s.match).t.localeCompare(L.byId.get(b.s.match).t) || rules.zones.indexOf(a.zone) - rules.zones.indexOf(b.zone) || b.p - a.p);
  if (live || !liveNow.length) html += `<div class="section"><h2>This round</h2></div>`; // with the Now/Live toggle up top, it carries the heading
  if (items.length) {
    html += '<div class="card row-gap">' + items.map(x => {
      const m = L.byId.get(x.s.match), opp = L.teams[m.h === x.t ? m.a : m.h];
      const lines = describeLines(x.s);
      return `<div class="scen"><h3>${crest(x.team)}${esc(x.team.s)}${fav.has(x.team.id) ? ' <span class="faint">★</span>' : ''}</h3>
        <div class="sub">${esc(x.zone.label)} · ${pctTxt(x.p)} now · ${m.h === x.t ? 'vs' : 'at'} ${esc(opp.s)}, ${dayLabel(dayKey(m.t))}</div>
        <ul>${lines.map(l => `<li><span class="k ${l.kind === 'clinch' ? 'in' : 'out'}">${l.kind === 'clinch' ? (x.zone.tone === 'bad' ? 'DOWN' : 'IN') : (x.zone.tone === 'bad' ? 'SAFE' : 'OUT')}</span><span>${esc(l.text)}</span></li>`).join('')}</ul></div>`;
    }).join('') + '</div>';
  } else html += '<div class="card empty">Nothing can be decided in the next round.</div>';
  // decided so far
  html += `<div class="section"><h2>Decided</h2></div><div class="card">`;
  let any = false;
  for (const z of rules.zones) {
    const s = R.status[z.key] || {}, ins = Object.keys(s).filter(i => s[i] === 'in').map(Number), outs = Object.keys(s).filter(i => s[i] === 'out').map(Number);
    const bad = z.tone === 'bad' || z.tone === 'warn';
    const inL = bad ? 'Confirmed' : 'Clinched', total = L.teams.length;
    if (!ins.length && !(outs.length && outs.length < total - 1)) continue;
    any = true;
    html += `<div class="lg-label" style="padding-top:14px">${esc(z.label)}</div>`;
    if (ins.length) html += `<div class="pillrow"><span class="tiny muted" style="align-self:center">${inL}</span>${ins.map(i => `<span class="pill">${crest(L.teams[i])}${esc(L.teams[i].s)}</span>`).join('')}</div>`;
    if (outs.length && !bad && outs.length <= 12) html += `<div class="pillrow"><span class="tiny muted" style="align-self:center">Out</span>${outs.map(i => `<span class="pill faint">${esc(L.teams[i].s)}</span>`).join('')}</div>`;
  }
  if (!any) html += '<div class="empty">Nothing decided yet.</div>';
  html += `</div><p class="note">A place counts as clinched only when no combination of remaining results can take it away (finishing level on points counts against the club${rules.tiebreak[1] === 'w' ? ', unless the club is sure to have more wins, the first tiebreaker' : ''}). Scenarios cover the club's next match and its rivals' matches in the same round.</p>`;
  return html;
}

function describeLines(sc) {
  const lines = [];
  const word = { W: 'Win', D: 'Draw', L: 'Lose' };
  for (const kind of ['clinch', 'elim']) for (const r of ['W', 'D', 'L']) {
    const c = sc[kind]?.[r]; if (!c) continue;
    if (!c.length) { lines.push({ kind, text: word[r] }); continue; }
    const conds = c.slice(0, 2).map(conj => conj.join(' and '));
    lines.push({ kind, text: `${word[r]}, if ${conds.join(', or if ')}${c.length > 2 ? ' (or other combinations)' : ''}` });
  }
  return lines;
}

// ------------------------------------------------------------------ Knockouts
// Extra time before penalties? Not in MLS best-of-three games, the MLS wild card or Carabao Cup ties before the final.
const etOf = (k, m) => !m.series && !(k === 'mls' && /wild-card/.test(m.stage || '')) && (LEAGUES[k].et === 'final' ? m.stage === 'final' : LEAGUES[k].et !== false); // MLS wild card: straight to penalties
// Knockout tie (domestic cup, or a single-match play-off round: USL, NWSL, MLS past round one): chance the home side
// goes through. A second leg counts the first; none for a first leg or a best-of-three game.
const knockout = (k, m) => (LEAGUES[k].intl ? !LEAGUES[k].friendly && !!m.stage : LEAGUES[k].ko && (!LEAGUES[k].phase || !!m.stage)) || (!LEAGUES[k].intl && !!m.stage && !m.series && (m.leg === 2 || ['usl', 'nwsl', 'mls'].includes(k)));
function throughOf(k, m) {
  if (!knockout(k, m) || isPlayed(m) || !m.lh || m.leg === 1) return null;
  let carry = [0, 0], away = null;
  if (m.leg === 2) {
    const l1 = matchesOf(k).find(x => x.leg === 1 && x.h === m.a && x.a === m.h && isPlayed(x)); if (!l1) return null;
    carry = [l1.as, l1.hs];
    if (LEAGUES[k].away) away = [l1.as, m.st === 'live' ? m.as : 0];
  }
  if (m.st === 'live') carry = [carry[0] + m.hs, carry[1] + m.as];
  return advance(gridFor(D[k], m), m.lh, m.la, { et: etOf(k, m), carry, away });
}

// Best-of-three series (MLS Round One): every game has a winner (level after 90 = penalties, a coin flip here), first
// to two wins. For match m: the home side's chance to win this game and the series, from the series' other games
// (results so far, the model's chances for the rest).
function seriesOf(k, m, force = null) {
  if (!m.series || isPlayed(m)) return null;
  const x = m.h, y = m.a, L = D[k];
  const games = matchesOf(k).filter(g => g.series && ((g.h === x && g.a === y) || (g.h === y && g.a === x)) && g.st !== 'canc').sort((a, b) => a.t.localeCompare(b.t));
  const pX = g => { // chance x wins game g
    if (force != null && g.id === m.id) return g.h === x ? force : 1 - force;
    if (isPlayed(g)) { const w = matchWinner(g); return w === x ? 1 : w === y ? 0 : 0.5; }
    const p = probsFor(L, g); if (!p) return 0.5;
    const hx = p.H + p.D / 2; return g.h === x ? hx : 1 - hx;
  };
  let st = new Map([['0-0', 1]]), win = 0;
  for (const g of games) {
    const q = pX(g), nx = new Map();
    for (const [key, pr] of st) {
      const [a, b] = key.split('-').map(Number);
      for (const [na, nb, pp] of [[a + 1, b, q], [a, b + 1, 1 - q]]) {
        if (!pp) continue;
        if (na === 2) { win += pr * pp; continue; }
        if (nb === 2) continue;
        const kk = `${na}-${nb}`; nx.set(kk, (nx.get(kk) || 0) + pr * pp);
      }
    }
    st = nx;
  }
  // games ESPN hasn't listed yet: each even, so 1-0 up is 3 in 4, 0-1 down 1 in 4, level 1 in 2
  for (const [key, pr] of st) win += pr * ({ '1-0': 0.75, '0-1': 0.25 }[key] ?? 0.5);
  return { game: pX(m), series: win, n: games.findIndex(g => g.id === m.id) + 1 };
}

// ------------------------------------------------------------------ Neutral match rating (rating.js, "Either way")
// Upcoming matches only. League matches take leverage and importance from the season simulation (sim.js lev, ip);
// knockout ties from the chance of going through given each result, at the prize for reaching the next round (by how
// many ties are left at that stage). Friendlies have no stakes; other matches without a simulation (international
// groups, a cup's league phase) get no rating.
const RATED = new Map();
function ratingOf(k, m) {
  if (!m || isPlayed(m) || m.st === 'live' || m.st === 'canc' || m.st === 'ppd' || !m.lh) return null;
  const L = D[k], R = LEAGUES[k], key = `${k}:${m.id}:${SIM[k]?.stamp || ''}:${L.updated || ''}`;
  if (RATED.has(key)) return RATED.get(key);
  const H = L.teams[m.h], A = L.teams[m.a], g = gridFor(L, m);
  let st = null;
  if (R.friendly) st = { L: 0, I: 0 };
  else if (m.stage && (R.ko || R.intl || m.leg || ['usl', 'nwsl', 'mls', 'mex'].includes(k) || m.series)) st = koRating(k, m, g);
  else if (!R.ko && !R.intl) { const f = fixInfo(k, m.id); if (f?.lev != null) st = { L: f.lev, I: f.ip }; }
  const r = st && H.elo && A.elo ? RT.rate({ Q: RT.quality(H.elo, A.elo), C: RT.closeness(g, W), ...st }) : null;
  if (r) r.ko = st.through != null;
  if (RATED.size > 2000) RATED.clear();
  RATED.set(key, r); return r;
}
function koRating(k, m, g) {
  // ties left at this stage: a conference's round counts every conference ('eastern-conference-playoffs---final' is
  // two ties, one a side; the MLS Cup 'final' one)
  const pairs = new Set(aheadOf(k).filter(x => x.stage === m.stage).map(x => [x.h, x.a].sort().join('-')));
  const confs = /conference/.test(m.stage) ? new Set(aheadOf(k).map(x => /^(.*conference)/.exec(x.stage || '')?.[1]).filter(Boolean)).size : 1;
  const prize = RT.koPrize(k, pairs.size * Math.max(1, confs)), po = outcomes(g), pv = [po.H, po.D, po.A];
  const res = (h, a) => (h > a ? 0 : h === a ? 1 : 2);
  // P(home side through) given this match's result, for one leg that settles the tie (single match or second leg)
  const settle = (g1, lh, la, carry, away, et) => {
    const t = et ? (r => r.H + r.D / 2)(outcomes(dcGrid(lh / 3, la / 3))) : 0.5, c = [0, 0, 0], n = [0, 0, 0];
    for (let h = 0; h < W; h++) for (let a = 0; a < W; a++) {
      const q = g1[h * W + a], d = h + carry[0] - a - carry[1], ag = away ? away[0] - a : 0, o = res(h, a);
      n[o] += q; c[o] += q * (d > 0 || (d === 0 && ag > 0) ? 1 : d === 0 && ag === 0 ? t : 0);
    }
    return c.map((x, o) => (n[o] ? x / n[o] : 0));
  };
  let cond;
  if (m.series) { const s1 = seriesOf(k, m, 1)?.series, s0 = seriesOf(k, m, 0)?.series; if (s1 == null) return null; cond = [s1, (s1 + s0) / 2, s0]; }
  else if (m.leg === 1) {
    const l2 = aheadOf(k).find(x => x.leg === 2 && x.h === m.a && x.a === m.h);
    const lh2 = l2?.lh || m.la, la2 = l2?.la || m.lh, g2 = l2?.lh ? gridFor(D[k], l2) : dcGrid(lh2, la2, D[k].P.rho, D[k].P.drawK);
    const c = [0, 0, 0], n = [0, 0, 0], et = l2 ? etOf(k, l2) : etOf(k, { ...m, leg: 2 });
    for (let h = 0; h < W; h++) for (let a = 0; a < W; a++) {
      const q = g[h * W + a]; if (q < 1e-5) continue;
      const o = res(h, a), thr2 = settle(g2, lh2, la2, [a, h], LEAGUES[k].away ? [a] : null, et); // second-leg home side
      const p2 = thr2[0] * pv2(g2)[0] + thr2[1] * pv2(g2)[1] + thr2[2] * pv2(g2)[2];
      n[o] += q; c[o] += q * (1 - p2);
    }
    cond = c.map((x, o) => (n[o] ? x / n[o] : 0));
  } else {
    let carry = [0, 0], away = null;
    if (m.leg === 2) {
      const l1 = matchesOf(k).find(x => x.leg === 1 && x.h === m.a && x.a === m.h && isPlayed(x)); if (!l1) return null;
      carry = [l1.as, l1.hs]; if (LEAGUES[k].away) away = [l1.as];
    }
    cond = settle(g, m.lh, m.la, carry, away, etOf(k, m));
  }
  return RT.koStakes(cond, pv, prize);
}
// the match page's rating: the number, what carries it, and the four parts as bars
function ratingBlock(k, m) {
  const r = ratingOf(k, m); if (!r) return '';
  const n = Math.round(r.score), p = r.parts;
  const lead = n < 30 ? 'Little riding on it, and not a big meeting of teams.'
    : r.lead === 'stakes' ? 'The stakes carry it.' : r.lead === 'show' ? 'Two good, evenly matched teams carry it.' : 'Stakes and quality both count.';
  const rows = [['Quality', p.q, 'how good the weaker team is'], ['Closeness', p.c, 'chance it ends within a goal'],
    ['Swing', p.l, r.ko ? 'how much the result moves who goes through' : 'how much the result moves the races'], ['At stake', p.i, r.ko ? 'reaching the next round' : 'the biggest prize still open for each side']];
  return `<div class="block mrate"><h4>Match rating</h4><div class="mrate-top"><b>${n}</b><span>Better than ${n}% of matches. ${lead}</span></div>
    ${rows.map(([t, v, d]) => `<div class="mrate-row"><span class="mrate-l">${t}<small>${d}</small></span><span class="mrate-bar" aria-hidden="true"><i style="width:${v.toFixed(0)}%"></i></span><span class="mrate-v">${Math.round(v)}</span></div>`).join('')}
    <p class="note">Neutral: the same for everyone, with no Affinity and no favourite clubs. It's high when a lot rides on the result or when two strong teams should be close.</p></div>`;
}
const PV2 = new WeakMap();
function pv2(g) { if (!PV2.has(g)) { const o = outcomes(g); PV2.set(g, [o.H, o.D, o.A]); } return PV2.get(g); }

export { BRACKET, clinchTag, clubSub, etOf, favImp, fixInfo, knockout, nationBody, nextBlock, ratingBlock, ratingOf, roundName, seriesOf, stageName, stakeLine, tagHtml, teamDiary, teamHead, throughOf, tieWinner, viewLeague, zoneColor, zoneName };
