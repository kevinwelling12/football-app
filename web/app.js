// Football: page shell, data, live scores, views. Views are plain template strings rendered into #view.
import { LEAGUES, ORDER, CUPS, INTL, DROPPED } from './leagues.js';
import { store, signIn, signOut, initSync } from './store.js';
import { $, D, SIM, TRAITS, affPicks, esc, favIds, loadData, localSet, morph, natFavIds, pollLive, pollLoop, route, runSim, ui } from './app/core.js';
import { viewDiary } from './app/home.js';
import { BRACKET, viewLeague } from './app/league.js';
import { viewClubs, viewExplore } from './app/clubs.js';
import { closeSheet, clubSheet, matchSheet, menuSheet, openSheet, quizSheet, settingsSheet, sheetCtx } from './app/sheets.js';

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
  const t = e.target.closest('[data-csub],[data-jump],[data-tday],[data-more],[data-ctab],[data-quiz],[data-match],[data-club],[data-tmode],[data-tchance],[data-week],[data-rlg],[data-star],[data-act],[data-scope],[data-dmore],[data-menu]');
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
  if (t.dataset.more) { ui.more[t.dataset.more] = !ui.more[t.dataset.more]; render(); return; }
  if (t.dataset.jump) { document.getElementById(t.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  if (t.dataset.ctab) { ui.ctab = t.dataset.ctab; render(); return; }
  if (t.dataset.csub) { ui.csub = t.dataset.csub; if (sheetCtx?.type === 'club' && t.closest('#sheet')) clubSheet(sheetCtx.k, sheetCtx.i, true); else render(); return; }
  if (t.dataset.tday) { ui.tday = t.dataset.tday; render(); return; }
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
  if (t.dataset.act === 'qinfo') { ui.qinfo = !ui.qinfo; $('#sheet').classList.toggle('qopen', ui.qinfo); t.textContent = ui.qinfo ? 'Hide details' : 'Details'; return; }
  if (t.dataset.act === 'copypicks') {
    const name = id => TRAITS[id]?.name || id;
    const nm = name, src = affPicks();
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

export { render };
