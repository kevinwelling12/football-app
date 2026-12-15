// Every ESPN league the scripts read. `track` = shown in the app; the rest only feed the ratings
// (cross-league Elo for the UEFA cups, 2. Bundesliga for promoted clubs, League One and Two for cup ties).
// season = ESPN's season year: European seasons are named by the year they start (2026 = 2026-27). Liga MX too since
// 2023 (2026 = Apertura 2026 + Clausura 2027); 2016-2021 were calendar years and 2022 ran Jan 2022 to May 2023.
// probes = month-days asked to find a season's calendar (the first whose season year matches wins).
export const LEAGUES = {
  epl:  { espn: 'eng.1', track: true, euro: true, name: 'Premier League' },
  bl:   { espn: 'ger.1', track: true, euro: true, name: 'Bundesliga' },
  ucl:  { espn: 'uefa.champions', track: true, euro: true, uefa: true, name: 'Champions League' },
  mls:  { espn: 'usa.1', track: true, name: 'MLS' },
  nwsl: { espn: 'usa.nwsl', track: true, name: 'NWSL', women: true },
  usl:  { espn: 'usa.usl.1', track: true, name: 'USL Championship' },
  esp:  { espn: 'esp.1', track: true, euro: true, name: 'La Liga' },
  ita:  { espn: 'ita.1', track: true, euro: true, name: 'Serie A' },
  fra:  { espn: 'fra.1', track: true, euro: true, name: 'Ligue 1' },
  eng2: { espn: 'eng.2', track: true, euro: true, name: 'Championship' },
  mex:  { espn: 'mex.1', track: true, split: true, name: 'Liga MX', probes: ['0815', '0301', '1015'] },
  uel:  { espn: 'uefa.europa', track: true, euro: true, uefa: true, name: 'Europa League' },
  uecl: { espn: 'uefa.europa.conf', track: true, euro: true, uefa: true, name: 'Conference League' },
  // domestic cups (ko: knockout, fetched a calendar year per request; shown in the app beside the leagues, not as pages).
// base: the league whose home/away goal rates a cup tie uses (a cup's own are skewed: amateur hosts lose heavily)
  flc:  { espn: 'eng.league_cup', track: true, euro: true, cup: true, ko: true, base: 'epl', name: 'Carabao Cup' },
  fac:  { espn: 'eng.fa', track: true, euro: true, cup: true, ko: true, base: 'epl', name: 'FA Cup' },
  dfb:  { espn: 'ger.dfb_pokal', euro: true, cup: true, ko: true, base: 'bl', name: 'DFB-Pokal' }, // rating-only since 2026-12-03 (Kevin dropped Dortmund)
  usoc: { espn: 'usa.open', track: true, cup: true, ko: true, base: 'mls', name: 'U.S. Open Cup' },
  // MLS v Liga MX each August: shown since 2026-12-03 (Kevin), and the matches that put both leagues on one scale
  lcup: { espn: 'concacaf.leagues.cup', track: true, cup: true, ko: true, base: 'mls', name: 'Leagues Cup' },
  ccc:  { espn: 'concacaf.champions', track: true, cup: true, ko: true, base: 'mls', name: 'Concacaf Champions Cup' },
  // rating-only
  por:  { espn: 'por.1', euro: true }, ned: { espn: 'ned.1', euro: true }, bel: { espn: 'bel.1', euro: true },
  sco:  { espn: 'sco.1', euro: true }, tur: { espn: 'tur.1', euro: true },
  ger2: { espn: 'ger.2', euro: true },
  // League One and Two: the clubs English cup draws bring in (3. Liga isn't on ESPN; its clubs are rated from cup matches)
  eng3: { espn: 'eng.3', euro: true }, eng4: { espn: 'eng.4', euro: true },
  // Since 2026-12-15 (Kevin: feed the ratings every European result ESPN has, show nothing new): the other top flights
  // whose clubs meet ours in UEFA matches, the second tiers promoted clubs come from, the domestic and super cups and
  // UEFA qualifying. `cal` = the season is the calendar year (Norway, Sweden). Women's competitions stay out (no women's
  // club pool in Europe).
  aut:  { espn: 'aut.1', euro: true }, gre: { espn: 'gre.1', euro: true }, den: { espn: 'den.1', euro: true },
  sui:  { espn: 'sui.1', euro: true }, // ESPN's Swiss results stop in September 2025; the seasons before still count
  rus:  { espn: 'rus.1', euro: true }, nor: { espn: 'nor.1', euro: true, cal: true }, swe: { espn: 'swe.1', euro: true, cal: true },
  esp2: { espn: 'esp.2', euro: true }, ita2: { espn: 'ita.2', euro: true }, fra2: { espn: 'fra.2', euro: true },
  ned2: { espn: 'ned.2', euro: true }, sco2: { espn: 'sco.2', euro: true }, eng5: { espn: 'eng.5', euro: true },
  cdr:  { espn: 'esp.copa_del_rey', euro: true, cup: true, ko: true, base: 'esp' },
  cit:  { espn: 'ita.coppa_italia', euro: true, cup: true, ko: true, base: 'ita' },
  cdf:  { espn: 'fra.coupe_de_france', euro: true, cup: true, ko: true, base: 'fra' },
  knvb: { espn: 'ned.cup', euro: true, cup: true, ko: true, base: 'ned' },
  tdp:  { espn: 'por.taca.portugal', euro: true, cup: true, ko: true, base: 'por' },
  scup: { espn: 'sco.tennents', euro: true, cup: true, ko: true, base: 'sco' },
  slc:  { espn: 'sco.cis', euro: true, cup: true, ko: true, base: 'sco' },
  // EFL Trophy: League One and Two clubs (often rested sides) and Premier League under-21s, so half an Elo step
  eflt: { espn: 'eng.trophy', euro: true, cup: true, ko: true, base: 'eng3', kw: 0.5 },
  sesp: { espn: 'esp.super_cup', euro: true, cup: true, ko: true, base: 'esp' },
  sita: { espn: 'ita.super_cup', euro: true, cup: true, ko: true, base: 'ita' },
  sger: { espn: 'ger.super_cup', euro: true, cup: true, ko: true, base: 'bl' },
  seng: { espn: 'eng.charity', euro: true, cup: true, ko: true, base: 'epl' },
  sfra: { espn: 'fra.super_cup', euro: true, cup: true, ko: true, base: 'fra' },
  sned: { espn: 'ned.supercup', euro: true, cup: true, ko: true, base: 'ned' },
  // UEFA qualifying and the Super Cup count like the UEFA cups (×1.25): they link the smaller leagues to the pool
  suefa: { espn: 'uefa.super_cup', euro: true, uefa: true, ko: true, kw: 1.25, base: 'ucl' },
  uclq:  { espn: 'uefa.champions_qual', euro: true, uefa: true, ko: true, kw: 1.25, base: 'ucl' },
  uelq:  { espn: 'uefa.europa_qual', euro: true, uefa: true, ko: true, kw: 1.25, base: 'uel' },
  ueclq: { espn: 'uefa.europa.conf_qual', euro: true, uefa: true, ko: true, kw: 1.25, base: 'uecl' },
  // National teams (since 2026-11-19): intl = men, wintl = women. Fetched a calendar year per request; the season is
  // the calendar year (history/<k>/<year>.json) and each match keeps ESPN's edition (m.ed: 2026 = the 2026-27 Nations
  // League). track = shown in the app; the rest only feed the national-team ratings. kw scales the Elo step (friendlies
  // count less, tournaments more).
  cnl:  { espn: 'concacaf.nations.league', intl: 'm', track: true, name: 'Concacaf Nations League' },
  unl:  { espn: 'uefa.nations', intl: 'm', track: true, name: 'UEFA Nations League' },
  ifr:  { espn: 'fifa.friendly', intl: 'm', track: true, kw: 0.6, name: 'Friendlies' },
  wc:   { espn: 'fifa.world', intl: 'm', kw: 1.5 }, wcp: { espn: 'fifa.wcq.ply', intl: 'm' },
  wqe:  { espn: 'fifa.worldq.uefa', intl: 'm' }, wqn: { espn: 'fifa.worldq.concacaf', intl: 'm' },
  wqs:  { espn: 'fifa.worldq.conmebol', intl: 'm' }, wqa: { espn: 'fifa.worldq.afc', intl: 'm' },
  wqf:  { espn: 'fifa.worldq.caf', intl: 'm' }, wqo: { espn: 'fifa.worldq.ofc', intl: 'm' },
  euro: { espn: 'uefa.euro', intl: 'm', kw: 1.25 }, euq: { espn: 'uefa.euroq', intl: 'm' },
  copa: { espn: 'conmebol.america', intl: 'm', kw: 1.25 }, gold: { espn: 'concacaf.gold', intl: 'm', kw: 1.25 },
  gldq: { espn: 'concacaf.gold_qual', intl: 'm' }, afcn: { espn: 'caf.nations', intl: 'm', kw: 1.25 },
  afcq: { espn: 'caf.nations_qual', intl: 'm' }, asia: { espn: 'afc.asian.cup', intl: 'm', kw: 1.25 },
  asiq: { espn: 'afc.cupq', intl: 'm' },
  wcc:  { espn: 'concacaf.womens.championship', intl: 'w', track: true, kw: 1.25, name: 'Concacaf W Championship' },
  wwcq: { espn: 'fifa.wworldq.uefa', intl: 'w', track: true, name: "Women's World Cup qualifying (UEFA)" },
  wfr:  { espn: 'fifa.friendly.w', intl: 'w', track: true, kw: 0.6, name: "Women's friendlies" },
  wwc:  { espn: 'fifa.wwc', intl: 'w', kw: 1.5 }, wwcp: { espn: 'fifa.wwcq.ply', intl: 'w' },
  wshe: { espn: 'fifa.shebelieves', intl: 'w', kw: 0.8 }, woly: { espn: 'fifa.w.olympics', intl: 'w', kw: 1.25 },
  weur: { espn: 'uefa.weuro', intl: 'w', kw: 1.25 }, wunl: { espn: 'uefa.w.nations', intl: 'w' },
  wgld: { espn: 'concacaf.w.gold', intl: 'w', kw: 1.25 }, wcpa: { espn: 'conmebol.america.femenina', intl: 'w', kw: 1.25 },
  wasi: { espn: 'afc.w.asian.cup', intl: 'w', kw: 1.25 }, wafc: { espn: 'caf.w.nations', intl: 'w', kw: 1.25 },
  wfin: { espn: 'global.w.finalissima', intl: 'w' },
};
// A club's own league where ESPN has no results for it (2026-12-15, Kevin: list each club's regular league, never
// UCL/UEL/UECL): ESPN id -> key in web/leagues.js DOMESTIC. Every other club's comes from the ratings (Elo lgOf, the
// last domestic league it played in). A club entering a UEFA cup from a league ESPN doesn't cover needs a line here,
// or it shows no league.
export const DOM_BY_ID = {
  493: 'ukr', 494: 'cze', 433: 'cze', 11706: 'cze', 7922: 'cze', 521: 'svk', 21922: 'aze', 490: 'bul', 10834: 'bul',
  597: 'cro', 489: 'cro', 617: 'cyp', 22281: 'cyp', 622: 'hun', 2990: 'pol', 11505: 'pol', 3362: 'svn', 13083: 'isr',
  20024: 'arm', 21615: 'por2', 2290: 'srb', 2528: 'kaz', 8089: 'rou', 8169: 'fin', 17856: 'gib', 19246: 'lva',
  20025: 'geo', 20028: 'ltu', 20703: 'and', 20710: 'bih', 21943: 'alb',
};
// cup competitions: clubs from several leagues, few matches each
export const isCup = k => !!(LEAGUES[k].uefa || LEAGUES[k].cup);
export const TRACKED = Object.keys(LEAGUES).filter(k => LEAGUES[k].track);
export const FIRST_SEASON = 2016;
// from the date: US leagues and national teams by calendar year; Europe and Liga MX by the year the season starts (July on)
export const currentSeason = (k, now = new Date()) => {
  const y = now.getUTCFullYear();
  return LEAGUES[k].intl || LEAGUES[k].cal || !(LEAGUES[k].euro || LEAGUES[k].split) ? y : now.getUTCMonth() >= 6 ? y : y - 1;
};
