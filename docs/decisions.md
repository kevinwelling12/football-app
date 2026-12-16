# Decisions

Dated product decisions. CLAUDE.md holds only what is true now. Add new decisions at the top.

## 2026-12-16 scope review

- Players dropped entirely: player Affinity, the quiz, player sheets, players.json, squads.json, the player research and
  scripts. Saved player picks stay in stored state (store.js still syncs `playerPicks`); nothing reads them.
- Club Affinity stays.
- Season diary is the design. Light only: the dark colour scheme was removed.
- The competition list is frozen: 13 leagues, 5 cups, 6 international competitions. Add one only if a followed team
  enters it.
- The model is done: no new rating-only competitions.
- MLS 2027 Sprint Season built now: the higher overall table position (Supporters' Shield standings) hosts every single
  match, MLS Cup included (MLS FAQ). Pairings and extra time are guesses until MLS announces them; the bracket says so
  (leagues.js `guess`). 2027-28 is season 2028 and gets built once MLS publishes its tiebreak and fixtures (~May 2027).
- app.js split into web/app/ modules; dead code from the old Today page (watch guide, club cards, featured cards,
  season strip, match of the day) removed.

## CLAUDE.md before the 2026-12-16 rewrite

Kept as written, for the dated decisions in it. Parts are out of date (Kit room, dark mode, Today, Players).

### CLAUDE.md: Football

Kevin's football tracker, rebuilt 2026-10-13 (the previous app, kevinwelling12/football-suite, is archived on GitHub and
is the reference for anything "we did before": its docs/preferences.md holds the long Affinity ledger).

#### What it is
A static web app (GitHub Pages) for thirteen competitions: Kevin's six (Premier League, Bundesliga, Champions League, MLS,
NWSL, USL Championship) and, since 2026-10-13, La Liga, Serie A, Ligue 1, the EFL Championship, Liga MX, the Europa League
and the Conference League (no club of his there;
on Today they fold into one "N more" line per day unless he follows a club in them). Domestic cups since 2026-10-19:
Carabao Cup, FA Cup, U.S. Open Cup, Leagues Cup, Concacaf Champions Cup (`away`: away goals, then penalties; since 2026-12-03: `phase` = a league phase before the knockouts, `et: false` = straight to penalties) (DFB-Pokal dropped 2026-12-03, now rating-only) (leagues.js CUPS, `ko`): no league pages; his clubs' ties (and
semi-finals, finals) show on Today, club cards and club sheets, the rest fold into "more"; Leagues > Cups lists each
cup's current round; the match sheet adds "To go through" (engine.js advance: extra time, then penalties; Carabao
straight to penalties before the final). Internationals since 2026-11-19 (leagues.js INTL, `intl` 'm'/'w', `ko`): Concacaf
Nations League, UEFA Nations League, friendlies, Concacaf W Championship, Women's World Cup qualifying (UEFA), women's
friendlies; no league pages: Leagues > Internationals (current round, group tables), Today, team pages (app.js
nationBody). Kevin's clubs: Liverpool (his only European side; Dortmund dropped 2026-12-03, leagues.js DROPPED), Sacramento Republic FC, Portland Timbers, Portland Thorns,
and the USMNT and USWNT (leagues.js FAV_NATIONS: followed unless unstarred, settings.natOff; kept apart from the saved list so a sync can't drop them).
Used mostly on iPhone/iPad Safari in dark mode: check every change at 375px wide, dark scheme, no horizontal overflow.

#### Layout
    web/                 the site, deployed as-is (no build step, ES modules, no npm dependencies)
      app.js             shell, routing (#/today, #/league/<k>/<matches|table|bracket|scenarios|elo|affinity> (table: the Race chances folded in as one picked column, app.js chanceCol, since 2026-12-01; an old /odds link opens it) (elo: the league's clubs by Elo with the 30-day change, app.js eloTable, shared with Explore > Ratings) (bracket: USL, NWSL, MLS play-offs and the three UEFA cups' knockouts; app.js BRACKET), #/clubs/<club-slug>, #/explore), views, sheets
      engine.js          scoreline grids (Dixon-Coles), market blend, live grids, knockout odds, RNG; shared with Node
      sim.js             tables + tiebreakers, season Monte Carlo, post-season brackets (ucl = all three UEFA cups: halves drawn from the seed pairs, 1/2 v 7/8 paths in the quarter-finals, mls, nwsl, usl, efl = Championship promotion, mex)
      rating.js          neutral match rating, "Either way" (Kevin's pick 2026-12-15; research/match-rating/): quality, closeness, leverage (sim.js fixtures[].lev), importance (fixtures[].ip); app.js ratingOf/koRating, shown on diary rows and the match page
      clinch.js          clinched/eliminated proofs (quick bound, then max-flow) and this-round scenarios
      leagues.js         zones, tiebreakers, playoff formats, colours, ORDER (all thirteen) and MAIN (Kevin's six); `cup` = UEFA cups (a club belongs to its domestic league when shown), default favourites; `seasons` = a season's own rules over the defaults (MLS 2027 Sprint Season: 14 conference matches, top 8 a conference, USL-style bracket), applied by useSeason when data loads (page and worker); MLS 2027-28 (announced 2026-12, July 2027 to May 2028, not built yet): one 30-club table, five divisions of six (Timbers: Northwest with Colorado, RSL, Seattle, San Jose, Vancouver), 34 matches (division home and away, the other 24 once), division table from the 10 division matches only; 16 make the playoffs (five division winners plus the next 11, seeded by the overall table), first round and quarter-finals two-legged, semi-finals and MLS Cup single matches at the higher seed, the aggregate tiebreak still to be announced; from October the sync also publishes next season's MLS/NWSL/USL fixtures as `next` (app.js aheadOf: next matches, schedule, season strip, match sheet, the league's Matches tab (weeks run on into next season); never tables or sims)
      espn.js            ESPN event -> match record (sync scripts and live polling share it)
      store.js           localStorage + optional Firestore sync (users/{uid}/app/state)
      worker.js          runs sim + proofs + scenarios off the main thread
      data/<k>.json      published per league by scripts/sync.mjs (teams with ratings, matches with model rates, odds, frozen picks)
      logos/             crests (<espnId>-d.png dark, <espnId>.png light), from scripts/logos.py
    history/<k>/<season>.json   ESPN history, 2016 on. National teams: 34 competitions (men: pool `intl`, women: `wintl`;
                         World Cups, qualifiers, continental cups, Nations Leagues, friendlies; scripts/lib/leagues.mjs `intl`,
                         `kw` = Elo step weight), one file per calendar year, `ed` = ESPN edition; sync publishes the current
                         edition (friendlies: 4 months back to 6 ahead). Clubs: 58 competitions (13 leagues + 5 cups shown: Carabao, FA Cup, U.S. Open Cup, Leagues Cup `lcup`, Concacaf Champions Cup `ccc`; 40 that only feed ratings, incl. DFB-Pokal `dfb`, League One/Two `eng3`/`eng4`, and since 2026-12-15 (Kevin: every European men's club result ESPN has, nothing new shown) seven more top flights, six second tiers incl. the National League, eight domestic cups, seven super cups and UEFA qualifying; scripts/lib/leagues.mjs `track`; `cal` = calendar-year season, Norway and Sweden). Cups are fetched a calendar year per request (`dates=YYYY`); a cup tie uses its base league's home/away rates (`base`). Liga MX files hold both tournaments (`tn` 'A2026'/'C2027'); sync publishes only the current one. odds/ = football-data.co.uk CSVs
    model/params.json    tuned parameters + backtest results (scripts/backtest.mjs --tune)
    data/affinity/traits.json  researched Affinity traits per club (ESPN id); the score is computed in the page (docs/affinity.md)
    scripts/             backfill.mjs, sync.mjs, backtest.mjs, logos.py, serve.mjs, lib/

#### Run
- `node scripts/serve.mjs` -> http://localhost:8080 (or the "web" entry in .claude/launch.json)
- `node scripts/sync.mjs` refetch + republish (`--no-fetch` to republish only). `python3 scripts/logos.py` for new clubs' crests.
- `node scripts/backtest.mjs [--pool eur|mls|nwsl|usl] [--tune]` walk-forward backtest; --tune writes model/params.json (~25 min).
- `node scripts/backfill.mjs [--only k] [--from 2016] [--force]` history download (one request per match day).
- data/fixtures/<k>.json: official fixtures ESPN hasn't listed yet (e.g. USL play-offs); sync adds them (`fx`) until ESPN lists the same clubs within three days.
- GitHub Actions: sync.yml four times a day commits history/ + web/data + web/logos and redeploys; pages.yml deploys web/.

#### Model (docs/model.md)
Elo over all history (Europe one pool via UEFA matches; MLS + Liga MX one pool, 'mls', via Leagues Cup and Concacaf Champions Cup), plus attack/defence fitted on time-weighted matches whose targets
mix goals with a shots-on-target xG proxy, pulled toward the Elo prior. Draw calibration (rho, drawK) per pool. Match grids
blend with bookmaker odds (weight chosen by backtest against closing odds). Pre-match chances are frozen in history/
once a match starts (`pk`: pH/pD/pA, lh/la; walk-forward `pk.wf` for matches before the app existed). No score picks:
FotMob and House-rules picks were dropped everywhere on 2026-11-19 (Kevin).

#### Affinity (docs/affinity.md)
web/affinity.js v4 (2026-11-07): logistic model fitted in the page to Kevin's "which would you rather support?" picks
(state.affPicks; only those since settings.affSince / app.js AFF_CLEAR count; Settings > Start Affinity over).
Model features (affinity.js MODEL, PARTS, FLAGS; chosen by backtest, scripts/affinity/groupings.mjs): Atmosphere (singing
end, ground), Fan power (voice, stewardship), Story (comeback, punch), The city's club (High-energy football dropped 2026-11-07: style changes with managers), Contender
(set aside like fame since 2026-11-07: Kevin minds front-running picks, not contention), City vibe and Big, glitzy city (the club's city profile, traits cityp,
research/cities, merge_cities.py), flags State ownership, Racism or fan-culture record, Franchise (feeder/brand or moved/
manufactured, set by hand). Every weight starts at 0, either sign. Fitted but not counted: league familiarity and fame
(Elo standing). Plus a per-city adjustment (clubs within 10 km, affinity.js cityGroups); no per-club adjustment since 2026-11-07
(Kevin: rely on the inferred traits; fit items: false). His clubs are never asked about, but picks with them count, and
every club is scored the same way, so starring a club changes nothing. No rivalry factor. Researched traits
kept in traits.json (incl. rituals, women, inclusion, lean, geography) and shown under each group on the club breakdown.
Quiz answers: a club, "No strong opinion" ('=', half a pick each way), "Don't know enough about" one or either ('?<id>',
'??': Clubs > Explore > To look into, settings.affKnown); one league at a time (chips); the top-ten round robin waits for
150 decisive picks. Analyse picks with scripts/affinity/analyze.mjs (Settings > Copy my club picks).
Players: web/players.js v2 (2026-11-07, Kevin's choices; backtest scripts/affinity/pgroupings.mjs): groups Character (CH,
SP, VO, CO, HU), Team player, Loyalty (can only count for), Class on the pitch (greatness, joy to watch, legacy), Clubs you
like (Affinity of the clubs a player came from; read only for players with no tie to his clubs, since 2026-11-07), American; flags Wrongdoing,
Money or disloyal moves; familiarity set aside (still playing, women's game, big clubs, league of current/last club, and "played for your club":
a control so his clubs' players don't skew Clubs you like, never counted).
Nothing pre-set; the per-player adjustment stays (traits alone predict ~55%). Picks before app.js PCLEAR don't count
(Settings brings them back). Quiz: the club quiz's answers (=, ?id, ??), Players to look into (settings.pKnown), league
chips, variety. 2,340 researched players (data/affinity/players.json, research/BRIEF.md, merge_research.py, char split
merge_char.py). Serious wrongdoing = harm to people; uncharged allegations aren't coded (docs/affinity.md).

#### Match importance, match of the day/week
sim.js records, for every remaining match, each side's zone (and title/cup) chances given home win / draw / away win.
Importance = weighted sum of |P(win) − P(loss)| swings (gold 1, good 0.8, ok 0.6, warn 0.5, bad 0.8, title/cup 1).
Match of the day (Today, all leagues) and of the week (each league's Matches tab) = 0.75 × importance (vs the best in
the set) + 0.25 × closeness; the choice is stored in state.motw and locked once that match kicks off.
With Kevin's clubs in the competition (Today: any of the day's leagues) importance is instead how much the result moves
his clubs' chances (sim `focus`, fixtures[].fav; moves under 3 points are noise and don't count), whether or not they
play; 0.85 × that + 0.15 × closeness. No club of his, or nothing on the day moves them: the usual pick. The card shows
stakes 0–10 (against the biggest remaining match in that competition, same measure).
Today (redesigned 2026-10-18, club-first 2026-10-19): Live (only while on) · Your clubs (cards: next match or live
score, last result, the chance in doubt; each opens the club page) · Watch (the day's best: top pick first, up to four
more that have a reason) · Matches (one day at a time, Today/Tomorrow/next chips; your clubs' matches pinned first;
quiet leagues folded).
Navigation is built around his clubs, treated equally (always ordered by next kickoff, app.js myClubs): the Clubs tab
is a club page (crest chips switch clubs) in four tabs since 2026-11-19 (app.js CSUBS, ui.csub, kept while switching
clubs): Overview (at stake next match, chances per competition, next and last) · Matches (one schedule across
competitions) · Table (mini tables, finishing position) · About (strength, Affinity, players); the club sheet is the
same body (clubBody; nationBody for national teams). Explore is its own tab (Ratings incl. national teams, Affinity,
Players); Leagues chips list his clubs' competitions first, then a divider, and open on the first of
them until he picks one; long tables offer jump links to his clubs. Match of the day is the Watch top pick; the Match of the week card stays on each league's Matches tab.
Watch list (app.js watchList): the next days with matches in every competition (since 2026-10-22; league level scales quality),
ranked by a watch score of 100 (weights 2026-10-20): your club playing 40, stakes 15 (not rounded), quality 25 (the weaker
club's Elo rank within the league × league level, plus closeness), how far the result moves your clubs' chances 10 (absolute, full marks at
~25 pts in a play-off race), Affinity 10 (5 × the two clubs' total, 5 × their difference: a club he likes against
one he doesn't); the reasons are shown under each match.
The match sheet shows the swings as "What's at stake".

#### Working agreements (carried over from the old app)
- Plain, short replies. Show what changed and the concrete effect (numbers, examples). No hype.
- Never overwrite results Kevin entered. Score entry on match sheets was dropped 2026-11-19 (Kevin); entries he already made still
  win over ESPN's and can be cleared in Settings.
- Terminology: "Affinity", "Matches" (not Games), "Race", "Scenarios".
- Design: "Kit room" since 2026-12-01 (Kevin chose it from three concepts): the app has no colour of its own. His teams'
  kit colours (leagues.js KIT: background, text, edge stripe) are the only strong colour, as full-width slabs on Today
  (teams with a match coming; the rest fold into "Nothing scheduled"); graphite #1C1E22 / off-white otherwise. One
  typeface, Archivo (web/fonts, OFL, variable width): expanded for names and titles, condensed for leading numbers.
  Sentence-case labels, words-only tab bar. Leagues table: one chance column, zones as labelled dashed lines, his club's
  row in its kit colours. Club page (Clubs tab): kit-colour head with the tabs on it (app.js teamHead); Overview = the next
  match big (nextBlock), what's at stake, the season strip (seasonStrip: last ten league results, next five as bars of
  the chance to win), chances. Explore's Ratings and Affinity lists put his teams' rows in kit colours (app.js kitRow). Match
  sheet: with one of his teams playing, the head is in its kit colours and its share of the chances bar too; What's at
  stake is grouped by side. Settings: Account, Your picks, Data, Model; actions are full-width rows (app.js settingsSheet
  act), the two that drop something (Start Affinity over, Clear all my entries) in red. Still numbers first, less on
  screen beats more.
- A club's league is always its own league, never a cup (Kevin, 2026-12-15): in a cup's data each club carries `dom` (sync.mjs, from Elo lgOf, or scripts/lib/leagues.mjs DOM_BY_ID for leagues ESPN lacks, which needs a line for each new club from one); web/leagues.js DOMESTIC names leagues the app doesn't show; app.js homeTag/homeName.
- Crests: ESPN has a few on white squares (Sacramento Republic, Phoenix, San Antonio); scripts/logos.py clears them. Check new clubs.
- Clinched/eliminated must be proven, never inferred from simulations (simulations may only rule a proof out).
- Kevin started following closely with the 2026 World Cup; don't judge clubs or players by whether he's heard of them.
- "Ship it" = commit, push to main (Pages deploys main) without asking.

#### Match rating (web/rating.js, research/match-rating/README.md)
Neutral: no Affinity, no favourite clubs. Four parts scaled 0-100 against 2017-18 to 2025-26 European matches: Quality
(Elo power mean, p = -8), Closeness (P(margin <= 1)), Swing (leverage: per club and prize, the spread of its chance across
the three results, summed over every club, less simulation noise), At stake (biggest prize still open per side).
stake = (Swing + At stake)/2, show = (Quality + Closeness)/2, rating = percentile of 1-(1-stake)(1-show).
Prize ladder: rating.js PRIZE (leagues), koPrize (knockout ties by ties left, scaled per cup). Upcoming matches only;
international group matches and cup league phases get none (no simulation). Other Elo pools read on the European scale.
