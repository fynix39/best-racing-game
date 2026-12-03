// Track geometry: a closed Catmull-Rom loop sampled into a polyline.
// One job: turn control points into a drivable ribbon — position, tangent,
// curvature, progress, and the gates that make a lap count.
import { STEP } from './config.js';

const SAMPLES_PER_SEGMENT = 10;

// Catmull-Rom through p1..p2, with p0 before and p3 after, t in [0,1).
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

// Build the sampled track from a track definition in config.js.
export function buildTrack(def) {
  const pts = def.points;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k += 1) {
      samples.push(catmull(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
    }
  }
  const count = samples.length;
  // Cumulative length and tangent at every sample.
  const cum = new Float64Array(count + 1);
  const tangent = [];
  for (let i = 0; i < count; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    const seg = dist(a, b);
    cum[i + 1] = cum[i] + seg;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    tangent.push([dx / len, dy / len]);
  }
  const total = cum[count];
  // Curvature at each sample: how sharply the tangent turns, per metre.
  const curve = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    const t0 = tangent[(i - 1 + count) % count];
    const t1 = tangent[(i + 1) % count];
    const turn = Math.atan2(
      t0[0] * t1[1] - t0[1] * t1[0],
      t0[0] * t1[0] + t0[1] * t1[1],
    );
    const arc = (cum[Math.min(i + 2, count)] - cum[Math.max(i - 1, 0)]) || 1;
    curve[i] = turn / arc;
  }
  // The corner speed at a sample: v = sqrt(lateral grip / |curvature|).
  // Lateral grip ~340 px/s^2: a 140px hairpin is taken at ~220 px/s, a
  // 400px sweeper at ~370, a gentle curve at full speed.
  // Used by the AI to brake early for corners (criterion 2).
  const cornerSpeed = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    const c = Math.abs(curve[i]);
    cornerSpeed[i] = c < 1e-6 ? 620 : Math.min(620, Math.sqrt(340 / c));
  }
  return {
    def,
    samples,
    count,
    cum,
    total,
    tangent,
    curve,
    cornerSpeed,
    width: def.width,
    // Lap gates: the start line plus three checkpoints, in order.
    gates: [0, 0.25, 0.5, 0.75],
    pads: def.pads.map((s) => ({ s, x: 0, y: 0 })),
  };
}

// Position + tangent at progress s (0..1 around the loop).
export function pointAt(track, s) {
  const wrapped = ((s % 1) + 1) % 1;
  const d = wrapped * track.total;
  let lo = 0;
  let hi = track.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid + 1] < d) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.min(lo, track.count - 1);
  const segLen = track.cum[i + 1] - track.cum[i] || 1;
  const f = Math.min(1, Math.max(0, (d - track.cum[i]) / segLen));
  const a = track.samples[i];
  const b = track.samples[(i + 1) % track.count];
  const t = track.tangent[i];
  return {
    x: a[0] + (b[0] - a[0]) * f,
    y: a[1] + (b[1] - a[1]) * f,
    tx: t[0],
    ty: t[1],
    angle: Math.atan2(t[1], t[0]),
    index: i,
    cornerSpeed: track.cornerSpeed[i],
  };
}

// Nearest point on the centreline to (x, y): progress s, signed lateral
// distance, and the sample index. The nearest sample is found first, then
// the point is projected onto the adjoining segments for sub-sample
// accuracy — a sample is ~20px, and the raw sample is too coarse for
// lap timing and the AI's racing line.
export function nearestOnTrack(track, x, y, hintIndex) {
  const count = track.count;
  let best = -1;
  let bestD2 = Infinity;
  const consider = (i) => {
    const dx = track.samples[i][0] - x;
    const dy = track.samples[i][1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  };
  if (hintIndex !== undefined && hintIndex >= 0) {
    // Search near the hint first (a car moves a little per step).
    for (let k = 0; k <= 24; k += 1) {
      consider((hintIndex + k) % count);
      if (k > 0) consider((hintIndex - k + count) % count);
    }
    if (bestD2 > track.width * track.width) {
      for (let i = 0; i < count; i += 1) consider(i);
    }
  } else {
    for (let i = 0; i < count; i += 1) consider(i);
  }
  // Project onto the two segments touching the best sample; keep the closer.
  let s = track.cum[best] / track.total;
  let lateral = 0;
  let dist = Math.sqrt(bestD2);
  for (const [a, b] of [[best, (best + 1) % count], [(best - 1 + count) % count, best]]) {
    const ax = track.samples[a][0];
    const ay = track.samples[a][1];
    const bx = track.samples[b][0];
    const by = track.samples[b][1];
    const abx = bx - ax;
    const aby = by - ay;
    const len2 = abx * abx + aby * aby || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (y - ay) * aby) / len2));
    const px = ax + abx * t;
    const py = ay + aby * t;
    const d = Math.hypot(x - px, y - py);
    if (d < dist) {
      dist = d;
      const segLen = Math.sqrt(len2);
      const along = track.cum[a] + segLen * t;
      s = (along % track.total) / track.total;
      const tx = abx / segLen;
      const ty = aby / segLen;
      lateral = (x - px) * -ty + (y - py) * tx;
    }
  }
  // Fall back to the raw sample's lateral when the projection found nothing.
  if (dist === Math.sqrt(bestD2)) {
    const t = track.tangent[best];
    const p = track.samples[best];
    lateral = (x - p[0]) * -t[1] + (y - p[1]) * t[0];
  }
  return { s, lateral, index: best, dist };
}

// True while the car is on the asphalt (inside half the track width).
export function onTrack(track, near) {
  return Math.abs(near.lateral) < track.width / 2;
}

// Place the boost pads on the centreline and return their world positions.
export function padPositions(track) {
  return track.def.pads.map((s) => {
    const p = pointAt(track, s);
    return { x: p.x, y: p.y, angle: p.angle, s };
  });
}

// Step size helper so the race module can advance a fixed clock.
export { STEP };
