// Copper Canyon GP — tuning, tracks, cars and drivers.
// One job: every number the game balances on lives here, nothing else.

export const VIEW = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const LAPS = 4;
export const FIELD_SIZE = 6;

// Points for P1..P6 in each race of the championship.
export const POINTS = [10, 8, 6, 4, 2, 1];

// Car physics are tuned so the three cars really play differently:
// the Dart turns on a coin but tops out early, the Titan is a rocket on
// the straights that hates corners, the Comet sits in between.
export const CARS = [
  {
    id: 'dart',
    name: 'DART',
    tag: 'Featherweight · turns on a coin',
    color: '#2fd4ff',
    dark: '#0e7ea8',
    topSpeed: 470,
    accel: 300,
    brake: 520,
    grip: 3.4,
    turn: 2.9,
    drift: 1.15,
    length: 30,
    width: 15,
  },
  {
    id: 'comet',
    name: 'COMET',
    tag: 'Balanced · the canyon favourite',
    color: '#ffb02e',
    dark: '#a86a00',
    topSpeed: 520,
    accel: 280,
    brake: 500,
    grip: 3.0,
    turn: 2.6,
    drift: 1.0,
    length: 32,
    width: 16,
  },
  {
    id: 'titan',
    name: 'TITAN',
    tag: 'Heavyweight · rocket straights, late brakes',
    color: '#ff4d5e',
    dark: '#a8121f',
    topSpeed: 575,
    accel: 250,
    brake: 460,
    grip: 2.6,
    turn: 2.3,
    drift: 0.85,
    length: 36,
    width: 18,
  },
];

// Six drivers, one story each — the field the player races against.
// skill: corner speed multiplier. aggression: how hard they fight for a gap.
export const DRIVERS = [
  { name: 'YOU', short: 'YOU', color: '#ffffff', skill: 1.0, aggression: 0.5 },
  { name: "Mira 'Comet' Voss", short: 'VOSS', color: '#ffb02e', skill: 0.99, aggression: 0.8 },
  { name: 'Rook Tanaka', short: 'ROOK', color: '#2fd4ff', skill: 0.97, aggression: 0.6 },
  { name: 'Dalia Reyes', short: 'REYES', color: '#ff4d5e', skill: 0.95, aggression: 0.9 },
  { name: 'Otto Brandt', short: 'OTTO', color: '#7dff5e', skill: 0.93, aggression: 0.4 },
  { name: 'Sable Quinn', short: 'QUINN', color: '#c77dff', skill: 0.91, aggression: 0.7 },
];

// Each track is a closed Catmull-Rom loop through these control points.
// The shape is the memory: Copper Loop's kink, Switchback's S, Salt Flat's chicane.
export const TRACKS = [
  {
    id: 'copper-loop',
    name: 'COPPER LOOP',
    tag: 'Fast sweepers · one hairpin that bites',
    width: 92,
    points: [
      [640, 622], [905, 618], [1085, 575], [1152, 448], [1105, 298],
      [955, 178], [700, 152], [448, 172], [252, 262], [182, 420],
      [298, 562], [452, 620],
    ],
    pads: [0.18, 0.62],
    sky: ['#2b1a3d', '#7a2e1d', '#e8703a'],
    sand: '#c98a4b',
    rock: '#8a4a2e',
  },
  {
    id: 'switchback-ridge',
    name: 'SWITCHBACK RIDGE',
    tag: 'S-curves and two hairpins · brake early or pay',
    width: 86,
    points: [
      [640, 628], [930, 624], [1108, 540], [1085, 392], [950, 270],
      [800, 390], [650, 270], [500, 390], [350, 270], [210, 300],
      [230, 480], [330, 580],
    ],
    pads: [0.30, 0.78],
    sky: ['#1d2b3d', '#274d5e', '#e8a33a'],
    sand: '#b98a52',
    rock: '#6e4a2e',
  },
  {
    id: 'salt-flat-sprint',
    name: 'SALT FLAT SPRINT',
    tag: 'Long straights · a chicane that decides the race',
    width: 96,
    points: [
      [640, 630], [1000, 628], [1160, 520], [1140, 250], [980, 150],
      [640, 148], [300, 150], [150, 260], [170, 480], [320, 555],
      [430, 495], [540, 555],
    ],
    pads: [0.12, 0.52],
    sky: ['#3d2b1a', '#7a5a1d', '#f0c33a'],
    sand: '#d8c08a',
    rock: '#8a6a3e',
  },
];

// The championship runs the three tracks in this order.
export const CHAMPIONSHIP = ['copper-loop', 'switchback-ridge', 'salt-flat-sprint'];

// Race rules.
export const RACE = {
  // Seconds of lights before GO.
  countdown: 3,
  // Boost: drift fills the meter; Space spends it.
  boostDrain: 55, // meter per second while boosting
  boostPower: 1.45, // top-speed multiplier while boosting
  boostTime: 1.4, // seconds a full boost lasts at full drain
  driftGain: 26, // meter per second while drifting hard
  padBoost: 190, // flat speed added by a boost pad
  padCooldown: 2.0,
  slipstreamRange: 150,
  slipstreamBonus: 55, // extra accel while drafting
  offTrackGrip: 0.45, // grip multiplier off the asphalt
  offTrackDrag: 0.55, // accel multiplier off the asphalt
  // Rubber-banding keeps the field close for a whole race (criterion 2).
  rubberBand: 0.09, // max target-speed swing vs the player
  rubberRange: 420, // distance (px along track) the band works over
  aiLookahead: 200, // px ahead the AI aims at
  // A car that is lapped or far behind still counts; the race ends when
  // the player finishes plus a short wait for the field to settle.
  settleSeconds: 12,
};

export const SCREENS = {
  TITLE: 'title',
  SELECT: 'select',
  COUNTDOWN: 'countdown',
  RACE: 'race',
  PAUSE: 'pause',
  RESULTS: 'results',
  STANDINGS: 'standings',
  CHAMPION: 'champion',
};
