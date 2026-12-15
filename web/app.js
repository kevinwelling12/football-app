// Football: page shell, data, live scores, views. Views are plain template strings rendered into #view.
import { LEAGUES, ORDER, MAIN, FAVORITES, DROPPED, FAV_NATIONS, KIT, CUPS, INTL, ALL, DOMESTIC, useSeason } from './leagues.js';
import { prepare, standings, isPlayed, regular, simulate, decidedWinner, matchWinner, labelPostseason } from './sim.js';
import { matchGrid, outcomes, liveGrid, marketProbs, grid as dcGrid, advance, W } from './engine.js';
import { statuses, scenarios as scenFor, describe } from './clinch.js';
import { parseEvent } from './espn.js';
import { store, initSync, signIn, signOut } from './store.js';
import * as AF from './affinity.js';
import * as PL from './players.js';
import * as RT from './rating.js';

const $ = s => document.querySelector(s);
const D = {}, SIM = {}, LIVE = {};
let TRAITS = {}, AFF = null, PLAYERS = {}, PAFF = null;
const SIMS = 10000;
let route = { tab: 'today', lg: localGet('lg'), sub: (localGet('sub') || 'table').replace(/^odds$/, 'table'), club: null };
const ui = { scope: localGet('scope') || 'mine', dEarlier: false, dLater: false, qlg: localGet('qlg') || '', pqlg: localGet('pqlg') || '', tableMode: 'live', tchance: {}, ratingsLg: 'eur', week: {}, more: {}, tday: null };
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
const dark = () => false;
function crest(t, cls = '', dk = dark()) { // dk: the dark-background crest (always on a kit slab)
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
// league chips in the club and player quizzes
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
  fetch('data/players.json', { cache: 'no-cache' }).then(r => r.json()).then(t => { PLAYERS = t; PAFF = null; render(); }).catch(() => {});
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

// ------------------------------------------------------------------ Player Affinity (web/players.js)
// Player picks before PCLEAR don't count (2026-11-07, Kevin: start fresh); Settings can bring them back (pFloor 0)
const PCLEAR = 1794007458000;
const pSince = () => { const st = store.get().settings || {}; return Math.max(st.pSince || 0, st.pFloor ?? PCLEAR); };
function pPicks() {
  const since = pSince(), m = new Map();
  for (const p of store.get().playerPicks || []) if ((p.t || 0) >= since) { const k = [p.a, p.b].sort().join('|'); if (!m.has(k) || (p.t || 0) >= (m.get(k).t || 0)) m.set(k, p); }
  return [...m.values()];
}
function playerAffinity() {
  const picks = pPicks(), A = affinity();
  const key = JSON.stringify([A.key, pSince(), picks.length, picks.reduce((m, p) => Math.max(m, p.t || 0), 0), Object.keys(PLAYERS).length]);
  if (PAFF?.key === key) return PAFF;
  const favs = favIds(), model = PL.fitPlayers(PLAYERS, id => A.model.affinity(id), favs, picks, A.ctx);
  return (PAFF = { key, model, n: model.n });
}
const plc = f => PL.PLABEL[f][0].toLowerCase() + PL.PLABEL[f].slice(1);
const pShort = f => (f[0] === '+' ? plc(f.slice(1)) : PL.PSHORT[f]);
function pWhyLine(id) {
  const P = playerAffinity(), r = P.model.reasons(id), adj = P.model.u[id] || 0, parts = r.good.slice(0, Math.abs(adj) > 0.3 ? 1 : 2).map(plc);
  if (adj > 0.3) parts.push('you often pick him'.replace('him', PLAYERS[id].g === 'W' ? 'her' : 'him'));
  else if (adj < -0.3) parts.push('you rarely pick him'.replace('him', PLAYERS[id].g === 'W' ? 'her' : 'him'));
  const bad = r.bad[0];
  return [parts.join(', '), bad ? `${parts.length ? 'but ' : ''}${pShort(bad)}` : ''].filter(Boolean).join(', ');
}
// a club in a player's career, with its crest when it's one of ours
// the club a player is most associated with: most seasons among clubs we have
function mainClub(p) { let best = null, bs = 0; for (const c of p.clubs) { if (!c[1]) continue; const ct = clubTeam(c[1]), n = (c[3] ?? 2026) - (c[2] ?? 2026); if (ct && n >= bs) { bs = n; best = ct; } } return best; }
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
// the menu that replaces the tab bar: everything the old tabs held
function menuSheet() {
  sheetCtx = { type: 'menu' };
  const row = (href, n, sub) => `<a class="menu-row" href="${href}"><b>${n}</b><span>${sub}</span></a>`;
  openSheet(`<div class="menu"><h2 class="sheet-title">Go to</h2>
    ${row(`#/league/${route.lg}/${route.sub}`, 'Leagues', 'Tables, fixtures, scenarios and brackets')}
    ${row('#/clubs', 'Clubs', 'A page for each of your teams')}
    ${row('#/explore', 'Explore', 'Ratings, Affinity and players')}
    <button class="menu-row" data-menu="settings"><b>Settings</b><span>Your clubs, sync and data</span></button></div>`);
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
      const name = `<td class="club"><div class="cl">${crest(t, '', kit ? true : dark())}<span>${esc(t.s)}</span>${live ? '' : tagHtml(clinchTag(rules, R, r.i))}${extra}</div></td>`;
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

// ------------------------------------------------------------------ Clubs
// Clubs tab: a page for one of your clubs (crest chips switch between them; #/clubs opens the one that plays next),
// then Explore: power ratings and Affinity, or Players
function viewClubs() {
  const my = myClubs();
  if (!my.length) return `<div class="empty">You don't follow any teams yet. Open a team from a table and tap Follow.</div>`;
  const sel = my.find(c => slugOf(c.t) === route.club) || my[0];
  return `<nav class="dteams" aria-label="Your teams">${my.map(c => `<a class="${c === sel ? 'on' : ''}" href="#/clubs/${slugOf(c.t)}"${c === sel ? ' aria-current="page"' : ''}>${crest(c.t)}<span>${esc(clubLabel(c.t, my))}</span></a>`).join('')}</nav>
    <div class="tpage">${clubBody(sel.k, sel.i, true)}</div>`;
}
// Explore tab (since 2026-11-19, was under the club page): power ratings, Affinity (what you like and every club's
// score), players
function viewExplore() {
  const fav = favIds(), tab = ['ratings', 'affinity', 'players'].includes(ui.ctab) ? ui.ctab : 'ratings';
  let html = `<nav class="dsub dsub-page">${[['ratings', 'Ratings'], ['affinity', 'Affinity'], ['players', 'Players']].map(([x, n]) => `<button data-ctab="${x}" class="${tab === x ? 'on' : ''}">${n}</button>`).join('')}</nav>`;
  if (tab === 'players') return html + viewPlayers();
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
const kitRow = () => ['', '', dark()];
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

// ------------------------------------------------------------------ sheets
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
  if (was && sheetReturn) { const r = sheetReturn, key = ['match', 'club', 'player'].find(x => r.dataset?.[x]);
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
  const fav = favIds(), mine = fav.has(H.id) ? H : fav.has(A.id) ? A : null, kit = mine && KIT[mine.n], kd = dark();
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

function viewPlayers() {
  if (!Object.keys(PLAYERS).length || !Object.keys(TRAITS).length) return '<div class="spinner">Loading…</div>';
  const P = playerAffinity(), beta = P.model.beta;
  const fs = [...PL.PGROUPS, ...PL.PFLAGS];
  const pull = fs.filter(f => beta[f] > 0.1).sort((x, y) => beta[y] - beta[x]), push = fs.filter(f => beta[f] < -0.1).sort((x, y) => beta[x] - beta[y]);
  const mx = Math.max(...[...pull, ...push].map(f => Math.abs(beta[f])), 0.01);
  const bar = f => weightBar(PL.PLABEL[f], beta[f], mx);
  let html = `<div class="section"><h2>Player Affinity</h2><span class="aside">${P.n ? `learned from ${P.n} of your picks` : 'no picks yet'}</span></div>
    <div class="card"><div class="pad">${pull.length ? `<div class="small muted" style="margin-bottom:6px">Pulls you toward a player</div>${pull.map(bar).join('')}` : ''}
      ${push.length ? `<div class="small muted" style="margin:12px 0 6px">Pushes you away</div>${push.map(bar).join('')}` : ''}
      ${pull.length || push.length ? '' : '<p class="small muted" style="margin:0">Every player starts at 50. Pick between two players a few times and the scores start to follow your taste.</p>'}</div>
      <div class="btns" style="padding:0 16px 14px"><button class="btn primary" data-act="pquiz">${P.n ? 'Answer more: who' : 'Who'} would you rather your son look up to?</button></div></div>`;
  const lists = { ma: ['Men, active', p => p.g === 'M' && p.act], mt: ['Men, all-time', p => p.g === 'M'], wt: ['Women', p => p.g === 'W'] };
  const sel = lists[ui.plist] ? ui.plist : 'ma';
  html += `<nav class="chips" style="padding:14px 0 10px">${Object.entries(lists).map(([k, [n]]) => `<button class="chip ${sel === k ? 'on' : ''}" data-plist="${k}">${n}</button>`).join('')}</nav>`;
  // active lists can be narrowed to a league (by the player's current club)
  const curLg = p => { const c = [...p.clubs].reverse().find(c => c[3] == null && c[1]); return c ? clubTeam(c[1])?.[0] : null; };
  // only leagues with players in this list (no NWSL under men, no Bundesliga under women)
  const have = new Set(Object.values(PLAYERS).filter(p => lists[sel][1](p)).map(curLg).filter(Boolean));
  const lg = sel !== 'mt' && ui.plg && have.has(ui.plg) ? ui.plg : null;
  if (sel !== 'mt' && have.size > 1) html += `<nav class="chips" style="padding:0 0 10px">${['all', ...ORDER.filter(k => have.has(k))].map(k => `<button class="chip ${(lg || 'all') === k ? 'on' : ''}" data-plg="${k}">${k === 'all' ? 'All' : LEAGUES[k].tag}</button>`).join('')}</nav>`;
  const rows = Object.entries(PLAYERS).filter(([, p]) => lists[sel][1](p) && (!lg || curLg(p) === lg)).map(([id, p]) => [id, p, P.model.affinity(id)]).sort((a, b) => b[2] - a[2]).slice(0, 50);
  html += `<div class="card"><table><tr><th>#</th><th class="club">Player</th><th>Affinity</th></tr>${rows.map(([id, p, v], n) => {
    const ct = mainClub(p);
    return `<tr class="click" data-player="${id}"><td class="pos">${n + 1}</td><td class="club"><div class="cl">${ct ? crest(ct[2]) : '<span class="crest"></span>'}<span>${esc(p.n)} <span class="faint tiny">${esc(p.cur || (p.act ? '' : 'retired'))}</span><br><span class="muted tiny">${esc(pWhyLine(id))}</span></span></div></td><td class="pts">${Math.round(v)}</td></tr>`;
  }).join('')}</table></div>
    <p class="note">${Object.keys(PLAYERS).length} researched players (your clubs' squads, today's elite, all-time greats and the women's game). Affinity is the chance you'd pick a player over a typical one, learned from your picks: character, team player, loyalty (it can only count for a player), class on the pitch, the clubs he played for that you like and being American, minus wrongdoing and money or disloyal moves, plus what your picks say about each player. Every weight starts at zero. Familiarity is fitted but left out: still playing, the women's game, how big his clubs were and his league. Who played for your clubs doesn't count.</p>`;
  // players you said you don't know enough about
  const todo = AF.unknownClubs(pPicks(), store.get().settings?.pKnown || {}).filter(id => PLAYERS[id]);
  if (todo.length) html += `<div class="section"><h2>Players to look into</h2><span class="aside">${todo.length}</span></div>
    <div class="card">${todo.map(id => { const p = PLAYERS[id], ct = mainClub(p); return `<div class="lookinto click" data-player="${id}">
      <div class="cl">${ct ? crest(ct[2]) : ''}<span><b>${esc(p.n)}</b> <span class="faint tiny">${esc([p.nat, p.cur || (p.act ? '' : 'retired')].filter(Boolean).join(' · '))}</span></span></div>
      <div class="qfacts">${PL.pfacts(p).map(([h, v]) => `<span class="tiny"><b class="faint">${h}</b> <span class="muted">${esc(v)}</span></span>`).join('')}</div>
      <div class="btns" style="padding:0"><button class="btn quiet" data-act="p-known" data-id="${id}">I know ${p.g === 'W' ? 'her' : 'him'} now</button></div></div>`; }).join('')}</div>
    <p class="note">Players you said you don't know enough about. They're left out of the comparisons until you tap "I know them now".</p>`;
  return html;
}

function playerSheet(id) {
  const p = PLAYERS[id]; if (!p) return;
  sheetCtx = { type: 'player', id };
  const P = playerAffinity(), r = P.model.reasons(id), adj = P.model.u[id] || 0, v = P.model.affinity(id); // reasons may hold '+group'
  const him = p.g === 'W' ? 'her' : 'him';
  let html = `<div class="head"><div style="font-size:19px;font-weight:700">${esc(p.n)}</div><div class="small muted">${[p.nat, p.pos, p.cur || (p.act ? '' : 'Retired'), p.born ? 'born ' + p.born : ''].filter(Boolean).map(esc).join(' · ')}</div></div>
    <div class="kv"><div>Affinity</div><div>${Math.round(v)}</div><div></div><div class="muted small">of 100</div></div>`;
  html += `<div class="block"><h4>Why</h4><p class="note" style="margin:0 18px 8px">${r.good.length ? `Strong on ${r.good.map(plc).join(', ')}` : ''}${r.bad.length ? `${r.good.length ? '; against: ' : 'Against: '}${r.bad.map(pShort).join(', ')}` : ''}${r.good.length || r.bad.length ? '.' : ''}${Math.abs(adj) > 0.15 ? ` Your picks rate ${him} ${adj > 0 ? 'higher' : 'lower'} than the traits alone.` : ''}</p>
    <div class="kv3">${Object.keys(PL.PPARTS).map(g => { const b = P.model.beta[g], word = b > 0.15 ? 'counts' : b < -0.15 ? 'against' : 'little';
      const detail = PL.PPARTS[g].map(k => `${PL.PLABEL[k]} ${p.t[k] ?? '–'}${PL.PPARTS[g].length === 1 && p.why?.[k] ? `: ${p.why[k]}` : ''}`).join(' · ');
      return `<div>${PL.PLABEL[g]}<div class="tiny faint" style="margin-top:2px;white-space:normal">${esc(detail)}</div></div><div>${PL.pgroupValue(p, g).toFixed(0)}</div><div class="muted small">${word}</div>`; }).join('')}</div></div>`;
  html += `<div class="block"><h4>Career</h4><div class="kv3">${p.clubs.map(c => { const ct = c[1] ? clubTeam(c[1]) : null; return `<div style="display:flex;align-items:center;gap:8px;color:var(--fg)">${ct ? crest(ct[2]) : ''}${esc(c[0])}</div><div style="font-weight:400" class="muted">${c[2] ?? ''}–${c[3] ?? ''}</div><div class="muted small">${ct && favIds().has(c[1]) ? 'your club' : ct && affOf(c[1]) != null ? 'Affinity ' + Math.round(affOf(c[1])) : ''}</div>`; }).join('')}</div></div>`;
  if (p.honours) html += `<div class="block"><h4>Honours</h4><p class="note" style="margin:0 18px">${esc(p.honours)}</p></div>`;
  if (p.causes?.length) html += `<div class="block"><h4>Causes</h4><p class="note" style="margin:0 18px">${p.causes.map(esc).join('<br>')}</p></div>`;
  html += `<div class="block"><h4>Record</h4><p class="note" style="margin:0 18px">${esc(p.notes || 'Nothing on record.')}</p></div>`;
  openSheet(html);
}

function playerQuizSheet() {
  sheetCtx = { type: 'pquiz' };
  const P = playerAffinity(), picks = pPicks();
  // one league at a time (by the player's current club), like the club quiz
  const qchips = `<div class="qlg">${QLG.map(([k, n]) => `<button class="chip${(ui.pqlg || '') === k ? ' on' : ''}" data-act="pqlg" data-lg="${k}">${n}</button>`).join('')}</div>`;
  const pair = PL.nextPlayerPair(P.model, PLAYERS, picks, favIds(), id => clubTeam(id)?.[0], Math.random, { lg: ui.pqlg || null, known: store.get().settings?.pKnown || {} });
  if (!pair) { openSheet(`<div class="head"><div style="font-size:19px;font-weight:700">Who would you rather your son look up to?</div>${qchips}</div><div class="empty">No more pairs to ask${ui.pqlg ? ' in this league' : ''}.</div>`); return; }
  sheetCtx.pair = pair; sheetCtx.at = Date.now();
  const shortName = id => PLAYERS[id].n.split(' ').slice(-1)[0];
  const side = id => { const p = PLAYERS[id], ct = mainClub(p);
    return `<button style="display:grid;justify-items:center;align-content:start;gap:8px;padding:16px 10px" class="btn qside" data-pquiz="${id}">${ct ? crest(ct[2], 'lg') : '<span class="crest lg"></span>'}<span>${esc(p.n)}</span><span class="tiny faint">${esc([p.nat, p.act ? (p.cur || '') : 'retired'].filter(Boolean).join(' · '))}</span>
    <span class="qfacts" style="gap:5px;text-align:left;font-weight:400;margin-top:4px">${PL.pfacts(p).map(([h, v]) => `<span class="tiny"><b class="faint">${h}</b> <span class="muted">${esc(v)}</span></span>`).join('')}</span></button>`; };
  openSheet(`<div class="head"><div style="font-size:19px;font-weight:700">Who would you rather your son look up to?</div>${qchips}<div class="small muted">Gut feeling. ${picks.length} answered${picks.length < 20 ? ' · about 20 is enough to start' : ''}.</div></div>
    <div class="btns" style="display:grid;grid-template-columns:1fr 1fr">${side(pair[0])}${side(pair[1])}</div>
    <div class="btns"><button class="btn" style="flex:1" data-pquiz="=">No strong opinion</button></div>
    <div class="qunsure"><span class="tiny faint">Don't know enough about</span><div class="btns"><button class="btn quiet" data-pquiz="?${pair[0]}">${esc(shortName(pair[0]))}</button><button class="btn quiet" data-pquiz="?${pair[1]}">${esc(shortName(pair[1]))}</button><button class="btn quiet" data-pquiz="??">Either</button></div></div>
    <div class="btns"><button class="btn quiet" data-act="qinfo">${ui.qinfo ? 'Hide details' : 'Details'}</button><button class="btn quiet" data-pquiz="done">Done</button></div>`);
  $('#sheet').classList.toggle('qopen', !!ui.qinfo);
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
  // About: strength, Affinity, players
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
  if (Object.keys(PLAYERS).length) {
    const P = playerAffinity(), ps = Object.entries(PLAYERS).filter(([, p]) => p.clubs.some(c => c[1] === t.id)).map(([id, p]) => [id, p, P.model.affinity(id)]).sort((a, b) => b[2] - a[2]);
    if (ps.length) html += `<div class="block"><h4>Players who played here</h4><div class="kv3">${ps.slice(0, 8).map(([id, p, v]) => `<div data-player="${id}" class="click" style="color:var(--fg)">${esc(p.n)}<div class="tiny faint" style="margin-top:2px;white-space:normal">${esc(pWhyLine(id))}</div></div><div>${Math.round(v)}</div><div class="muted small">${p.act ? (p.cur === undefined ? '' : esc(p.cur || '')) : 'retired'}</div>`).join('')}</div></div>`;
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
  const allAff = (store.get().affPicks || []).length, allP = (store.get().playerPicks || []).length;
  let html = `<div class="head"><h2 class="sheet-title">Settings</h2></div>
    <div class="block"><h4>Account</h4>
      <div class="field"><span>${u ? esc(u.email) : cfg ? 'Not signed in' : 'Cloud sync not set up'}</span><span class="muted small">${u ? '' : cfg ? 'Saved on this device only' : ''}</span></div>
      ${u ? `<div class="field"><span>Sync</span><span class="small" style="color:${st === 'synced' ? 'var(--good)' : st === 'error' ? 'var(--bad)' : 'var(--muted)'}">${st}${dg.seen ? `, checked ${new Date(dg.seen).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}` : ''}</span></div>
      ${dg.error ? `<div class="field"><span class="small" style="color:var(--bad)">${esc(dg.error)}</span></div>` : ''}` : ''}
      ${cfg ? `<div class="btns">${u ? '<button class="btn" data-act="syncnow">Sync now</button><button class="btn quiet" data-act="signout">Sign out</button>' : '<button class="btn primary" data-act="signin">Sign in with Google</button>'}</div>` : ''}</div>
    <div class="block"><h4>Your picks</h4>
      <div class="field"><span>Clubs</span><span class="muted small">${picks(allAff, affPicks().length, affSince(), dg.cloudPicks)}</span></div>
      <div class="field"><span>Players</span><span class="muted small">${picks(allP, pPicks().length, pSince(), dg.cloudPlayerPicks)}</span></div>
      ${affPicks().length ? act('copypicks', 'Copy my club picks to share for analysis') : ''}
      ${pPicks().length ? act('copypicks', 'Copy my player picks', '', ' data-which="players"') : ''}
      ${affSince() && allAff > affPicks().length ? act('aff-undo', 'Bring back my earlier club picks') : ''}
      ${pSince() && allP > pPicks().length ? act('p-undo', 'Bring back my earlier player picks') : ''}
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

// ------------------------------------------------------------------ chrome + routing
function parseHash() {
  const p = location.hash.replace(/^#\/?/, '').split('/');
  const tab = ['today', 'league', 'clubs', 'explore'].includes(p[0]) ? p[0] : 'today';
  if (tab === 'clubs') route.club = p[1] || null;
  if (tab === 'league') { if (LEAGUES[p[1]] && !LEAGUES[p[1]].ko || p[1] === 'cups' || p[1] === 'intl') { route.lg = p[1]; route.lgAuto = false; } if (['matches', 'table', 'odds', 'scenarios', 'elo', 'affinity', 'bracket'].includes(p[2])) route.sub = p[2] === 'odds' ? 'table' : p[2]; if (route.lg) localSet('lg', route.lg); localSet('sub', route.sub); }
  route.tab = tab;
}
function chrome() {
  // the Leagues tab opens where you left it; the first time, on the first competition with a club of yours
  if ((!LEAGUES[route.lg] && route.lg !== 'cups' && route.lg !== 'intl') || route.lgAuto) {
    const fav = favIds(); route.lg = ORDER.find(k => (D[k]?.teams || []).some(t => fav.has(t.id))) || 'epl';
    route.lgAuto = !Object.keys(D).length; // decided again once the data is in
  }
  const titles = { today: 'Your season', clubs: 'Clubs', explore: 'Explore' };
  $('#home-link').hidden = route.tab === 'today';
  const cupsPage = route.tab === 'league' && (route.lg === 'cups' || route.lg === 'intl');
  $('#title').textContent = cupsPage ? (route.lg === 'intl' ? 'Internationals' : 'Cups') : route.tab === 'league' ? LEAGUES[route.lg].name : titles[route.tab];
  document.documentElement.style.setProperty('--accent', 'var(--fg)');
  document.querySelectorAll('#tabbar a').forEach(a => a.classList.toggle('on', a.dataset.tab === route.tab));
  $('#tabbar a[data-tab=league]').href = `#/league/${route.lg}/${route.sub}`;
  const chips = $('#chips'), seg = $('#seg');
  chips.hidden = route.tab !== 'league'; seg.hidden = route.tab !== 'league' || cupsPage;
  if (route.tab === 'league') {
    // your clubs' competitions first (cups too, when one of them is in one), then the rest
    const fav = favIds(), has = k => (D[k]?.teams || []).some(t => fav.has(t.id));
    const chip = k => k === 'cups' || k === 'intl' ? `<a class="chip ${route.lg === k ? 'on' : ''}" href="#/league/${k}">${k === 'cups' ? 'Cups' : 'Internationals'}</a>`
      : `<a class="chip ${k === route.lg ? 'on' : ''}" href="#/league/${k}/${route.sub}">${LEAGUES[k].tag}</a>`;
    const all = [...ORDER, 'cups', 'intl'], mineC = all.filter(k => (k === 'cups' ? CUPS.some(has) : k === 'intl' ? INTL.some(has) : has(k))), rest = all.filter(k => !mineC.includes(k));
    morph(chips, mineC.map(chip).join('') + (mineC.length && rest.length ? '<span class="chip-sep"></span>' : '') + rest.map(chip).join(''));
    // keep the selected league's chip in view (the row scrolls sideways on a phone)
    const on = chips.querySelector('.chip.on');
    if (on && chips.dataset.lg !== route.lg) {
      chips.dataset.lg = route.lg;
      reveal(chips, on);
    }
    const hasBracket = !!BRACKET[LEAGUES[route.lg]?.playoffs?.type];
    if (route.sub === 'bracket' && !hasBracket) route.sub = 'table';
    morph(seg, [['matches', 'Matches'], ['table', 'Table'], ...(hasBracket ? [['bracket', 'Bracket']] : []), ['scenarios', 'Scenarios'], ['elo', 'Elo'], ['affinity', 'Affinity']].map(([s, n]) => `<a href="#/league/${route.lg}/${s}" class="${route.sub === s ? 'on' : ''}">${n}</a>`).join(''));
    // keep the selected tab in view (the row scrolls sideways on a phone)
    const so = seg.querySelector('a.on');
    if (so && seg.dataset.at !== route.lg + route.sub) { seg.dataset.at = route.lg + route.sub; reveal(seg, so); }
  }
  const st = store.status(); $('#sync-dot').className = 'sync-dot' + (st === 'synced' ? ' on' : st === 'error' ? ' err' : '');
}

let renderQueued = false;
function render() {
  if (renderQueued) return; renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    chrome();
    if (!Object.keys(D).length) { $('#view').innerHTML = '<div class="spinner">Loading…</div>'; return; }
    for (const k of ORDER) if (D[k] && (route.tab !== 'league' || k === route.lg)) runSim(k);
    const rk = `${route.tab}/${route.lg}/${route.sub}`; if (ui.dKey !== rk) { if (ui.dKey) { ui.dEarlier = false; ui.dLater = false; } ui.dKey = rk; }
    const v = route.tab === 'league' ? viewLeague() : route.tab === 'clubs' ? viewClubs() : route.tab === 'explore' ? viewExplore() : viewDiary();
    morph($('#view'), v);
    if (sheetCtx?.type === 'club' && !$('#sheet').hidden) clubSheet(sheetCtx.k, sheetCtx.i, true);
    if (sheetCtx?.type === 'settings' && !$('#sheet').hidden) settingsSheet(true);
  });
}

// ------------------------------------------------------------------ events
document.addEventListener('click', e => {
  const t = e.target.closest('[data-csub],[data-jump],[data-tday],[data-more],[data-plg],[data-pquiz],[data-player],[data-ctab],[data-plist],[data-quiz],[data-match],[data-club],[data-tmode],[data-tchance],[data-week],[data-rlg],[data-star],[data-act],[data-scope],[data-dmore],[data-menu]');
  if (!t) return;
  if (t.dataset.scope) { ui.scope = t.dataset.scope; ui.dLater = false; ui.dEarlier = false; localSet('scope', ui.scope); render(); return; }
  if (t.dataset.dmore) { ui[t.dataset.dmore === 'earlier' ? 'dEarlier' : 'dLater'] = true; render(); return; }
  if (t.dataset.menu === 'settings') { settingsSheet(); return; }
  if (t.dataset.quiz) {
    const q = t.dataset.quiz;
    if (q === 'done') { closeSheet(); render(); return; }
    // a second tap right after the first would answer the next pair without seeing it
    if (Date.now() - (sheetCtx.at || 0) < 350) return;
    const [a, b] = sheetCtx.pair;
    store.set(s => { (s.affPicks || (s.affPicks = [])).push({ a, b, win: q, t: Date.now() }); });
    ui.qinfo = false; quizSheet(); return;
  }
  if (t.dataset.pquiz) {
    const q = t.dataset.pquiz;
    if (q === 'done') { closeSheet(); render(); return; }
    if (Date.now() - (sheetCtx.at || 0) < 350) return;
    const [a, b] = sheetCtx.pair;
    store.set(s => { (s.playerPicks || (s.playerPicks = [])).push({ a, b, win: q, t: Date.now() }); });
    ui.qinfo = false; playerQuizSheet(); return;
  }
  if (t.dataset.more) { ui.more[t.dataset.more] = !ui.more[t.dataset.more]; render(); return; }
  if (t.dataset.player) { playerSheet(t.dataset.player); return; }
  if (t.dataset.jump) { document.getElementById(t.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  if (t.dataset.ctab) { ui.ctab = t.dataset.ctab; render(); return; }
  if (t.dataset.csub) { ui.csub = t.dataset.csub; if (sheetCtx?.type === 'club' && t.closest('#sheet')) clubSheet(sheetCtx.k, sheetCtx.i, true); else render(); return; }
  if (t.dataset.plist) { ui.plist = t.dataset.plist; render(); return; }
  if (t.dataset.tday) { ui.tday = t.dataset.tday; render(); return; }
  if (t.dataset.plg) { ui.plg = t.dataset.plg === 'all' ? null : t.dataset.plg; render(); return; }
  if (t.dataset.match) { const [k, id] = t.dataset.match.split(':'); matchSheet(k, id); return; }
  if (t.dataset.club) { const [k, i] = t.dataset.club.split(':'); clubSheet(k, +i); return; }
  if (t.dataset.tmode) { ui.tableMode = t.dataset.tmode; render(); return; }
  if (t.dataset.tchance) { const [k, c] = t.dataset.tchance.split(':'); ui.tchance[k] = c; render(); return; }
  if (t.dataset.week) { const d = +t.dataset.week; if (d === 0) delete ui.week[route.lg]; else ui.week[route.lg] = (ui.week[route.lg] ?? 0) + d; render(); return; }
  if (t.dataset.rlg) { ui.ratingsLg = t.dataset.rlg; render(); return; }
  if (t.dataset.star) {
    const id = t.dataset.star, cur = favIds(), nat = natFavIds();
    store.set(s => {
      if (nat.includes(id)) { // a default national team: unstarring is remembered apart from the list
        const off = new Set(s.settings?.natOff || []); cur.has(id) ? off.add(id) : off.delete(id);
        s.settings = { ...(s.settings || {}), natOff: [...off] };
        if (!s.favs) s.favs = [...cur].filter(x => !nat.includes(x));
        return;
      }
      s.favs = (cur.has(id) ? [...cur].filter(x => x !== id) : [...cur, id]).filter(x => !nat.includes(x));
      if (DROPPED.includes(id)) { const r = new Set(s.settings?.rejoined || []); cur.has(id) ? r.delete(id) : r.add(id); s.settings = { ...(s.settings || {}), rejoined: [...r] }; }
    });
    render(); if (sheetCtx?.type === 'club') clubSheet(sheetCtx.k, sheetCtx.i); return;
  }
  if (t.dataset.act === 'quiz') { ui.qinfo = false; quizSheet(); return; }
  if (t.dataset.act === 'pquiz') { ui.qinfo = false; playerQuizSheet(); return; }
  if (t.dataset.act === 'qinfo') { ui.qinfo = !ui.qinfo; $('#sheet').classList.toggle('qopen', ui.qinfo); t.textContent = ui.qinfo ? 'Hide details' : 'Details'; return; }
  if (t.dataset.act === 'copypicks') {
    const name = id => TRAITS[id]?.name || id;
    const pname = id => PLAYERS[id]?.n || id, players = t.dataset.which === 'players';
    const nm = players ? pname : name, src = players ? pPicks() : affPicks();
    const said = w => (!w ? "can't say" : w === '=' ? 'no strong opinion' : w === '??' ? "don't know either" : w[0] === '?' ? `don't know ${nm(w.slice(1))}` : nm(w));
    const rows = (src || []).map(p => ({ a: nm(p.a), b: nm(p.b), pick: said(p.win), ida: p.a, idb: p.b, t: new Date(p.t).toISOString() }));
    const txt = JSON.stringify(rows);
    (navigator.clipboard?.writeText(txt) || Promise.reject()).then(() => { t.textContent = `Copied ${rows.length} picks`; })
      .catch(() => openSheet(`<div class="head"><b>Your picks</b><div class="small muted">Select all and copy.</div></div><textarea style="width:calc(100% - 36px);margin:0 18px;height:50vh;background:var(--card2);color:var(--fg);border:0;border-radius:10px;padding:10px;font:12px ui-monospace,monospace">${esc(txt)}</textarea>`));
    return;
  }
  if (t.dataset.act === 'signin') { signIn(); return; }
  if (t.dataset.act === 'syncnow') { store.syncNow().then(() => sheetCtx?.type === 'settings' && settingsSheet()); return; }
  if (t.dataset.act === 'signout') { signOut(); closeSheet(); return; }
  if (t.dataset.act === 'aff-reset' && confirm(`Start Affinity over? Your ${affPicks().length} club picks stop counting and the comparisons start fresh. They stay stored, so you can bring them back here.`)) { store.set(s => { s.settings = { ...(s.settings || {}), affSince: Date.now() }; }); settingsSheet(true); render(); return; }
  if (t.dataset.act === 'aff-undo') { store.set(s => { s.settings = { ...(s.settings || {}), affSince: 0, affFloor: 0 }; }); settingsSheet(true); render(); return; }
  if (t.dataset.act === 'pqlg') { ui.pqlg = t.dataset.lg; localSet('pqlg', ui.pqlg); playerQuizSheet(); return; }
  if (t.dataset.act === 'p-known') { const id = t.dataset.id; store.set(s => { s.settings = { ...(s.settings || {}), pKnown: { ...(s.settings?.pKnown || {}), [id]: Date.now() } }; }); return; }
  if (t.dataset.act === 'p-undo') { store.set(s => { s.settings = { ...(s.settings || {}), pSince: 0, pFloor: 0 }; }); settingsSheet(true); render(); return; }
  if (t.dataset.act === 'qlg') { ui.qlg = t.dataset.lg; localSet('qlg', ui.qlg); quizSheet(); return; }
  if (t.dataset.act === 'aff-known') { const id = t.dataset.id; store.set(s => { s.settings = { ...(s.settings || {}), affKnown: { ...(s.settings?.affKnown || {}), [id]: Date.now() } }; }); return; }
  if (t.dataset.act === 'clear-entries' && confirm('Clear every score you entered?')) { store.set(s => { s.entries = {}; }); closeSheet(); render(); }
});
$('#scrim').addEventListener('click', closeSheet);
$('#settings-btn').addEventListener('click', () => settingsSheet());
$('#menu-btn').addEventListener('click', menuSheet);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeSheet(); return; }
  const sheet = $('#sheet');
  // Tab stays inside an open sheet
  if (e.key === 'Tab' && !sheet.hidden) {
    const f = [...sheet.querySelectorAll('a[href],button:not([disabled]),input,select,textarea,summary,[tabindex="0"]')].filter(x => x.offsetParent);
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1], at = document.activeElement;
    if (e.shiftKey && (at === first || at === sheet)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (at === last || !sheet.contains(at))) { e.preventDefault(); first.focus(); }
    return;
  }
  // table rows and bracket boxes act as buttons
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('tr.click, .bx.click')) { e.preventDefault(); e.target.click(); }
});
// Scroll a sideways row as far left as it can go while showing the selected item clear of the 32px edge fades, so the
// row starts at its first item whenever that fits
function reveal(row, item) {
  const a = item.getBoundingClientRect(), c = row.getBoundingClientRect(), pad = 44;
  const L = a.left - c.left + row.scrollLeft, R = L + a.width;
  let x = Math.max(0, R - row.clientWidth + pad);
  if (L - x < pad) x = Math.max(0, L - pad);
  row.scrollLeft = x;
}
// Sideways-scrolling rows (league chips, sub-tabs, club chips): fade an edge only while more sits past it, so a cut-off
// tab reads as "scroll for more" (styles.css .scrolls)
const SCROLL_ROWS = '#chips, #seg, nav.chips, .club-chips, .qlg', edgeRows = new WeakSet();
function rowEdges(el) {
  if (!edgeRows.has(el)) { edgeRows.add(el); el.addEventListener('scroll', () => rowEdges(el), { passive: true }); }
  if (!el.classList.contains('scrolls')) el.classList.add('scrolls'); // a redraw can strip it
  // the row's own side padding hides nothing, so only fade once the scroll cuts into an item
  const cs = getComputedStyle(el), pl = Math.max(2, parseFloat(cs.paddingLeft) - 4), pr = Math.max(2, parseFloat(cs.paddingRight) - 4);
  const l = el.scrollLeft > pl, r = el.scrollLeft + el.clientWidth < el.scrollWidth - pr;
  if (el.classList.contains('fl') !== l) el.classList.toggle('fl', l);
  if (el.classList.contains('fr') !== r) el.classList.toggle('fr', r);
}
addEventListener('resize', () => document.querySelectorAll(SCROLL_ROWS).forEach(rowEdges));
// Accessibility attributes the templates leave out, kept up after every redraw: rows and bracket boxes that open
// something take keyboard focus, and the selected tab, chip or segment says so to VoiceOver.
function a11y() {
  for (const el of document.querySelectorAll(SCROLL_ROWS)) rowEdges(el);
  for (const el of document.querySelectorAll('tr.click, .bx.click')) {
    if (el.getAttribute('tabindex') !== '0') el.setAttribute('tabindex', '0');
    if (el.getAttribute('role') !== 'button') el.setAttribute('role', 'button');
  }
  for (const el of document.querySelectorAll('#tabbar a, #seg a, .chips a.chip, .club-chips a.cchip')) {
    const on = el.classList.contains('on');
    if (on && el.getAttribute('aria-current') !== 'page') el.setAttribute('aria-current', 'page');
    else if (!on && el.hasAttribute('aria-current')) el.removeAttribute('aria-current');
  }
  for (const el of document.querySelectorAll('.chips button.chip, .qlg button.chip, .csub button, .toggle button:not([data-week]), [data-tday]')) {
    const v = String(el.classList.contains('on'));
    if (el.getAttribute('aria-pressed') !== v) el.setAttribute('aria-pressed', v);
  }
}
let a11yQueued = false;
new MutationObserver(() => { if (!a11yQueued) { a11yQueued = true; queueMicrotask(() => { a11yQueued = false; a11y(); }); } })
  .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
window.addEventListener('hashchange', () => { parseHash(); closeSheet(); window.scrollTo(0, 0); render(); });
store.on(() => { for (const k of ORDER) if (D[k] && SIM[k]) runSim(k); render(); });

// ------------------------------------------------------------------ pull to refresh
// Pull down at the top of the page: refetch the published data, live scores and your synced state.
let refreshing = false;
async function refreshAll() {
  if (refreshing) return; refreshing = true;
  try {
    await Promise.all([loadData(), store.syncNow?.().catch(() => {})]);
    render(); await pollLive();
    navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
  } finally { refreshing = false; }
}
(() => {
  const icon = d => `<svg viewBox="0 0 24 24" width="18" height="18"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const ARROW = icon('M12 5v12M6 11l6 6 6-6'), ARC = icon('M12 4a8 8 0 1 0 8 8');
  const ind = document.createElement('div'); ind.className = 'ptr'; ind.innerHTML = ARROW;
  document.body.appendChild(ind);
  const PULL = 70; let y0 = null, x0 = 0, d = 0;
  const show = () => { const top = $('header.top').getBoundingClientRect().bottom; ind.style.top = `${top - 40}px`;
    ind.style.transform = `translateY(${Math.min(d, PULL + 20)}px) rotate(${d >= PULL ? 180 : 0}deg)`; ind.style.opacity = Math.min(1, d / PULL); };
  addEventListener('touchstart', e => { y0 = window.scrollY <= 0 && $('#sheet').hidden && !refreshing && e.touches.length === 1 ? e.touches[0].clientY : null; x0 = e.touches[0].clientX; d = 0; }, { passive: true });
  addEventListener('touchmove', e => {
    if (y0 == null) return;
    const dy = e.touches[0].clientY - y0, dx = Math.abs(e.touches[0].clientX - x0);
    if (dy <= 0 || dx > dy || window.scrollY > 0) { if (d) { d = 0; ind.style.opacity = 0; } return; }
    d = dy * 0.5; show();
  }, { passive: true });
  addEventListener('touchend', () => {
    if (y0 == null) return; y0 = null;
    if (d < PULL) { d = 0; ind.style.opacity = 0; return; }
    d = PULL; show(); ind.style.transform = `translateY(${PULL}px)`; ind.innerHTML = ARC; ind.classList.add('spin');
    refreshAll().finally(() => { ind.classList.remove('spin'); ind.innerHTML = ARROW; ind.style.opacity = 0; d = 0; });
  });
})();

// ------------------------------------------------------------------ start
parseHash(); render();
loadData().then(() => { render(); pollLoop(); }).catch(e => { $('#view').innerHTML = `<div class="empty">Couldn't load data: ${esc(e.message)}</div>`; });
window.addEventListener('load', () => { initSync().catch(console.warn); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
