// The race itself, with no drawing and no browser in it: four cars on the circuit, laps and
// positions, boost pads, car-to-car bumps, and the countdown. step() advances one fixed step
// and returns what happened as bit flags, so the caller can react without the world knowing
// about screens or sound. Nothing here allocates after createWorld returns.
import { BOOST_PADS, CAR, LAPS, RACERS, STEP } from './config.js';
import { createTrack } from './track.js';
import { createCar, stepCar, stepLap, FLAG_SCRAPE } from './car.js';

export const EVENT_FINISH = 1;
export const EVENT_LAP = 2;
export const EVENT_SCRAPE = 4;
export const EVENT_BOOST = 8;

const COUNTDOWN_SECONDS = 3;

/** Grid slots behind the start line: s offset and lateral offset for each car. */
const GRID = [
  { ds: -150, lat: 24 },
  { ds: -105, lat: -24 },
  { ds: -60, lat: 24 },
  { ds: -15, lat: -24 },
];

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createWorld(random) {
  const track = createTrack();
  const cars = [];
  const state = {
    track,
    cars,
    elapsed: 0,
    countdown: COUNTDOWN_SECONDS,
    racing: false,
    over: false,
    player: null,
    positions: [0, 1, 2, 3],
    skid: [],
    sparks: [],
  };

  function reset() {
    cars.length = 0;
    for (let i = 0; i < RACERS.length; i += 1) {
      const spec = RACERS[i];
      const slot = GRID[i];
      const car = createCar(spec, track, track.wrap(slot.ds), slot.lat);
      car.aiOffset = i === 0 ? 0 : [-16, 0, 16][i - 1] + (random() - 0.5) * 8;
      car.aiWobble = random() * Math.PI * 2;
      car.padCooldown = 0;
      cars.push(car);
    }
    state.player = cars[0];
    state.elapsed = 0;
    state.countdown = COUNTDOWN_SECONDS;
    state.racing = false;
    state.over = false;
    state.positions = [0, 1, 2, 3];
    state.skid = [];
    state.sparks = [];
  }

  /** Steering + throttle for an AI car: chase a point ahead on the centreline, brake for bends. */
  function aiInput(car, index) {
    const look = 130 + Math.abs(car.speed) * 0.22;
    const target = track.pointAt(car.s + look);
    const wobble = Math.sin(state.elapsed * 0.7 + car.aiWobble) * 12;
    const aimX = target.x + -Math.sin(target.angle) * (car.aiOffset + wobble);
    const aimY = target.y + Math.cos(target.angle) * (car.aiOffset + wobble);
    const want = Math.atan2(aimY - car.y, aimX - car.x);
    const steer = Math.max(-1, Math.min(1, angleDiff(want, car.angle) * 2.4));
    // Brake early for corners: the sharper the bend ahead, the slower the target speed.
    const bend = Math.abs(track.curvatureAt(car.s + 60, 160));
    const cornerSpeed = 520 / (1 + bend * 620);
    let targetSpeed = Math.min(car.topSpeed, cornerSpeed) * car.skill;
    // Rubber band: the field stays close for a whole race.
    const gap = state.player.progress - car.progress;
    if (gap > 500) targetSpeed *= 1.1;
    else if (gap < -500) targetSpeed *= 0.93;
    const throttle = car.speed < targetSpeed ? 1 : (car.speed > targetSpeed + 60 ? -0.6 : 0);
    return { throttle, steer, boost: false };
  }

  /** Player input from the keyboard/pointer driver, with a boost key. `steer` may be a number
   *  (-1..1, from the mouse or the screenshot autopilot) or built from left/right keys. */
  function playerInput(drive) {
    return {
      throttle: drive.up ? 1 : drive.down ? -1 : 0,
      steer: typeof drive.steer === 'number' ? drive.steer : (drive.right ? 1 : 0) - (drive.left ? 1 : 0),
      boost: drive.boost,
    };
  }

  function positions() {
    const order = [0, 1, 2, 3].sort((a, b) => {
      const ca = cars[a];
      const cb = cars[b];
      if (ca.finished !== cb.finished) return ca.finished ? -1 : 1;
      if (ca.finished && cb.finished) return ca.finishTime - cb.finishTime;
      return cb.progress - ca.progress;
    });
    state.positions = order;
    return order.indexOf(0) + 1;
  }

  function step(dt, drive) {
    let events = 0;
    if (!state.racing) {
      state.countdown -= dt;
      if (state.countdown <= 0) {
        state.racing = true;
        state.countdown = 0;
      }
      return events;
    }
    state.elapsed += dt;
    const player = state.player;

    for (let i = 0; i < cars.length; i += 1) {
      const car = cars[i];
      if (car.finished) continue;
      const input = i === 0 ? playerInput(drive) : aiInput(car, i);
      if (i === 0) {
        // Space spends the boost meter for a short burst; it refills while you lift off.
        if (drive.boost && car.boostMeter > 0.15 && car.speed > 60) {
          car.boost = Math.max(car.boost, 0.4);
          car.boostMeter = Math.max(0, car.boostMeter - dt * 0.9);
        } else {
          car.boostMeter = Math.min(1, car.boostMeter + dt * 0.1);
        }
      }
      const flags = stepCar(car, input, dt, track);
      if (i === 0 && flags & FLAG_SCRAPE) events |= EVENT_SCRAPE;
      if (flags & 1) state.skid.push({ x: car.x, y: car.y, angle: car.angle, life: 0.5 });
      // Boost pads: crossing one at speed fires a burst.
      if (car.padCooldown > 0) car.padCooldown -= dt;
      for (const pad of BOOST_PADS) {
        const before = track.wrap(car.lastS - pad.s);
        const after = track.wrap(car.s - pad.s);
        if (car.padCooldown <= 0 && before > track.length - 60 && after < 60) {
          car.boost = pad.boost;
          car.padCooldown = 2;
          if (i === 0) events |= EVENT_BOOST;
        }
      }
      if (stepLap(car, track.length, state.elapsed, LAPS)) {
        if (i === 0) events |= EVENT_FINISH;
      } else if (i === 0 && car.lap > 1 && car.lastLap > 0 && car.lapStart === state.elapsed) {
        events |= EVENT_LAP;
      }
      // Wrong way: driving against the track direction at speed.
      const trackAngle = track.pointAt(car.s).angle;
      car.wrongWay = car.speed > 80 && Math.abs(angleDiff(car.angle, trackAngle)) > Math.PI * 0.62 ? 1 : 0;
    }

    // Car-to-car bumps: push overlapping cars apart and trade a little speed.
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = CAR.length * 0.85;
        if (d > 0 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          const avg = (a.speed + b.speed) / 2;
          a.speed = avg * 0.99;
          b.speed = avg * 0.99;
          if (i === 0 || j === 0) state.sparks.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, life: 0.3 });
        }
      }
    }

    positions();
    // The race ends when the player finishes, or when every car has finished.
    if (player.finished || cars.every((car) => car.finished)) state.over = true;

    // Fade skid marks and sparks.
    for (let i = state.skid.length - 1; i >= 0; i -= 1) {
      state.skid[i].life -= dt;
      if (state.skid[i].life <= 0) state.skid.splice(i, 1);
    }
    for (let i = state.sparks.length - 1; i >= 0; i -= 1) {
      state.sparks[i].life -= dt;
      if (state.sparks[i].life <= 0) state.sparks.splice(i, 1);
    }
    return events;
  }

  reset();
  return { state, reset, step, positions };
}
