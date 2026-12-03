// One car's physics: throttle and brake along its heading, steering that bites harder the
// faster it goes, walls that scrape speed off instead of stopping it dead, and a boost that
// briefly lifts the top speed. The same step drives the player and the AI rivals; only the
// inputs differ. Pure numbers in, numbers out — no drawing, no browser.
import { CAR } from './config.js';

/**
 * `input` is { throttle: -1..1 (1 = full gas, -1 = brake/reverse), steer: -1..1, boost: bool }.
 * Returns flags: SKID when the tyres are sliding, SCRAPE when a wall was hit, OFFTRACK when
 * the car is off the asphalt.
 */
export const FLAG_SKID = 1;
export const FLAG_SCRAPE = 2;
export const FLAG_OFFTRACK = 4;

export function createCar(spec, track, startS, lateral) {
  const at = track.pointAt(startS);
  const car = {
    name: spec.name,
    color: spec.color,
    glow: spec.glow,
    topSpeed: spec.topSpeed,
    accel: spec.accel,
    skill: spec.skill,
    x: at.x + -Math.sin(at.angle) * lateral,
    y: at.y + Math.cos(at.angle) * lateral,
    angle: at.angle,
    speed: 0,
    s: startS,
    lateral,
    boost: 0,
    boostMeter: 1,
    progress: 0,
    lap: 1,
    finished: false,
    finishTime: 0,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
    wrongWay: 0,
  };
  return car;
}

export function stepCar(car, input, dt, track) {
  let flags = 0;
  const boosting = car.boost > 0;
  if (car.boost > 0) car.boost = Math.max(0, car.boost - dt);
  const top = car.topSpeed * (boosting ? 1.45 : 1);

  if (input.throttle > 0) {
    car.speed += car.accel * input.throttle * dt * (car.speed < 0 ? 2.2 : 1);
  } else if (input.throttle < 0) {
    if (car.speed > 12) car.speed += CAR.brake * input.throttle * dt;
    else car.speed += car.accel * 0.45 * input.throttle * dt;
  }
  // Rolling drag, and heavy drag when the car is off the asphalt.
  const near = track.nearest(car.x, car.y, car.s);
  const offTrack = Math.abs(near.lateral) > track.halfWidth - 2;
  if (offTrack) flags |= FLAG_OFFTRACK;
  const drag = offTrack ? CAR.offTrackDrag : 0.12;
  car.speed -= car.speed * drag * dt;
  if (car.speed > top) car.speed = Math.max(top, car.speed - 900 * dt);
  if (car.speed < -CAR.reverseSpeed) car.speed = -CAR.reverseSpeed;
  if (Math.abs(car.speed) < 4 && input.throttle === 0) car.speed = 0;

  // Steering: full lock only near top speed, gentler when crawling, none when still.
  const grip = Math.min(1, Math.abs(car.speed) / CAR.steerFloor);
  const dir = car.speed >= 0 ? 1 : -1;
  car.angle += input.steer * CAR.steerRate * grip * dir * dt;
  if (Math.abs(input.steer) > 0.6 && Math.abs(car.speed) > 300) flags |= FLAG_SKID;

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;

  // Walls: the track edge pushes the car back onto the asphalt and scrubs speed.
  const after = track.nearest(car.x, car.y, near.s);
  car.s = after.s;
  car.lateral = after.lateral;
  const maxLat = track.halfWidth - CAR.width / 2 - 2;
  if (Math.abs(after.lateral) > maxLat) {
    const push = Math.abs(after.lateral) - maxLat;
    const nx = -Math.sin(after.angle);
    const ny = Math.cos(after.angle);
    const side = after.lateral > 0 ? 1 : -1;
    car.x -= nx * side * push;
    car.y -= ny * side * push;
    // Scrub speed only while the car is still pushing into the wall, so a car sliding
    // along it can pull away again instead of getting pinned at crawling speed.
    const pushSpeed = car.speed * (Math.cos(car.angle) * nx * side + Math.sin(car.angle) * ny * side);
    if (pushSpeed > 0) {
      // Scrub harder the faster the car rams the wall; a crawling car can still pull away.
      car.speed *= Math.max(CAR.wallKeep, 1 - pushSpeed * 0.004);
      flags |= FLAG_SCRAPE;
    }
    car.lateral = Math.max(-maxLat, Math.min(maxLat, after.lateral));
  }
  return flags;
}

/** Advance lap bookkeeping from the car's track distance; call once per step after stepCar. */
export function stepLap(car, trackLength, elapsed, totalLaps) {
  if (car.finished) return false;
  // Unwrap s into a monotonic progress: the car should only move forward along the track.
  let ds = car.s - (car.lastS ?? car.s);
  if (ds > trackLength / 2) ds -= trackLength;
  if (ds < -trackLength / 2) ds += trackLength;
  car.lastS = car.s;
  car.progress += Math.max(0, ds);
  const lap = Math.floor(car.progress / trackLength) + 1;
  if (lap !== car.lap) {
    car.lap = lap;
    car.lastLap = elapsed - car.lapStart;
    car.lapStart = elapsed;
    if (car.bestLap === 0 || car.lastLap < car.bestLap) car.bestLap = car.lastLap;
    if (car.lap > totalLaps) {
      car.finished = true;
      car.finishTime = elapsed;
      return true;
    }
  }
  return false;
}
