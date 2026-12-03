// Car physics and the AI drivers.
// One job: how a car moves — throttle, steering, drift, boost, off-track —
// and how a computer driver steers it. No race rules here, only motion.
import { RACE } from './config.js';
import { nearestOnTrack, onTrack, pointAt } from './track.js';

export function makeCar(driver, carDef, track, gridSlot, gridTotal) {
  // Grid: two columns behind the start line, staggered, room to breathe.
  const col = gridSlot % 2;
  const row = Math.floor(gridSlot / 2);
  const start = pointAt(track, 0);
  const back = 30 + row * 46;
  const side = (col === 0 ? -1 : 1) * (track.width / 4);
  const nx = -start.ty;
  const ny = start.tx;
  return {
    driver,
    def: carDef,
    x: start.x - start.tx * back + nx * side,
    y: start.y - start.ty * back + ny * side,
    angle: start.angle,
    speed: 0,
    // Velocity direction lags the heading while drifting — that lag IS the drift.
    vx: 0,
    vy: 0,
    steer: 0,
    throttle: 0,
    drifting: false,
    slip: 0,
    boost: 0, // meter 0..100
    boosting: false,
    boostTime: 0,
    padCooldown: 0,
    offTrack: false,
    near: { s: 0, lateral: side, index: 0, dist: 0 },
    lap: 0,
    gate: 0, // next lap gate to cross
    progress: 0, // laps + s, for ranking
    finished: false,
    finishTime: 0,
    bestLap: Infinity,
    lapStart: 0,
    lastLap: 0,
    gridSlot,
    gridTotal,
    // AI only.
    aiTargetSpeed: carDef.topSpeed,
    wobble: 0,
  };
}

// One physics step. `input` is { steer: -1..1, throttle: -1..1, boost: bool }.
export function stepCar(car, input, track, dt, cars) {
  const def = car.def;
  const near = nearestOnTrack(track, car.x, car.y, car.near.index);
  car.near = near;
  car.offTrack = !onTrack(track, near);
  const gripMul = car.offTrack ? RACE.offTrackGrip : 1;
  const accelMul = car.offTrack ? RACE.offTrackDrag : 1;

  // Steering: less bite at very high speed, none at a standstill.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 180);
  const steerRate = def.turn * (0.55 + 0.45 * (1 - Math.min(1, Math.abs(car.speed) / def.topSpeed)));
  car.steer += (input.steer - car.steer) * Math.min(1, dt * 10);
  car.angle += car.steer * steerRate * speedFactor * dt * Math.sign(car.speed || 1);

  // Drift: hard steering at speed breaks the rear loose. The velocity
  // direction lags the heading, the car slides, and the slide fills boost.
  // The threshold is high on purpose: a car only drifts when its driver
  // really throws it into a corner, not on every bend.
  const wantDrift = Math.abs(car.steer) > 0.75 && Math.abs(car.speed) > 240;
  car.drifting = wantDrift;
  if (wantDrift) {
    car.slip = Math.min(1, car.slip + dt * 3);
    car.boost = Math.min(100, car.boost + RACE.driftGain * dt * def.drift);
  } else {
    car.slip = Math.max(0, car.slip - dt * 4);
  }
  const grip = def.grip * gripMul * (1 - car.slip * 0.32);

  // Boost: Space spends the meter for a top-speed multiplier + flames.
  if (input.boost && car.boost > 1 && !car.boosting) {
    car.boosting = true;
    car.boostTime = RACE.boostTime;
  }
  if (car.boosting) {
    car.boost -= RACE.boostDrain * dt;
    car.boostTime -= dt;
    if (car.boost <= 0 || car.boostTime <= 0) {
      car.boosting = false;
      car.boost = Math.max(0, car.boost);
    }
  }

  // Longitudinal: throttle, brake, drag, boost pads, slipstream.
  const topSpeed = def.topSpeed * (car.boosting ? RACE.boostPower : 1);
  let accel = 0;
  if (input.throttle > 0) accel += def.accel * input.throttle * accelMul;
  if (input.throttle < 0) accel += def.brake * input.throttle; // brake / reverse
  // Rolling drag grows with speed; top speed is where drag meets power.
  const drag = 0.00045 * car.speed * Math.abs(car.speed);
  accel -= drag;
  // Slipstream: a car right ahead is a tow.
  if (slipstreaming(car, cars)) accel += RACE.slipstreamBonus;
  car.speed += accel * dt;
  if (car.speed > topSpeed) car.speed = Math.max(topSpeed, car.speed - def.brake * 1.6 * dt);
  if (car.speed < -120) car.speed = -120;
  if (input.throttle === 0 && Math.abs(car.speed) < 6) car.speed = 0;

  // Velocity blends toward the heading at the grip rate — the drift feel.
  // The blend is quick enough that a slide stays a slide, not a departure.
  const hx = Math.cos(car.angle);
  const hy = Math.sin(car.angle);
  const blend = Math.min(1, grip * dt * 2.8);
  car.vx += (hx * car.speed - car.vx) * blend;
  car.vy += (hy * car.speed - car.vy) * blend;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Boost pads on the centreline.
  if (car.padCooldown > 0) car.padCooldown -= dt;
  car.padCooldown = Math.max(0, car.padCooldown);
  return car;
}

// True when another car is directly ahead, close, going the same way.
function slipstreaming(car, cars) {
  if (!cars) return false;
  const hx = Math.cos(car.angle);
  const hy = Math.sin(car.angle);
  for (const other of cars) {
    if (other === car || other.finished) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const d = Math.hypot(dx, dy);
    if (d < RACE.slipstreamRange && d > 10) {
      const along = (dx * hx + dy * hy) / d;
      if (along > 0.86) return true;
    }
  }
  return false;
}

// Gentle bumper-car: push overlapping cars apart so the field never stacks.
export function separateCars(cars) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = (a.def.length + b.def.length) / 2;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const swap = (a.speed + b.speed) / 2;
        a.speed = a.speed * 0.92 + swap * 0.08;
        b.speed = b.speed * 0.92 + swap * 0.08;
      }
    }
  }
}

// The AI: aim at a point ahead on the racing line, brake for the corner
// coming up, and rubber-band to the player so the field stays close.
export function aiInput(car, track, player, rng, time) {
  const def = car.def;
  const near = car.near;
  // Lookahead grows with speed; aim slightly inside on fast corners.
  const look = RACE.aiLookahead * (0.7 + Math.min(1, Math.abs(car.speed) / def.topSpeed) * 0.7);
  const target = pointAt(track, near.s + look / track.total);
  // A touch of wobble so no two drivers take the identical line.
  car.wobble += 0.11;
  const wob = Math.sin(car.wobble + car.gridSlot * 2.1) * 0.10;
  const tx = target.x + -target.ty * wob * track.width * 0.4;
  const ty = target.y + target.tx * wob * track.width * 0.4;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  // Smooth steering: a gentle hand keeps the car on the line; full lock
  // is what throws a car into a drift and off the asphalt.
  const steerGain = car.offTrack ? 2.2 : 1.5;
  const steer = Math.max(-1, Math.min(1, diff * steerGain));

  // Corner speed ahead: brake early (criterion 2) rather than late.
  // The 0.88 margin leaves room for the slide; a car that has to drift
  // to make a corner is already too fast for it.
  let corner = 620;
  for (let d = 40; d <= 320; d += 40) {
    const ahead = pointAt(track, near.s + d / track.total);
    corner = Math.min(corner, ahead.cornerSpeed);
  }
  let targetSpeed = corner * car.driver.skill * 0.82;
  targetSpeed = Math.min(targetSpeed, def.topSpeed * 0.97);
  // Off the asphalt, slow down first so the car can turn back on.
  if (car.offTrack) targetSpeed *= 0.55;
  // Rubber-band: faster when behind the player, slower when ahead.
  if (player && player !== car && !player.finished) {
    const gap = (player.progress - car.progress) * track.total;
    const band = Math.max(-RACE.rubberBand, Math.min(RACE.rubberBand, gap / RACE.rubberRange * RACE.rubberBand));
    targetSpeed *= (1 + band);
  }
  const throttle = car.speed < targetSpeed ? 1 : (car.speed > targetSpeed + 60 ? -0.7 : 0.15);
  // AI spends boost on the straights when the meter is full.
  const boost = car.boost > 85 && Math.abs(car.steer) < 0.3 && corner > 500;
  return { steer, throttle, boost };
}

// Lap gates: crossing the next gate advances the gate counter; crossing
// the start line with every gate done completes a lap. Gates are the three
// checkpoints (0.25 / 0.5 / 0.75); the start line at 0 closes the lap.
export function updateLap(car, track, raceTime) {
  const gates = [0.25, 0.5, 0.75];
  const prevS = car.prevS === undefined ? car.near.s : car.prevS;
  const s = car.near.s;
  const moved = ((s - prevS) % 1 + 1) % 1;
  const crossed = (gate) => {
    if (moved >= 0.5 || moved <= 0) return false;
    const d = ((gate - prevS) % 1 + 1) % 1;
    return d > 0 && d <= moved + 0.001;
  };
  if (car.gate < gates.length && crossed(gates[car.gate])) car.gate += 1;
  // Start line crossed with all gates done = a lap.
  if (car.gate >= gates.length && crossed(0)) {
    const lapTime = raceTime - car.lapStart;
    car.lap += 1;
    car.lastLap = lapTime;
    if (lapTime < car.bestLap) car.bestLap = lapTime;
    car.lapStart = raceTime;
    car.gate = 0;
  }
  car.prevS = s;
  car.progress = car.lap + s;
  return car;
}
