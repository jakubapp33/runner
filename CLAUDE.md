# Runner: notatki projektu

A free running-analysis PWA in Polish, for one user on an iPhone. It pulls runs from Strava (the user's Garmin already uploads there) and replaces the paid Strava features. Live at https://jakubapp33.github.io/runner/ (public repo jakubapp33/runner; Pages serves the gh-pages branch, first published 2026-12-04).

## Working with the user
- Talk in Polish, in plain language. The user is a student and tests on an iPhone (Safari, installed to the home screen).
- Only free solutions. All data stays on the phone (IndexedDB), with a JSON backup. The Strava Client Secret and tokens never go into the repo or the backup.
- Instructions for the phone: very short, one step at a time.
- Recommendations are evidence-based, but the UI never shows citations.
- Before publishing, ask, unless the user asked for it themselves.
- Sister apps: Kuźnia (`~/kuznia`) and Matura Trener (`~/aplikacja z claude`) – don't change them from here.

## Stack and commands
- Vite + React 19 + TypeScript, Dexie (IndexedDB), react-router (HashRouter), vite-plugin-pwa, Leaflet + OpenStreetMap tiles, vitest + jsdom.
- `npm run dev` (port 5174, config `.claude/launch.json`, name `runner`) · `npm test` · `npm run deploy` (tests, build, force-push `dist/` to the gh-pages branch of `origin`) · `npm run icons` (PNG icons from `public/favicon.svg`).
- Checks: `src/lib/logic.test.ts` (best effort, Strava parsing, OAuth params, rate limits, splits, hardest moments, interval detection, classification, records, Riegel, form, advice, comparison) and the jsdom smoke test `src/smoke.test.tsx` (every route + content). „Pokaż dane przykładowe” in Ustawienia loads ~27 weeks of synthetic runs (`lib/demo.ts`) for checking screens without Strava.

## Strava
- Checked 12.2026: `https://www.strava.com/oauth/token` and `/api/v3/*` answer CORS `access-control-allow-origin: *`, so everything runs in the browser, no server. Rate-limit headers are not exposed to JS, so we count calls ourselves (`apiLog` setting; limits 90/15 min and 900/day UTC, under Strava's 100/1000).
- New Strava API apps are in single-player mode (only the owner can connect) – fine for this app. The agreement forbids sharing the data with others; we don't.
- OAuth: `authorizeUrl` → `https://www.strava.com/oauth/authorize?...&redirect_uri=<origin+path>&scope=read,activity:read_all`. Strava returns `?state=runner&code=…&scope=…` BEFORE the `#`, so `routeOAuthRedirect()` in `main.tsx` moves it to `#/polacz?code=…`; `Connect.tsx` exchanges it. If the code lands in Safari instead of the home-screen app (separate storage, no keys), the page shows the code to copy and the wizard's last step has „Wklej kod”. Refresh tokens rotate – the new one is saved on every refresh. Callback domain: `jakubapp33.github.io` (localhost is always allowed).
- Sync (`lib/sync.ts`): new activities (`after=newest`), then the whole history backwards (`before=oldest`, 200 per page), then for each run (newest first) `/activities/:id` (splits_metric, laps, best_efforts) and `/activities/:id/streams` (time, distance, latlng, heartrate, altitude, velocity_smooth, cadence; key_by_type). On the limit it pauses and resumes at the next quarter hour or next open. Only Run/TrailRun/VirtualRun are stored. Auto-sync on app open and when it returns to the foreground (not more often than every 5 min after a full sync).

## Structure
- `src/lib/`:
  - `strava.ts`: parsing Strava responses (summary, detail, streams; cadence ×2, values rounded).
  - `sync.ts`: credentials, tokens, rate limiter, sync engine and its UI state (`useSync`).
  - `oauth.ts`: reading the redirect parameters.
  - `efforts.ts`: best effort by sliding window over distance/time streams (400 m, 1 km, 5 km, 10 km, half, marathon); best_efforts as fallback and cross-check; GPS-spike speed caps.
  - `analysis.ts`: km splits from streams, chart series, hardest moments (steepest 200 m, max HR, biggest pace drop, slowest km, HR drift), features for classification (fast reps in velocity, lap reps, climbs, HR 75th percentile).
  - `classify.ts`: run types with Polish slang (`TYPE_INFO`), rules: race flag/name → hills → laps/reps (intervals, fartlek) → treadmill → intensity from HR (Karvonen, aligned with zones) or pace vs typical easy pace → long run.
  - `analyze.ts`: per-run analysis (`ANALYSIS_V` – raise it to recompute all runs) and `reclassifyAll` (types + TRIMP).
  - `zones.ts`: HRmax (set > measured 2nd-highest > Tanaka), 5 zones (Karvonen with resting HR, else %HRmax), time in zones, TRIMP.
  - `records.ts`: record history per distance with the previous record; longest run.
  - `stats.ts`: weekly/monthly km, form (CTL 42 d / ATL 7 d / TSB), Riegel predictions, 80/20 split.
  - `advice.ts`: training paces (ratios of predicted 5 km pace) and HR ranges, tips (80/20, volume jump, >10% single-run spike vs longest in 30 days, long run, hard days back to back, consistency, strides), next-run suggestion.
  - `compare.ts`: km-by-km comparison and the "where time was gained" summary.
  - `demo.ts`: synthetic runs. `geo.ts`: polyline decode/encode, thinning.
- `src/data/glossary.ts`: Słownik biegacza.
- `src/pages/`: Runs (`/`), RunDetail (`/bieg/:id`), Records (`/rekordy`), Compare (`/porownaj?a=&b=`), Progress (`/postep`: goals, km, form, predictions), Coach (`/trener`), Glossary (`/slownik`), Settings (`/ustawienia`), Connect (`/polacz`, 5-step wizard).
- Look: athletics-track theme (blue lane, gold for records), numbers in Avenir Next Condensed italic (built into iOS), light and dark. iPhone fixes copied from Kuźnia: `overflow-x: clip` on html/body, `maximum-scale=1`.

## Known limits and open items
- Not yet tested with a real Strava account or on an iPhone. The iOS behaviour of OAuth inside a home-screen app (does the redirect come back into the app?) is unverified; the copy-code fallback covers the other case.
- Long history: ~2 requests per run, so e.g. 500 runs take ~1000 requests ≈ 2 days of the daily limit.
- Map tiles need internet (not cached offline).
