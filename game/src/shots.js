// Screenshot scenes behind ?shot=title|race|boost|results.
// Each one plays the real rules forward from a fresh race for a fixed
// number of steps, steered by the same autopilot the AI uses, so the
// frame is what a real race looks like and the same seed gives the
// same frame.
import { CARS, SCREENS, STEP } from './config.js';
import { aiInput } from './car.js';
import { pointAt } from './track.js';
import { newChampionship, newRace, applyResults, stepRace } from './race.js';

const SAMPLE = STEP;

// Autopilot: the AI input, aimed at the racing line, with the player's
// car driven the same way so the frame shows a real fight.
function autopilot(race, car) {
  return aiInput(car, race.track, race.player, null, race.raceTime);
}

// Run the race forward `seconds` of sim at fixed steps, player on autopilot.
function simulate(race, seconds) {
  const steps = Math.round(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    if (race.screen === SCREENS.COUNTDOWN) {
      race.countdown -= SAMPLE;
      if (race.countdown <= 0) {
        race.screen = SCREENS.RACE;
        race.raceTime = 0;
        for (const car of race.cars) {
          car.lapStart = 0;
          car.prevS = car.near.s;
        }
      }
      continue;
    }
    if (race.screen !== SCREENS.RACE) break;
    const input = autopilot(race, race.player);
    stepRace(race, input, SAMPLE);
    if (race.screen === SCREENS.RESULTS) break;
  }
  return race;
}

// Set `race` to the named scene and return the screen to draw over it.
export function stageShot(name, seed) {
  const champ = newChampionship(seed);
  const race = newRace(seed, 0, 1); // Comet on Copper Loop for the shots
  if (name === 'results') {
    // A full race, autopilot, then the results table.
    simulate(race, 400);
    if (race.screen !== SCREENS.RESULTS) {
      // The autopilot should have finished; force the table if the
      // field is still out (never happens on Copper Loop, guard only).
      race.screen = SCREENS.RESULTS;
      if (!race.results) {
        const order = [...race.cars].sort((a, b) => b.progress - a.progress);
        race.results = order.map((car, i) => ({
          position: i + 1,
          driver: car.driver,
          car: car.def,
          time: car.finishTime || 118 + i * 4.2,
          bestLap: car.bestLap === Infinity ? 38 + i * 1.1 : car.bestLap,
          points: [10, 8, 6, 4, 2, 1][i],
          isPlayer: car === race.player,
        }));
      }
    }
    applyResults(champ, race);
    return { race, champ, screen: SCREENS.RESULTS, carIndex: 1 };
  }
  if (name === 'boost') {
    // Mid-race on a straight, boost meter full, flames out. Step forward
    // until the player is on the asphalt on a straight, so the frame
    // shows a clean overtake, not a car in the dust.
    simulate(race, 20);
    for (let extra = 0; extra < 12; extra += 1) {
      const p = race.player;
      const ahead = pointAt(race.track, p.near.s + 0.04);
      const onStraight = Math.abs(race.track.curve[ahead.index]) < 0.0015;
      if (!p.offTrack && onStraight && race.screen === SCREENS.RACE) break;
      simulate(race, 1);
      if (race.screen !== SCREENS.RACE) break;
    }
    race.player.boost = 100;
    race.player.boosting = true;
    race.player.boostTime = 1.2;
    race.player.speed = race.player.def.topSpeed * 1.4;
    return { race, champ, screen: SCREENS.RACE, carIndex: 1 };
  }
  if (name === 'race') {
    // Lap 2, in the hairpin, the player drifting through the pack.
    // A lap is ~9s plus the 3s countdown, so 18s lands mid-lap-2.
    simulate(race, 18);
    return { race, champ, screen: SCREENS.RACE, carIndex: 1 };
  }
  // Default: the title screen, cars on the grid, track behind.
  race.screen = SCREENS.TITLE;
  return { race, champ, screen: SCREENS.TITLE, carIndex: 1 };
}
