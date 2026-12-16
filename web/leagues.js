// Competition rules: zones (finishing places that matter), tiebreakers and post-season formats.
// pos ranges are 1-based and inclusive; scope 'group' = within a conference, 'all' = the single table.
export const LEAGUES = {
  epl: {
    name: 'Premier League', short: 'Premier League', tag: 'EPL', region: 'Europe', color: '#9B5DE5',
    tiebreak: ['pts', 'gd', 'gf'],
    zones: [
      { key: 'title', label: 'Champions', short: 'Title', from: 1, to: 1, tone: 'gold' },
      { key: 'ucl', label: 'Champions League', short: 'Top 4', from: 1, to: 4, tone: 'good' },
      { key: 'eur', label: 'Europa / Conference', short: 'Europe', from: 5, to: 6, tone: 'ok' },
      { key: 'rel', label: 'Relegation', short: 'Down', from: 18, to: 20, tone: 'bad' },
    ],
    columns: ['title', 'ucl', 'rel'],
    note: 'A fifth Champions League place goes to England if its clubs finish top of UEFA\'s season ranking.',
  },
  bl: {
    name: 'Bundesliga', short: 'Bundesliga', tag: 'BL', region: 'Europe', color: '#E63946',
    tiebreak: ['pts', 'gd', 'gf'],
    zones: [
      { key: 'title', label: 'Champions', short: 'Title', from: 1, to: 1, tone: 'gold' },
      { key: 'ucl', label: 'Champions League', short: 'Top 4', from: 1, to: 4, tone: 'good' },
      { key: 'eur', label: 'Europa / Conference', short: 'Europe', from: 5, to: 6, tone: 'ok' },
      { key: 'po', label: 'Relegation play-off', short: '16th', from: 16, to: 16, tone: 'warn' },
      { key: 'rel', label: 'Relegation', short: 'Down', from: 17, to: 18, tone: 'bad' },
    ],
    columns: ['title', 'ucl', 'rel'],
  },
  ucl: {
    // cup: clubs from many leagues; each club belongs to its domestic league where the app shows it (app.js HOME_ORDER)
    name: 'Champions League', short: 'Champions League', tag: 'UCL', region: 'Europe', color: '#3A86FF', cup: true,
    // league phase ranking (Art. 18): points, goal difference, goals, away goals, wins (then away wins, opponents'
    // points, goal difference and goals, discipline, coefficient: not modelled)
    tiebreak: ['pts', 'gd', 'gf', 'awayGf', 'w'],
    zones: [
      { key: 'r16', label: 'Round of 16', short: 'Top 8', from: 1, to: 8, tone: 'good' },
      { key: 'ko', label: 'Knockout play-off', short: 'Top 24', from: 1, to: 24, tone: 'ok' },
    ],
    playoffs: { type: 'ucl' },
    columns: ['r16', 'ko', 'champ'],
  },
  mls: {
    name: 'MLS', short: 'MLS', tag: 'MLS', region: 'USA', color: '#2EC4B6',
    tiebreak: ['pts', 'w', 'gd', 'gf'], groups: true,
    zones: [
      { key: 'shield', label: "Supporters' Shield", short: 'Shield', from: 1, to: 1, scope: 'all', tone: 'gold' },
      { key: 'bye', label: 'Round One (top 7)', short: 'Top 7', from: 1, to: 7, scope: 'group', tone: 'good' },
      { key: 'po', label: 'Playoffs (top 9)', short: 'Top 9', from: 1, to: 9, scope: 'group', tone: 'ok' },
    ],
    playoffs: { type: 'mls' },
    columns: ['po', 'bye', 'shield', 'champ'],
    // 2027 Sprint Season (mlssoccer.com, 2026-10-29): 14 matches against the conference, Feb 19 to May 8; top eight per
    // conference into a single-elimination bracket, MLS Cup on Memorial Day weekend. The round-by-round format isn't
    // announced: modelled as USL's bracket (1v8, 4v5, 2v7, 3v6, single matches with extra time and penalties, the
    // higher in the Supporters' Shield table hosts every match, MLS Cup too, confirmed in the FAQ), so the top four host Round One. Applied by useSeason when the data's season is 2027.
    // 2027-28 (July 2027 to May 2028, not built yet) is season 2028 here, so it never collides with the Sprint Season's
    // 2027; scripts/lib/leagues.mjs currentSeason must map July 2027 on to 2028 when it is built.
    seasons: { 2027: {
      zones: [
        { key: 'shield', label: "Supporters' Shield", short: 'Shield', from: 1, to: 1, scope: 'all', tone: 'gold' },
        { key: 'home', label: 'Home in Round One (top 4)', short: 'Top 4', from: 1, to: 4, scope: 'group', tone: 'good' },
        { key: 'po', label: 'Playoffs (top 8)', short: 'Top 8', from: 1, to: 8, scope: 'group', tone: 'ok' },
      ],
      playoffs: { type: 'usl' },
      columns: ['po', 'home', 'shield', 'champ'],
      guess: "MLS hasn't announced the pairings or whether a level match goes to extra time. Shown as 1 v 8, 4 v 5, 2 v 7, 3 v 6, with extra time, then penalties. The club higher in the Supporters' Shield table hosts.",
    } },
  },
  nwsl: {
    name: 'NWSL', short: 'NWSL', tag: 'NWSL', region: 'USA', color: '#F15BB5',
    tiebreak: ['pts', 'gd', 'gf', 'w'],
    zones: [
      { key: 'shield', label: 'NWSL Shield', short: 'Shield', from: 1, to: 1, tone: 'gold' },
      { key: 'home', label: 'Home quarterfinal', short: 'Top 4', from: 1, to: 4, tone: 'good' },
      { key: 'po', label: 'Playoffs (top 8)', short: 'Top 8', from: 1, to: 8, tone: 'ok' },
    ],
    playoffs: { type: 'nwsl' },
    columns: ['po', 'home', 'shield', 'champ'],
  },
  usl: {
    name: 'USL Championship', short: 'USL', tag: 'USL', region: 'USA', color: '#FB8500',
    // official order: head-to-head points and goal difference, in-conference points per game, wins, goal difference, goals
    tiebreak: ['pts', 'h2h', 'cppg', 'w', 'gd', 'gf'], groups: true,
    zones: [
      { key: 'shield', label: "Players' Shield", short: 'Shield', from: 1, to: 1, scope: 'all', tone: 'gold' },
      { key: 'home', label: 'Home quarterfinal', short: 'Top 4', from: 1, to: 4, scope: 'group', tone: 'good' },
      { key: 'po', label: 'Playoffs (top 8)', short: 'Top 8', from: 1, to: 8, scope: 'group', tone: 'ok' },
    ],
    playoffs: { type: 'usl' },
    columns: ['po', 'home', 'shield', 'champ'],
  },
  esp: {
    name: 'La Liga', short: 'La Liga', tag: 'LL', region: 'Europe', color: '#E9C46A',
    // official order: points, head-to-head points, head-to-head goal difference (once the clubs have played each other
    // twice), goal difference, goals scored
    tiebreak: ['pts', 'h2h', 'gd', 'gf'], h2hComplete: true,
    zones: [
      { key: 'title', label: 'Champions', short: 'Title', from: 1, to: 1, tone: 'gold' },
      { key: 'ucl', label: 'Champions League', short: 'Top 4', from: 1, to: 4, tone: 'good' },
      { key: 'eur', label: 'Europa / Conference', short: 'Europe', from: 5, to: 6, tone: 'ok' },
      { key: 'rel', label: 'Relegation', short: 'Down', from: 18, to: 20, tone: 'bad' },
    ],
    columns: ['title', 'ucl', 'rel'],
    note: 'Level on points: head-to-head record first (once both matches are played), then goal difference. A fifth Champions League place goes to Spain if its clubs top UEFA\'s season ranking.',
  },
  ita: {
    name: 'Serie A', short: 'Serie A', tag: 'SA', region: 'Europe', color: '#7FB069',
    // official order: points, head-to-head points, head-to-head goal difference, goal difference, goals scored
    // (a one-off play-off decides a tie for first place or for the last relegation place; not simulated)
    tiebreak: ['pts', 'h2h', 'gd', 'gf'], h2hComplete: true,
    zones: [
      { key: 'title', label: 'Champions', short: 'Title', from: 1, to: 1, tone: 'gold' },
      { key: 'ucl', label: 'Champions League', short: 'Top 4', from: 1, to: 4, tone: 'good' },
      { key: 'eur', label: 'Europa / Conference', short: 'Europe', from: 5, to: 6, tone: 'ok' },
      { key: 'rel', label: 'Relegation', short: 'Down', from: 18, to: 20, tone: 'bad' },
    ],
    columns: ['title', 'ucl', 'rel'],
    note: 'Level on points: head-to-head record first, then goal difference. A tie for first place or for 17th is settled by a one-off play-off, which the simulations don\'t model.',
  },
  fra: {
    name: 'Ligue 1', short: 'Ligue 1', tag: 'L1', region: 'Europe', color: '#94A3B8',
    // official order: points, goal difference, head-to-head points and goal difference, goals scored
    tiebreak: ['pts', 'gd', 'h2h', 'gf'], h2hComplete: true,
    zones: [
      { key: 'title', label: 'Champions', short: 'Title', from: 1, to: 1, tone: 'gold' },
      { key: 'ucl', label: 'Champions League', short: 'Top 3', from: 1, to: 3, tone: 'good' },
      { key: 'ucq', label: 'Champions League qualifying', short: '4th', from: 4, to: 4, tone: 'good' },
      { key: 'eur', label: 'Europa / Conference', short: 'Europe', from: 5, to: 6, tone: 'ok' },
      { key: 'po', label: 'Relegation play-off', short: '16th', from: 16, to: 16, tone: 'warn' },
      { key: 'rel', label: 'Relegation', short: 'Down', from: 17, to: 18, tone: 'bad' },
    ],
    columns: ['title', 'ucl', 'rel'],
    note: '4th goes into Champions League qualifying (third round). 16th plays the Ligue 2 play-off winner over two legs.',
  },
  eng2: {
    name: 'Championship', short: 'Championship', tag: 'EFL', region: 'Europe', color: '#A47148',
    tiebreak: ['pts', 'gd', 'gf'],
    zones: [
      { key: 'auto', label: 'Automatic promotion', short: 'Top 2', from: 1, to: 2, tone: 'gold' },
      { key: 'po', label: 'Play-offs or better', short: 'Top 6', from: 1, to: 6, tone: 'good' },
      { key: 'rel', label: 'Relegation', short: 'Down', from: 22, to: 24, tone: 'bad' },
    ],
    playoffs: { type: 'efl', outcome: 'up' },
    columns: ['auto', 'po', 'up', 'rel'],
    note: 'Play-offs: 3rd v 6th and 4th v 5th over two legs (the higher place at home second), then a final at Wembley. Three clubs go up.',
  },
  mex: {
    name: 'Liga MX', short: 'Liga MX', tag: 'MX', region: 'Mexico', pool: 'mls', color: '#52B788',
    // two tournaments a season (Apertura Jul-Dec, Clausura Jan-May); the published data and the table are the current
    // one only (scripts/sync.mjs). Official order: points, goal difference, goals scored, head-to-head, away goals
    // (then relegation coefficient and fair play, not modelled).
    tiebreak: ['pts', 'gd', 'gf', 'h2h', 'awayGf'],
    zones: [
      { key: 'shield', label: 'Superlíder (top of the table)', short: '1st', from: 1, to: 1, tone: 'gold' },
      { key: 'home', label: 'Quarter-final, second leg at home', short: 'Top 4', from: 1, to: 4, tone: 'good' },
      { key: 'po', label: 'Liguilla (top 8)', short: 'Top 8', from: 1, to: 8, tone: 'ok' },
    ],
    playoffs: { type: 'mex' },
    columns: ['po', 'home', 'champ'],
    note: 'Liguilla: the top eight, 1st v 8th, 2nd v 7th, 3rd v 6th, 4th v 5th, then reseeded. Every round is two legs with the higher place at home second; level on aggregate, the higher place goes through, except in the final (extra time, then penalties). No Play-In since the Clausura 2026, and no relegation.',
  },
  // Europa League and Conference League 2026-27: the Champions League format (regulations Art. 18 and 19 are the same):
  // 36 clubs, 1-8 to the round of 16, 9-24 to the knockout play-off (9/10 v 23/24 ... 15/16 v 17/18), 25-36 out;
  // two-legged ties, a single final at a neutral venue. Europa League 8 league-phase matches each, Conference League 6.
  uel: {
    name: 'Europa League', short: 'Europa League', tag: 'UEL', region: 'Europe', color: '#56CFE1', cup: true,
    tiebreak: ['pts', 'gd', 'gf', 'awayGf', 'w'],
    zones: [
      { key: 'r16', label: 'Round of 16', short: 'Top 8', from: 1, to: 8, tone: 'good' },
      { key: 'ko', label: 'Knockout play-off', short: 'Top 24', from: 1, to: 24, tone: 'ok' },
    ],
    playoffs: { type: 'ucl' },
    columns: ['r16', 'ko', 'champ'],
  },
  uecl: {
    name: 'Conference League', short: 'Conference League', tag: 'UECL', region: 'Europe', color: '#B5838D', cup: true,
    tiebreak: ['pts', 'gd', 'gf', 'awayGf', 'w'],
    zones: [
      { key: 'r16', label: 'Round of 16', short: 'Top 8', from: 1, to: 8, tone: 'good' },
      { key: 'ko', label: 'Knockout play-off', short: 'Top 24', from: 1, to: 24, tone: 'ok' },
    ],
    playoffs: { type: 'ucl' },
    columns: ['r16', 'ko', 'champ'],
  },
};
// Domestic cups (ko: knockout ties, no table): never a league page, shown beside the league in base (Today, club cards,
// the Cups page under Leagues). et: extra time before penalties (true, or 'final' for the Carabao Cup, whose earlier
// rounds go straight to penalties; false: always straight to penalties). phase: a league phase (no stage) before the
// knockouts, whose matches are not ties.
const cup = (name, tag, base, color, et = true) => ({ name, short: name, tag, region: base === 'mls' ? 'USA' : 'Europe', ko: true, base, color, et, zones: [] });
Object.assign(LEAGUES, {
  flc: cup('Carabao Cup', 'Carabao', 'epl', '#2A9D8F', 'final'),
  fac: cup('FA Cup', 'FA Cup', 'epl', '#C9A227'),
  usoc: cup('U.S. Open Cup', 'Open Cup', 'mls', '#E76F51'),
  lcup: { ...cup('Leagues Cup', 'Leagues Cup', 'mls', '#7B8CDE', false), phase: true },
  // two-legged ties: aggregate, then away goals, then penalties (no extra time); the final: extra time, then penalties
  ccc: { ...cup('Concacaf Champions Cup', 'Champions Cup', 'mls', '#4FB3BF', 'final'), away: true },
});
export const CUPS = ['flc', 'fac', 'usoc', 'lcup', 'ccc'];
// International competitions (since 2026-11-19): national teams, no league pages; shown on Today (his teams' matches
// and finals; the rest fold into "more"), on team pages and on Leagues > Internationals. intl: 'm' men, 'w' women.
// groups: a group phase with tables (ESPN's groups); friendly: no rounds, no tables. et: extra time in knockout ties.
const intl = (name, tag, color, sex, o = {}) => ({ name, short: name, tag, region: 'International', ko: true, intl: sex, color, et: true, zones: [], tiebreak: ['pts', 'gd', 'gf'], ...o });
Object.assign(LEAGUES, {
  cnl: intl('Concacaf Nations League', 'CNL', '#D62839', 'm', { groups: true }),
  unl: intl('UEFA Nations League', 'UNL', '#4361EE', 'm', { groups: true, tiebreak: ['pts', 'h2h', 'gd', 'gf'], h2hComplete: true }),
  ifr: intl('Friendlies', 'Friendly', '#8D99AE', 'm', { friendly: true }),
  wcc: intl('Concacaf W Championship', 'W Champ', '#C77DFF', 'w'),
  wwcq: intl("Women's World Cup qualifying, UEFA", 'WWCQ', '#4CC9F0', 'w', { groups: true, tiebreak: ['pts', 'h2h', 'gd', 'gf'], h2hComplete: true }),
  wfr: intl("Women's friendlies", 'W Friendly', '#ADB5BD', 'w', { friendly: true }),
});
// Leagues a club can come from that the app doesn't show (2026-12-15, Kevin: list each club's regular league, never
// UCL/UEL/UECL): key -> [tag, name]. A cup's clubs carry their league's key as `dom` (scripts/sync.mjs); app.js homeTag.
export const DOMESTIC = {
  por: ['POR', 'Liga Portugal'], ned: ['NED', 'Eredivisie'], bel: ['BEL', 'Belgian Pro League'], sco: ['SCO', 'Scottish Premiership'],
  tur: ['TUR', 'Süper Lig'], aut: ['AUT', 'Austrian Bundesliga'], gre: ['GRE', 'Greek Super League'], den: ['DEN', 'Danish Superliga'],
  sui: ['SUI', 'Swiss Super League'], rus: ['RUS', 'Russian Premier League'], nor: ['NOR', 'Eliteserien'], swe: ['SWE', 'Allsvenskan'],
  ger2: ['BL2', '2. Bundesliga'], esp2: ['LL2', 'LaLiga 2'], ita2: ['SB', 'Serie B'], fra2: ['L2', 'Ligue 2'], ned2: ['NED2', 'Eerste Divisie'],
  sco2: ['SCO2', 'Scottish Championship'], eng3: ['EL1', 'League One'], eng4: ['EL2', 'League Two'], eng5: ['NL', 'National League'],
  por2: ['POR2', 'Liga Portugal 2'], ukr: ['UKR', 'Ukrainian Premier League'], cze: ['CZE', 'Czech First League'], svk: ['SVK', 'Slovak First League'],
  aze: ['AZE', 'Azerbaijan Premier League'], bul: ['BUL', 'Bulgarian First League'], cro: ['CRO', 'Croatian HNL'], cyp: ['CYP', 'Cypriot First Division'],
  hun: ['HUN', 'Hungarian NB I'], pol: ['POL', 'Ekstraklasa'], svn: ['SVN', 'Slovenian PrvaLiga'], isr: ['ISR', 'Israeli Premier League'],
  arm: ['ARM', 'Armenian Premier League'], srb: ['SRB', 'Serbian SuperLiga'], kaz: ['KAZ', 'Kazakhstan Premier League'], rou: ['ROU', 'Romanian Liga I'],
  fin: ['FIN', 'Veikkausliiga'], gib: ['GIB', 'Gibraltar Football League'], lva: ['LVA', 'Latvian Higher League'], geo: ['GEO', 'Erovnuli Liga'],
  ltu: ['LTU', 'A Lyga'], and: ['AND', 'Andorran Primera Divisió'], bih: ['BIH', 'Bosnian Premier League'], alb: ['ALB', 'Albanian Superliga'],
};
export const INTL = ['wcc', 'cnl', 'wwcq', 'unl', 'wfr', 'ifr'];
export const ORDER = ['epl', 'bl', 'ucl', 'mls', 'nwsl', 'usl', 'esp', 'ita', 'fra', 'eng2', 'mex', 'uel', 'uecl'];
// every competition with a data file: leagues, each followed by its domestic cups
export const ALL = [...ORDER.flatMap(k => [k, ...CUPS.filter(c => LEAGUES[c].base === k)]), ...INTL];
// Kevin's own competitions (the rest are shown more quietly on Today)
export const MAIN = ['epl', 'bl', 'ucl', 'mls', 'nwsl', 'usl'];
// clubs Kevin dropped (ESPN ids): kept out of a saved list from before, until he stars them again (settings.rejoined)
export const DROPPED = ['124']; // Borussia Dortmund, 2026-12-03
export const FAVORITES = ['Liverpool', 'Sacramento Republic FC', 'Portland Timbers', 'Portland Thorns FC'];
// national teams followed by default (USMNT, USWNT), found by name in the international data: [competition sex, name]
export const FAV_NATIONS = [['m', 'United States'], ['w', 'United States']];
// Kit colours for your teams' slabs on Today (2026-12-01, the Kit room design): [background, text, edge stripe]; by team name
export const KIT = {
  'Liverpool': ['#C8102E', '#fff'], 'Sacramento Republic FC': ['#870505', '#fff', '#D4A845'],
  'Portland Timbers': ['#00482B', '#fff', '#D69A00'], 'Portland Thorns FC': ['#000', '#fff', '#C8102E'], 'United States': ['#0A3161', '#fff', '#B31942'],
};
export const zoneScope = z => z.scope || 'all';
// A league whose format changes by season (MLS 2027): its season's rules over the defaults. Called once a league's data
// is loaded, in the page and in the worker. shortcut: changes LEAGUES in place, so one page holds one season per league.
export const useSeason = (k, season) => Object.assign(LEAGUES[k], LEAGUES[k]?.seasons?.[season] || {});
