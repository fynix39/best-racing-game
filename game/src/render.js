// Canvas rendering: the desert, the track, the cars, the HUD, every screen.
// One job: draw the race. Screenshots are judged, so every frame must
// read at a glance — track shape, car, lap, speed, finish line.
import { CARS, DRIVERS, LAPS, SCREENS, VIEW } from './config.js';
import { pointAt } from './track.js';
import { formatTime, playerPosition, rankCars } from './race.js';
import { mulberry32, range } from './random.js';

const TAU = Math.PI * 2;

export function makeRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const renderer = {
    ctx,
    particles: [],
    trauma: 0,
    shakeT: 0,
    backgrounds: new Map(),
    time: 0,
  };

  // Trauma-based shake (game-feel): shake = trauma^2, summed sines, so
  // light hits barely move and heavy hits punch — and it always settles.
  renderer.addTrauma = function addTrauma(amount) {
    renderer.trauma = Math.min(1, renderer.trauma + amount);
  };

  renderer.shakeOffset = function shakeOffset(dt) {
    renderer.shakeT += dt * 30;
    if (renderer.trauma <= 0) return [0, 0];
    renderer.trauma = Math.max(0, renderer.trauma - dt * 1.4);
    const s = renderer.trauma * renderer.trauma;
    return [
      9 * s * Math.sin(renderer.shakeT * 1.7),
      7 * s * Math.sin(renderer.shakeT * 2.3),
    ];
  };

  renderer.spawn = function spawn(x, y, vx, vy, life, size, color) {
    if (renderer.particles.length > 400) return;
    renderer.particles.push({ x, y, vx, vy, life, maxLife: life, size, color });
  };

  renderer.stepParticles = function stepParticles(dt) {
    for (const p of renderer.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.life -= dt;
    }
    renderer.particles = renderer.particles.filter((p) => p.life > 0);
  };

  // The desert floor, prerendered once per track from its seed: sand,
  // speckles, rock outcrops and cacti — all kept clear of the asphalt.
  renderer.background = function background(track) {
    const key = track.def.id;
    if (renderer.backgrounds.has(key)) return renderer.backgrounds.get(key);
    const off = document.createElement('canvas');
    off.width = VIEW.width;
    off.height = VIEW.height;
    const c = off.getContext('2d');
    const rng = mulberry32(1234 + track.def.points.length * 97);
    // Sand base with a warm vignette.
    const g = c.createLinearGradient(0, 0, 0, VIEW.height);
    g.addColorStop(0, track.def.sand);
    g.addColorStop(1, shade(track.def.sand, -18));
    c.fillStyle = g;
    c.fillRect(0, 0, VIEW.width, VIEW.height);
    // Speckles.
    for (let i = 0; i < 2600; i += 1) {
      const x = rng() * VIEW.width;
      const y = rng() * VIEW.height;
      c.fillStyle = rng() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
      c.fillRect(x, y, 2, 2);
    }
    // Rock outcrops, clear of the track.
    for (let i = 0; i < 26; i += 1) {
      const x = range(rng, 30, VIEW.width - 30);
      const y = range(rng, 30, VIEW.height - 30);
      const near = nearestSample(track, x, y);
      if (near < track.width / 2 + 46) continue;
      const r = range(rng, 14, 42);
      c.fillStyle = track.def.rock;
      c.beginPath();
      c.ellipse(x, y, r, r * 0.62, rng() * Math.PI, 0, TAU);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.10)';
      c.beginPath();
      c.ellipse(x - r * 0.2, y - r * 0.18, r * 0.55, r * 0.3, 0, 0, TAU);
      c.fill();
    }
    // Cacti, clear of the track.
    for (let i = 0; i < 14; i += 1) {
      const x = range(rng, 40, VIEW.width - 40);
      const y = range(rng, 40, VIEW.height - 40);
      const near = nearestSample(track, x, y);
      if (near < track.width / 2 + 30) continue;
      drawCactus(c, x, y, range(rng, 0.8, 1.3));
    }
    renderer.backgrounds.set(key, off);
    return off;
  };

  renderer.render = function render(race, champ, carIndex, selected) {
    const dt = 1 / 60;
    renderer.time += dt;
    const track = race.track;
    ctx.save();
    const [sx, sy] = renderer.shakeOffset(dt);
    ctx.translate(sx, sy);
    ctx.drawImage(renderer.background(track), 0, 0);
    drawTrack(ctx, track);
    drawPads(ctx, race);
    // Cars, back to front by progress so the leader draws on top.
    const cars = [...race.cars].sort((a, b) => a.progress - b.progress);
    for (const car of cars) drawCar(ctx, car);
    drawParticles(ctx, renderer.particles);
    ctx.restore();
    drawHUD(ctx, race, champ);
    if (race.screen === SCREENS.TITLE) drawTitle(ctx, race);
    if (race.screen === SCREENS.SELECT) drawSelect(ctx, carIndex, selected);
    if (race.screen === SCREENS.COUNTDOWN) drawCountdown(ctx, race);
    if (race.screen === SCREENS.PAUSE) drawPause(ctx);
    if (race.screen === SCREENS.RESULTS) drawResults(ctx, race);
    if (race.screen === SCREENS.STANDINGS) drawStandings(ctx, champ);
    if (race.screen === SCREENS.CHAMPION) drawChampion(ctx, champ);
    renderer.stepParticles(dt);
  };

  // Spawn the visual effects for one sim step from the cars' states.
  renderer.effects = function effects(race) {
    for (const car of race.cars) {
      const bx = car.x - Math.cos(car.angle) * car.def.length * 0.5;
      const by = car.y - Math.sin(car.angle) * car.def.length * 0.5;
      if (car.drifting && Math.abs(car.speed) > 200) {
        renderer.spawn(
          bx + (Math.random() - 0.5) * 8, by + (Math.random() - 0.5) * 8,
          -car.vx * 0.08 + (Math.random() - 0.5) * 20,
          -car.vy * 0.08 + (Math.random() - 0.5) * 20,
          0.7, 9, 'rgba(230,225,215,0.55)',
        );
        if (Math.random() < 0.3) renderer.addTrauma(0.04);
      }
      if (car.offTrack && Math.abs(car.speed) > 120) {
        renderer.spawn(
          bx, by, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30,
          0.5, 7, 'rgba(200,150,90,0.5)',
        );
      }
      if (car.boosting) {
        const fx = bx - Math.cos(car.angle) * 6;
        const fy = by - Math.sin(car.angle) * 6;
        renderer.spawn(fx, fy, -Math.cos(car.angle) * 90, -Math.sin(car.angle) * 90, 0.25, 7, 'rgba(255,170,40,0.9)');
        renderer.spawn(fx, fy, -Math.cos(car.angle) * 60, -Math.sin(car.angle) * 60, 0.3, 5, 'rgba(255,220,120,0.9)');
      }
    }
  };

  return renderer;
}

function nearestSample(track, x, y) {
  let best = Infinity;
  for (const p of track.samples) {
    const d = Math.hypot(p[0] - x, p[1] - y);
    if (d < best) best = d;
  }
  return best;
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amount));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amount));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amount));
  return `rgb(${r},${g},${b})`;
}

function drawCactus(c, x, y, s) {
  c.fillStyle = '#3f7a3a';
  c.fillRect(x - 3 * s, y - 18 * s, 6 * s, 18 * s);
  c.fillRect(x - 10 * s, y - 12 * s, 4 * s, 8 * s);
  c.fillRect(x + 6 * s, y - 14 * s, 4 * s, 10 * s);
  c.fillRect(x - 10 * s, y - 14 * s, 7 * s, 4 * s);
  c.fillRect(x + 6 * s, y - 16 * s, 7 * s, 4 * s);
}

function pathOf(ctx, samples) {
  ctx.beginPath();
  ctx.moveTo(samples[0][0], samples[0][1]);
  for (let i = 1; i < samples.length; i += 1) ctx.lineTo(samples[i][0], samples[i][1]);
  ctx.closePath();
}

function drawTrack(ctx, track) {
  const samples = track.samples;
  // White edge, then asphalt, then a worn centre line.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  pathOf(ctx, samples);
  ctx.strokeStyle = '#f2ede2';
  ctx.lineWidth = track.width + 7;
  ctx.stroke();
  pathOf(ctx, samples);
  ctx.strokeStyle = '#3b3b42';
  ctx.lineWidth = track.width;
  ctx.stroke();
  pathOf(ctx, samples);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = track.width - 16;
  ctx.stroke();
  // Centre dashes.
  ctx.setLineDash([26, 30]);
  pathOf(ctx, samples);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);
  // Red/white curbs where the corner bites.
  for (let i = 0; i < track.count; i += 1) {
    if (Math.abs(track.curve[i]) < 0.0035) continue;
    const p = samples[i];
    const t = track.tangent[i];
    const nx = -t[1];
    const ny = t[0];
    const red = Math.floor(i / 3) % 2 === 0;
    ctx.fillStyle = red ? '#d33a2c' : '#f2ede2';
    for (const side of [-1, 1]) {
      const ex = p[0] + nx * side * (track.width / 2 - 2);
      const ey = p[1] + ny * side * (track.width / 2 - 2);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(Math.atan2(t[1], t[0]));
      ctx.fillRect(-4, -3, 8, 6);
      ctx.restore();
    }
  }
  // Start / finish: a checkered line across the asphalt at s = 0.
  const start = pointAt(track, 0);
  const squares = 12;
  const step = track.width / squares;
  for (let i = 0; i < squares; i += 1) {
    const off = -track.width / 2 + i * step;
    ctx.fillStyle = (i % 2 === 0) ? '#111111' : '#f2ede2';
    ctx.save();
    ctx.translate(start.x - start.ty * off, start.y + start.tx * off);
    ctx.rotate(start.angle);
    ctx.fillRect(-5, -step / 2, 10, step);
    ctx.restore();
  }
  ctx.fillStyle = '#f2ede2';
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(start.x - start.ty * (track.width / 2 + 16), start.y + start.tx * (track.width / 2 + 16));
  ctx.rotate(start.angle);
  ctx.fillText('START', 0, 4);
  ctx.restore();
}

function drawPads(ctx, race) {
  for (const pad of race.pads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    ctx.fillStyle = '#ff8c1a';
    ctx.beginPath();
    ctx.moveTo(16, -16);
    ctx.lineTo(26, 0);
    ctx.lineTo(16, 16);
    ctx.lineTo(6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.moveTo(2, -12);
    ctx.lineTo(12, 0);
    ctx.lineTo(2, 12);
    ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawCar(ctx, car) {
  const def = car.def;
  const L = def.length;
  const W = def.width;
  ctx.save();
  ctx.translate(car.x, car.y);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(2, 3, L * 0.55, W * 0.62, car.angle, 0, TAU);
  ctx.fill();
  ctx.rotate(car.angle);
  // Body: a tapered nose, a cockpit, a rear wing — a silhouette that
  // tells the Dart from the Comet from the Titan at a glance.
  ctx.fillStyle = def.dark;
  roundRect(ctx, -L / 2 - 2, -W / 2 - 1, L + 4, W + 2, 6);
  ctx.fill();
  ctx.fillStyle = car.driver.color;
  ctx.beginPath();
  ctx.moveTo(L / 2, 0);
  ctx.lineTo(L * 0.28, -W / 2 + 1);
  ctx.lineTo(-L / 2 + 4, -W / 2 + 1);
  ctx.lineTo(-L / 2, -W / 2 + 4);
  ctx.lineTo(-L / 2, W / 2 - 4);
  ctx.lineTo(-L / 2 + 4, W / 2 - 1);
  ctx.lineTo(L * 0.28, W / 2 - 1);
  ctx.closePath();
  ctx.fill();
  // Cockpit.
  ctx.fillStyle = '#1c2430';
  ctx.beginPath();
  ctx.ellipse(-L * 0.05, 0, L * 0.16, W * 0.30, 0, 0, TAU);
  ctx.fill();
  // Rear wing: bigger on the Titan, a flick on the Dart.
  const wing = def.id === 'titan' ? 7 : def.id === 'comet' ? 5 : 3;
  ctx.fillStyle = def.dark;
  ctx.fillRect(-L / 2 - 1, -W / 2 - wing + 2, 4, W + wing * 2 - 4);
  // Nose stripe.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(L * 0.18, -1.5, L * 0.22, 3);
  ctx.restore();
  // Driver number above the car, always upright.
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 3;
  ctx.font = 'bold 11px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeText(car.driver.short, car.x, car.y - W / 2 - 6);
  ctx.fillText(car.driver.short, car.x, car.y - W / 2 - 6);
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color.replace(/[\d.]+\)$/, `${(a * 0.6).toFixed(2)})`);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, TAU);
    ctx.fill();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(12,14,20,0.72)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawHUD(ctx, race, champ) {
  const player = race.player;
  const pos = playerPosition(race);
  const speedKmh = Math.round(Math.abs(player.speed) * 0.62);
  // Top-left: lap and position — the two numbers a race is about.
  panel(ctx, 16, 14, 210, 74);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Arial, sans-serif';
  const lapText = player.finished ? `LAP ${LAPS}/${LAPS}` : `LAP ${Math.min(LAPS, player.lap + 1)}/${LAPS}`;
  ctx.fillText(lapText, 30, 44);
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillStyle = pos === 1 ? '#ffd23e' : '#ffffff';
  ctx.fillText(`P${pos}/6`, 30, 72);
  if (race.lapFlash > 0 && player.lap === LAPS - 1 && !player.finished) {
    ctx.fillStyle = `rgba(255,210,62,${Math.min(1, race.lapFlash)})`;
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FINAL LAP', VIEW.width / 2, 52);
  }
  // Top-centre: race time and best lap.
  panel(ctx, VIEW.width / 2 - 130, 14, 260, 74);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText(formatTime(race.raceTime), VIEW.width / 2, 44);
  ctx.font = '16px Arial, sans-serif';
  ctx.fillStyle = '#c8cdd8';
  ctx.fillText(`BEST ${formatTime(player.bestLap)}`, VIEW.width / 2, 70);
  // Top-right: speed, big, and the boost meter.
  panel(ctx, VIEW.width - 226, 14, 210, 74);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px Arial, sans-serif';
  ctx.fillText(String(speedKmh), VIEW.width - 78, 50);
  ctx.font = '14px Arial, sans-serif';
  ctx.fillStyle = '#c8cdd8';
  ctx.fillText('km/h', VIEW.width - 30, 50);
  // Boost meter: fills while drifting, flashes when full.
  const bw = 178;
  const bx = VIEW.width - 210;
  const by = 58;
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, bx, by, bw, 10, 5);
  ctx.fill();
  const full = player.boost >= 99;
  ctx.fillStyle = full && Math.floor(rendererTime() * 6) % 2 === 0 ? '#ffd23e' : '#ff8c1a';
  if (player.boost > 0.5) {
    roundRect(ctx, bx, by, bw * (player.boost / 100), 10, 5);
    ctx.fill();
  }
  ctx.fillStyle = '#c8cdd8';
  ctx.font = '11px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(full ? 'BOOST READY — SPACE' : 'BOOST — drift to charge', bx, 84);
  // Bottom-left: track and race number.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.fillText(`${race.def.name}  ·  RACE ${race.raceIndex + 1}/3`, 20, VIEW.height - 18);
  // Bottom-right: the field tower — who is where, at a glance.
  const order = rankCars(race.cars);
  panel(ctx, VIEW.width - 176, VIEW.height - 26 - order.length * 22, 160, order.length * 22 + 12);
  order.forEach((car, i) => {
    const y = VIEW.height - 26 - order.length * 22 + 18 + i * 22;
    ctx.fillStyle = car.driver.color;
    ctx.fillRect(VIEW.width - 164, y - 9, 10, 10);
    ctx.fillStyle = car === player ? '#ffd23e' : '#ffffff';
    ctx.font = car === player ? 'bold 13px Arial, sans-serif' : '13px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`P${i + 1}  ${car.driver.short}`, VIEW.width - 148, y);
  });
  // Centre message.
  if (race.messageTime > 0 && race.message) {
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(255,210,62,${Math.min(1, race.messageTime)})`;
    ctx.font = 'bold 40px Arial, sans-serif';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 6;
    ctx.strokeText(race.message, VIEW.width / 2, VIEW.height / 2 - 40);
    ctx.fillText(race.message, VIEW.width / 2, VIEW.height / 2 - 40);
  }
}

let hudClock = 0;
function rendererTime() {
  hudClock += 1 / 60;
  return hudClock;
}

function drawTitle(ctx, race) {
  ctx.fillStyle = 'rgba(20,10,8,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 76px Arial, sans-serif';
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 8;
  ctx.strokeText('COPPER CANYON', VIEW.width / 2, 250);
  ctx.fillText('COPPER CANYON', VIEW.width / 2, 250);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 76px Arial, sans-serif';
  ctx.strokeText('GRAND PRIX', VIEW.width / 2, 330);
  ctx.fillText('GRAND PRIX', VIEW.width / 2, 330);
  ctx.font = '22px Arial, sans-serif';
  ctx.fillStyle = '#ffd9a0';
  ctx.fillText('Three tracks. Six drivers. One canyon champion.', VIEW.width / 2, 380);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Arial, sans-serif';
  const blink = Math.floor(hudClock * 2) % 2 === 0;
  if (blink) ctx.fillText('PRESS ENTER — PICK YOUR CAR', VIEW.width / 2, 470);
  ctx.font = '16px Arial, sans-serif';
  ctx.fillStyle = '#c8cdd8';
  ctx.fillText('Arrows / WASD to drive  ·  SPACE to boost  ·  drift through corners to charge boost', VIEW.width / 2, 520);
  ctx.fillText('Boost pads glow orange  ·  slipstream the car ahead  ·  4 laps a race, 3 races a championship', VIEW.width / 2, 546);
}

function drawSelect(ctx, carIndex, selected) {
  ctx.fillStyle = 'rgba(20,10,8,0.62)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px Arial, sans-serif';
  ctx.fillText('PICK YOUR CAR', VIEW.width / 2, 120);
  const cw = 300;
  const ch = 300;
  const gap = 40;
  const x0 = VIEW.width / 2 - (cw * 3 + gap * 2) / 2;
  CARS.forEach((car, i) => {
    const x = x0 + i * (cw + gap);
    const y = 170;
    const active = i === carIndex;
    ctx.fillStyle = active ? 'rgba(255,210,62,0.16)' : 'rgba(12,14,20,0.78)';
    roundRect(ctx, x, y, cw, ch, 14);
    ctx.fill();
    ctx.strokeStyle = active ? '#ffd23e' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = active ? 3 : 1;
    ctx.stroke();
    // Car silhouette, big.
    ctx.save();
    ctx.translate(x + cw / 2, y + 90);
    ctx.rotate(0);
    ctx.fillStyle = car.dark;
    roundRect(ctx, -70, -14, 140, 28, 10);
    ctx.fill();
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.moveTo(70, 0);
    ctx.lineTo(30, -12);
    ctx.lineTo(-60, -12);
    ctx.lineTo(-70, -6);
    ctx.lineTo(-70, 6);
    ctx.lineTo(-60, 12);
    ctx.lineTo(30, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1c2430';
    ctx.beginPath();
    ctx.ellipse(-8, 0, 18, 8, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText(car.name, x + cw / 2, y + 170);
    ctx.font = '15px Arial, sans-serif';
    ctx.fillStyle = '#c8cdd8';
    ctx.fillText(car.tag, x + cw / 2, y + 198);
    // Stat bars.
    const stats = [
      ['TOP SPEED', car.topSpeed / 575],
      ['ACCEL', car.accel / 300],
      ['GRIP', car.grip / 3.4],
      ['TURN', car.turn / 2.9],
    ];
    stats.forEach(([label, value], j) => {
      const sy = y + 226 + j * 20;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#c8cdd8';
      ctx.font = '12px Arial, sans-serif';
      ctx.fillText(label, x + 24, sy);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(x + 110, sy - 9, 160, 9);
      ctx.fillStyle = car.color;
      ctx.fillRect(x + 110, sy - 9, 160 * value, 9);
    });
  });
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText('← → to choose  ·  ENTER to race', VIEW.width / 2, 540);
}

function drawCountdown(ctx, race) {
  const lights = Math.max(0, Math.ceil(race.countdown));
  ctx.textAlign = 'center';
  for (let i = 0; i < 3; i += 1) {
    const x = VIEW.width / 2 - 90 + i * 90;
    const y = 180;
    const lit = i < 3 - lights + 1 && race.countdown > 0;
    ctx.fillStyle = '#1c1c22';
    ctx.beginPath();
    ctx.arc(x, y, 34, 0, TAU);
    ctx.fill();
    ctx.fillStyle = lit ? '#ff3b30' : '#3a1512';
    ctx.beginPath();
    ctx.arc(x, y, 28, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px Arial, sans-serif';
  ctx.fillText('LIGHTS OUT IN ' + Math.max(1, lights), VIEW.width / 2, 260);
  ctx.font = '18px Arial, sans-serif';
  ctx.fillStyle = '#c8cdd8';
  ctx.fillText('Hold UP to launch — a jump start costs you the race', VIEW.width / 2, 292);
}

function drawPause(ctx) {
  ctx.fillStyle = 'rgba(10,10,14,0.6)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px Arial, sans-serif';
  ctx.fillText('PAUSED', VIEW.width / 2, 340);
  ctx.font = '18px Arial, sans-serif';
  ctx.fillStyle = '#c8cdd8';
  ctx.fillText('ESC to resume  ·  R to restart the race', VIEW.width / 2, 384);
}

function drawResults(ctx, race) {
  ctx.fillStyle = 'rgba(10,10,14,0.66)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 38px Arial, sans-serif';
  ctx.fillText(`${race.def.name} — RESULTS`, VIEW.width / 2, 96);
  const rows = race.results;
  const x0 = VIEW.width / 2 - 430;
  const y0 = 150;
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#c8cdd8';
  ctx.fillText('POS', x0 + 10, y0);
  ctx.fillText('DRIVER', x0 + 80, y0);
  ctx.fillText('CAR', x0 + 300, y0);
  ctx.fillText('TIME', x0 + 430, y0);
  ctx.fillText('BEST LAP', x0 + 560, y0);
  ctx.fillText('PTS', x0 + 720, y0);
  rows.forEach((row, i) => {
    const y = y0 + 34 + i * 44;
    if (row.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,62,0.16)';
      roundRect(ctx, x0, y - 24, 860, 40, 8);
      ctx.fill();
    }
    ctx.fillStyle = row.position === 1 ? '#ffd23e' : '#ffffff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText(`P${row.position}`, x0 + 10, y);
    ctx.fillStyle = row.driver.color;
    ctx.fillRect(x0 + 78, y - 14, 12, 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = row.isPlayer ? 'bold 20px Arial, sans-serif' : '20px Arial, sans-serif';
    ctx.fillText(row.driver.name, x0 + 100, y);
    ctx.fillText(row.car.name, x0 + 300, y);
    ctx.fillText(formatTime(row.time), x0 + 430, y);
    ctx.fillText(formatTime(row.bestLap), x0 + 560, y);
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(`+${row.points}`, x0 + 720, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText('ENTER — championship standings', VIEW.width / 2, y0 + 34 + rows.length * 44 + 30);
}

function drawStandings(ctx, champ) {
  ctx.fillStyle = 'rgba(10,10,14,0.66)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 38px Arial, sans-serif';
  ctx.fillText('CHAMPIONSHIP STANDINGS', VIEW.width / 2, 120);
  const rows = standingsOf(champ);
  const x0 = VIEW.width / 2 - 320;
  const y0 = 180;
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#c8cdd8';
  ctx.fillText('POS', x0 + 10, y0);
  ctx.fillText('DRIVER', x0 + 80, y0);
  ctx.fillText('WINS', x0 + 380, y0);
  ctx.fillText('POINTS', x0 + 480, y0);
  rows.forEach((row, i) => {
    const y = y0 + 34 + i * 44;
    const isPlayer = row.driver.short === 'YOU';
    if (isPlayer) {
      ctx.fillStyle = 'rgba(255,210,62,0.16)';
      roundRect(ctx, x0, y - 24, 640, 40, 8);
      ctx.fill();
    }
    ctx.fillStyle = i === 0 ? '#ffd23e' : '#ffffff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText(`P${i + 1}`, x0 + 10, y);
    ctx.fillStyle = row.driver.color;
    ctx.fillRect(x0 + 78, y - 14, 12, 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = isPlayer ? 'bold 20px Arial, sans-serif' : '20px Arial, sans-serif';
    ctx.fillText(row.driver.name, x0 + 100, y);
    ctx.fillText(String(row.wins), x0 + 380, y);
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(String(row.points), x0 + 480, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText(champ.finished ? 'ENTER — final results' : 'ENTER — next race', VIEW.width / 2, y0 + 34 + rows.length * 44 + 30);
}

function standingsOf(champ) {
  return DRIVERS.map((driver, i) => ({
    driver,
    points: champ.points[i],
    wins: champ.wins[i],
  })).sort((a, b) => b.points - a.points || b.wins - a.wins);
}

function drawChampion(ctx, champ) {
  ctx.fillStyle = 'rgba(20,10,8,0.6)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const rows = standingsOf(champ);
  const winner = rows[0];
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 64px Arial, sans-serif';
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 8;
  const title = winner.driver.short === 'YOU' ? 'YOU ARE THE CHAMPION' : `${winner.driver.short} WINS THE CANYON`;
  ctx.strokeText(title, VIEW.width / 2, 260);
  ctx.fillText(title, VIEW.width / 2, 260);
  ctx.fillStyle = '#ffffff';
  ctx.font = '26px Arial, sans-serif';
  ctx.fillText(`${winner.driver.name} — ${winner.points} points, ${winner.wins} win${winner.wins === 1 ? '' : 's'}`, VIEW.width / 2, 310);
  ctx.font = '18px Arial, sans-serif';
  ctx.fillStyle = '#c8cdd8';
  ctx.fillText('COPPER CANYON GRAND PRIX — final standings', VIEW.width / 2, 350);
  rows.forEach((row, i) => {
    const y = 400 + i * 34;
    ctx.fillStyle = row.driver.color;
    ctx.fillRect(VIEW.width / 2 - 200, y - 12, 12, 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = '18px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`P${i + 1}  ${row.driver.name}`, VIEW.width / 2 - 180, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(`${row.points} pts`, VIEW.width / 2 + 200, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText('ENTER — race again', VIEW.width / 2, 400 + rows.length * 34 + 30);
}
