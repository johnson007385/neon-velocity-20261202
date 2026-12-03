// The circuit: a closed Catmull-Rom spline through TRACK_POINTS, sampled into a dense
// polyline once at boot. Everything else in the game asks the track three questions: where is
// the centre at distance s, which way does it point there, and how far along (and how far off
// the line) is this position. Distances are in pixels along the centreline.
import { TRACK_HALF, TRACK_POINTS } from './config.js';

const SAMPLES_PER_SPAN = 48;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function createTrack() {
  const points = [];
  const n = TRACK_POINTS.length;
  for (let span = 0; span < n; span += 1) {
    const p0 = TRACK_POINTS[(span - 1 + n) % n];
    const p1 = TRACK_POINTS[span];
    const p2 = TRACK_POINTS[(span + 1) % n];
    const p3 = TRACK_POINTS[(span + 2) % n];
    for (let i = 0; i < SAMPLES_PER_SPAN; i += 1) {
      points.push(catmullRom(p0, p1, p2, p3, i / SAMPLES_PER_SPAN));
    }
  }
  // Cumulative distance at each sample, and the tangent angle.
  const cum = [0];
  for (let i = 1; i <= points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i % points.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[points.length];
  const count = points.length;

  function wrap(s) {
    return ((s % length) + length) % length;
  }

  function indexAt(s) {
    const target = wrap(s);
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return Math.max(0, lo - 1);
  }

  /** Centre point and tangent angle at distance s along the track. */
  function pointAt(s) {
    const i = indexAt(s);
    const j = (i + 1) % count;
    const segLen = cum[i + 1] - cum[i] || 1;
    const t = (wrap(s) - cum[i]) / segLen;
    const x = points[i][0] + (points[j][0] - points[i][0]) * t;
    const y = points[i][1] + (points[j][1] - points[i][1]) * t;
    return { x, y, angle: Math.atan2(points[j][1] - points[i][1], points[j][0] - points[i][0]) };
  }

  /** How sharply the track bends `ahead` pixels past s (radians per pixel, signed). */
  function curvatureAt(s, ahead) {
    const a = pointAt(s + ahead * 0.25).angle;
    const b = pointAt(s + ahead).angle;
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d / (ahead * 0.75);
  }

  /**
   * Nearest track position to (x, y), searching a window around `hintS` (the caller's last
   * known distance, so the search stays local and cheap). Returns the distance along the
   * track, the signed lateral offset (positive = left of travel), and the centre point.
   */
  function nearest(x, y, hintS) {
    const window = 260;
    const start = indexAt(hintS - window);
    const steps = Math.ceil((window * 2) / (length / count)) + 2;
    let bestI = start;
    let bestD = Infinity;
    for (let k = 0; k < steps; k += 1) {
      const i = (start + k) % count;
      const dx = points[i][0] - x;
      const dy = points[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    // Refine between bestI and its neighbours by projecting onto the two segments.
    let best = null;
    for (const [i, j] of [[bestI, (bestI + 1) % count], [(bestI - 1 + count) % count, bestI]]) {
      const ax = points[i][0];
      const ay = points[i][1];
      const bx = points[j][0] - ax;
      const by = points[j][1] - ay;
      const len2 = bx * bx + by * by || 1;
      let t = ((x - ax) * bx + (y - ay) * by) / len2;
      t = Math.max(0, Math.min(1, t));
      const px = ax + bx * t;
      const py = ay + by * t;
      const d = (x - px) * (x - px) + (y - py) * (y - py);
      if (best === null || d < best.d) {
        const s = wrap(cum[i] + t * Math.sqrt(len2));
        const angle = Math.atan2(by, bx);
        // Lateral offset: positive when the car sits left of the direction of travel.
        const lateral = (x - px) * -Math.sin(angle) + (y - py) * Math.cos(angle);
        best = { d, s, x: px, y: py, angle, lateral };
      }
    }
    return { s: best.s, lateral: best.lateral, x: best.x, y: best.y, angle: best.angle, dist: Math.sqrt(best.d) };
  }

  return { length, halfWidth: TRACK_HALF, points, wrap, pointAt, curvatureAt, nearest };
}
