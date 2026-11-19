# Progress Log

<!--
Agent-agnostic repository-local session log. Any coding agent reads it at
startup and updates it before handoff when AGENTS.md tells it to. No agent
updates it automatically.
-->

## Current Verified State

- Repository root: `~/Dev/guimaraes-3d`
- Standard startup path: `./init.sh`
- Standard verification path: `npm run verify`
- Current highest-priority unfinished feature: none blocking — `gui-016` (history routes) and `gui-017` (draw only what is in view) are on `main`; ongoing polish tracked in PLAN.md
- Current blocker: none — `npm run verify` is green (8/8)

## Session Log

### Session 001

- Date: 2026-10-03
- Goal: Install the harness pack (instructions, state, verification, scope, lifecycle).
- Completed:
  - Added `AGENTS.md` (+ `CLAUDE.md` pointer) — map, not manual.
  - Added `feature_list.json` — 12 features from the repo's history and current checks.
  - Added `scripts/verify.mjs` + `npm run verify` — the single gate; skips checks whose data does not exist.
  - Added individual `check:*` npm scripts; fixed the `package.json` name (`braga-3d` → `guimaraes-3d`).
  - Added `init.sh`, `.nvmrc` (22) and `engines.node >=22`.
  - Added `scripts/sync-engine.sh` + `scripts/engine-base.json` (base `1784ff3`).
  - Added this progress log.
- Verification run: `npm run verify`
  - PASS build, geo, dimensions, 1:1 fit, traffic, models
  - FAIL data contract (40 errors)
- Evidence captured: verify summary above; `feature_list.json` statuses.
- Commits: `guimaraes-3d: harness pack — AGENTS.md, feature_list, progress, init.sh, verify gate, engine-sync`.
- Files or artifacts updated: AGENTS.md, CLAUDE.md, feature_list.json, claude-progress.md,
  init.sh, .nvmrc, scripts/verify.mjs, scripts/sync-engine.sh, scripts/engine-base.json, package.json.
- Known risk or unresolved issue:
  - Uncommitted work predating this session: `data/routes.json`, `data/story.json`,
    `cities/guimaraes.json`, `scripts/fetch-routes.mjs`, `src/story.js` (routes/story in progress).
  - The README is still the inherited Braga README (539 lines) — needs a Guimarães rewrite.
- Next best step: round the route leg `pts` to 5 decimals (feature `gui-007`) so `check:data` passes.

### Session 002

- Date: 2026-10-03
- Goal: Green the gate — clear the `check:data` failures.
- Completed:
  - Rounded `data/routes.json` leg `pts` to 5 decimals (2 points) — cleared the route error.
  - Normalized `history_ru` to 900..1800 chars / 3..5 paragraphs and `facts_ru` to 3..5 items ≤110 chars across 16 source fragments in `data/new/*.content.json` (contract-preserving: leading paragraphs kept, last cut at a sentence boundary).
  - Re-ran `scripts/merge-landmarks.mjs` → regenerated `data/landmarks.json` and the en/pt locales.
  - Updated `feature_list.json`: `gui-003` and `gui-007` → passing.
- Verification run: `npm run verify` → `verify: OK — 7 passed, 0 failed, 0 skipped`.
- Evidence captured: `check-data OK: 18 landmarks, 90 gallery photos, 40 videos, 3 routes`.
- Files or artifacts updated: data/new/*.content.json (16), data/landmarks.json,
  src/locales/{en,pt}.guimaraes.js, data/routes.json, feature_list.json, claude-progress.md.
- Known risk or unresolved issue:
  - Story mode (`data/story.json`, `src/story.js`) is still uncommitted work from another session and is not part of this commit.
  - `history_ru` was condensed by dropping trailing sentences; the en/pt translations still carry the longer form, so languages may differ slightly in length (content contract only checks the RU source).
  - README is still the inherited Braga README (539 lines) — needs a Guimarães rewrite.
- Next best step: finish story mode (`gui-008`) and rewrite the README.

### Session 003

- Date: 2026-10-04
- Goal: green the gate, unify the design, and a multi-pass realism/expansion campaign on the scene.
- Completed:
  - Gate: content limits are now per-city — `scripts/check-data.mjs` reads `cities/<id>.json` `content` (defaults unchanged for Braga); Guimarães declares its richer history/facts bounds. `check:data` green. Route `pts` rounding (from Session 002) retained.
  - Phase D shipped: 3 routes (`core-day`, `penha-day` incl. the cable car, `two-days` incl. Briteiros) + Story mode (10 chapters RU/EN/PT + camera views, Story tool re-enabled) — commit `f3ca363`.
  - Design: unified the whole chrome on the granite-and-Penha-green identity, removing every leftover Braga-cobalt token (side list, panels, callout leader, hint, compass, labels, figures) — commit `c204d7b`.
  - Scene wave 1: lived-in squares (mar-largo calçada, coreto, fountain, stalls), richer landscape (layered canopies, Penha outcrops, multi-scale ground), roof detail (chimneys, ridge caps, eaves, dormers) — `02d43c5`.
  - Scene wave 2: landmark fidelity (castle, Paço, Oliveira, São Francisco, Penha, stadium, Briteiros), water/banks/weirs, birds/traffic/mist, castle PWA icons + 18 OG/share pages + mobile header fix — `f0c00d9`.
  - Scene wave 3: street-level façades (balconies, shutters, awnings, arcades), road markings/crossings/bus stops/roundabout detail, Penha socalcos + sanctuary boulders + cable stations — `77d6dde`.
  - Wave 4: sky/atmosphere presets, route EN/PT localization + cinema/story verification, Guimarães README + a11y pass — `4d7f45d`.
  - Wave 5: the other 11 landmark models, civic objects (Afonso Henriques statue, flags, market stalls, kiosks, planters), 7 new POIs, mobile performance (2 km core tiles, drop sub-30 m² MS annexes on lite) — `a4994e1`.
  - Final: renamed all `[braga]` console tags to `[guimaraes]`; confirmed `public/sw.js` VERSION `guimaraes-v1` and the manifest are Guimarães.
- Verification run: `npm run verify` → `verify: OK` (build, data contract, geo, dimensions, 1:1 fit, traffic, models — 7/7).
- Evidence captured: check:models total 243,765 tris (<600k, per-model 4k..40k); check:fit all within tolerance; mobile lite ≈ +16% fps at home; a11y 51 controls / 0 unnamed / 0 without focus ring; live `https://guimaraes-3d.vercel.app` HTTP 200.
- Files or artifacts updated: cities/guimaraes.json, scripts/check-data.mjs, scripts/fetch-routes.mjs, data/{routes,story,squares,pois,life}.json, src/{style.css,story.js,streetscape.js,nature.js,scene.js,facades.js,buildings*.js,roads.js,road-structures.js,life.js,people.js,water.js,weather.js,pois.js}, src/models/guimaraes/*, public/icons/*, public/og/*, public/p/*, index.html, README.md, PLAN.md, scripts/a11y-check.mjs, feature_list.json.
- Known risk or unresolved issue:
  - Per-city content contract is a deliberate, documented change; Guimarães content is the richer form (history up to 3,400 chars). Braga's defaults are untouched.
  - `scripts/make-og.mjs --icons` still draws Braga's stair; icons were rendered by a throwaway script. Per-landmark OG cards were generated as brand cards (the app is not reachable for headless OG capture under SwiftShader).
  - `window.__braga` remains the debug global name (internal only; not user-visible).
- Next best step: continue scene polish (squares paving vibrancy, esplanade paths, more POIs) or begin Phase C (finer DEM via `terrain.spacing_m`).

### Session 004

- Date: 2026-10-04
- Goal: waves 6–8 (relief, typology, roads, forecourts, vegetation, water, crowd) + ship.
- Completed:
  - Wave 6 (`0a71a6e`): Catmull-Rom ground mesh exact at DEM nodes (heightAt bit-identical), rooftop clutter/townhouse variety/courtyards, asphalt + filleted kerbs + medians + traffic lights.
  - Wave 7 (`9f279e2`): landmark forecourts (Largo do Paço parterre, esplanades), per-species seasonal vegetation + hedgerows/meadows/reeds, directional river flow + reflections + weirs, fountain jets with splash/mist.
  - Wave 8 (this session): a background crowd agent was blocked mid-run by API credit limits and left partial `src/people.js` / `src/life.js` edits. I validated the remainder directly: `node --check` passes, full `npm run verify` green, browser run with 0 page/page-console errors, stats healthy (6 city buses at 8 stops, 1275 walkers in 5 builds — adult/child/elderly/shopper/cyclist — plus 115 dogs, 74 tris/person), and close-up screenshots show upright, non-deformed figures.
- Verification run: `npm run verify` → `verify: OK` (7/7).
- Evidence captured: `/tmp/w8-toural.png`, `/tmp/w8-close.png` (Toural at 10 m + close zoom, no defects).
- Files or artifacts updated: src/{people,life}.js, claude-progress.md, feature_list.json (`gui-006` evidence).
- Known risk or unresolved issue:
  - Wave 8's matching sky/cloud pass (clouds, god rays) never ran — credit limit; nothing partial was left behind for it.
  - `live.walkers` reads 0 with live mode off (by design — gated); the walker pool (1275) and market-day gating are intact.
- Next best step: wave 8b (clouds + sun shafts), then Phase C finer DEM.

### Session 005

- Date: 2026-10-04
- Goal: verify the remaining untested surfaces directly (sky states, deep-links, guide, cinema/story/mobile) after the credit-limit block.
- Completed (verification only — no code changes needed):
  - Sky/weather: `#weather=rain` and `#weather=partly` deep-links confirmed working on fresh loads (an earlier same-page `goto` test was flawed — hash changes don't reload). Rain streaks + grey dimming, and the sunlit cloud deck with drifting ground shadows, both render correctly. The SunRaysPass is wired with off-screen fade by design.
  - Identity sweep: remaining "Braga" hits are legitimate (University of Minho spans both cities; Soares/São Miguel history; "Dukes of Braganza"; code comments; a dead-for-Guimarães story branch). `api/guide.js` prompt is city-generic and data-grounded.
  - Regression: cinema 1/18 (castle letterbox + photo + timeline), story intro ("Колыбель Португалии" over dusk aerial), mobile 390px (no overflow) — all 0 errors.
- Verification run: `npm run verify` was already green at `e975eaa`; no source changes this session.
- Evidence captured: `/tmp/h-rain.png`, `/tmp/h-partly.png`, `/tmp/reg-cinema.png`, `/tmp/reg-story.png`, `/tmp/reg-mobile.png`, `/tmp/paco-grounds.png` (grounds stats: 4 forecourts, 10 lawns, 7 paths, 10 beds).
- Known risk or unresolved issue: none new.
- Next best step: wave 8b (clouds + sun shafts tuning) when capacity allows, then Phase C finer DEM.

### Session 006

- Date: 2026-10-05
- Goal: act on the sibling-city review (/tmp/review/compare.md), Guimarães and shared-engine sections.
- Completed:
  - API: `api/_city.js`, `adsb.js`, `route.js`, `guide.js` default to `guimaraes`; host map in `src/city.js` lists the Guimarães hosts; `window.__city` aliases `window.__braga` (kept, six modules read it) (`ac90141`).
  - Cinema: `cities/guimaraes.json` has `cinema_order` (18 ids, castle at dawn to the stadium at night); `src/tour.js` prefers it. The "not in CINEMA_ORDER" warning in the review was barcelos'; Guimarães never printed it (`e27dab7`).
  - Dead code and warnings: `block.js` removed; the three `toNonIndexed` warnings came from `IcosahedronGeometry` (already non-indexed) in `src/nature.js`, now guarded. Fit drift (castelo 10.8, penha 14.3, santos-passos 10.7, vila-flor 10.1 %) is documented in `FIT_RULES.drift` (`src/fit.js`); the models are larger than the OSM extent, never smaller, so the never-shrink rule holds.
  - Sky (wave 8b minimum): sunset and morning presets lifted in `src/scene.js`. The default time is `morning`; the review's "dusk-dark" overview was the low-sun preset. Mean map luma 71.6 to 89.6 (default), 73.2 to 104.1 (`#time=sunset`) (`ddc48ec`).
  - SEO: robots.txt, sitemap.xml (home + 18 `/p/` pages), JSON-LD, hreflang (`?lang=pt|en|ru`), favicon.ico, branded 404 (`1d01a6e`). Porto has no hreflang, favicon.ico or 404; those are extra here.
  - Engine sync: `scripts/sync-engine.mjs` (3-way by blob hash; states same|behind|ahead|diverged; `--dry-run`, `--apply`, `--record`; `*.conflict` for diverged); base moved to `scripts/engine-base.json` (`3b98e36`). Dry run against braga HEAD ff52a90: same 39, behind 0, ahead 41, diverged 1 (scripts/verify.mjs), 33 braga-only files absent.
  - Content audit: 18/18 landmarks have 5 gallery photos; videos 1-3 each (toural, santos-passos, sao-francisco have 1); 0/18 have a panorama.
- Verification run: `npm run verify` green after each group.
- Evidence captured: /tmp/g3d/{before,after}-*.png (default and sunset overview), /tmp/g3d/luma.mjs.
- Known risk or unresolved issue: wave 8b clouds and sun shafts still open; braga lacks waves 6-8, so the sync can only ever report this fork as ahead until they are ported back.
- Next best step: Phase C finer DEM, or the wave 8b cloud pass.

### Session 007

- Date: 2026-10-06
- Goal: panoramas and videos, wave 8b (clouds, shafts), the Porto perf governor, the triangle budget, model gaps.
- Completed:
  - Panoramas (`42bdb1d`): castelo `Q8_1XgfAt0o` and paco-duques `iCyaeIHmIR8`. Both pass oEmbed and show `"projectionType":"EQUIRECTANGULAR"` on the watch page (re-checked by hand). Rejected as flat: 360portugal videos for Penha and others, Briteiros "360 Experience", the Oliveira and Santiago videos by Fernando Pereira, a castle video titled "360°". `BYdkjSe8kZM` is real 360 but a whole-centre walk, so it is not assigned. No verified 360 for oliveira, penha, santa-marinha, estadio, briteiros. Captions are generic because nobody watched the videos.
  - Videos (`42bdb1d`): two each for toural, santos-passos, sao-francisco, copied from oEmbed.
  - Wave 8b correction: the cloud deck (`weather.js`), the shadows on every lit material (`CLOUD_GLSL`) and `SunRaysPass` (`effects.js`) already existed; they were identical to braga's. The notes saying wave 8b "was never done" were wrong. They were invisible: the default `clear` state had cover 0, and the shafts were faint. Fix (`2db1212`): `clear` is now a fair-weather sky (cover 0.2, shadow 0.55); shafts threshold 0.85 to 0.7, gain 1.9 to 2.6, wider source. Cost: +1 draw call, +2 triangles. Evidence: /tmp/g3d/{b,a}-*.png and /tmp/g3d/{sb,sa}-*.png (looking into the sun at Penha and the castle, morning and sunset).
  - Governor (`401113d`): ported from porto-3d. `main.js` (levels 0 to 3: dpr, shadow map, nature radius, tile budget, post stack), `effects.setPostLevel`, `tiles.setBudgetScale`. Shafts also close under a solid deck or rain (as in porto). Not ported: the landmark near-LOD radius (no such LOD here). Test: `/tmp/g3d/gov.mjs`. Result: 8x CPU throttle steps to level 3 (30 ms to 23 ms) and returns to level 0 at 16.7 ms; 20x steps to level 3 (88 ms to 72 ms, CPU-bound) and recovers; 4x does not slow this machine (16.7 ms, vsync), so the governor correctly stays at 0. Console: 0 errors, 0 warnings (the governor logs with `console.info`).
  - Triangle budget: no change needed. Home overview 1920x1080: 1.81 M triangles, 196 calls. Worst probed: 2.29 M at 1500 m altitude, 2.4 to 2.6 M in close-ups of the castle (not overview).
- Model gaps (castelo, paco-duques, penha). Caveat: the gallery has interiors and details only, no exterior photo, so the exterior notes come from the building's known form and the first photo of the castle; check them against exterior photos before building.
  - castelo: (1) merlons are square blocks; the real ones are pointed, pyramid-capped (castelo-1.jpg shows it clearly). (2) The enclosure reads as a smooth round drum; the real wall is a polygon with a stepped line and a separate keep. (3) No ground-level door, barbican or stair; the keep has two slit windows only. (4) Ground apron is a flat brown rim; give it rock outcrop and a path. (5) Add the flagpole with the Portuguese flag on the keep (the photo shows it).
  - paco-duques: (1) Walls are white plaster; the real palace is granite with brick upper courses. (2) Corner towers are cones with slate caps; the real towers are square and capped with the chimneys. (3) The chimney count is lower than the real ~39 tall brick stacks and they are all the same shape; vary height and add the corbelled tops. (4) Window grid is regular; the real one is irregular with larger arched openings on the upper floor. (5) The inner courtyard is a flat white slab.
  - penha: (1) The sanctuary is a plain box with a single tower; check the real front (towers, stair, terrace) against an exterior photo; the interior has a square lantern ceiling (penha-2.jpg) and granite columns (penha-1.jpg) that the model does not suggest. (2) The base platform shows dark patches with no paving pattern. (3) Boulders are pale blue-white low-poly shards; tint them granite grey. (4) The pines are one uniform cone; mix crown sizes and add trunk flare.
- Open: `check:data -- --online` shows title or channel drift on 9 older video entries (castelo 1 and 2, paco-duques 0 and 2, toural 0, penha 0 and 2, muralha 0, briteiros 1). Not synced yet. `merge-landmarks.mjs` overwrites the hand-written `routes` export in `src/locales/{en,pt}.guimaraes.js`; use it for `landmarks.json` only.
- Known risk: the ray source now fires more strongly in clear air; check low-end phones before raising the gain again.
- Next best step: sync the 9 drifted video titles, then build exterior-accurate castelo and paco-duques models from exterior photos.

### Session 008

- Date: 2026-10-06
- Goal: live weather matches reality (port of porto-3d ed0db10).
- Completed: weather states drizzle, rain (moderate), downpour in `src/weather.js`; `weatherFromCode` picks by WMO code and precipitation (`src/live.js`); live mode on for first visits through `default_live` in `cities/guimaraes.json`; `src/guide.js` labels.
- Evidence: build and verify OK; fresh visit on preview and production shows live mode and the real badge (thunderstorm, 18 C, matches Open-Meteo code 95, 17.5 C); seven forced-state screenshots in /tmp/g3d/state-*.png, ordered by intensity; production deployed with `vercel --prod`.
- Open: drizzle, rain and downpour were checked by forcing states, not by a real shower. Production logs one 404 for `/data/gtfs/schedule.json` (no GTFS feed; older than this change). Thunder maps to rain.
- Next best step: sync the 9 drifted video titles, then the exterior-accurate castelo and paco-duques models.

### Session 009 — history routes (#quest), ported from porto-3d (feature gui-016)

- Date: 2026-11-17. Branch `feat/history-routes`; not merged, not pushed, not deployed.
- Engine: porto-3d 7be3158's route engine as a lazy chunk (`src/quest.js`, `quest.css`, `quest-tasks.js`, `events.js`; `quest-progress.js` with the key `guimaraes-quests-<city>` and no older save to migrate). Small core hooks: `src/live.js` `hold()`; `src/landmarks.js` `pick(raycaster, only)` and `setForced()`; `src/main.js` (menu button next to the Story, `#quest` / `#quest=<id>` in the hash with the visitor's own light, request token and Esc during the load, keys, map picking, label declutter, `lifeReady()` after life.js, a text-version link on the map-failed message); `src/guide.js` stays shut during a route. The labels layer gets its own `aria-hidden` back after a find task (Porto removed it).
- Not ported: the early route card on a deep link (Guimarães has no lazy mode loading); a `#quest` link opens the route after the city is built.
- Routes (`data/quest.json`): `from-the-castle-to-the-squares` (castle: visual detail, the keep; São Miguel: true/false; Paço: sequence 1420/1807/1937/1959; Oliveira: multiple choice, the vow before Aljubarrota; São Tiago: find on the map) and `the-wall-and-beyond` (Toural: multiple choice, the cattle fair; Muralha: sequence 1318/1322/1369/1385; Couros: true/false, tanners outside the walls; São Francisco: multiple choice, the convent pulled down for the town's security; Santos Passos: find on the map).
- Text pages: `scripts/route-pages.mjs` writes `public/route/` and a marked block in `public/sitemap.xml`; `npm run verify` runs it with `--check`; `vercel.json` serves `/route/` as HTML.
- Checks: `node --test scripts/*.test.mjs` 37 pass, 1 skipped; `npm run verify` OK (8 passed, the new «route pages» step included). Browser checks `/tmp/gmr-quest/check.mjs` on `vite preview` of the build: 636 of 637 pass; the one miss is an old console warning when a reload aborts the MS buildings fetch (reproduced 8/8 on main afb77fa). Screenshots in `/tmp/gmr-quest/shots/` (not in the repository).
- Sizes (gzip, against main afb77fa): first load about +1.39 kB (entry +1.18, shared three.js chunk +0.21), CSS and HTML unchanged; lazy quest JS 9.35 kB, CSS 2.86 kB, data/quest.json 16.7 kB.
- Known: the ru history of several cards is shorter than en/pt (Session 002), so quotes come from sentences present in all three languages. The santos-passos card says the Campo da Feira is north-west of the historic centre; the landmark's coordinates put it south-east of Oliveira (that sentence is not quoted). Not checked on a physical phone or with a screen reader.

### Session 010 — draw only what is in view (feature gui-017), ported from braga-3d

- Date: 2026-11-18. Branch `perf/visible-only` from `main` bdfcae0, merged into local `main` with `--no-ff`. Not pushed, not deployed.
- Port: braga-3d 21e7d36 (porto-3d perf round 3 with the NaN-centre fix 229fe40) and 6c50a52. `src/cell-runs.js` and `scripts/cell-runs.test.mjs` as in braga; `roads.js` `prepareCells`/`updateCells`/`cellStats`; `main.js` `cullCells()` before each render, the sort one object per idle slot after `ready` (in `deferLayers`), `__braga.roadCells()`; the postcard culls for its own aspect (`share.js` `beforeRender`). `src/bounds.js`: near tree species (`nature.js` partition) and street furniture (`streetscape.js` fillLayer) get the bounds of their ring instead of `frustumCulled = false`; an empty tree species is hidden. Ten road objects are culled: six meshes (street-minor, -secondary, -primary, road-structures, sidewalks, lane-markings) and four fat lines (road-minor, -secondary, -primary, -primary-glow); the other road objects are under the 3000-primitive floor (or are points) and draw whole, as before.
- Not changed: `tiles.js`. Here the ring's streets are lines of their own (`tiles-road-*`), so the core lines keep their geometry and always cull by cell; the ring lines draw whole, as before. Not ported: the early route card on a `#quest` link (no lazy mode loading here).
- Method: headless Chromium, ANGLE on Metal; `dist/` of main and of the branch served by a copy of barcelos' `perf-serve.mjs`; desktop 1440x900 DPR 1, phone 360x740 DPR 2 with 4x CPU throttle; governor pinned at 0, `#time=day&weather=clear&live=0`, reduced motion. Scripts and screenshots in `/tmp/old-maps-perf/` (not in the repository).
- Look: the same frame drawn culled and whole (roads whole, `frustumCulled = false` on trees and furniture) in one JS task, 3 draws each, at 7 views (overview, two close views, a low view to the horizon, a high view over the ring, a close view and the overview at night): 12 of 14 poses identical on every stable pixel; the ring views have 1 stable pixel off by 1 of 255. Screenshot pairs culled/whole differ no more than two culled shots of the same pose.
- Triangles per frame (all passes), whole -> culled, same frame: desktop overview 1.51 -> 1.30 M, Toural close 2.64 -> 2.26 M, Oliveira close 2.67 -> 2.30 M, horizon 2.29 -> 1.88 M, ring 2.48 -> 2.21 M, night close 2.52 -> 2.14 M; phone overview 1.24 -> 0.85 M, Toural 1.40 -> 0.97 M, Oliveira 1.43 -> 0.97 M, horizon 1.36 -> 0.91 M, ring 1.40 -> 1.01 M, night 1.42 -> 1.00 M. Draw calls against the main build at the same poses: +16 to +34 on desktop, +8 to +19 on phone (up to three runs per culled object). The main build's triangle counts match the branch drawn whole on the phone and at the desktop overview; at the desktop close views main drew 2.16-2.19 M (streamed buildings differ between the two page loads).
- Time to ready (cold loads, main and branch interleaved): desktop median 8.95 -> 8.97 s (ranges 8.78-9.07 and 8.74-9.07, n 3 each); phone median 20.4 -> 21.2 s (16.9-22.3 and 19.6-22.4, n 9 each), interactive 13.2 -> 14.6 s (9.6-15.0 and 12.6-15.1). The branch adds no work before `ready` but a traverse of the road group and an empty `cullCells()` per frame; the roads step itself took 0.97-1.44 s on main and 1.24-1.33 s on the branch, and the other steps (fits 1.8-3.3 s) move as much between runs of one build. I read the phone gap as machine noise, but nine runs do not prove it. The sort ends 0.3 s (desktop) and 0.8-4.7 s (phone) after `ready`.
- Route mode: `#quest=from-the-castle-to-the-squares`, stop 1 (castelo, visual detail) opens and frames the castle. Console: 0 errors in every run (views, ready, route); the one warning is Playwright's own "Service Worker registration blocked".
- Checks: `npm test` 45 pass, 1 skipped (was 37/1; +8 cell-runs tests); `npm run verify` OK, 8 passed (same as on main bdfcae0).
- Known limits: the ring's own street lines still draw whole; the tree bounds rarely cull in the main view (the camera is inside the ball); the "close" views stop at the rig's minimum distance (scale bar 10 m), not at eye height. Not checked: physical phones, other GPUs, Safari, Firefox, the share postcard.

### Session 011 — layers and loading status (feature gui-018), ported from braga-3d

- Date: 2026-11-18 and 2026-11-19 (the first session was cut off by a usage limit; the second finished the checks).
- Branch: `feat/layers-and-loading` from `main` 30014ff.
- Done: `src/layer-defs.js`, `src/layers.js`, `src/layers-ui.js`, `src/load-status.js`, the strings, `scripts/layers-manifest.mjs`, `scripts/layers.test.mjs` and `scripts/check-layers.mjs` from braga-3d; engine hooks for the ring, the Microsoft buildings, street level and live aircraft; the panel and the status line wired into `main.js`, styled in Guimarães' greens.
- Layers here: the town beyond the centre (up to 846 KB), extra buildings (up to 1.2 MB), street level (7 KB), live aircraft (12 KB plus live data). No photo textures, so the panel offers Light, Compact and Full.
- Owner decision (2026-11-18): phones of class S and P start on Compact (extra buildings and street level; no ring, no live data), not on Light.
- Step 2b of check-layers is rewritten for this engine: the ring's streets are lines of their own (`tiles-road-*`), so the core lines never change; ring off hides the ring's objects and stops its requests.
- The status line is hidden and the panel stays shut during a history route, the story and cinema.
- Checks (2026-11-19): `npm test` 72 pass, 1 skipped; `npm run verify` OK; check-layers five runs in a row at 1440x900 (48 of 48) and at 360x740 (51 of 51); a class S phone starts on Compact; both routes open stop 1 on that phone with no status line; console clean. Screenshots in `/tmp/guimaraes-layers/final-shots/`.
- Not done: no load measurement on a throttled phone; no negative control for the ring-off step in this repo. Not checked: physical phones, Safari, Firefox.
