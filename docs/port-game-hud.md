# Port plan: Braga game layer and HUD

Goal: guimaraes-3d gets the street game and the new HUD from braga-3d. Source of
truth is braga-3d `origin/main` (3c38b49, 2026-12-18). The model is the earlier
port to porto-3d (`docs/port-game-hud.md` there). Guimarães last changed its
engine on 2026-11-22, so this port takes only what its engine can carry.

## What comes over

- Game: `src/game.js`, `game-hud.js`, `game-audio.js`, `game-progress.js`,
  `game-vfx.js`, `game.css`, `scripts/game-vfx.test.mjs`. Storage keys are
  `guimaraes-game-*`. `net-adapt.js` is not ported; `game-audio.js` reads the
  connection hint itself.
- HUD shell: `src/hud.js`, `hud-core.js`, `hud.css`, `hud-map.css`,
  `scripts/hud-core.test.mjs`. Key `guimaraes-hud-v1`. `cities/guimaraes.json`
  sets `hud_default` and `phone_default`; `?hud=1` and `?phone=1` opt out.
- Phone map screen: `src/phone-v2.js`, `phone-v2.css`. The Walk, Learn and
  Offline tabs hide because their buttons do not exist here; the third tab
  starts the game.
- Newest Braga flight: `src/fly-math.js` and its test, `FLY_GAME` and the roof
  floor in `src/camera.js`, the touch pad input in `src/fly.js`, left-drag
  turning in place.
- Braga's HUD layout fixes (#22): clue wrap with the panel open, intro sheet
  height, finale objective line, labels kept under the clue bar.
- `src/scene.js`: the fog-of-war shroud (uniforms, fog chunk, `createShroud`).
  `src/ui.js`: `setToastSink`. `src/main.js`: HUD boot, game mode, `#game`, the
  Game button, phone screen. `src/locales/ui.js`: the HUD and game strings in
  pt-PT and en.
- `scripts/check-hud.mjs`: states map, map-place, game.
- `scripts/game-data.test.mjs`: checks `data/game.json` against the repo data.

## What stays off

- Walk mode (Guimarães has no `walk.js`), so the walk HUD, the place chip and
  the walk states in `check-hud.mjs`.
- Braga-only features: the mural and tile art, missions, festas, Caderneta,
  learn, chat, speech, offline pack, calendar, first-run guide, trust pages.

## Guimarães content

`data/game.json` lists six shards, each with `name_pt/en` and `clue_pt/en`.
Five sit over landmarks of `data/landmarks.json` (Castelo, Paço dos Duques,
Largo da Oliveira, Torre da Alfândega, Penha). One sits over Pastelaria
Conchinha, a point of `data/pois.json` (id `n3612819049`), which the game
accepts through `lat` and `lon` instead of `landmark_id`. Every clue comes from
the landmark text in `src/locales/*.guimaraes.js` or from `pois.json`. A reader
in Russian gets the landmark's own name and first sentence. The shard tile is
the lettered placeholder; the finale shows the score only.

## Proof

`npm test`, `npm run verify`, `node scripts/check-hud.mjs`, then Playwright on a
built preview at 390x844 and 1440x900: map, game intro, flying, finale.
