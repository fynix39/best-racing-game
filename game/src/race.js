// Race and championship state.
// One job: the rules of a race — countdown, laps, positions, points —
// and the three-race championship that ties them together.
import { CARS, CHAMPIONSHIP, DRIVERS, LAPS, POINTS, RACE, SCREENS, TRACKS } from './config.js';
import { aiInput, makeCar, separateCars, stepCar, updateLap } from './car.js';
import { buildTrack, padPositions } from './track.js';
import { mulberry32 } from './random.js';

export function newChampionship(seed) {
  return {
    seed,
    raceIndex: 0,
    points: DRIVERS.map(() => 0),
    wins: DRIVERS.map(() => 0),
    finished: false,
  };
}

export function trackDef(raceIndex) {
  const id = CHAMPIONSHIP[raceIndex % CHAMPIONSHIP.length];
  return TRACKS.find((t) => t.id === id);
}

// A fresh race: six cars on the grid, lights about to go out.
export function newRace(seed, raceIndex, carIndex) {
  const def = trackDef(raceIndex);
  const track = buildTrack(def);
  const rng = mulberry32(seed + raceIndex * 7919);
  // Shuffle the AI grid order; the player always starts last (P6) so
  // every race is a fight through the field.
  const order = [1, 2, 3, 4, 5].sort(() => rng() - 0.5);
  const grid = [...order, 0];
  const cars = grid.map((driverIndex, slot) => {
    const driver = DRIVERS[driverIndex];
    const carDef = driverIndex === 0 ? CARS[carIndex] : CARS[driverIndex % CARS.length];
    return makeCar(driver, carDef, track, slot, grid.length);
  });
  const player = cars.find((c) => c.driver.short === 'YOU');
  return {
    seed,
    raceIndex,
    def,
    track,
    pads: padPositions(track),
    cars,
    player,
    screen: SCREENS.COUNTDOWN,
    countdown: RACE.countdown,
    raceTime: 0,
    time: 0,
    lapFlash: 0,
    message: '',
    messageTime: 0,
    finished: false,
    settle: 0,
    results: null,
    events: [],
  };
}

export function rankCars(cars) {
  return [...cars].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    return b.progress - a.progress;
  });
}

export function playerPosition(race) {
  return rankCars(race.cars).indexOf(race.player) + 1;
}

// Step the race one fixed step. `input` is the player's control input.
export function stepRace(race, input, dt) {
  race.time += dt;
  if (race.screen === SCREENS.COUNTDOWN) {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.screen = SCREENS.RACE;
      race.raceTime = 0;
      for (const car of race.cars) {
        car.lapStart = 0;
        car.prevS = car.near.s;
      }
      race.events.push({ type: 'go', time: race.time });
    }
    return race;
  }
  if (race.screen !== SCREENS.RACE) return race;

  race.raceTime += dt;
  const cars = race.cars;
  for (const car of cars) {
    if (car.finished) continue;
    const control = car === race.player
      ? input
      : aiInput(car, race.track, race.player, null, race.raceTime);
    stepCar(car, control, race.track, dt, cars);
    updateLap(car, race.track, race.raceTime);
    // Boost pads: crossing one fires a burst.
    for (const pad of race.pads) {
      const d = Math.hypot(car.x - pad.x, car.y - pad.y);
      if (d < 46 && car.padCooldown <= 0) {
        car.speed += RACE.padBoost;
        car.padCooldown = RACE.padCooldown;
        race.events.push({ type: 'pad', car, time: race.raceTime });
      }
    }
    // A lap completed: flash it, and cheer the final lap.
    if (car === race.player && car.lap > 0 && race.lastLapShown !== car.lap) {
      race.lastLapShown = car.lap;
      race.lapFlash = 1.6;
      if (car.lap === LAPS) {
        race.message = 'FINAL LAP';
        race.messageTime = 2.2;
      }
    }
    if (car.lap >= LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = race.raceTime;
      race.events.push({ type: 'finish', car, time: race.raceTime });
    }
  }
  separateCars(cars);
  if (race.lapFlash > 0) race.lapFlash -= dt;
  if (race.messageTime > 0) race.messageTime -= dt;

  // The player is home: give the field a short while to settle, then
  // fast-forward the rest so the results are real, not projected.
  if (race.player.finished && !race.finished) {
    race.settle += dt;
    const allDone = cars.every((c) => c.finished);
    if (allDone || race.settle > RACE.settleSeconds) {
      fastForward(race);
      race.finished = true;
      race.results = buildResults(race);
      race.screen = SCREENS.RESULTS;
    }
  }
  return race;
}

// Run the unfinished cars forward at big steps until they all finish.
// Deterministic: same seed, same results, every time.
function fastForward(race) {
  let guard = 0;
  while (!race.cars.every((c) => c.finished) && guard < 60 * 240) {
    guard += 1;
    const dt = 1 / 30;
    race.raceTime += dt;
    for (const car of race.cars) {
      if (car.finished) continue;
      const control = aiInput(car, race.track, race.player, null, race.raceTime);
      stepCar(car, control, race.track, dt, race.cars);
      updateLap(car, race.track, race.raceTime);
      if (car.lap >= LAPS && !car.finished) {
        car.finished = true;
        car.finishTime = race.raceTime;
      }
    }
    separateCars(race.cars);
  }
  // Anyone still out after the guard gets their progress order.
  for (const car of race.cars) {
    if (!car.finished) {
      car.finished = true;
      car.finishTime = race.raceTime + (6 - rankCars(race.cars).indexOf(car)) * 0.001;
    }
  }
}

function buildResults(race) {
  const order = rankCars(race.cars);
  return order.map((car, i) => ({
    position: i + 1,
    driver: car.driver,
    car: car.def,
    time: car.finishTime,
    bestLap: car.bestLap,
    points: POINTS[i],
    isPlayer: car === race.player,
  }));
}

// Apply a finished race to the championship standings.
export function applyResults(champ, race) {
  for (const row of race.results) {
    const idx = DRIVERS.indexOf(row.driver);
    champ.points[idx] += row.points;
    if (row.position === 1) champ.wins[idx] += 1;
  }
  champ.raceIndex += 1;
  if (champ.raceIndex >= CHAMPIONSHIP.length) champ.finished = true;
  return champ;
}

export function standings(champ) {
  return DRIVERS.map((driver, i) => ({
    driver,
    points: champ.points[i],
    wins: champ.wins[i],
  })).sort((a, b) => b.points - a.points || b.wins - a.wins);
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}
