// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps that win the race. */
export const LAPS = 3;

/** Half the drivable width of the track, in pixels (track is 120 wide). */
export const TRACK_HALF = 60;

/** The circuit's control points, in order; the track is a closed Catmull-Rom loop through them. */
export const TRACK_POINTS = [
  [640, 612], [985, 612], [1142, 522], [1162, 332], [1062, 172],
  [852, 142], [662, 202], [472, 132], [262, 172], [152, 322],
  [172, 482], [332, 562],
];

/** Boost pads: distance along the track (metres in track units) and how long the boost lasts. */
export const BOOST_PADS = [
  { s: 420, boost: 1.25 },
  { s: 1650, boost: 1.25 },
  { s: 2750, boost: 1.25 },
];

export const CAR = {
  length: 34,
  width: 18,
  /** px/s^2 of throttle. */
  accel: 430,
  /** px/s^2 of braking. */
  brake: 760,
  /** Top speed px/s (about 285 km/h on the HUD). */
  topSpeed: 520,
  /** Top reverse speed px/s. */
  reverseSpeed: 170,
  /** Steering, radians per second at full lock and full speed. */
  steerRate: 2.7,
  /** Speed below which steering barely bites. */
  steerFloor: 90,
  /** Drag per second off the racing line. */
  offTrackDrag: 1.9,
  /** Speed kept after scraping a wall. */
  wallKeep: 0.55,
};

/** km/h shown per px/s of speed. */
export const KMH_PER_PX = 0.55;

/** The four cars: the player first, then the three AI rivals, each with its own handling. */
export const RACERS = [
  { name: 'YOU', color: '#22d3ee', glow: '#06b6d4', topSpeed: 520, accel: 430, skill: 1.0 },
  { name: 'VOLT', color: '#f472b6', glow: '#ec4899', topSpeed: 512, accel: 420, skill: 0.97 },
  { name: 'NOVA', color: '#facc15', glow: '#eab308', topSpeed: 505, accel: 428, skill: 0.94 },
  { name: 'ORBIT', color: '#4ade80', glow: '#22c55e', topSpeed: 498, accel: 415, skill: 0.9 },
];

export const PALETTE = {
  backdrop: '#05060f',
  grid: '#0d1030',
  asphalt: '#171a2e',
  asphaltEdge: '#232744',
  edgeOuter: '#22d3ee',
  edgeInner: '#e879f9',
  centreDash: '#3b4370',
  startLine: '#f8fafc',
  boostPad: '#4ade80',
  text: '#eef1f5',
  muted: '#8b93a3',
  panel: '#0b0e1fdd',
  gold: '#facc15',
  red: '#f87171',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total race time is kept between visits (this browser only). */
export const BEST_KEY = 'neon-velocity.best';
