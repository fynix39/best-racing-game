// Copper Canyon GP — entry point.
// One job: wire input, audio, race and renderer into the game loop,
// and stage a deterministic screenshot when ?shot= is given.
import { CARS, SCREENS, STEP, VIEW } from './config.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { makeRenderer } from './render.js';
import { applyResults, newChampionship, newRace, standings, stepRace } from './race.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const status = document.getElementById('status');

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || 1);

const input = makeInput();
const audio = makeAudio();
const renderer = makeRenderer(canvas);

let champ = newChampionship(seed);
let carIndex = 1; // Comet, the balanced pick
let race = newRace(seed, 0, carIndex);
let selected = 0;
let lastScreen = race.screen;

function announce(text) {
  if (status) status.textContent = text;
}

function startRace() {
  race = newRace(champ.seed + champ.raceIndex * 131, champ.raceIndex, carIndex);
  race.screen = SCREENS.COUNTDOWN;
  audio.ensure();
  audio.countdown();
  announce(`${race.def.name}, race ${champ.raceIndex + 1} of 3. Lights out!`);
}

function onEnter() {
  if (race.screen === SCREENS.TITLE) {
    race.screen = SCREENS.SELECT;
  } else if (race.screen === SCREENS.SELECT) {
    startRace();
  } else if (race.screen === SCREENS.RESULTS) {
    applyResults(champ, race);
    race.screen = champ.finished ? SCREENS.CHAMPION : SCREENS.STANDINGS;
    if (race.screen === SCREENS.CHAMPION) audio.fanfare();
  } else if (race.screen === SCREENS.STANDINGS) {
    if (champ.finished) {
      race.screen = SCREENS.CHAMPION;
    } else {
      startRace();
    }
  } else if (race.screen === SCREENS.CHAMPION) {
    champ = newChampionship(seed + 7);
    race = newRace(champ.seed, 0, carIndex);
    race.screen = SCREENS.TITLE;
  }
}

let accumulator = 0;
let lastTime = 0;
let paints = 0;

function frame(time) {
  const dt = Math.min(0.1, (time - lastTime) / 1000 || 0);
  lastTime = time;

  // Menu keys.
  if (input.consume('enter')) {
    audio.ensure();
    onEnter();
  }
  if (input.consume('escape')) {
    if (race.screen === SCREENS.RACE) race.screen = SCREENS.PAUSE;
    else if (race.screen === SCREENS.PAUSE) race.screen = SCREENS.RACE;
  }
  if (input.consume('restart')) {
    if (race.screen === SCREENS.RACE || race.screen === SCREENS.PAUSE) startRace();
  }
  if (input.consume('mute')) {
    audio.ensure();
    audio.toggleMute();
  }
  if (race.screen === SCREENS.SELECT) {
    if (input.left && !input._leftHeld) { carIndex = (carIndex + CARS.length - 1) % CARS.length; input._leftHeld = true; }
    if (input.right && !input._rightHeld) { carIndex = (carIndex + 1) % CARS.length; input._rightHeld = true; }
    if (!input.left) input._leftHeld = false;
    if (!input.right) input._rightHeld = false;
  }

  // Fixed-step simulation.
  if (race.screen === SCREENS.COUNTDOWN || race.screen === SCREENS.RACE) {
    accumulator += dt;
    while (accumulator >= STEP) {
      accumulator -= STEP;
      const before = race.events.length;
      stepRace(race, input.drive(), STEP);
      // Sound + shake on the events the step produced.
      for (let i = before; i < race.events.length; i += 1) {
        const ev = race.events[i];
        if (ev.type === 'go') audio.beep(880, 0.35);
        if (ev.type === 'pad') {
          if (ev.car === race.player) { audio.whoosh(); renderer.addTrauma(0.18); }
        }
        if (ev.type === 'finish' && ev.car === race.player) audio.fanfare();
      }
      renderer.effects(race);
      const player = race.player;
      audio.setEngine(
        Math.min(1, Math.abs(player.speed) / player.def.topSpeed),
        player.boosting,
        player.drifting,
      );
      audio.drift(player.drifting && Math.abs(player.speed) > 200);
    }
    // Screen changes worth announcing.
    if (race.screen !== lastScreen) {
      lastScreen = race.screen;
      if (race.screen === SCREENS.RESULTS) {
        const pos = race.results.find((r) => r.isPlayer).position;
        announce(`Race over. You finished P${pos}.`);
      }
    }
  }

  renderer.render(race, champ, carIndex, selected);
  paints += 1;
  if (paints === 2) window.__shotReady = true;
  requestAnimationFrame(frame);
}

// Screenshot mode: stage the named scene once, render it, and stop the
// interactive loop — the frame is the shot, byte-stable for its seed.
// A few effect passes first, so boost flames and drift smoke are in frame.
if (shotName) {
  const staged = stageShot(shotName, seed);
  race = staged.race;
  champ = staged.champ;
  carIndex = staged.carIndex;
  renderer.effects(race);
  renderer.effects(race);
  renderer.effects(race);
  renderer.render(race, champ, carIndex, selected);
  renderer.render(race, champ, carIndex, selected);
  window.__shotReady = true;
} else {
  requestAnimationFrame(frame);
}
