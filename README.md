# Starlight Cartographer

![make.fun bounty](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/GentleAssassin/starlight-cartographer/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/GentleAssassin/starlight-cartographer/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

An original space exploration game, built for the [make.fun "Make the best space exploration game" bounty](https://make.fun/bounty/best-space-exploration-game-20261204-1200) ($175 pot, 50 paid places).

Pilot the survey ship **Starlight Cartographer** across a procedurally generated
star sector. Visit planets and anomalies, hold steady and scan them to chart the
sector, and collect Helium-3, exotic matter, survey data and relic tech along the
way. Every find lands in the discovery log and pays credits. Fuel is always
ticking down, asteroids hurt, and solar flares burn anything caught out in the
open — shelter in a planet's shadow. Chart all 8 sites to complete the survey;
run out of fuel adrift, or lose your hull, and the survey is lost.

## How to run

No build step, no network: the game is plain static files under `game/`.

```sh
node serve.ts
# then open http://localhost:8080 in a desktop browser
```

Or serve `game/` with any static file server and open `index.html`.

## Controls

| Input | Action |
| --- | --- |
| WASD / Arrow keys | Thrust |
| E or Space (hold) | Scan a nearby site (ship must be slow and close) |
| Click a planet / anomaly | Set it as the nav target (the ship steers there and auto-scans) |
| Click elsewhere | Clear the nav target |
| P / Esc | Pause / resume |
| R | Restart the survey |
| M | Mute / unmute |

## Screenshots

The cover and gameplay shots live in `screenshots/` (taken from the game's own
code in a browser at 1000x760):

- `1-start.jpg` — title screen, goal and controls
- `2-play.jpg` — mid-survey flight with the HUD, discovery log and star map
- `3-scan.jpg` — scanning The Veiled Nebula
- `4-win.jpg` — the completed survey

## Self-tests

Open `?test=1` in the browser: the built-in suite drives the real game rules
(movement, fuel use, scanning, win/lose detection, flares) and reports pass/fail
on screen and in the console.

`?screen=start|play|scan|win|lose` (with `&seed=N`) stages each screen
deterministically for screenshots.

## Layout

- `game/index.html` — the page; `game/src/` — the game's own source, one job per file:
  `config.js` (tuning), `random.js` (seeded RNG), `world.js` (rules and state),
  `input.js` (keyboard + mouse), `render.js` (canvas drawing and screens),
  `shots.js` (screenshot scenes), `tests.js` (self-tests), `sound.js`
  (synthesized Web Audio sounds), `main.js` (boot and the game loop)
- `main.ts` — the make.fun hand-in program (copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json`)
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
- `screenshots/` — the entry's screenshots; `shots.json` records each one's query
- `serve.ts` — a tiny static server for local play

## License

MIT — see [LICENSE](LICENSE).
