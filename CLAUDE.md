# CLAUDE.md: Football

Kevin's football tracker: a static web app on GitHub Pages, used mostly on iPhone and iPad Safari. Check every change at
375px wide, light, with no horizontal overflow. Dated decisions and their reasons live in docs/decisions.md; add new
ones there, not here. The previous app (kevinwelling12/football-suite, archived) is the reference for "what we did before".

## Scope (frozen 2026-12-16)
- Leagues (13): Premier League, Bundesliga, Champions League, MLS, NWSL, USL Championship (MAIN), plus La Liga, Serie A,
  Ligue 1, EFL Championship, Liga MX, Europa League, Conference League.
- Cups (5, leagues.js CUPS): Carabao Cup, FA Cup, U.S. Open Cup, Leagues Cup, Concacaf Champions Cup. No league pages.
- Internationals (6, leagues.js INTL): Concacaf Nations League, UEFA Nations League, friendlies, Concacaf W
  Championship, Women's World Cup qualifying (UEFA), women's friendlies. No league pages.
- His teams: Liverpool, Sacramento Republic, Portland Timbers, Portland Thorns, USMNT, USWNT (leagues.js FAVORITES,
  FAV_NATIONS). Treated equally, ordered by next kickoff.
- Don't add competitions unless one of his teams enters one. The model is done: no new rating sources.
- Not in the app: Players (dropped 2026-12-16), score picks, score entry, dark mode.

## Layout
    web/                  the site, deployed as-is (ES modules, no build step, no npm dependencies)
      app.js              entry: routing (#/today, #/league/<k>/<sub>, #/clubs/<slug>, #/explore), render, events
      app/core.js         shared state (D, SIM, ui, route), formatting, data loading, sim workers, live polling, Affinity
      app/home.js         match rows, Season diary (home)
      app/league.js       league tabs (table, matches, bracket, scenarios, elo), knockouts, match rating, team heads
      app/clubs.js        Clubs tab, Explore (Ratings, Affinity)
      app/sheets.js       menu, match, club (clubBody) and settings sheets, Affinity quiz
      engine.js           scoreline grids (Dixon-Coles), market blend, live grids, knockout odds; shared with Node
      sim.js              tables, tiebreakers, season Monte Carlo, post-season brackets
      clinch.js           clinched/eliminated proofs and this-round scenarios
      rating.js           neutral match rating, "Either way" (research/match-rating/README.md)
      affinity.js         club Affinity model (docs/affinity.md)
      leagues.js          zones, tiebreakers, playoff formats, kit colours, competition lists, per-season rules
      espn.js, store.js   ESPN event parsing; localStorage + optional Firestore sync (users/{uid}/app/state)
      worker.js, sw.js    simulation worker; service worker (bump CACHE when files move)
      data/<k>.json       published per competition by scripts/sync.mjs
    history/<k>/<season>.json   ESPN history from 2016 (clubs: 58 competitions, most rating-only; nations: 34)
    data/affinity/traits.json   researched club traits by ESPN id; data/fixtures/<k>.json fixtures ESPN lacks
    model/params.json     tuned parameters (scripts/backtest.mjs --tune)
    scripts/              sync.mjs, backfill.mjs, backtest.mjs, logos.py, serve.mjs, lib/, affinity/

## Run
- `node scripts/serve.mjs` serves web/ at http://localhost:8080.
- `node scripts/sync.mjs [--no-fetch]` refetches and republishes. GitHub Actions runs it four times a day and redeploys.
- `node scripts/backtest.mjs [--pool eur|mls|nwsl|usl] [--tune]`, `node scripts/backfill.mjs [--only k]`,
  `python3 scripts/logos.py` for new crests (it clears ESPN's white squares; check new clubs).

## Model (docs/model.md)
Elo over all history (Europe one pool, MLS + Liga MX one pool), attack/defence fitted on time-weighted goals and a
shots-on-target xG proxy, draw calibration per pool, blended with bookmaker odds. Pre-match chances freeze in history/
once a match starts (`pk`).

## MLS seasons
- 2027 Sprint Season (leagues.js `seasons[2027]`, applied by useSeason): 14 conference matches, top 8 per conference,
  single-elimination brackets. The club higher in the overall table hosts every match, MLS Cup too. Pairings and extra
  time are guessed (`guess`, shown on the bracket); replace them once MLS announces the real ones.
- 2027-28 is season 2028 (not built): one 30-club table, five divisions of six, 34 matches, 16-team playoffs with
  two-legged first round and quarter-finals. Build once MLS publishes the tiebreak and fixtures.
- From October, sync publishes next season's MLS/NWSL/USL fixtures as `next`: next matches and schedules only, never
  tables or sims.

## Design: Season diary
Home is one running list of his teams' matches: results above a Today line, fixtures below, with a Mine/Everything
switch. No tab bar: a menu holds Leagues, Clubs, Explore and Settings. White page, near-black type, Schibsted Grotesk.
Crests carry the colour: no colour bars or rules. Numbers first, less on screen beats more. styles.css stacks three
layers (Kit room base, Daylight, Season diary); the last one wins.

## Rules
- Plain, short replies. Show what changed and its effect with numbers.
- Never overwrite results Kevin entered (they still win over ESPN's; Settings can clear them) or his saved picks.
- Terms: "Affinity", "Matches" (not Games), "Race", "Scenarios".
- Clinched/eliminated must be proven, never inferred from simulations.
- A club's league is always its own league, never a cup: cup data carries `dom` (sync.mjs, scripts/lib/leagues.mjs
  DOM_BY_ID needs a line for each new club from a league ESPN lacks).
- Affinity scores every club the same way, his own included; no rivalry factor.
- Don't judge clubs or players by whether he's heard of them.
- "Ship it" = commit and push to main (Pages deploys main) without asking.
