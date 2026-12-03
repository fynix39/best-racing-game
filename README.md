# Copper Canyon GP — Make the best racing game

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/fynix39/best-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/fynix39/best-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A top-down desert grand prix, built for the
[best racing game bounty](https://make.fun/bounty/best-racing-game-20261202-2000)
on make.fun. Three tracks, six drivers, one canyon champion.

## The game

**Copper Canyon GP** is a complete arcade racer that runs from plain static
files — no build step, no network. Open `game/index.html` in desktop Chrome
(or `node serve.ts` and visit http://localhost:8080) and drive.

- **3 tracks, 3 shapes you remember** — Copper Loop (fast sweepers, one
  hairpin that bites), Switchback Ridge (S-curves and two hairpins — brake
  early or pay), Salt Flat Sprint (long straights and a chicane that decides
  the race).
- **3 cars that play differently** — the Dart turns on a coin but tops out
  early, the Titan is a rocket on the straights that hates corners, the
  Comet sits in between. Each has its own silhouette.
- **6 drivers with names** — Mira "Comet" Voss, Rook Tanaka, Dalia Reyes,
  Otto Brandt, Sable Quinn, and you. The AI rubber-bands so the field stays
  close for a whole race.
- **Systems as gameplay** — drift through corners to charge boost, spend it
  on the straights; orange boost pads fire a burst; slipstream the car ahead
  for a tow; off the asphalt you are slow and dusty.
- **A championship, not a single run** — 3 races, points 10/8/6/4/2/1,
  standings after every race, a champion screen at the end.
- **A full race HUD** — lap counter, position, race time, best lap, a big
  speed readout and a boost meter, all off the road. Countdown lights, final
  lap call, results table, pause and restart.
- **Synthesised sound** — engine hum that follows your speed, drift screech,
  countdown beeps, boost whoosh, finish fanfare. No audio files.

## Controls

| Key | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake / reverse |
| ← → / A D | Steer |
| Space | Boost (when the meter is charged) |
| Enter | Confirm / continue |
| Esc | Pause |
| R | Restart the race |
| M | Mute |

## Layout

- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored make.fun library.
- `game/index.html` — the page; `game/src/` holds one file per job:
  `config.js` (tuning, tracks, cars, drivers), `track.js` (spline geometry),
  `car.js` (physics + AI), `race.js` (race and championship rules),
  `render.js` (canvas drawing), `audio.js` (synthesised sound),
  `input.js` (keyboard), `shots.js` (deterministic screenshot staging),
  `main.js` (game loop), `random.js` (seeded RNG).
- `screenshots/` — 4 real renders of the game's own code (title, race,
  boost, results), taken over CDP at 1280×720.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.
- `serve.ts` — a tiny static server for local play.

## Build it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`out/dossier.json` is byte-identical across runs — the same seed always
builds the same race.
