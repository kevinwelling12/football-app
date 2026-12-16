// Shared state, formatting, data loading, the simulation workers, live scores and Affinity (moved from app.js).
import { ORDER, LEAGUES, DROPPED, FAVORITES, FAV_NATIONS, INTL, ALL, useSeason, DOMESTIC } from '../leagues.js';
import { store } from '../store.js';
import { prepare, isPlayed, matchWinner, labelPostseason, simulate } from '../sim.js';
import { liveGrid, matchGrid, outcomes, W } from '../engine.js';
import { statuses, scenarios as scenFor } from '../clinch.js';
import { parseEvent } from '../espn.js';
import * as AF from '../affinity.js';
import { render } from '../app.js';

const $ = s => document.querySelector(s);
const D = {}, SIM = {}, LIVE = {};
let TRAITS = {}, AFF = null;
const SIMS = 10000;
let route = { tab: 'today', lg: localGet('lg'), sub: (localGet('sub') || 'table').replace(/^odds$/, 'table'), club: null };
const ui = { scope: localGet('scope') || 'mine', dEarlier: false, dLater: false, qlg: localGet('qlg') || '', tableMode: 'live', tchance: {}, ratingsLg: 'eur', week: {}, more: {}, tday: null };
// domestic leagues before the UEFA cups: a club belongs to its own league (Real Madrid is La Liga, Aston Villa the
// Premier League); a cup only claims clubs from leagues the app doesn't show (Celtic, Benfica)
const HOME_ORDER = [...ORDER.filter(k => !LEAGUES[k].cup), ...ORDER.filter(k => LEAGUES[k].cup)];

function localGet(k) { try { return localStorage.getItem('fa-' + k); } catch { return null; } }
function localSet(k, v) { try { localStorage.setItem('fa-' + k, v); } catch { /* ignore */ } }
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Patch el to match html in place instead of replacing it: unchanged nodes (crest images above all) are kept, so a
// refresh from a live score, a finished simulation or a sync doesn't make every crest blink.
function morph(el, html) {
  const tpl = document.createElement('template'); tpl.innerHTML = html;
  patch(el, tpl.content);
}
function patch(a, b) {
  const an = [...a.childNodes], bn = [...b.childNodes];
  bn.forEach((y, i) => {
    const x = an[i];
    if (!x) { a.appendChild(y); return; }
    if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) { a.replaceChild(y, x); return; }
    if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
    // a crest retrying or on ESPN's copy: leave it alone, as long as it's still the same club's crest
    const fellBack = x.tagName === 'IMG' && (x.dataset.f || x.dataset.r) && x.dataset.own === y.getAttribute('data-own');
    if (!fellBack) {
      for (const at of [...x.attributes]) if (!y.hasAttribute(at.name)) x.removeAttribute(at.name);
      for (const at of [...y.attributes]) if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value);
    }
    if (x.tagName === 'INPUT' && document.activeElement === x) return; // don't fight typing
    patch(x, y);
  });
  for (let i = an.length - 1; i >= bn.length; i--) a.removeChild(an[i]);
}

// ------------------------------------------------------------------ formatting
// Daylight (2026-12-15): the app is always light, so every crest is the light-background one
function crest(t, cls = '', dk = false) { // dk: the dark-background crest (always on a kit slab)
  if (!t) return `<span class="crest ${cls}"></span>`;
  // local copies (scripts/logos.py clears ESPN's white squares); ESPN's resizer if a new club isn't saved yet
  // a failed load (a long list asks for many at once) is tried once more, then ESPN's copy (national teams: the flag
  // ESPN files under countries/), then hidden
  const v = dk ? '-d' : '', own = `logos/${t.id}${v}.png`;
  // both URLs sit in escaped attributes, never inside the handler's code; a logo URL is only taken from ESPN's CDN
  const espn = t.nat && /^https:\/\/a\.espncdn\.com\/[\w/.-]+$/.test(t.logo || '') ? t.logo : `https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/${dk ? '500-dark' : '500'}/${encodeURIComponent(t.id)}.png&w=80&h=80`;
  return `<img class="crest ${cls}" src="${esc(own)}" data-own="${esc(own)}" data-espn="${esc(espn)}" alt="" loading="lazy" decoding="async" onerror="const d=this.dataset;if(!d.r){d.r=1;setTimeout(()=>{this.src=d.own+'?r=1'},1200)}else if(!d.f){d.f=1;this.src=d.espn}else this.style.visibility='hidden'">`;
}
// shared pieces of the views
const liveLabel = (m, none = 'Live') => m.clock || (m.min ? m.min + "'" : none);
const strengthRows = (t, avg) => `<div>Elo</div><div>${t.elo}</div><div></div><div></div>
    <div>Attack</div><div>${(avg * t.A).toFixed(2)}</div><div></div><div class="muted small">goals / match</div>
    <div>Defence</div><div>${(avg * t.D).toFixed(2)}</div><div></div><div class="muted small">conceded</div>`;
// one Affinity weight as a bar: green pulls toward, red pushes away, length against the largest (mx)
// one Affinity weight in words (Season diary: no bars): which way it pulls and how hard, against the largest (mx)
const weightBar = (label, b, mx) => `<div class="wline"><span>${label}</span><span class="${b > 0 ? '' : 'muted'}">${b > 0 ? 'for' : 'against'}, ${Math.max(1, Math.round(Math.abs(b) / mx * 10))} of 10</span></div>`;
// league chips in the club quiz
const QLG = [['', 'All'], ['epl', 'Premier League'], ['bl', 'Bundesliga'], ['mls', 'MLS'], ['nwsl', 'NWSL'], ['usl', 'USL']];
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const fmtTime = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(' ', ' ');
const dayKey = t => new Date(t).toLocaleDateString('en-CA', { timeZone: tz });
// a calendar day n days from 'YYYY-MM-DD' (Date.now() ± 24 h is a day off around clock changes)
const shiftDay = (key, n) => { const d = new Date(key + 'T12:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// Today / Tomorrow / Yesterday mid-sentence; a date stays as it is
const lcDay = d => (/^(Today|Tomorrow|Yesterday)$/.test(d) ? d.toLowerCase() : d);
function dayLabel(key) {
  const today = dayKey(Date.now()), tmw = shiftDay(today, 1), yest = shiftDay(today, -1);
  if (key === today) return 'Today'; if (key === tmw) return 'Tomorrow'; if (key === yest) return 'Yesterday';
  return new Date(key + 'T12:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}
function pct(p, status) {
  if (status === 'in') return '<span class="tick">✓</span>';
  if (status === 'out') return '<span class="cross">–</span>';
  if (p == null) return '';
  // only a proof shows certainty: unproven extremes stay ">99" / "<1" even if every simulation agrees
  if (p >= 0.995) return '>99'; if (p < 0.005) return '<1';
  return Math.round(p * 100);
}
const pctTxt = p => (p >= 0.995 ? '>99%' : p < 0.005 ? '<1%' : Math.round(p * 100) + '%');
const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
const toneVar = t => ({ gold: 'var(--gold)', good: 'var(--good)', ok: 'var(--ok)', warn: 'var(--warn)', bad: 'var(--bad)' }[t]);

// ------------------------------------------------------------------ data
// your clubs: the saved list (or the default clubs), plus the USMNT and USWNT unless you unstarred them
// (settings.natOff). Kept apart from the saved list so a sync from another device can't drop them.
const favIds = () => {
  const s = store.get(), off = new Set(s.settings?.natOff || []), nat = natFavIds().filter(id => !off.has(id));
  const back = s.settings?.rejoined || [];
  if (s.favs) return new Set([...s.favs.filter(id => !DROPPED.includes(id) || back.includes(id)), ...nat]);
  const want = FAVORITES.map(n => n.toLowerCase()), ids = new Set(nat);
  for (const k of ORDER) for (const t of D[k]?.teams || []) if (want.includes(t.n.toLowerCase())) ids.add(t.id);
  return ids;
};
// USMNT and USWNT (leagues.js FAV_NATIONS), found by name in the international data
function natFavIds() {
  const ids = [];
  for (const [sex, name] of FAV_NATIONS) for (const k of INTL) if (LEAGUES[k].intl === sex) { const t = D[k]?.teams.find(t => t.n === name); if (t) { ids.push(t.id); break; } }
  return ids;
}

const entriesFor = k => store.get().entries[k] || {};
const matchesOf = k => dropDecided(prepare(D[k], entriesFor(k), LIVE[k] || {}));
// plus next season's fixtures (US leagues before the new year, sync L.next): next matches only, never tables or sims
const aheadOf = k => D[k]?.next ? [...matchesOf(k), ...D[k].next] : matchesOf(k);
// A best-of-three already won 2–0 leaves ESPN's "if necessary" game 3 on the schedule: it isn't played, so it goes
// (from Today, club cards, schedules and the simulation's fixtures alike)
function dropDecided(ms) {
  const wins = new Map(), key = m => [m.h, m.a].sort().join('-');
  for (const m of ms) if (m.series && isPlayed(m)) {
    const w = matchWinner(m); if (w == null) continue;
    const c = wins.get(key(m)) || {}; c[w] = (c[w] || 0) + 1; wins.set(key(m), c);
  }
  if (!wins.size) return ms;
  return ms.filter(m => !(m.series && !isPlayed(m) && m.st !== 'live' && Object.values(wins.get(key(m)) || {}).some(n => n >= 2)));
}

async function loadData() {
  fetch('data/traits.json', { cache: 'no-cache' }).then(r => r.json()).then(t => { TRAITS = t; render(); }).catch(() => {});
  // one league failing (network, bad JSON) must not stop the others or live polling
  await Promise.all(ALL.map(async k => { try {
    const r = await fetch(`data/${k}.json`, { cache: 'no-cache' });
    if (r.ok) {
      const L = await r.json(); if (LEAGUES[k].playoffs && !LEAGUES[k].ko) L.matches = labelPostseason(L.matches); L.byId = new Map(L.matches.map(m => [m.id, m])); if (LEAGUES[k].intl) for (const t of L.teams) t.nat = LEAGUES[k].intl; useSeason(k, L.season); D[k] = L;
      // a published final wins over the last live score polled before it (finished matches are no longer polled)
      for (const m of L.matches) if (isPlayed(m)) delete LIVE[k]?.[m.id];
    }
  } catch (e) { console.warn(k, e); } }));
}

// grid for an upcoming or live match (blended with the market when there are odds)
function gridFor(L, m) {
  if (m.st === 'live') return liveGrid(m.lh, m.la, m.min ?? 45, m.rc, L.P.rho);
  return matchGrid(m, L.P);
}
function probsFor(L, m) {
  if (!m.lh) return null;
  const g = gridFor(L, m);
  if (m.st !== 'live') return outcomes(g);
  let H = 0, Dd = 0, A = 0;
  for (let h = 0; h < W; h++) for (let a = 0; a < W; a++) { const p = g[h * W + a], d = (m.hs + h) - (m.as + a); if (d > 0) H += p; else if (d === 0) Dd += p; else A += p; }
  return { H, D: Dd, A };
}

// ------------------------------------------------------------------ simulations (worker)
// a few workers so the league on screen isn't stuck behind the others
let workers = null, jobId = 0, rr = 0;
const pending = new Map();
function getWorker() {
  if (workers === null) {
    try {
      workers = Array.from({ length: Math.min(3, navigator.hardwareConcurrency || 2) }, () => {
        const w = new Worker('worker.js', { type: 'module' });
        w.onmessage = e => { const p = pending.get(e.data.id); if (p) { pending.delete(e.data.id); p(e.data); } };
        return w;
      });
    } catch { workers = false; }
  }
  return workers ? workers[rr++ % workers.length] : false;
}
const simStamp = k => JSON.stringify([entriesFor(k), LIVE[k] || {}, D[k]?.updated, [...favIds()]]);
function runSim(k) {
  if (LEAGUES[k].ko) return; // cups have no table to simulate
  const stamp = simStamp(k);
  if (SIM[k] && (SIM[k].stamp === stamp || SIM[k].running === stamp)) return;
  SIM[k] = { ...(SIM[k] || {}), running: stamp };
  const L = D[k], msg = { L: { ...L, byId: undefined }, entries: entriesFor(k), live: LIVE[k] || {}, sims: SIMS, favs: [...favIds()] };
  const done = res => {
    if (res.error) { console.error(res.error); SIM[k].running = null; return; }
    SIM[k] = { ...res, stamp }; render();
  };
  const w = getWorker();
  if (w) { const id = ++jobId; pending.set(id, done); w.postMessage({ id, ...msg }); }
  else setTimeout(() => { // no module workers: run here
    const rules = LEAGUES[k], ms = matchesOf(k), sim = simulate(L, rules, ms, { sims: 3000, focus: L.teams.map((t, i) => (favIds().has(t.id) ? i : -1)).filter(i => i >= 0) }), status = statuses(L, rules, ms, sim);
    const scen = [];
    for (const z of rules.zones) for (let t = 0; t < L.teams.length; t++) {
      if (status[z.key]?.[t]) continue;
      const s = scenFor(L, rules, ms, t, z); if (s && !s.already) scen.push({ t, z: z.key, s: { match: s.match.id, clinch: s.clinch, elim: s.elim } });
    }
    done({ sim, status, scen });
  }, 0);
}

// ------------------------------------------------------------------ live scores from ESPN
const ESPN = { epl: 'eng.1', bl: 'ger.1', ucl: 'uefa.champions', mls: 'usa.1', nwsl: 'usa.nwsl', usl: 'usa.usl.1', esp: 'esp.1', ita: 'ita.1', fra: 'fra.1', eng2: 'eng.2', mex: 'mex.1', uel: 'uefa.europa', uecl: 'uefa.europa.conf',
  flc: 'eng.league_cup', fac: 'eng.fa', usoc: 'usa.open', lcup: 'concacaf.leagues.cup', ccc: 'concacaf.champions',
  cnl: 'concacaf.nations.league', unl: 'uefa.nations', ifr: 'fifa.friendly', wcc: 'concacaf.womens.championship', wwcq: 'fifa.wworldq.uefa', wfr: 'fifa.friendly.w' };
// One poll at a time (pull to refresh and the timer share it); the next is scheduled after this one ends, a minute
// later, backing off to 8 minutes while ESPN can't be reached.
let polling = null, pollFails = 0;
const GONE = new Set(); // matches ESPN's scoreboard no longer lists, hours after kickoff: stop asking this session
const pollLive = () => (polling ||= pollOnce().finally(() => { polling = null; }));
async function pollLoop() { await pollLive(); setTimeout(pollLoop, 60e3 * 2 ** Math.min(pollFails, 3)); }
async function pollOnce() {
  const now = Date.now(); let failed = false;
  for (const k of ALL) {
    const L = D[k]; if (!L) continue;
    // everything that has kicked off (up to 4 days back) without a result in the published data, not only matches on
    // now: if a scheduled sync fails, finished matches still get their scores here; finals are fetched once
    const done = new Set(['ft', 'aet', 'pen', 'canc', 'ppd']);
    // suspended matches are asked about for 6 hours after kickoff, then left to the sync
    const near = L.matches.filter(m => !isPlayed(m) && m.st !== 'canc' && !done.has(LIVE[k]?.[m.id]?.st) && !GONE.has(m.id)
      && !(LIVE[k]?.[m.id]?.st === 'susp' && now - Date.parse(m.t) > 6 * 36e5) && now - Date.parse(m.t) < 4 * 864e5 && Date.parse(m.t) - now < 10 * 6e4);
    if (!near.length) continue;
    // ESPN files matches under the US Eastern date (an evening kickoff in California is the next day in UTC), so ask
    // for both the UTC and the Eastern day
    const et = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });
    const days = [...new Set(near.flatMap(m => [m.t.slice(0, 10), et.format(new Date(m.t))]).map(d => d.replace(/-/g, '')))];
    let changed = false, ok = true;
    const seen = new Set();
    for (const day of days) {
      try {
        const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${ESPN[k]}/scoreboard?dates=${day}`);
        const d = await r.json();
        for (const e of d.events || []) {
          seen.add(String(e.id));
          const p = parseEvent(e); if (!p || !L.byId.has(p.m.id)) continue;
          const m = p.m; if (m.st === 'pre') continue;
          const v = { st: m.st, hs: m.hs, as: m.as, min: m.min, rc: m.rc, clock: m.clock, ...(m.so ? { so: m.so } : {}) }; // so: the shootout, which decides a tie level after extra time
          const cur = LIVE[k]?.[m.id];
          if (!cur || cur.hs !== v.hs || cur.as !== v.as || cur.st !== v.st || cur.min !== v.min || String(cur.so) !== String(v.so)) { (LIVE[k] = LIVE[k] || {})[m.id] = v; changed = true; }
        }
      } catch { failed = true; ok = false; /* offline: the published data still shows */ }
    }
    // on none of its days, six hours after kickoff: ESPN dropped or moved it; the next sync has the truth
    if (ok) for (const m of near) if (!seen.has(String(m.id)) && now - Date.parse(m.t) > 6 * 36e5) GONE.add(m.id);
    if (changed) { if (!LEAGUES[k].ko) runSim(k); render(); }
  }
  pollFails = failed ? pollFails + 1 : 0;
}

// ------------------------------------------------------------------ Affinity (web/affinity.js)
// Reference = your followed clubs; weights start from the factor shares and move with your picks.
// The picks Affinity learns from: those since "Start over" (settings.affSince; earlier ones stay stored, so it can be
// undone and sync, which only ever adds, can't bring them back), the newest per pair of clubs.
// Kevin, 2026-11-06: "clear everything": picks before AFF_CLEAR don't count unless he brings them back (affFloor 0).
const AFF_CLEAR = 1793985424000;
const affSince = () => { const st = store.get().settings || {}; return Math.max(st.affSince || 0, st.affFloor ?? AFF_CLEAR); };
function affPicks() {
  const since = affSince(), m = new Map();
  for (const p of store.get().affPicks || []) if ((p.t || 0) >= since) { const k = [p.a, p.b].sort().join('|'); if (!m.has(k) || (p.t || 0) >= (m.get(k).t || 0)) m.set(k, p); }
  return [...m.values()];
}
// Cities (2026-11-07, Kevin: "more autonomous, not just the cities I named"): clubs within 10 km share a city
// adjustment the model learns from his picks (affinity.js cityGroups), replacing the hand-made list of loved cities
let CITY = null, CITY_N = 0;
function cityOf() { const n = Object.keys(TRAITS).length; if (!CITY || CITY_N !== n) { CITY = AF.cityGroups(TRAITS, Object.keys(TRAITS).filter(id => !id.startsWith('_'))); CITY_N = n; } return CITY; }
// Kevin, 2026-11-06: Affinity stands on its own. His clubs are left out of it: picks that involve one don't count, they
// aren't asked about, and being a rival of one of them no longer counts against a club.
function affinity() {
  // picks with his clubs count too (2026-11-07): with no per-club adjustment they only teach traits and cities
  const favs = favIds(), picks = affPicks();
  const key = JSON.stringify([[...favs].sort(), affSince(), store.get().settings?.affKnown || {}, picks.length, picks.reduce((m, p) => Math.max(m, p.t || 0), 0), Object.keys(TRAITS).length]);
  if (AFF?.key === key) return AFF;
  const league = {}; for (const k of HOME_ORDER) for (const t of D[k]?.teams || []) league[t.id] ??= k;
  // no rivalry factor (Kevin, 2026-11-07: "I don't like having a rivalry factor")
  // each club's standing in its league by Elo (1 = top), for picking clubs Kevin is likely to know
  const standing = {};
  for (const k of HOME_ORDER) { const ts = [...(D[k]?.teams || [])].sort((a, b) => (b.elo || 0) - (a.elo || 0)); ts.forEach((t, i) => (standing[t.id] ??= 1 - i / Math.max(1, ts.length - 1))); }
  const ctx = { league, city: cityOf(), standing, known: store.get().settings?.affKnown || {} }, model = AF.fit(TRAITS, ctx, picks);
  return (AFF = { key, ctx, model, n: model.n });
}
// every club is scored, Kevin's too (2026-11-06): his are never in the picks, so theirs comes from traits alone
const affOf = id => (TRAITS[id] ? affinity().model.affinity(id) : null);
const reasonsOf = id => (TRAITS[id] ? affinity().model.reasons(id) : { good: [], bad: [] });
const lc = t => AF.LABEL[t][0].toLowerCase() + AF.LABEL[t].slice(1);
const shortText = (id, f) => (f === 'city' ? 'a city your picks don\'t like' : f[0] === '+' ? lc(f.slice(1)) : AF.SHORT[f]);
// One line of reasons: strengths, what your picks say beyond the traits, then the biggest thing against it
function whyLine(id) {
  // no per-club adjustment since 2026-11-07 (affinity.js items: false): traits and the city only
  const r = reasonsOf(id), parts = r.good.slice(0, 2).map(lc);
  const cadj = affinity().model.cityAdj(id);
  if (cadj > 0.3 && parts.length < 3) parts.push('a city your picks like');
  const bad = cadj < -0.3 && !r.bad.length ? 'city' : r.bad[0];
  // "but" only when there's something before it to contrast with
  return [parts.join(', '), bad ? `${parts.length ? 'but ' : ''}${shortText(id, bad)}` : ''].filter(Boolean).join(', ');
}

// a club's own league, as a tag and a name (2026-12-15, Kevin: list each club's regular league, never UCL/UEL/UECL):
// the league it's listed under, or, for a club we only have in a cup, its league from the sync (t.dom); '' if unknown
const domOf = (k, t) => (LEAGUES[k].cup || LEAGUES[k].ko ? t.dom : k);
const homeTag = (k, t) => { const d = domOf(k, t); return LEAGUES[d]?.tag ?? DOMESTIC[d]?.[0] ?? ''; };
const homeName = (k, t) => { const d = domOf(k, t); return LEAGUES[d]?.name ?? DOMESTIC[d]?.[1] ?? ''; };
function clubTeam(espnId) { for (const k of [...HOME_ORDER, ...INTL]) { const i = D[k]?.teams.findIndex(t => t.id === espnId); if (i >= 0) return [k, i, D[k].teams[i]]; } return null; }

// "Pull for" on a neutral match: the club with clearly more Affinity, and why
function pullFor(k, m) {
  const L = D[k], H = L.teams[m.h], A = L.teams[m.a], fav = favIds();
  if (fav.has(H.id) || fav.has(A.id) || !TRAITS[H.id] || !TRAITS[A.id]) return null;
  const p = affinity().model.prefer(H.id, A.id), ah = affOf(H.id), aa = affOf(A.id);
  if (Math.abs(p - 0.5) < 0.1) return { none: true, ah, aa, H, A };
  const t = p > 0.5 ? H : A, r = reasonsOf(t.id).good.slice(0, 2).map(lc);
  return { t, p: Math.max(p, 1 - p), ah, aa, H, A, why: r.join(', ') };
}

export { $, D, HOME_ORDER, QLG, SIM, SIMS, TRAITS, affOf, affPicks, affSince, affinity, aheadOf, clubTeam, crest, dayKey, dayLabel, esc, favIds, fmtTime, gridFor, homeName, homeTag, lc, lcDay, liveLabel, loadData, localSet, matchesOf, morph, natFavIds, ord, pct, pctTxt, pollLive, pollLoop, probsFor, pullFor, reasonsOf, route, runSim, shiftDay, shortText, strengthRows, toneVar, ui, weightBar, whyLine };
