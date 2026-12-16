// Sheets: the menu, match, club and settings sheets, the Affinity quiz (moved from app.js).
import { isPlayed, standings } from '../sim.js';
import { KIT, LEAGUES, ORDER, ALL } from '../leagues.js';
import { outcomes, grid as dcGrid, marketProbs } from '../engine.js';
import * as AF from '../affinity.js';
import { store } from '../store.js';
import { $, D, HOME_ORDER, QLG, SIM, TRAITS, affOf, affPicks, affSince, affinity, aheadOf, clubTeam, crest, dayKey, dayLabel, esc, favIds, fmtTime, homeName, lc, lcDay, liveLabel, matchesOf, morph, ord, pct, pctTxt, probsFor, pullFor, reasonsOf, route, shortText, strengthRows, ui } from './core.js';
import { aroundOf, champion, dName, kickAt, matchRow, meaningOf, nextMatch, postOut } from './home.js';
import { clinchTag, clubSub, etOf, fixInfo, nationBody, nextBlock, ratingBlock, roundName, seriesOf, stageName, stakeLine, tagHtml, teamDiary, teamHead, throughOf, zoneColor } from './league.js';

// ------------------------------------------------------------------ sheets
// the menu that replaces the tab bar: everything the old tabs held
function menuSheet() {
  sheetCtx = { type: 'menu' };
  const row = (href, n, sub) => `<a class="menu-row" href="${href}"><b>${n}</b><span>${sub}</span></a>`;
  openSheet(`<div class="menu"><h2 class="sheet-title">Go to</h2>
    ${row(`#/league/${route.lg}/${route.sub}`, 'Leagues', 'Tables, fixtures, scenarios and brackets')}
    ${row('#/clubs', 'Clubs', 'A page for each of your teams')}
    ${row('#/explore', 'Explore', 'Ratings and Affinity')}
    <button class="menu-row" data-menu="settings"><b>Settings</b><span>Your clubs, sync and data</span></button></div>`);
}
function openSheet(html, { keep = false } = {}) {
  const open = !$('#sheet').hidden;
  if (open && keep) { morph($('#sheet-body'), html); return; }
  if (!open) sheetReturn = document.activeElement;
  $('#sheet-body').innerHTML = html; $('#sheet').hidden = false; $('#scrim').hidden = false; $('#sheet').scrollTop = 0; document.body.style.overflow = 'hidden';
  $('#sheet').focus({ preventScroll: true }); // keyboard and VoiceOver users start inside the sheet
}
function closeSheet() {
  const was = !$('#sheet').hidden;
  $('#sheet').classList.remove('qopen'); $('#sheet').hidden = true; $('#scrim').hidden = true; document.body.style.overflow = ''; sheetCtx = null;
  // back to what opened it (the same row, or the row in its place after a redraw)
  if (was && sheetReturn) { const r = sheetReturn, key = ['match', 'club'].find(x => r.dataset?.[x]);
    const back = r.isConnected ? r : key && document.querySelector(`[data-${key}="${CSS.escape(r.dataset[key])}"]`);
    back?.focus?.({ preventScroll: true }); }
  sheetReturn = null;
}
let sheetReturn = null;
let sheetCtx = null;

function matchSheet(k, id) {
  const L = D[k], m = aheadOf(k).find(x => x.id === id); if (!m) return;
  sheetCtx = { type: 'match', k, id };
  const H = L.teams[m.h], A = L.teams[m.a], played = isPlayed(m), live = m.st === 'live';
  const when = new Date(m.t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  let mid = played || live ? `${m.hs}–${m.as}<small>${live ? esc(liveLabel(m)) : m.st === 'pen' ? `Pens ${m.so?.join('–') || ''}` : 'Full time'}</small>` : `${fmtTime(m.t)}<small>${dayLabel(dayKey(m.t))}</small>`;
  // one of your teams playing: the head in its kit colours (a black kit's bar takes its edge colour)
  const fav = favIds(), mine = fav.has(H.id) ? H : fav.has(A.id) ? A : null, kit = mine && KIT[mine.n], kd = false;
  // Season diary (2026-12-15): the match as a page head: crests, the fixture as a headline, when and where in a sentence
  const longWhen = new Date(m.t).toLocaleString([], { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const stg = m.stage ? `, ${stageName(m.stage).toLowerCase()}` : '';
  const state = live ? `<span class="live">${esc(liveLabel(m))}</span>. ` : played ? `${m.st === 'pen' ? `Won on pens ${m.so?.join('–') || ''}` : m.st === 'aet' ? 'After extra time' : 'Full time'}. ` : '';
  const html0 = `<div class="mhead"><div class="mcrests"><button class="side" data-club="${k}:${m.h}" aria-label="${esc(H.n)}">${crest(H, 'xl')}</button><span class="muted">v</span><button class="side" data-club="${k}:${m.a}" aria-label="${esc(A.n)}">${crest(A, 'xl')}</button></div>
    <h2 class="sheet-title">${dName(H)} ${played || live ? `${m.hs}–${m.as}` : 'v'} ${dName(A)}</h2>
    <p class="mwhen">${state}${esc(longWhen)}. ${esc(LEAGUES[k].name)}${esc(stg)}.${m.tv ? ` On ${esc(m.tv)}.` : ''}</p></div>`;
  let html = html0;
  // rooting guide (neutral matches only)
  const pf = pullFor(k, m);
  if (pf) html += pf.none ? `<p class="note" style="margin:0 18px 10px;text-align:center">No strong pull: Affinity ${Math.round(pf.ah)} v ${Math.round(pf.aa)}</p>`
    : `<p class="note" style="margin:0 18px 10px;text-align:center">Your pull: <b style="color:var(--fg)">${esc(pf.t.s)}</b> (${Math.round(pf.p * 100)}%) · Affinity ${Math.round(pf.ah)} v ${Math.round(pf.aa)}${pf.why ? ` · ${esc(pf.why)}` : ''}</p>`;
  // probabilities
  const p = m.lh ? probsFor(L, m) : m.pk ? { H: m.pk.pH, D: m.pk.pD, A: m.pk.pA } : null;
  if (p) {
    html += `<div class="block"><h4>${played ? 'Before kickoff' : live ? 'From here' : 'Chances'}</h4>
      <div class="tri"${kit ? ` style="--mine:${kit[0] === '#000' ? kit[2] : kit[0]}"` : ''}><i class="h${mine === H ? ' mine' : ''}" style="width:${p.H * 100}%"></i><i class="d" style="width:${p.D * 100}%"></i><i class="a${mine === A ? ' mine' : ''}" style="width:${p.A * 100}%"></i></div>
      <div class="tri-labels"><span><b>${pctTxt(p.H)}</b> ${esc(H.a)}</span><span><b>${pctTxt(p.D)}</b> Draw</span><span><b>${pctTxt(p.A)}</b> ${esc(A.a)}</span></div>`;
    const thr = throughOf(k, m);
    const ser = seriesOf(k, m);
    const thrRow = ser ? `<div>To win the game</div><div><b>${pctTxt(ser.game)}</b></div><div></div><div><b>${pctTxt(1 - ser.game)}</b></div><div>To win the series</div><div><b>${pctTxt(ser.series)}</b></div><div></div><div><b>${pctTxt(1 - ser.series)}</b></div>`
      : thr == null ? '' : `<div>To go through</div><div><b>${pctTxt(thr)}</b></div><div></div><div><b>${pctTxt(1 - thr)}</b></div>`;
    const thrNote = ser ? `<p class="note" style="margin:6px 18px 0">Game ${ser.n || ''} of a best of three: level after 90 minutes goes straight to penalties (even odds here), and the first to two wins goes through.</p>`
      : thr == null ? '' : `<p class="note" style="margin:6px 18px 0">To go through: ${etOf(k, m) ? 'level after 90 minutes goes to extra time, then penalties' : 'level after 90 minutes goes straight to penalties'}${m.leg === 2 ? ', on aggregate' : ''}.</p>`;
    if (!played && !live && m.lh) {
      const model = outcomes(dcGrid(m.lh, m.la, L.P.rho, L.P.drawK)), mk = m.o ? marketProbs(m.o) : null;
      html += `<div class="kv" style="margin-top:12px"><div class="hd">&nbsp;</div><div class="hd">${esc(H.a)}</div><div class="hd">Draw</div><div class="hd">${esc(A.a)}</div>
        <div>Our model</div><div>${pctTxt(model.H)}</div><div>${pctTxt(model.D)}</div><div>${pctTxt(model.A)}</div>
        ${mk ? `<div>${esc(m.o.p || 'Market')}</div><div>${pctTxt(mk.H)}</div><div>${pctTxt(mk.D)}</div><div>${pctTxt(mk.A)}</div>` : ''}
        <div>Expected goals</div><div>${m.lh.toFixed(2)}</div><div></div><div>${m.la.toFixed(2)}</div>
        <div>Elo</div><div>${H.elo}</div><div></div><div>${A.elo}</div>${thrRow}</div>${thrNote}`;
    } else if (thrRow) html += `<div class="kv" style="margin-top:12px"><div class="hd">&nbsp;</div><div class="hd">${esc(H.a)}</div><div class="hd"></div><div class="hd">${esc(A.a)}</div>${thrRow}</div>${thrNote}`;
    html += '</div>';
  }
  html += ratingBlock(k, m);
  if (mine) html += meaningOf(mine) + aroundOf(mine, k, m);
  // what's at stake
  const fi = fixInfo(k, m.id);
  if (fi?.swings?.length) {
    // one group per side (home first), its zones under its name; win / draw / loss from that side's point of view
    const lines = fi.swings.map(s => stakeLine(k, m, s));
    html += `<div class="block"><h4>What's at stake</h4>${[H, A].filter(t => lines.some(x => x.team === t)).map((t, n) => `<div class="kv-team">${crest(t)}<span>${esc(t.s)}</span></div>
      <div class="kv">${n ? '' : '<div class="hd"></div><div class="hd">Win</div><div class="hd">Draw</div><div class="hd">Loss</div>'}${lines.filter(x => x.team === t).map(x => `<div>${esc(x.zone)}</div><div>${pctTxt(x.win)}</div><div class="muted">${x.draw == null ? '–' : pctTxt(x.draw)}</div><div class="muted">${pctTxt(x.loss)}</div>`).join('')}</div>`).join('')}</div>`;
  }
  // Elo: each side's rating going in and what the result did to it (published by the sync, el = [home, away, home change])
  const el = played && m.el, dl = x => `<span class="${x > 0 ? 'eup' : x < 0 ? 'edown' : 'faint'}">${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x)}</span>`;
  const eloRows = el ? `<div>Elo before</div><div>${el[0]}</div><div></div><div>${el[1]}</div><div>Elo change</div><div>${dl(el[2])}</div><div></div><div>${dl(-el[2])}</div>` : '';
  const statRows = m.sh ? `<div>Shots</div><div>${m.sh[0]}</div><div></div><div>${m.sh[1]}</div><div>On target</div><div>${m.sot[0]}</div><div></div><div>${m.sot[1]}</div>` : '';
  if (eloRows || statRows) html += `<div class="block"><h4>Match stats</h4><div class="kv"><div class="hd"></div><div class="hd">${esc(H.a)}</div><div class="hd"></div><div class="hd">${esc(A.a)}</div>${eloRows}${statRows}</div></div>`;
  openSheet(html);
}

// The competitions with a table a club is in, its league first: [[k, index], ...]
function compsOf(id, home) {
  const out = [];
  for (const k of [home, ...ORDER.filter(x => x !== home)]) { const j = D[k]?.teams.findIndex(t => t.id === id); if (j != null && j >= 0) out.push([k, j]); }
  return out;
}
// The club's rows of a table: three places either side (in its conference where there are conferences)
function miniTable(k, i) {
  const L = D[k], rules = LEAGUES[k], st = standings(L, matchesOf(k), rules), R = SIM[k]?.sim ? SIM[k] : null, fav = favIds();
  const g = st.groups.find(g => g.idx.includes(i)), rows = g.idx.map(j => st.rows[j]).sort((a, b) => a.pos - b.pos);
  const at = rows.findIndex(r => r.i === i), from = Math.max(0, Math.min(at - 3, rows.length - 7)), scope = rules.groups ? 'group' : 'all';
  const body = rows.slice(from, from + 7).map(r => {
    const t = L.teams[r.i], n = rows.indexOf(r) + 1;
    return `<tr class="click${fav.has(t.id) ? ' me' : ''}" data-club="${k}:${r.i}"><td class="pos" style="--z:${zoneColor(rules, n, scope)}">${n}</td><td class="club"><div class="cl">${crest(t)}<span>${esc(t.s)}</span>${tagHtml(clinchTag(rules, R, r.i))}</div></td><td>${r.p}</td><td>${r.gd > 0 ? '+' : ''}${r.gd}</td><td class="pts">${r.pts}</td></tr>`;
  }).join('');
  return `<div class="block"><h4>${esc(rules.name)}${g.name ? ', ' + esc(g.name) : ''} <a class="faint small" style="float:right;text-transform:none;letter-spacing:0" href="#/league/${k}/table">Full table ›</a></h4><table><tr><th>#</th><th class="club">Club</th><th>P</th><th>GD</th><th>Pts</th></tr>${body}</table></div>`;
}
// What's at stake in the club's next match (league or UEFA cup, from the simulation)
function stakesBlock(id) {
  const nm = nextMatch(id); if (!nm) return '';
  const fi = fixInfo(nm.k, nm.m.id), sw = fi?.swings?.filter(s => (nm.m.h === nm.i) === !s.side) || [];
  const opp = D[nm.k].teams[nm.m.h === nm.i ? nm.m.a : nm.m.h];
  if (!sw.length) { // a knockout: what's at stake is going through
    const ser = seriesOf(nm.k, nm.m);
    if (ser) { const me = nm.m.h === nm.i, g = me ? ser.game : 1 - ser.game, sr = me ? ser.series : 1 - ser.series;
      return `<div class="block"><h4>Round One, game ${ser.n} ${me ? 'v' : 'at'} ${esc(opp.s)}, ${esc(lcDay(dayLabel(dayKey(nm.m.t))))}</h4><div class="kv"><div>To win the game</div><div><b>${pctTxt(g)}</b></div><div></div><div class="muted small">penalties if level</div><div>To win the series</div><div><b>${pctTxt(sr)}</b></div><div></div><div class="muted small">best of three</div></div></div>`; }
    const thr = throughOf(nm.k, nm.m); if (thr == null) return ''; // the match itself is first in the schedule below
    const p = nm.m.h === nm.i ? thr : 1 - thr;
    return `<div class="block"><h4>${esc(nm.m.stage ? stageName(nm.m.stage.replace(/^.*---/, '')) : 'Next')} ${nm.m.h === nm.i ? 'v' : 'at'} ${esc(opp.s)}, ${esc(lcDay(dayLabel(dayKey(nm.m.t))))}</h4><div class="kv"><div>To go through</div><div><b>${pctTxt(p)}</b></div><div></div><div class="muted small">${etOf(nm.k, nm.m) ? 'extra time, then penalties' : 'penalties if level'}</div></div></div>`;
  }
  return `<div class="block"><h4>At stake ${nm.m.h === nm.i ? 'v' : 'at'} ${esc(opp.s)}, ${esc(lcDay(dayLabel(dayKey(nm.m.t))))}</h4><div class="kv"><div class="hd"></div><div class="hd">Win</div><div class="hd">Draw</div><div class="hd">Loss</div>
    ${sw.map(s => { const x = stakeLine(nm.k, nm.m, s); return `<div>${esc(x.zone)}</div><div>${pctTxt(x.win)}</div><div class="muted">${x.draw == null ? '–' : pctTxt(x.draw)}</div><div class="muted">${pctTxt(x.loss)}</div>`; }).join('')}</div></div>`;
}
// Your clubs, soonest next match first (live counts as now): [{id, k, i, t, nm}]
function myClubs() {
  const out = [];
  for (const id of favIds()) { const h = clubTeam(id); if (h) out.push({ id, k: h[0], i: h[1], t: h[2], nm: nextMatch(id) }); }
  const at = c => (c.nm ? kickAt(c.nm.m) : Infinity);
  return out.sort((a, b) => at(a) - at(b) || a.t.n.localeCompare(b.t.n));
}
const slugOf = t => (t.nat === 'w' ? 'women-' : '') + t.n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// short name, made unique among your clubs (two Portlands: Timbers, Thorns)
function clubLabel(t, mine) {
  if (t.nat) return t.n === 'United States' ? (t.nat === 'w' ? 'USWNT' : 'USMNT') : mine.some(c => c.t !== t && c.t.n === t.n) ? `${t.s} ${t.nat === 'w' ? 'W' : 'M'}` : t.s;
  if (mine.filter(c => c.t.s === t.s).length < 2) return t.s;
  return t.n.replace(/\s+FC$/, '').split(' ').slice(1).join(' ') || t.s;
}
// A club's last result in any competition: [k, m, index]
function lastMatch(id) {
  let best = null;
  for (const k of ALL) {
    const i = D[k]?.teams.findIndex(t => t.id === id); if (i == null || i < 0) continue;
    const m = matchesOf(k).filter(m => (m.h === i || m.a === i) && isPlayed(m)).at(-1);
    if (m && (!best || m.t > best.m.t)) best = { k, i, m };
  }
  return best;
}

// A club's schedule across every competition (league, UEFA cup, domestic cups): the next five and the last five,
// tagged with the competition when it isn't the club's league (home).
function scheduleOf(id, home) {
  const all = [];
  for (const k of ALL) {
    const j = D[k]?.teams.findIndex(t => t.id === id); if (j == null || j < 0) continue;
    for (const m of aheadOf(k)) if ((m.h === j || m.a === j) && m.st !== 'canc') all.push([k, m]);
  }
  all.sort((a, b) => a[1].t.localeCompare(b[1].t));
  const row = ([k, m]) => matchRow(k, m, { showLeague: k !== home, withDay: true });
  const next = all.filter(x => !isPlayed(x[1]) && x[1].st !== 'ppd').slice(0, 5), last = all.filter(x => isPlayed(x[1])).slice(-5).reverse();
  return (next.length ? `<div class="block"><h4>Next</h4><div class="row-gap">${next.map(row).join('')}</div></div>` : '')
    + (last.length ? `<div class="block"><h4>Recent</h4><div class="row-gap">${last.map(row).join('')}</div></div>` : '');
}
function clubSheet(k, i, keep = false) {
  // a club tapped in a cup tie opens under its league
  if (LEAGUES[k].ko) { const h = clubTeam(D[k].teams[i].id); if (h) [k, i] = h; }
  sheetCtx = { type: 'club', k, i };
  openSheet(clubBody(k, i), { keep });
}
// Everything about a club: the sheet and the club page (Clubs tab) share it. k = its league (home).
function clubBody(k, i, page = false) {
  if (LEAGUES[k].intl) return nationBody(k, i, page);
  if (LEAGUES[k].ko) { // a club from below the leagues shown: its cup ties only
    const t = D[k].teams[i];
    return `<div class="vs" style="grid-template-columns:auto 1fr;text-align:left;padding:14px 18px">${crest(t, 'lg')}<div><div style="font-size:19px;font-weight:700">${esc(t.n)}</div><div class="small muted">Elo ${t.elo} · ${homeName(k, t) ? esc(homeName(k, t)) : 'from a league not shown here'}</div></div></div>
      ${scheduleOf(t.id, null)}`;
  }
  const L = D[k], t = L.teams[i], rules = LEAGUES[k], ms = matchesOf(k), st = standings(L, ms, rules).rows[i], R = SIM[k]?.sim ? SIM[k] : null, fav = favIds();
  const b = L.base, avg = (b[0] + b[1]) / 2;
  const sub = clubSub();
  const ctag = clinchTag(rules, R, i);
  let html = teamHead(t, `${rules.cup && homeName(k, t) ? `${esc(homeName(k, t))} club. ` : ''}${ord(st.pos)}${rules.groups ? ' in the ' + esc(st.group.replace(/ern$/, '')) : ''} in the ${esc(LEAGUES[k].name)}, ${st.pts} point${st.pts === 1 ? '' : 's'}${ctag ? `. ${esc(ctag.text)}` : ''}`, page, sub);
  const stats = `<div class="block"><h4>Strength</h4><div class="kv">${strengthRows(t, avg)}
    ${TRAITS[t.id] ? `<div>Affinity</div><div>${Math.round(affOf(t.id))}</div><div></div><div class="muted small">of 100${favIds().has(t.id) ? ', traits only' : ''}</div>` : ''}
    <div>Form</div><div style="grid-column:span 3;text-align:right;padding-right:18px">${(st.form || []).slice(-5).join(' ') || '–'}</div></div></div>`;
  const comps = compsOf(t.id, k);
  // one line per competition: each zone's chance (short label), the post-season rounds, projected points
  const chances = comps.map(([k2, j]) => {
    const R2 = SIM[k2]?.sim ? SIM[k2] : null; if (!R2) return '';
    const r2 = LEAGUES[k2], T = R2.sim.teams[j], out = postOut(k2, j);
    const chip = (label, v) => `<span class="zc"><b>${v}</b> ${esc(label)}</span>`;
    const zs = r2.zones.map(z => chip(z.tone === 'bad' ? 'Down' : z.short, pct(T.zone[z.key], R2.status[z.key]?.[j]) + (R2.status[z.key]?.[j] ? '' : '%')));
    const rs = Object.entries(T.rounds).filter(([r]) => r === 'champ' || r === 'final' || r === 'up').map(([r, p]) => { const ch = champion(k2), st = ch != null && (r === 'champ' || ch === j) ? (ch === j ? 'in' : 'out') : out ? 'out' : null; return chip(roundName(r2, r), st ? pct(p, st) : pct(p) + '%'); });
    const pp = k2 === k ? [chip(`pts (${T.ptsRange[0]}–${T.ptsRange[1]})`, Math.round(T.pts))] : [];
    return `<div class="comp-ch"><div class="small muted">${esc(r2.name)}</div><div class="zcs">${[...zs, ...rs, ...pp].join('')}</div></div>`;
  }).join('');
  if (sub === 'overview') return html + nextBlock(t.id, k) + stakesBlock(t.id) + teamDiary(t) + (chances ? `<div class="block"><h4>Chances</h4>${chances}</div>` : '');
  if (sub === 'table') {
    html += comps.map(([k2, j]) => miniTable(k2, j)).join('');
    if (!R) return html;
    // the finish in words (Season diary: no bar chart): the likeliest place and the middle 80% of simulated seasons
    const T = R.sim.teams[i], dist = T.pos.slice(1), tot = dist.reduce((a, b) => a + b, 0) || 1;
    let best = 0, c = 0, lo = null, hi = null;
    dist.forEach((p, n) => { if (p > dist[best]) best = n; c += p / tot; if (lo == null && c >= 0.1) lo = n; if (hi == null && c >= 0.9) hi = n; });
    return html + `<div class="block mmean"><h4>Where ${esc(t.s)} finish${comps.length > 1 ? ` in the ${esc(rules.name)}` : ''}</h4><p>Most likely ${ord(best + 1)}, in ${pctTxt(dist[best] / tot)} of simulated seasons. ${lo === hi ? `Nearly every season ends ${ord(lo + 1)}.` : `Eight in ten end between ${ord(lo + 1)} and ${ord(hi + 1)}.`}</p></div>`;
  }
  // About: strength, Affinity
  html += stats;
  if (TRAITS[t.id]) {
    const tr = TRAITS[t.id], r = reasonsOf(t.id), A = affinity();
    html += `<div class="block"><h4>Affinity: why</h4>${r.good.length || r.bad.length ? `<p class="note" style="margin:0 18px 8px">${r.good.length ? `Strong on ${r.good.map(lc).join(', ')}` : ''}${r.bad.length ? `${r.good.length ? '; against it: ' : 'Against it: '}${r.bad.map(f => shortText(t.id, f)).join(', ')}` : ''}.</p>` : ''}
      <div class="kv3">${AF.MODEL.map(g => {
        const b = A.model.beta[g], word = AF.GLORY.includes(g) ? 'set aside' : b > 0.15 ? 'counts' : b < -0.15 ? 'against' : 'little';
        const parts = AF.PARTS[g].map(k => k.startsWith('cityp.') ? [AF.LABEL[k.slice(6)], tr.cityp?.[k.slice(6)], ''] : [AF.LABEL[k], tr[k], tr.why?.[k] || '']);
        const detail = g === 'cityvibe' || g === 'bigcity' ? `${esc(tr.cityp?.city || '')}: ${parts.map(([n, v]) => `${esc(n.toLowerCase())} ${v ?? '–'}`).join(', ')}`
          : parts.length > 1 ? parts.map(([n, v, w]) => `${esc(n)} ${v ?? 0}${w ? `: ${esc(w)}` : ''}`).join(' · ') : esc(parts[0][2]);
        return `<div>${AF.LABEL[g]}${detail ? `<div class="tiny faint" style="margin-top:2px;white-space:normal">${detail}</div>` : ''}</div><div>${AF.groupValue(tr, g).toFixed(0)}</div><div class="muted small">${word}</div>`;
      }).join('')}${AF.FLAGS.filter(f => (f === 'stateOwner' ? tr.state : f === 'franchise' ? tr.feeder || tr.manufactured : (tr.conscience ?? 5) < 3 && !/nothing (notable|found)|estimate/i.test(tr.why?.conscience || ''))).map(f => `<div>${AF.LABEL[f]}${(tr.why?.feeder || tr.why?.manufactured) && f === 'franchise' ? `<div class="tiny faint" style="margin-top:2px;white-space:normal">${esc(tr.why.feeder || tr.why.manufactured)}</div>` : ''}</div><div>yes</div><div class="muted small">against</div>`).join('')}</div>
      <p class="note" style="margin:8px 18px 0">Scores 0–10; each line is the mean of the researched details under it.${Math.abs(A.model.cityAdj(t.id)) > 0.15 ? ` Your picks ${A.model.cityAdj(t.id) > 0 ? 'favour' : 'mark down'} clubs from ${esc(tr.cityp?.city || 'its city')}.` : ''}</p></div>`;
  }
  return html;
}

function quizSheet() {
  sheetCtx = { type: 'quiz' };
  const A = affinity(), picks = affPicks();
  // one league at a time if he likes (Kevin, 2026-11-07: Premier League only, the league he knows best; what the
  // traits are worth there applies everywhere): a club counts for its domestic league
  const ids = [...new Set(ORDER.flatMap(k => (D[k]?.teams || []).map(t => t.id)))].filter(id => TRAITS[id] && (!ui.qlg || A.ctx.league[id] === ui.qlg));
  const qchips = `<div class="qlg">${QLG.map(([k, n]) => `<button class="chip${ui.qlg === k ? ' on' : ''}" data-act="qlg" data-lg="${k}">${n}</button>`).join('')}</div>`;
  // settle the top ten only once there is a top ten to settle: before that every answer reshuffles it, and the quiz
  // kept circling the same few clubs
  const decisive = picks.filter(p => p.win === p.a || p.win === p.b).length;
  const focus = decisive >= 150 ? AF.focusPairs(A.model, ids, A.ctx, picks, favIds()) : [];
  const pair = focus[0] || AF.nextPair(A.model, ids, A.ctx, picks, favIds());
  const team = id => { for (const k of HOME_ORDER) { const t = D[k]?.teams.find(x => x.id === id); if (t) return [k, t]; } return [null, { id, s: TRAITS[id].name }]; };
  if (!pair) { openSheet(`<div class="head"><div style="font-size:19px;font-weight:700">Which would you rather support?</div>${qchips}</div><div class="empty">${ui.qlg ? `Every ${esc(QLG.find(x => x[0] === ui.qlg)[1])} pair is answered, or its clubs are on your list to look into.` : 'No more pairs to ask.'}</div>`); return; }
  sheetCtx.pair = pair; sheetCtx.at = Date.now();
  const short = id => team(id)[1].s || team(id)[1].n;
  const side = id => { const [k, t] = team(id); return `<button class="btn qside" style="display:grid;justify-items:center;align-content:start;gap:8px;padding:16px 10px" data-quiz="${id}">${crest(t, 'lg')}<span>${esc(t.n || t.s)}</span><span class="tiny faint">${k ? LEAGUES[k].name : ''}</span>
    <span class="qfacts" style="gap:5px;text-align:left;font-weight:400;margin-top:4px">${AF.facts(TRAITS[id]).map(([h, v]) => `<span class="tiny"><b class="faint">${h}</b> <span class="muted">${esc(v)}</span></span>`).join('')}</span></button>`; };
  openSheet(`<div class="head"><div style="font-size:19px;font-weight:700">Which would you rather support?</div>${qchips}<div class="small muted">Gut feeling. ${focus.length ? `Settling your top ten · ${focus.length} left` : `${picks.length} answered${picks.length < 20 ? ' · about 20 is enough to start' : ''}`}.</div></div>
    <div class="btns" style="display:grid;grid-template-columns:1fr 1fr">${side(pair[0])}${side(pair[1])}</div>
    <div class="btns"><button class="btn" style="flex:1" data-quiz="=">No strong opinion</button></div>
    <div class="qunsure"><span class="tiny faint">Don't know enough about</span><div class="btns"><button class="btn quiet" data-quiz="?${pair[0]}">${esc(short(pair[0]))}</button><button class="btn quiet" data-quiz="?${pair[1]}">${esc(short(pair[1]))}</button><button class="btn quiet" data-quiz="??">Either</button></div></div>
    <div class="btns"><button class="btn quiet" data-act="qinfo">${ui.qinfo ? 'Hide details' : 'Details'}</button><button class="btn quiet" data-quiz="done">Done</button></div>`);
  $('#sheet').classList.toggle('qopen', !!ui.qinfo);
}

function settingsSheet(keep = false) {
  sheetCtx = { type: 'settings' };
  const u = store.user(), st = store.status(), cfg = !!window.FIREBASE_CONFIG, dg = store.diag();
  const updated = Object.values(D)[0]?.updated;
  const n = Object.values(store.get().entries).reduce((s, e) => s + Object.keys(e).length, 0);
  // Kit room (2026-12-01): four groups (Account, Your picks, Data, Model); actions are full-width rows, the two that
  // drop something in red
  const day = t => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
  const picks = (all, counted, since, cloud) => `${since ? `${counted} counting since ${day(since)}, ` : ''}${all} on this device${cloud != null ? `, ${cloud} in the cloud` : ''}`;
  const act = (a, label, extra = '', attrs = '') => `<button class="field act${extra}" data-act="${a}"${attrs}><span>${label}</span></button>`;
  const allAff = (store.get().affPicks || []).length;
  let html = `<div class="head"><h2 class="sheet-title">Settings</h2></div>
    <div class="block"><h4>Account</h4>
      <div class="field"><span>${u ? esc(u.email) : cfg ? 'Not signed in' : 'Cloud sync not set up'}</span><span class="muted small">${u ? '' : cfg ? 'Saved on this device only' : ''}</span></div>
      ${u ? `<div class="field"><span>Sync</span><span class="small" style="color:${st === 'synced' ? 'var(--good)' : st === 'error' ? 'var(--bad)' : 'var(--muted)'}">${st}${dg.seen ? `, checked ${new Date(dg.seen).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}` : ''}</span></div>
      ${dg.error ? `<div class="field"><span class="small" style="color:var(--bad)">${esc(dg.error)}</span></div>` : ''}` : ''}
      ${cfg ? `<div class="btns">${u ? '<button class="btn" data-act="syncnow">Sync now</button><button class="btn quiet" data-act="signout">Sign out</button>' : '<button class="btn primary" data-act="signin">Sign in with Google</button>'}</div>` : ''}</div>
    <div class="block"><h4>Your picks</h4>
      <div class="field"><span>Clubs</span><span class="muted small">${picks(allAff, affPicks().length, affSince(), dg.cloudPicks)}</span></div>
      ${affPicks().length ? act('copypicks', 'Copy my club picks to share for analysis') : ''}
      ${affSince() && allAff > affPicks().length ? act('aff-undo', 'Bring back my earlier club picks') : ''}
      ${affPicks().length ? act('aff-reset', 'Start Affinity over', ' danger') : ''}</div>
    <div class="block"><h4>Data</h4>
      <div class="field"><span>Results, fixtures and odds</span><span class="muted small">ESPN, ${updated ? new Date(updated).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '–'}</span></div>
      ${n || dg.cloudEntries ? `<div class="field"><span>Scores you entered</span><span class="muted small">${n} on this device${dg.cloudEntries != null ? `, ${dg.cloudEntries} in the cloud` : ''}</span></div>
      <p class="note" style="margin:4px 18px 8px">They still count over ESPN's scores.</p>` : ''}
      ${n ? act('clear-entries', 'Clear all my entries', ' danger') : ''}</div>
    <div class="block"><h4>Model</h4>${ORDER.filter(k => D[k]).map(k => { const M = D[k].model, t = M.test; return `<div class="field"><span>${LEAGUES[k].name}</span><span class="muted small">${t ? `log loss ${t.logloss}, ` : ''}market ${Math.round(D[k].P.mktW * 100)}%</span></div>`; }).join('')}
    <p class="note" style="margin:10px 18px">Team strengths come from a Dixon-Coles model fitted on up to ten seasons (recent matches count more; half-life ${D.epl?.model.halfLife ?? '–'} days in Europe), using goals blended with a shots-on-target expected-goals proxy and pulled toward each club's Elo. Where DraftKings or another book has a line, the match odds blend in the market. Figures are from walk-forward backtests since 2021.</p></div>`;
  openSheet(html, { keep });
}

export { closeSheet, clubBody, clubLabel, clubSheet, lastMatch, matchSheet, menuSheet, miniTable, myClubs, openSheet, quizSheet, settingsSheet, sheetCtx, slugOf, stakesBlock };
