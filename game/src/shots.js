// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules forward
// from a fresh world for a fixed time, the player steered by an autopilot that chases a point
// ahead on the centreline and brakes early for corners, so the frame is what a real race looks
// like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const PLAY_SECONDS = 32;
const END_LIMIT_SECONDS = 240;

const IDLE = { up: false, down: false, left: false, right: false, boost: false, pointer: null };

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Drive the player's car the way the AI drives: chase the centreline, brake for bends. */
function autopilotDrive(state) {
  const car = state.player;
  const track = state.track;
  const look = 130 + Math.abs(car.speed) * 0.22;
  const target = track.pointAt(car.s + look);
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  const diff = angleDiff(want, car.angle);
  const bend = Math.abs(track.curvatureAt(car.s + 60, 160));
  const cornerSpeed = 520 / (1 + bend * 620);
  return {
    up: car.speed < cornerSpeed,
    down: car.speed > cornerSpeed + 80,
    steer: Math.max(-1, Math.min(1, diff * 2.4)),
    boost: false,
    pointer: null,
  };
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it and the best race time to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  for (let index = 0; index < limit / STEP; index += 1) {
    const drive = world.state.racing ? autopilotDrive(world.state) : IDLE;
    world.step(STEP, drive);
    if (world.state.over) break;
  }
  if (world.state.over) return { screen: SCREEN_OVER, best: world.state.player.finishTime };
  return { screen: SCREEN_PLAY, best: 0 };
}
