// Match rows, the watch guide, Today and the Season diary (moved from app.js).
import { isPlayed, standings } from '../sim.js';
import { LEAGUES, ORDER, CUPS, INTL, ALL, MAIN, KIT } from '../leagues.js';
import { D, SIM, affOf, aheadOf, clubTeam, crest, dayKey, dayLabel, esc, favIds, fmtTime, liveLabel, matchesOf, ord, pct, pctTxt, probsFor, shiftDay, ui } from './core.js';
import { favImp, fixInfo, knockout, ratingOf, stageName, throughOf, tieWinner, zoneName } from './league.js';
import { clubLabel, lastMatch, myClubs, slugOf } from './sheets.js';

// ------------------------------------------------------------------ match rows
function matchRow(k, m, { showLeague = false, withDay = false } = {}) {
  const L = D[k], H = L.teams[m.h], A = L.teams[m.a], fav = favIds();
  const played = isPlayed(m), live = m.st === 'live';
  let time;
  if (live) time = `<span class="live">${esc(liveLabel(m))}</span>`;
  else if (played) time = m.st === 'pen' ? 'Pens' : m.st === 'aet' ? 'AET' : 'FT';
  else if (m.st === 'ppd') time = 'Ppd'; else if (m.st === 'canc') time = 'Canc';
  else time = fmtTime(m.t);
  if (withDay && !played && !live && dayKey(m.t) !== dayKey(Date.now())) time = `<div class="tiny">${new Date(m.t).toLocaleDateString([], { weekday: 'short' })} ${new Date(m.t).getDate()}</div>${time}`;
  // the winner: on goals, or for a match level after extra time on the shootout
  const diff = m.hs !== m.as || !m.so ? m.hs - m.as : m.so[0] - m.so[1];
  const wl = side => (played ? (Math.sign(diff) * (side === 'h' ? 1 : -1) > 0 ? 'win' : diff === 0 ? '' : 'lose') : '');
  let right = '';
  if (played || live) right = `<div class="mside"><b class="score">${m.hs}${m.so ? `<small class="so">(${m.so[0]})</small>` : ''}</b><b class="score">${m.as}${m.so ? `<small class="so">(${m.so[1]})</small>` : ''}</b></div>`;
  else if (m.lh) {
    const p = probsFor(L, m);
    const lead = p.H >= p.A ? [H.a, p.H] : [A.a, p.A];
    right = `<div class="mprob"><span class="lead">${esc(lead[0])} ${Math.round(lead[1] * 100)}%</span><div class="pbar" aria-hidden="true"><span class="ph"><i style="width:${p.H * 100}%"></i></span><span class="pa"><i style="width:${p.A * 100}%"></i></span></div></div>`;
  }
  const star = t => (fav.has(t.id) ? '<span class="fav">★</span>' : '');
  return `<button class="mrow" data-match="${k}:${m.id}">
    <div class="mtime">${time}${m.mine ? '<div class="mine-tag">yours</div>' : ''}${showLeague ? `<div class="tiny faint">${LEAGUES[k].tag}</div>` : ''}</div>
    <div class="mteams"><div class="tm ${wl('h')}">${crest(H)}<span>${esc(H.s)}</span>${star(H)}</div><div class="tm ${wl('a')}">${crest(A)}<span>${esc(A.s)}</span>${star(A)}</div></div>
    ${right}</button>`;
}
const lgLabel = k => `<div class="lg-label">${LEAGUES[k].name}</div>`;

// ------------------------------------------------------------------ watch guide
// The next two days' matches in every competition, ranked by a watch score 0-100:
// your club playing 40, stakes for both sides 15, quality 25 (the weaker club's strength within the league x the
// league's level, and closeness), how far the result moves your clubs' chances 10 (your clubs' own matches too), Affinity 10: 5 for the two
// clubs' total (two you like) and 5 for the difference (one you like against one you don't).
// every competition in the app (Kevin, 2026-10-22: the top matches whatever the league); the league's level scales quality
const WATCH = [...ORDER, ...CUPS, ...INTL];
// Kevin's order (2026-10-22): UCL and EPL top, MLS and Bundesliga just behind, then NWSL and USL; the rest my call;
// Ligue 1 low (no good way to watch it)
const LEVEL = { ucl: 1, epl: 1, mls: 0.9, bl: 0.9, nwsl: 0.8, usl: 0.75, fac: 0.7, esp: 0.7, flc: 0.65, uel: 0.65, usoc: 0.6, lcup: 0.6, ccc: 0.65, ita: 0.6, eng2: 0.5, uecl: 0.5, mex: 0.45, fra: 0.3,
  wcc: 0.75, cnl: 0.7, unl: 0.7, wwcq: 0.55, ifr: 0.5, wfr: 0.5 };
function watchList() {
  const now = Date.now(), fav = favIds(), byDay = new Map();
  for (const k of WATCH) if (D[k]) for (const m of matchesOf(k)) {
    if (isPlayed(m) || m.st === 'canc' || m.st === 'ppd') continue;
    if (m.st !== 'live' && Date.parse(m.t) < now - 3 * 36e5) continue;
    const dk = dayKey(m.t); if (dk < dayKey(now)) continue;
    (byDay.get(dk) || byDay.set(dk, []).get(dk)).push([k, m]);
  }
  const days = [...byDay.keys()].sort().slice(0, 2); if (!days.length) return [];
  const pct = {}; // each club's strength within its league, 0 (weakest) to 1
  for (const k of WATCH) if (D[k]) { const ts = D[k].teams.map((t, i) => [i, t.elo || 1500]).sort((a, b) => a[1] - b[1]); pct[k] = {}; ts.forEach(([i], n) => (pct[k][i] = n / Math.max(1, ts.length - 1))); }
  return days.map(dk => ({ dk, rows: byDay.get(dk).map(([k, m]) => {
    const L = D[k], H = L.teams[m.h], A = L.teams[m.a], f = fixInfo(k, m.id);
    const mine = fav.has(H.id) || fav.has(A.id);
    // absolute, so leagues compare: a 25-point swing in a play-off race is about 0.4 (full marks)
    const moves = Math.min(1, favImp(f) / 0.4);
    const af = [H, A].map(t => affOf(t.id) ?? 50), hi = Math.max(...af), lo = Math.min(...af);
    // total: two clubs you like; difference: a club you like against one you don't
    const affSum = (hi + lo) / 200, affGap = (hi - lo) / 100;
    // stakes 0-1, not rounded: the match's importance against the biggest remaining match in that competition
    const stakes = f ? Math.min(1, f.imp / Math.max(...(SIM[k]?.sim?.fixtures || []).map(x => x.imp), 1e-9))
      : m.stage && !LEAGUES[k].ko && knockout(k, m) ? 1 : 0; // a play-off knockout: win or go home
    const p = f?.p, close = p ? 1 - Math.abs(p[0] - p[2]) : 0.5;
    // the weaker club's strength: a big match needs two strong clubs
    const quality = LEVEL[k] * (0.7 * Math.min(pct[k][m.h], pct[k][m.a]) + 0.3 * close);
    const score = Math.round(40 * mine + 15 * stakes + 25 * quality + 10 * moves + 5 * affSum + 5 * affGap);
    const why = [];
    if (mine) why.push('your club');
    if (moves && f.fav.best && f.fav.best.sw >= 0.05) { const b = f.fav.best; why.push(`${mine ? 'swings' : 'moves'} ${L.teams[b.t].s}'s ${zoneName(k, b.key).toLowerCase()} odds ${Math.round(b.sw * 100)} pts`); }
    if (!mine && hi - lo >= 30) why.push(`Affinity ${Math.round(hi)} v ${Math.round(lo)}`);
    else if (!mine && hi >= 70) why.push(`Affinity ${Math.round(hi)}${lo >= 70 ? ` & ${Math.round(lo)}` : ''}`);
    if (stakes >= 0.7) why.push('high stakes');
    if (quality >= 0.65) why.push('top quality');
    else if (close >= 0.8 && quality >= 0.5) why.push('close match');
    return { k, m, score, why };
  }).sort((a, b) => b.score - a.score || a.m.t.localeCompare(b.m.t)) }));
}
function watchGuide() {
  const w = watchList()[0]; if (!w || !w.rows.length) return '';
  // one day (today, or the next day with matches): the best match first, then up to four more with a reason
  const [top, ...rest] = w.rows;
  const why = x => `<div class="small muted watch-why"><b class="watch-score">${x.score}</b>${esc(x.why.join(' · ') || 'nothing special')}</div>`;
  return `<div class="section"><h2>Watch ${w.dk === dayKey(Date.now()) ? 'today' : esc(dayLabel(w.dk).toLowerCase())}</h2></div>
    <div class="card row-gap"><div class="watch-top">${matchRow(top.k, top.m, { showLeague: true })}${why(top)}</div>${rest.filter(x => x.why.length).slice(0, 4).map(x => `<div>${matchRow(x.k, x.m, { showLeague: true })}${why(x)}</div>`).join('')}</div>`;
}

// ------------------------------------------------------------------ Today
// Live (while on) · Watch (the day's best matches, best first) · Your clubs (compact) · Matches (one day at a time)
function viewToday() {
  const now = Date.now(), fav = favIds(), out = [];
  const live = [];
  for (const k of ALL) if (D[k]) for (const m of matchesOf(k)) if (m.st === 'live' && (LEAGUES[k].ko ? cupShown(k, m) : !quiet(k))) live.push([k, m]);
  if (live.length) out.push(`<div class="section"><h2><span class="live-dot"></span>Live</h2></div><div class="card row-gap">${live.map(([k, m]) => matchRow(k, m, { showLeague: true })).join('')}</div>`);
  // your clubs, soonest next match first (live counts as now); each card opens the club page
  // teams with a match coming get a slab in their kit colours; the rest (off-season) fold into one plain list
  const mine = myClubs(), on = mine.filter(c => c.nm), off = mine.filter(c => !c.nm);
  if (mine.length) out.push(`<div class="section"><h2>${mine.some(c => LEAGUES[c.k].intl) ? 'Your teams' : 'Your clubs'}</h2></div>`
    + (on.length ? `<div class="slabs">${on.map(c => clubCard(c.k, c.i, mine)).join('')}</div>` : '')
    + (off.length ? `<div class="card row-gap compact-clubs">${on.length ? '<div class="lg-label">Nothing scheduled</div>' : ''}${off.map(c => clubCard(c.k, c.i, mine)).join('')}</div>` : ''));
  out.push(watchGuide());
  // matches: today and the next two match days, one at a time
  const byDay = new Map();
  for (const k of ALL) if (D[k]) for (const m of matchesOf(k)) {
    const dk = dayKey(m.t); if (dk < dayKey(now)) continue;
    (byDay.get(dk) || byDay.set(dk, []).get(dk)).push([k, m]);
  }
  const days = [...byDay.keys()].sort().slice(0, 3);
  if (!days.length) { out.push('<div class="empty">No matches in the next few days.</div>'); return out.join(''); }
  const dk = days.includes(ui.tday) ? ui.tday : days[0], list = byDay.get(dk);
  const isMine = ([k, m]) => fav.has(D[k].teams[m.h].id) || fav.has(D[k].teams[m.a].id);
  const pinned = list.filter(isMine).sort((a, b) => a[1].t.localeCompare(b[1].t));
  const of = k => list.filter(x => x[0] === k && !isMine(x)).sort((a, b) => a[1].t.localeCompare(b[1].t));
  // shown in full: Kevin's leagues and leagues with a club of his; from a cup only his clubs' ties and the last rounds
  const mainOf = k => LEAGUES[k].ko ? of(k).filter(x => cupShown(k, x[1])) : quiet(k) ? [] : of(k);
  const restOf = k => LEAGUES[k].ko ? of(k).filter(x => !cupShown(k, x[1])) : quiet(k) ? of(k) : [];
  const block = (k, ms) => (ms.length ? lgLabel(k) + ms.map(([, m]) => matchRow(k, m)).join('') : '');
  const extra = ALL.filter(k => restOf(k).length), open = ui.more[dk];
  const more = extra.length ? (open ? extra.map(k => block(k, restOf(k))).join('') : '')
    + `<button class="more-row" data-more="${dk}"><span>${open ? 'Fewer' : `${extra.reduce((n, k) => n + restOf(k).length, 0)} more: ${extra.map(k => LEAGUES[k].tag).join(', ')}`}</span><span class="faint">${open ? '▴' : '▾'}</span></button>` : '';
  const tabs = days.map(d => `<button class="${d === dk ? 'on' : ''}" data-tday="${d}">${esc(dayLabel(d))}</button>`).join('');
  const main = (pinned.length ? `<div class="lg-label"><span class="fav">★</span>Your clubs</div>${pinned.map(([k, m]) => matchRow(k, m, { showLeague: true })).join('')}` : '') + ALL.map(k => block(k, mainOf(k))).join('');
  out.push(`<div class="section"><h2>Matches</h2><span class="toggle">${tabs}</span></div><div class="card">${main || (extra.length ? '' : '<div class="empty small">None</div>')}${more}</div>`);
  return out.join('');
}

// ------------------------------------------------------------------ Season diary
// Kevin picked it from the layout mockups (2026-12-15: "it needs a total redesign, down to the layout"). Home is one
// running list: results above a Today line, fixtures below, grouped by date. No tab bar: a switch flips between
// Mine (your teams, every competition) and Everything (every league shown on Today, yesterday to three match days on).
const scopeOf = () => (ui.scope === 'all' ? 'all' : 'mine');
function diaryItems(scope) {
  const fav = favIds(), out = [];
  for (const k of ALL) if (D[k]) for (const m of aheadOf(k)) {
    if (m.st === 'canc') continue;
    const L = D[k], mine = fav.has(L.teams[m.h].id) || fav.has(L.teams[m.a].id);
    if (scope === 'mine' ? !mine : !(mine || (LEAGUES[k].ko ? cupShown(k, m) : !quiet(k)))) continue;
    out.push({ k, m, mine, dk: dayKey(m.t) });
  }
  return out.sort((a, b) => a.m.t.localeCompare(b.m.t) || (b.mine - a.mine));
}
// a team's name in the diary: your national teams as USWNT / USMNT, the rest by their short name
function dName(t) { const mine = favIds().has(t.id); return esc(mine && t.nat ? clubLabel(t, myClubs()) : t.s); }
function diaryRow(x, first, withChance) {
  const { k, m } = x, L = D[k], H = L.teams[m.h], A = L.teams[m.a], played = isPlayed(m), live = m.st === 'live';
  const d = new Date(m.t);
  const date = first ? `<span class="dn">${d.getDate()}</span><span class="dw">${d.toLocaleDateString([], { weekday: 'short' })}</span>` : '';
  const mid = played || live ? `${m.hs}–${m.as}` : 'v';
  const stage = LEAGUES[k].ko || m.stage ? stageName(m.stage) : '';
  const comp = LEAGUES[k].name + (stage && !LEAGUES[k].friendly ? `, ${stage.toLowerCase()}` : '');
  let when;
  if (live) when = `<span class="live">${esc(liveLabel(m))}</span>, ${esc(comp)}`;
  else if (played) when = `${esc(comp)}${m.so ? `, ${m.so[0]}–${m.so[1]} on pens` : m.st === 'aet' ? ', after extra time' : ''}`;
  else if (m.st === 'ppd') when = `Postponed, ${esc(comp)}`;
  else { const r = ratingOf(k, m); when = `${fmtTime(m.t)}, ${esc(comp)}${r ? `<span class="drate" aria-label="Match rating ${Math.round(r.score)} of 100">${Math.round(r.score)}</span>` : ''}`; }
  let chance = '';
  if (withChance && !played && !live) {
    const p = m.lh ? probsFor(L, m) : m.pk ? { H: m.pk.pH, D: m.pk.pD, A: m.pk.pA } : null;
    if (p) chance = `<span class="dc">${dName(H)} ${pctTxt(p.H)}, draw ${pctTxt(p.D)}, ${dName(A)} ${pctTxt(p.A)}</span>`;
  }
  return `<button class="drow${x.mine ? ' mine' : ''}" data-match="${k}:${m.id}"><span class="dd">${date}</span>
    <span class="db"><span class="dt">${crest(H)}${crest(A)}<span>${dName(H)} ${mid} ${dName(A)}</span></span><span class="ds">${when}</span>${chance}</span></button>`;
}
// rows grouped by day (the date shows on a day's first row), with the month named when it changes
function diaryDays(list, withChance, monthFrom) {
  let html = '', lastDk = null, lastMonth = monthFrom;
  for (const x of list) {
    const month = x.dk.slice(0, 7);
    if (month !== lastMonth) { html += `<p class="dmonth">${new Date(x.dk + 'T12:00Z').toLocaleDateString([], { month: 'long', timeZone: 'UTC' })}</p>`; lastMonth = month; }
    html += diaryRow(x, x.dk !== lastDk, withChance); lastDk = x.dk;
  }
  return html;
}
function viewDiary() {
  const scope = scopeOf(), now = Date.now(), today = dayKey(now), items = diaryItems(scope);
  const sw = `<div class="dtop"><span class="dscope" role="group" aria-label="Show">${[['mine', 'Mine'], ['all', 'Everything']].map(([s, n]) => `<button data-scope="${s}" class="${scope === s ? 'on' : ''}" aria-pressed="${scope === s}">${n}</button>`).join('')}</span></div>`;
  let past = items.filter(x => isPlayed(x.m)), ahead = items.filter(x => !isPlayed(x.m) && (x.dk >= today || x.m.st === 'live'));
  if (scope === 'mine') past = past.slice(ui.dEarlier ? -16 : -5);
  else {
    past = past.filter(x => x.dk >= shiftDay(today, -1));
    const days = [...new Set(ahead.map(x => x.dk))].slice(0, ui.dLater ? 7 : 3); ahead = ahead.filter(x => days.includes(x.dk));
  }
  if (scope === 'mine') ahead = ahead.slice(0, ui.dLater ? 40 : 12);
  const earlier = scope === 'mine' && !ui.dEarlier && items.filter(x => isPlayed(x.m)).length > 5 ? '<button class="dmore" data-dmore="earlier">Show earlier results</button>' : '';
  const later = !ui.dLater ? `<button class="dmore" data-dmore="later">Show ${scope === 'mine' ? 'more fixtures' : 'more days'}</button>` : '';
  const todayLine = `<div class="dtoday"><span>Today, ${esc(new Date(now).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }))}</span></div>`;
  const firstMonth = past.length ? null : today.slice(0, 7);
  return sw
    + (past.length ? `<div class="dlist">${earlier}<p class="dlabel">${scope === 'mine' ? 'Recent results' : 'Results'}</p>${diaryDays(past, false, null)}</div>` : '')
    + todayLine
    + (ahead.length ? `<div class="dlist">${diaryDays(ahead, scope === 'mine', firstMonth ?? today.slice(0, 7))}${later}</div>` : '<div class="empty">Nothing on the way yet.</div>');
}
// match page: where the table leaves your club, in a sentence
function meaningOf(t) {
  const h = clubTeam(t.id); if (!h) return '';
  const [k, i] = h, L = D[k], rules = LEAGUES[k]; if (rules.intl) return '';
  const st = standings(L, matchesOf(k), rules), r = st.rows[i]; if (!r) return '';
  const g = st.groups.find(x => x.idx.includes(i)) || st.groups[0], rows = g.idx.map(j => st.rows[j]).sort((a, b) => a.pos - b.pos);
  const at = rows.findIndex(x => x.i === i), up = rows[at - 1], dn = rows[at + 1];
  const pts = n => `${n} point${n === 1 ? '' : 's'}`;
  const rel = (o, side) => (o.pts === r.pts ? `level with ${esc(L.teams[o.i].s)}` : `${pts(Math.abs(o.pts - r.pts))} ${side} ${esc(L.teams[o.i].s)}`);
  const bits = [up && rel(up, 'behind'), dn && rel(dn, 'ahead of')].filter(Boolean);
  const hl = headline(k, i);
  return `<div class="block mmean"><h4>What it means</h4><p>${dName(t)} are ${ord(r.pos)} in the ${esc(rules.name)} on ${pts(r.pts)}${bits.length ? `, ${bits.join(' and ')}` : ''}.${hl ? ` Chance of ${esc(hl.label.toLowerCase())}: ${pctTxt(hl.p)}.` : ''}</p></div>`;
}
// match page: the match before and after this one for your team
function aroundOf(t, k0, m0) {
  const all = [];
  for (const k of ALL) {
    const j = D[k]?.teams.findIndex(x => x.id === t.id); if (j == null || j < 0) continue;
    for (const m of aheadOf(k)) if ((m.h === j || m.a === j) && m.st !== 'canc') all.push({ k, m, mine: true, dk: dayKey(m.t) });
  }
  all.sort((a, b) => a.m.t.localeCompare(b.m.t));
  const at = all.findIndex(x => x.k === k0 && x.m.id === m0.id); if (at < 0) return '';
  const near = [all[at - 1], all[at + 1]].filter(Boolean);
  return near.length ? `<div class="block"><h4>Around it in ${dName(t)}'s season</h4><div class="dlist">${near.map(x => diaryRow(x, true, false)).join('')}</div></div>` : '';
}

// a cup tie shown in full: one of your clubs plays, or a semi-final or final
function cupShown(k, m) { const fav = favIds(), L = D[k]; return fav.has(L.teams[m.h].id) || fav.has(L.teams[m.a].id) || /^(semi-?finals?|final)$/.test(m.stage || ''); }
// a league shown quietly on Today: not one of Kevin's six and none of your clubs in it
function quiet(k) { if (MAIN.includes(k)) return false; const fav = favIds(); return !(D[k]?.teams || []).some(t => fav.has(t.id)); }

// proven out of the post-season (eliminated from the widest place that goes on): its post-season chances show as –
// out of the post-season, proven: missed it (clinch proof) or lost a knockout tie already decided
// The competition's winner once its final is played (proven from the result, not the simulation): USL 'final', NWSL
// 'playoffs---championship', UEFA 'final', MLS Cup; a conference final ('...---final') doesn't count
function champion(k) {
  if (!LEAGUES[k].playoffs) return null;
  const fin = matchesOf(k).filter(m => m.stage && /^(final|.*championship|mls-cup.*|.*---mls-cup)$/.test(m.stage) && !/conference/.test(m.stage));
  if (!fin.length || fin.some(m => !isPlayed(m))) return null;
  const m = fin.at(-1); return tieWinner(k, m.h, m.a);
}
// the widest place that goes on (top eight, play-offs): out of it = out of the post-season
const widestZone = rules => rules.zones.filter(z => z.tone !== 'bad' && z.tone !== 'warn').reduce((a, z) => (!a || z.to > a.to ? z : a), null);
function postOut(k, i) {
  const rules = LEAGUES[k], R = SIM[k];
  if (!rules.playoffs) return false;
  const opps = new Set(matchesOf(k).filter(m => m.stage && isPlayed(m) && (m.h === i || m.a === i)).map(m => (m.h === i ? m.a : m.h)));
  for (const y of opps) if (tieWinner(k, i, y) === y) return true;
  if (!R?.status) return false;
  const widest = widestZone(rules);
  return !!widest && R.status[widest.key]?.[i] === 'out';
}

// headline zone for a club: the first one still in doubt (else the post-season title)
function headline(k, i) {
  const S = SIM[k]?.sim; if (!S) return null;
  const t = S.teams[i], rules = LEAGUES[k];
  let best = null;
  for (const z of rules.zones) {
    const p = t.zone[z.key]; if (p <= 0.005 || p >= 0.995) continue;
    if (!best || Math.abs(p - 0.5) < Math.abs(best.p - 0.5)) best = { p, label: z.tone === 'bad' ? 'Relegation' : z.short };
  }
  if (best) return best;
  if (postOut(k, i)) return null;
  if (t.rounds.up != null) return { p: t.rounds.up, label: 'Promotion' };
  const champ = t.rounds.champ; if (champ != null) return { p: champ, label: rules.playoffs?.type === 'ucl' ? 'Win it' : 'Title' };
  const title = t.zone.title ?? t.zone.shield; return title != null ? { p: title, label: 'Title' } : null;
}

// a club's next match in any competition shown (Liverpool: Premier League or Champions League), live counts as now
const kickAt = m => m.st === 'live' ? 0 : Date.parse(m.t);
function nextMatch(id) {
  let best = null;
  for (const k of ALL) {
    const i = D[k]?.teams.findIndex(t => t.id === id); if (i == null || i < 0) continue;
    const m = aheadOf(k).find(m => (m.h === i || m.a === i) && !isPlayed(m) && m.st !== 'canc' && m.st !== 'ppd');
    if (m && (!best || kickAt(m) < kickAt(best.m))) best = { k, i, m };
  }
  return best;
}
function clubCard(k, i, mine = []) {
  const L = D[k], t = L.teams[i], ms = matchesOf(k), rules = LEAGUES[k];
  const st = rules.intl ? null : standings(L, ms, rules).rows[i];
  const nm = nextMatch(t.id);
  const hl = headline(k, i);
  const name = esc(clubLabel(t, mine));
  const where = st ? `${ord(st.pos)} · ${st.pts} pts` : `${LEAGUES[k].intl === 'w' ? "Women's" : "Men's"} team`; // one line on a phone (in a conference: the place in it; the club page names it)
  const tagOf = x => (x.k !== k ? ` <span class="faint">${LEAGUES[x.k].tag}</span>` : '');
  const side = x => { const { m, i: j } = x, home = m.h === j; return { home, opp: D[x.k].teams[home ? m.a : m.h], gf: home ? m.hs : m.as, ga: home ? m.as : m.hs }; };
  let nx = '';
  if (nm) {
    const { home, opp, gf, ga } = side(nm), m = nm.m;
    nx = m.st === 'live' ? `<span class="live">${esc(liveLabel(m))}</span> ${gf}–${ga} ${home ? 'vs' : 'at'} ${esc(opp.s)}${tagOf(nm)}`
      : `${dayLabel(dayKey(m.t))} ${fmtTime(m.t)} · ${home ? 'vs' : 'at'} ${esc(opp.s)}${tagOf(nm)}`;
  }
  const lm = lastMatch(t.id);
  let lx = '', r = '';
  if (lm) { const { home, opp, gf, ga } = side(lm), so = lm.m.so, sw = so ? (home ? so[0] > so[1] : so[1] > so[0]) : null; r = so ? (sw ? 'W' : 'L') : gf > ga ? 'W' : gf < ga ? 'L' : 'D'; lx = `${gf}–${ga}${so ? ` (${home ? so[0] : so[1]}–${home ? so[1] : so[0]} pens)` : ''} ${home ? 'vs' : 'at'} ${esc(opp.s)}${tagOf(lm)}`; }
  // no league chance in doubt (a national team): the chance to go through its next knockout tie
  const thr = !hl && nm ? throughOf(nm.k, nm.m) : null;
  const num = champion(k) === i ? ['✓', 'Champions', ' tick'] : hl ? [pctTxt(hl.p), hl.label, ''] : thr != null ? [pctTxt(nm.m.h === nm.i ? thr : 1 - thr), 'To go through', ''] : null;
  const kit = KIT[t.n];
  // a slab in the team's kit colours (Today, a match coming): name and next match left, the number in doubt right
  if (kit && nm) return `<a class="club-card slab" href="#/clubs/${slugOf(t)}" style="--kit:${kit[0]};--ink:${kit[1]};--edge:${kit[2] || kit[0]}">
    <div><div class="sl-name">${crest(t, 'md')}<b>${name}</b></div><div class="sl-next">${nx}</div><div class="sl-last">${st ? `${ord(st.pos)} ${rules.tag}, ${st.pts} pts. ` : ''}${lx ? `${{ W: 'Won', D: 'Drew', L: 'Lost' }[r]} ${lx}` : ''}</div></div>
    ${num ? `<div class="sl-num${num[2]}">${num[0]}<small>${esc(num[1])}</small></div>` : '<div></div>'}</a>`;
  return `<a class="club-card" href="#/clubs/${slugOf(t)}">${crest(t, 'lg')}<div><div class="cc-top"><b>${name}</b> ${rules.intl ? '' : `<span class="faint small">${LEAGUES[k].tag}</span> `}<span class="meta">${where}</span></div><div class="meta">${nx}</div>${lx ? `<div class="meta faint"><span class="res ${r}">${r}</span> ${lx}</div>` : ''}</div>
    ${num ? `<div><div class="big-num${num[2]}">${num[0]}</div><div class="tiny muted" style="text-align:right">${esc(num[1])}</div></div>` : '<div></div>'}</a>`;
}

export { aroundOf, champion, dName, diaryDays, diaryRow, kickAt, matchRow, meaningOf, nextMatch, postOut, viewDiary, widestZone };
