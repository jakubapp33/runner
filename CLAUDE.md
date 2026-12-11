# Runner: notatki projektu

A free running-analysis PWA in Polish, for one user on an iPhone. It pulls runs straight from Garmin Connect (free Garmin Personal API key) and replaces paid Strava features. Live at https://jakubapp33.github.io/runner/ (public repo jakubapp33/runner; Pages serves the gh-pages branch, first published 2026-12-04).

## Working with the user
- Talk in Polish, in plain language. The user is a student and tests on an iPhone (Safari, installed to the home screen).
- Only free solutions. All data stays on the phone (IndexedDB), with a JSON backup. The Garmin key and token never go into the repo or the backup.
- Instructions for the phone: very short, one step at a time.
- Recommendations are evidence-based, but the UI never shows citations.
- Before publishing, ask, unless the user asked for it themselves.
- Sister apps: Kuźnia (`~/kuznia`) and Matura Trener (`~/aplikacja z claude`) – don't change them from here.

## Stack and commands
- Vite + React 19 + TypeScript, Dexie (IndexedDB), react-router (HashRouter), vite-plugin-pwa, Leaflet + OpenStreetMap tiles, fflate (unzip), vitest + jsdom.
- Relay: Cloudflare Worker `worker/worker.js` (user's free Cloudflare account, wrangler logged in on this Mac). Redeploy: `cd worker && npx wrangler@4 deploy` → https://runner-garmin.jakubapp33.workers.dev (workers.dev subdomain `jakubapp33`).
- `npm run dev` (port 5174, config `.claude/launch.json`, name `runner`) · `npm test` · `npm run deploy` (tests, build, force-push `dist/` to the gh-pages branch of `origin`) · `npm run icons` (PNG icons from `public/favicon.svg`).
- Checks: `src/lib/garmin.test.ts` (FIT reader with a tiny FIT writer, ZIP, Garmin JSON, token) and `src/lib/logic.test.ts` (best effort, Strava parsing, splits, hardest moments, interval detection, classification, records, Riegel, form, advice, comparison) and the jsdom smoke test `src/smoke.test.tsx` (every route + content). „Pokaż dane przykładowe” in Ustawienia loads ~27 weeks of synthetic runs (`lib/demo.ts`) for checking screens without Strava.

## Data source: Garmin Connect Personal API (since 2026-12-04)
- Why not Strava: since 2026-06-01 Strava gives API keys only to developers with a paid subscription. Why not intervals.icu: in 10.2026 its author said Garmin-sourced data will stop being passed through its API (stubs only).
- Garmin Personal API (opened 2026-10-21, free, one person, own data, read-only): the user creates a key at https://connect.garmin.com/app/settings/personalApiToken (expiry up to 1 year, shown once). `POST /personalapitoken-service/personal-api/personal-api-key/token` with `Authorization: ApiKey <key>` returns the access token as PLAIN TEXT (a JWT, expiry in its `exp` claim – confirmed in Garmin's official Python client github.com/garmin/connect-personal-api-python), 24 h, no refresh – ask again with the key. Data calls: `Authorization: Bearer <token>`; activity download returns ZIP bytes. Base `https://personal.connectapi.garmin.com`.
- Garmin sends no CORS headers, so the browser calls go through the Worker relay, which only forwards whitelisted paths from the origin `https://jakubapp33.github.io` (and localhost), adds CORS and stores nothing.
- Sync (`lib/sync.ts`): `/activitylist-service/activities/search/activities?start=&limit=100` (newest first; whole history once, then until a known run), runs only (typeKey contains „run”); then per run `/download-service/files/activity/{id}` = ZIP with the original FIT → `lib/fit.ts` (own FIT reader: record 20, lap 19, session 18, compressed timestamps, developer fields skipped) → streams + laps. 1 request per run, 250 ms pause, 429 → pause with Retry-After. Auto-sync on open / return to foreground (not more often than every 5 min after a full sync).
- Response field names come from the unofficial Garmin Connect API and are read tolerantly (`lib/garmin.ts`); NOT yet confirmed against a real personal key. If something is missing after the user connects, check the real JSON first.
- The old Strava code (`lib/strava.ts` parsers, best_efforts cross-check) is kept but no longer used for syncing.

## Structure
- `src/lib/`:
  - `garmin.ts`: Garmin activity/token parsing, relay address, key page URL.
  - `fit.ts`: FIT reader, ZIP unpacking, FIT → streams/laps.
  - `sync.ts`: key, token, sync engine and its UI state (`useSync`).
  - `strava.ts`: old Strava parsers (unused for sync).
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
- `src/pages/`: Runs (`/`), RunDetail (`/bieg/:id`), Records (`/rekordy`), Compare (`/porownaj?a=&b=`), Progress (`/postep`: goals, km, form, predictions), Coach (`/trener`), Glossary (`/slownik`), Settings (`/ustawienia`), Connect (`/polacz`, 3-step wizard: home screen → create Garmin key → paste key).
- Look: athletics-track theme (blue lane, gold for records), numbers in Avenir Next Condensed italic (built into iOS), light and dark. iPhone fixes copied from Kuźnia: `overflow-x: clip` on html/body, `maximum-scale=1`.

## Known limits and open items
- Not yet tested with a real Garmin key or on an iPhone (the relay and the error path were checked end to end with a fake key).
- The Garmin key expires (max 1 year); the user must create a new one and paste it in Ustawienia.
- Garmin may later restrict or charge for the personal API; the FIT reader also allows a manual import path if needed.
- Map tiles need internet (not cached offline).
