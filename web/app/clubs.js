// Club pages and Explore (moved from app.js).
import { LEAGUES, ORDER, INTL } from '../leagues.js';
import * as AF from '../affinity.js';
import { store } from '../store.js';
import { D, HOME_ORDER, TRAITS, affOf, affPicks, affinity, clubTeam, crest, esc, favIds, homeTag, route, ui, weightBar, whyLine } from './core.js';
import { clubBody, clubLabel, myClubs, slugOf } from './sheets.js';

// ------------------------------------------------------------------ Clubs
// Clubs tab: a page for one of your clubs (crest chips switch between them; #/clubs opens the one that plays next),
// then Explore: power ratings and Affinity
function viewClubs() {
  const my = myClubs();
  if (!my.length) return `<div class="empty">You don't follow any teams yet. Open a team from a table and tap Follow.</div>`;
  const sel = my.find(c => slugOf(c.t) === route.club) || my[0];
  return `<nav class="dteams" aria-label="Your teams">${my.map(c => `<a class="${c === sel ? 'on' : ''}" href="#/clubs/${slugOf(c.t)}"${c === sel ? ' aria-current="page"' : ''}>${crest(c.t)}<span>${esc(clubLabel(c.t, my))}</span></a>`).join('')}</nav>
    <div class="tpage">${clubBody(sel.k, sel.i, true)}</div>`;
}
// Explore tab (since 2026-11-19, was under the club page): power ratings, Affinity (what you like and every club's
// score)
function viewExplore() {
  const fav = favIds(), tab = ['ratings', 'affinity'].includes(ui.ctab) ? ui.ctab : 'ratings';
  let html = `<nav class="dsub dsub-page">${[['ratings', 'Ratings'], ['affinity', 'Affinity']].map(([x, n]) => `<button data-ctab="${x}" class="${tab === x ? 'on' : ''}">${n}</button>`).join('')}</nav>`;
  if (tab === 'affinity') return html + affinityExplore(fav);
  // ratings: Europe is one Elo scale (linked through UEFA matches), MLS and Liga MX another (Leagues Cup, Concacaf
  // Champions Cup); NWSL and USL each their own
  const POOLS = { eur: HOME_ORDER.filter(k => LEAGUES[k].region === 'Europe') }, PN = { eur: 'Europe' };
  for (const k of ORDER) if (LEAGUES[k].region !== 'Europe') { const p = LEAGUES[k].pool || k; (POOLS[p] ||= []).push(k); PN[p] = POOLS[p].map(x => LEAGUES[x].tag).join(' and '); }
  // national teams: men and women each one scale, from every international since 2016
  POOLS.nm = INTL.filter(k => LEAGUES[k].intl === 'm'); PN.nm = 'Nations'; POOLS.nw = INTL.filter(k => LEAGUES[k].intl === 'w'); PN.nw = 'Nations (W)';
  const sel = POOLS[ui.ratingsLg] ? ui.ratingsLg : 'eur', mixed = POOLS[sel].length > 1 && !LEAGUES[POOLS[sel][0]].intl;
  html += `<nav class="chips" style="padding:0 0 10px">${Object.keys(POOLS).map(k => `<button class="chip ${sel === k ? 'on' : ''}" data-rlg="${k}">${PN[k]}</button>`).join('')}</nav>`;
  const rows = [], seen2 = new Set();
  for (const k of POOLS[sel]) D[k]?.teams.forEach((t, i) => { if (!seen2.has(t.id)) { seen2.add(t.id); rows.push([k, i, t]); } });
  html += eloTable(rows, mixed, 50) + `
    <p class="note">Elo is computed here from ten seasons of ESPN results. European clubs share one scale through UEFA matches and promotion (2. Bundesliga and five other leagues feed it too); MLS and Liga MX share one through the Leagues Cup and the Concacaf Champions Cup; NWSL and USL each have their own. "Goals ±" (single-league lists, on wider screens) is the model's expected goal difference a match against an average side in that league. "30 days" is the change in Elo points and in places on this list since a month ago.</p>`;
  return html;
}
// An Elo table (Explore > Ratings, and each league's Elo tab): rows [k, i, team], best first, with the 30-day change in
// Elo points and in places on this list (rating 30 days ago, e30, from the sync; a club with no rating then counts at
// today's). mixed: several leagues on one scale (a League column instead of Goals ±).
// a table row of one of your teams in its kit colours: [class, style attribute]
const kitRow = () => ['', '', false];
function eloTable(rows, mixed, max = rows.length) {
  const fav = favIds();
  // expected goal difference a match against an average side in the club's league (from the attack/defence fit)
  const strength = (k, t) => { const b = D[k].base, avg = (b[0] + b[1]) / 2; return avg * t.A - avg * t.D; };
  rows = [...rows].sort((a, b) => b[2].elo - a[2].elo);
  const was = [...rows].sort((a, b) => (b[2].e30 ?? b[2].elo) - (a[2].e30 ?? a[2].elo)), rank30 = new Map(was.map((r, n) => [r[2].id, n]));
  const d30 = (t, n) => {
    const dp = t.e30 == null ? 0 : t.elo - t.e30, dr = rank30.get(t.id) - n;
    return `<td class="d30"><span class="${dp > 0 ? 'up' : dp < 0 ? 'down' : 'faint'}">${dp > 0 ? '+' : dp < 0 ? '−' : ''}${Math.abs(dp)}</span>${dr ? `<span class="move ${dr > 0 ? 'up' : 'down'}">${dr > 0 ? '▲' : '▼'}${Math.abs(dr)}</span>` : '<span class="move faint">–</span>'}</td>`;
  };
  return `<div class="card"><table><tr><th>#</th><th class="club">Club</th><th>Elo</th><th>30 days</th><th${mixed ? '' : ' class="wide"'}>${mixed ? 'League' : 'Goals ±'}</th></tr>${rows.slice(0, max).map(([k, i, t], n) => { const kr = kitRow(t); return `<tr class="click${fav.has(t.id) ? ' me' : ''}${kr[0]}"${kr[1]} data-club="${k}:${i}"><td class="pos">${n + 1}</td><td class="club"><div class="cl">${crest(t, '', kr[2])}<span>${esc(t.s)}</span></div></td><td class="pts">${t.elo}</td>${d30(t, n)}<td class="muted${mixed ? '' : ' wide'}">${mixed ? homeTag(k, t) : fmtSigned(strength(k, t))}</td></tr>`; }).join('')}</table></div>`;
}
// A league's Elo tab: its clubs on their scale (Europe, MLS and Liga MX share theirs), best first
function viewLeagueElo(k) {
  const L = D[k], rows = L.teams.map((t, i) => [k, i, t]).filter(([, , t]) => t.inLeague !== false);
  const scale = LEAGUES[k].region === 'Europe' ? 'every European club' : ['mls', 'mex'].includes(k) ? 'MLS and Liga MX clubs' : `${LEAGUES[k].short} clubs only`;
  return `<div class="section"><h2>Elo</h2><span class="aside">${rows.length} clubs</span></div>${eloTable(rows, false)}
    <p class="note">Elo from ten seasons of ESPN results, on one scale with ${scale}; Explore > Ratings has the whole scale. "30 days" is the change in Elo points and in places in this league since a month ago. "Goals ±" (on wider screens) is the model's expected goal difference against an average side in the league.</p>`;
}
function affinityExplore(fav) {
  let html = '';
  const AFn = affinity(), beta = AFn.model.beta;
  const fs = [...AF.MODEL, ...AF.FLAGS].filter(f => !AF.GLORY.includes(f)); // success is set aside, never counted // an underdog lean counts, a pull toward winners doesn't
  const pull = fs.filter(f => beta[f] > 0.1).sort((x, y) => beta[y] - beta[x]), push = fs.filter(f => beta[f] < -0.1).sort((x, y) => beta[x] - beta[y]);
  const mx = Math.max(1e-9, ...fs.map(f => Math.abs(beta[f])));
  const fam = AF.FAMILIAR.filter(f => beta[f] < -0.2).sort((x, y) => beta[x] - beta[y]).map(f => AF.LABEL[f]);
  const bar = f => weightBar(AF.LABEL[f], beta[f], mx);
  html += `<div class="section"><h2>Affinity</h2><span class="aside">${AFn.n ? `learned from ${AFn.n} of your picks` : 'no picks yet'}</span></div>
    <div class="card"><div class="pad">${pull.length ? `<div class="small muted" style="margin-bottom:6px">Pulls you toward a club</div>${pull.map(bar).join('')}` : ''}
      ${push.length ? `<div class="small muted" style="margin:12px 0 6px">Pushes you away</div>${push.map(bar).join('')}` : ''}
      ${pull.length || push.length ? '' : '<p class="small muted" style="margin:0">Every club starts at 50. Pick between two clubs a few times and the scores start to follow your taste.</p>'}
      <p class="tiny faint" style="margin:12px 0 0">Set aside: success and fame (contender ${fmtSigned(beta.contender)}, big club ${fmtSigned(beta.fame)} in your picks) and how well you know a league${fam.length ? ` (Premier League most; ${esc(fam.join(', '))} less)` : ''}. The model measures how much they sway your picks and takes that out, so a club neither gains nor loses Affinity for winning or being famous.</p></div>
      <div class="btns" style="padding:0 16px 14px"><button class="btn primary" data-act="quiz">${AFn.n ? 'Answer more: which' : 'Which'} would you rather support?</button></div></div>`;
  const aff = [], seen3 = new Set(), mine = [];
  for (const k of HOME_ORDER) D[k]?.teams.forEach((t, i) => {
    if (seen3.has(t.id) || !TRAITS[t.id]) return; seen3.add(t.id);
    aff.push([k, i, t, affOf(t.id)]);
  });
  aff.sort((a, b) => b[3] - a[3]);
  const row = ([k, i, t, v], n) => { const why = (fav.has(t.id) ? 'your club · traits only · ' : '') + whyLine(t.id);
    const kr = kitRow(t);
    return `<tr class="click${fav.has(t.id) ? ' me' : ''}${kr[0]}"${kr[1]} data-club="${k}:${i}"><td class="pos">${n + 1}</td><td class="club"><div class="cl">${crest(t, '', kr[2])}<span>${esc(t.n)} <span class="faint tiny">${homeTag(k, t)}</span><br><span class="muted tiny">${esc(why)}</span></span></div></td><td class="pts">${Math.round(v)}</td></tr>`; };
  // the top 30, and your clubs wherever they rank
  const shown = aff.map((r, n) => [r, n]).filter(([r, n]) => n < 30 || fav.has(r[2].id));
  html += `<div class="card" style="margin-top:10px"><table><tr><th>#</th><th class="club">Club</th><th>Affinity</th></tr>${shown.map(([r, n], j) => (j && n !== shown[j - 1][1] + 1 ? '<tr><td colspan="3" class="faint tiny" style="text-align:center">…</td></tr>' : '') + row(r, n)).join('')}</table></div>
    <p class="note">Affinity is the chance you'd pick a club over a typical one, learned from your picks alone: six groups of researched traits (atmosphere, fan power, story, the city's club, the city's vibe, a big glitzy city) and three red flags (state ownership, a racism or fan-culture record, a feeder, brand or moved franchise) start at zero, and your answers decide what each is worth and which way. Success and fame are measured and set aside. On top: an adjustment per city, learned from your picks and shared by every club there. There's no adjustment per club: every club is scored the same way, from its traits and its city, so a club's own record in your picks only teaches the model what you like. With no picks every club is 50. Your clubs are never asked about, but picks you made with them still count, and adding or removing a club changes nothing.</p>`;
  // clubs you said you don't know enough about yet: a reading list, newest first; they come back into the quiz once
  // you say you know them
  const todo = AF.unknownClubs(affPicks(), store.get().settings?.affKnown || {}).map(id => [id, clubTeam(id)]).filter(([id]) => TRAITS[id]);
  if (todo.length) html += `<div class="section"><h2>To look into</h2><span class="aside">${todo.length} club${todo.length > 1 ? 's' : ''}</span></div>
    <div class="card">${todo.map(([id, ct]) => `<div class="lookinto${ct ? ' click' : ''}"${ct ? ` data-club="${ct[0]}:${ct[1]}"` : ''}>
      <div class="cl">${ct ? crest(ct[2]) : ''}<span><b>${esc(ct ? ct[2].n : TRAITS[id].name)}</b> <span class="faint tiny">${ct ? homeTag(ct[0], ct[2]) : ''}</span></span></div>
      <div class="qfacts">${AF.facts(TRAITS[id]).map(([h, v]) => `<span class="tiny"><b class="faint">${h}</b> <span class="muted">${esc(v)}</span></span>`).join('')}</div>
      <div class="btns" style="padding:0"><button class="btn quiet" data-act="aff-known" data-id="${id}">I know them now</button></div></div>`).join('')}</div>
    <p class="note">Clubs you said you don't know enough about. They're left out of the comparisons until you tap "I know them now". Tap a club for its page.</p>`;
  return html;
}
const fmtSigned = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2);

export { viewClubs, viewExplore, viewLeagueElo };
