[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/zxl17608942038-debug/house-curling-makefun/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/zxl17608942038-debug/house-curling-makefun/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

# House Curling

An original top-down curling game for the browser, built for a make.fun bounty. You throw the red stones against a computer yellow team over four ends, six stones a side per end. The team closest to the button scores; the hammer passes to the team that did not score, and a blank end keeps it where it was.

![Aim the first stone](screenshots/1-aim.jpg)

## How to play

- **Aim** with the mouse or the arrow keys. The dotted line predicts where the stone will come to rest, curl included.
- **Curl**: Q / E (or A / D) chooses which way the stone bends.
- **Power**: hold SPACE or the mouse button, release to throw. The power bar marks draw weight and takeout weight.
- **Sweep**: while your stone slides, hold S, hold the mouse button, or scrub the mouse fast. Sweeping carries the stone further and holds it straighter — the brush trail shows it working.
- Stones that leave the sheet, cross the back line, or stop short of the far hog line untouched are removed. Elastic collisions make takeouts and raises real shots.
- **M** mutes the synthesised ice hiss, granite clicks and scoring chime. **R** restarts the match.

The computer draws to the button or takes out your best stone, with human-sized aiming error — and it sweeps, too.

## Run

The game is plain static files with no build step and no network requests:

```sh
cd game
python3 -m http.server 8080
# open http://localhost:8080
```

Deterministic scenes for screenshots live at `?shot=start`, `?shot=play`, `?shot=end` and `?shot=final`.

To hand the entry in the make.fun way:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored library in `vendor/`.

Physics and scoring are pure ES modules (`game/src/physics.js`, `game/src/scoring.js`) that also import cleanly in Node for headless tests.

Built for the make.fun bounty: https://make.fun/bounty/best-curling-game-20261228-2125
