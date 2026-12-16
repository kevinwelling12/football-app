// Match rows, the watch guide, Today and the Season diary (moved from app.js).
import { isPlayed, standings } from '../sim.js';
import { LEAGUES, ALL, MAIN } from '../leagues.js';
import { D, SIM, aheadOf, clubTeam, crest, dayKey, esc, favIds, fmtTime, liveLabel, matchesOf, ord, pctTxt, probsFor, shiftDay, ui } from './core.js';
import { ratingOf, stageName, tieWinner } from './league.js';
import { clubLabel, myClubs } from './sheets.js';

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

export { aroundOf, champion, dName, diaryDays, diaryRow, kickAt, matchRow, meaningOf, nextMatch, postOut, viewDiary, widestZone };
