// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 playfield
// is scaled to fit the window and centred, the margin filled with the backdrop colour. Neon glow
// comes from shadowBlur strokes; the HUD sits at the edges so the road stays clear. Text that
// holds a number is rebuilt only when the number changes, so a frame allocates nothing.
import { BOOST_PADS, FIELD, FONT, KMH_PER_PX, LAPS, PALETTE } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

function formatTime(seconds) {
  if (!seconds || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const lapLabel = cachedLabel('LAP ');
  const timeLabel = cachedLabel('');
  const speedLabel = cachedLabel('');
  const posLabel = cachedLabel('');
  const bestLabel = cachedLabel('BEST ');

  // Fixed stars, so the backdrop never flickers between frames.
  const stars = [];
  for (let i = 0; i < 90; i += 1) {
    const h = Math.sin(i * 127.1) * 43758.5453;
    const x = ((h - Math.floor(h)) * FIELD.width) | 0;
    const h2 = Math.sin(i * 311.7) * 12578.1234;
    const y = ((h2 - Math.floor(h2)) * FIELD.height) | 0;
    stars.push({ x, y, r: 0.6 + ((h - Math.floor(h)) * 1.4) });
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `700 ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function pathFromPoints(points, close) {
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i += 1) context.lineTo(points[i][0], points[i][1]);
    if (close) context.closePath();
  }

  function drawBackdrop() {
    const grad = context.createRadialGradient(640, 360, 60, 640, 360, 760);
    grad.addColorStop(0, '#0a0d24');
    grad.addColorStop(1, PALETTE.backdrop);
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.strokeStyle = PALETTE.grid;
    context.lineWidth = 1;
    for (let x = 0; x <= FIELD.width; x += 80) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, FIELD.height);
      context.stroke();
    }
    for (let y = 0; y <= FIELD.height; y += 80) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(FIELD.width, y);
      context.stroke();
    }
    context.fillStyle = '#c7d2fe';
    for (const star of stars) {
      context.globalAlpha = 0.25 + star.r * 0.3;
      context.fillRect(star.x, star.y, star.r, star.r);
    }
    context.globalAlpha = 1;
  }

  function drawTrack(state) {
    const track = state.track;
    const pts = track.points;
    // Neon edge glow, then asphalt, then the glowing edge lines.
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.save();
    context.shadowColor = PALETTE.edgeOuter;
    context.shadowBlur = 22;
    context.strokeStyle = PALETTE.edgeOuter;
    context.globalAlpha = 0.55;
    context.lineWidth = 128;
    pathFromPoints(pts, true);
    context.stroke();
    context.restore();
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = 120;
    pathFromPoints(pts, true);
    context.stroke();
    context.strokeStyle = PALETTE.asphaltEdge;
    context.lineWidth = 112;
    pathFromPoints(pts, true);
    context.stroke();
    // Centre dashes.
    context.save();
    context.setLineDash([26, 34]);
    context.strokeStyle = PALETTE.centreDash;
    context.lineWidth = 3;
    pathFromPoints(pts, true);
    context.stroke();
    context.restore();
    // Edge lines: polylines offset to each side of the centreline.
    for (const side of [-1, 1]) {
      context.save();
      context.shadowColor = side < 0 ? PALETTE.edgeOuter : PALETTE.edgeInner;
      context.shadowBlur = 12;
      context.strokeStyle = side < 0 ? PALETTE.edgeOuter : PALETTE.edgeInner;
      context.lineWidth = 3;
      context.beginPath();
      for (let i = 0; i < pts.length; i += 1) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const nx = -Math.sin(ang) * side * 58;
        const ny = Math.cos(ang) * side * 58;
        if (i === 0) context.moveTo(a[0] + nx, a[1] + ny);
        else context.lineTo(a[0] + nx, a[1] + ny);
      }
      context.closePath();
      context.stroke();
      context.restore();
    }
    // Start / finish line: a chequered strip across the track at s = 0.
    const at = track.pointAt(0);
    context.save();
    context.translate(at.x, at.y);
    context.rotate(at.angle);
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        context.fillStyle = (row + col) % 2 === 0 ? '#f8fafc' : '#0f172a';
        context.fillRect(-14 + col * 3.5, -60 + row * 60, 3.5, 60);
      }
    }
    context.restore();
    // Boost pads: glowing green strips, pulsing with the race clock.
    const pulse = 0.55 + 0.35 * Math.sin(state.elapsed * 6);
    for (const pad of BOOST_PADS) {
      const p = track.pointAt(pad.s);
      context.save();
      context.translate(p.x, p.y);
      context.rotate(p.angle);
      context.globalAlpha = pulse;
      context.shadowColor = PALETTE.boostPad;
      context.shadowBlur = 16;
      context.fillStyle = PALETTE.boostPad;
      context.fillRect(-16, -58, 32, 116);
      context.globalAlpha = 1;
      context.fillStyle = '#bbf7d0';
      for (let i = -1; i <= 1; i += 1) {
        context.beginPath();
        context.moveTo(i * 28 + 14, -30);
        context.lineTo(i * 28 + 26, 0);
        context.lineTo(i * 28 + 14, 30);
        context.lineTo(i * 28 + 2, 0);
        context.closePath();
        context.fill();
      }
      context.restore();
    }
  }

  function drawSkidAndSparks(state) {
    context.fillStyle = '#00000088';
    for (const mark of state.skid) {
      context.save();
      context.translate(mark.x, mark.y);
      context.rotate(mark.angle);
      context.globalAlpha = Math.min(1, mark.life * 2);
      context.fillRect(-14, -8, 24, 3);
      context.fillRect(-14, 5, 24, 3);
      context.restore();
    }
    context.globalAlpha = 1;
    for (const spark of state.sparks) {
      context.save();
      context.translate(spark.x, spark.y);
      context.globalAlpha = Math.min(1, spark.life * 3);
      context.fillStyle = '#fde047';
      context.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2 + spark.life;
        context.lineTo(Math.cos(a) * 10, Math.sin(a) * 10);
        context.lineTo(Math.cos(a + 0.5) * 3, Math.sin(a + 0.5) * 3);
      }
      context.closePath();
      context.fill();
      context.restore();
    }
    context.globalAlpha = 1;
  }

  function drawCar(car, isPlayer, index) {
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.angle);
    context.shadowColor = car.glow;
    context.shadowBlur = 14;
    context.fillStyle = car.color;
    // Body: a wedge with a nose, a cockpit and a rear wing; each rival's wing differs.
    context.beginPath();
    context.moveTo(18, 0);
    context.lineTo(8, -8);
    context.lineTo(-12, -9);
    context.lineTo(-16, -6);
    context.lineTo(-16, 6);
    context.lineTo(-12, 9);
    context.lineTo(8, 8);
    context.closePath();
    context.fill();
    context.shadowBlur = 0;
    context.fillStyle = '#0f172a';
    context.beginPath();
    context.ellipse(2, 0, 7, 4.5, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = car.color;
    if (index === 1) context.fillRect(-19, -11, 4, 22);
    else if (index === 2) {
      context.fillRect(-19, -12, 4, 6);
      context.fillRect(-19, 6, 4, 6);
    } else if (index === 3) {
      context.beginPath();
      context.moveTo(-16, -10);
      context.lineTo(-22, -14);
      context.lineTo(-22, 14);
      context.lineTo(-16, 10);
      context.closePath();
      context.fill();
    } else {
      context.fillRect(-19, -12, 4, 24);
    }
    if (isPlayer) {
      context.strokeStyle = '#ffffff';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(18, 0);
      context.lineTo(8, -8);
      context.lineTo(-12, -9);
      context.lineTo(-16, -6);
      context.lineTo(-16, 6);
      context.lineTo(-12, 9);
      context.lineTo(8, 8);
      context.closePath();
      context.stroke();
    }
    if (car.boost > 0) {
      context.fillStyle = '#4ade80';
      context.beginPath();
      context.moveTo(-18, -5);
      context.lineTo(-32, 0);
      context.lineTo(-18, 5);
      context.closePath();
      context.fill();
    }
    context.restore();
  }

  function drawMinimap(state) {
    const track = state.track;
    const pts = track.points;
    const x0 = 24;
    const y0 = FIELD.height - 148;
    const w = 190;
    const h = 118;
    context.save();
    context.globalAlpha = 0.92;
    context.fillStyle = '#0b0e1f';
    context.fillRect(x0 - 8, y0 - 8, w + 16, h + 16);
    context.strokeStyle = '#334155';
    context.lineWidth = 1;
    context.strokeRect(x0 - 8, y0 - 8, w + 16, h + 16);
    context.strokeStyle = '#64748b';
    context.lineWidth = 3;
    context.beginPath();
    for (let i = 0; i < pts.length; i += 1) {
      const x = x0 + (pts[i][0] / FIELD.width) * w;
      const y = y0 + (pts[i][1] / FIELD.height) * h;
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
    context.stroke();
    for (const car of state.cars) {
      context.fillStyle = car.color;
      context.beginPath();
      context.arc(x0 + (car.x / FIELD.width) * w, y0 + (car.y / FIELD.height) * h, car === state.player ? 5 : 3.5, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function drawHud(state, screen) {
    const player = state.player;
    context.textBaseline = 'top';
    // Lap counter, top left.
    text(lapLabel(`${Math.min(player.lap, LAPS)}/${LAPS}`), 24, 16, 34, PALETTE.text, 'left');
    text(`BEST LAP ${formatTime(player.bestLap)}`, 24, 56, 16, PALETTE.muted, 'left');
    // Race time, top centre.
    text(timeLabel(formatTime(state.elapsed)), FIELD.width / 2, 16, 30, PALETTE.text, 'center');
    // Position, top right.
    const pos = state.positions.indexOf(0) + 1;
    text(posLabel(ordinal(pos)), FIELD.width - 24, 12, 40, pos === 1 ? PALETTE.gold : PALETTE.text, 'right');
    text('POSITION', FIELD.width - 24, 56, 14, PALETTE.muted, 'right');
    // Speed, bottom right.
    const kmh = Math.round(Math.abs(player.speed) * KMH_PER_PX);
    text(speedLabel(String(kmh)), FIELD.width - 24, FIELD.height - 84, 52, PALETTE.text, 'right');
    text('km/h', FIELD.width - 24, FIELD.height - 26, 16, PALETTE.muted, 'right');
    // Boost meter, bottom centre-right.
    const bw = 180;
    const bx = FIELD.width - 24 - bw;
    const by = FIELD.height - 108;
    context.fillStyle = '#1e293b';
    context.fillRect(bx, by, bw, 10);
    context.fillStyle = player.boostMeter > 0.15 ? '#4ade80' : '#64748b';
    context.fillRect(bx, by, bw * player.boostMeter, 10);
    text('BOOST [SPACE]', bx + bw, by - 20, 12, PALETTE.muted, 'right');
    drawMinimap(state);
    if (player.wrongWay) {
      text('WRONG WAY!', FIELD.width / 2, 96, 30, Math.floor(state.elapsed * 4) % 2 === 0 ? PALETTE.red : PALETTE.text, 'center');
    }
    if (screen === SCREEN_COUNTDOWN) {
      const n = Math.ceil(state.countdown);
      text(n > 0 ? String(n) : 'GO!', FIELD.width / 2, FIELD.height / 2 - 70, 110, n > 0 ? PALETTE.text : PALETTE.boostPad, 'center');
    }
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.edgeOuter;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 46, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 22, PALETTE.gold, 'center');
  }

  function drawResults(state, best) {
    const order = state.positions;
    const lines = [];
    for (let rank = 0; rank < order.length; rank += 1) {
      const car = state.cars[order[rank]];
      const time = car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap, LAPS)}/${LAPS}`;
      lines.push(`${ordinal(rank + 1)}  ${car.name}  ${time}   BEST ${formatTime(car.bestLap)}`);
    }
    lines.push('');
    lines.push(`Your best lap ${formatTime(state.player.bestLap)}   Best race ${formatTime(best)}`);
    const title = state.positions[0] === 0 ? 'YOU WIN!' : 'RACE OVER';
    drawPanel(title, lines, 'Press Space or click to race again');
  }

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawBackdrop();
    drawTrack(state);
    drawSkidAndSparks(state);
    // Rivals first, the player on top.
    for (let i = state.cars.length - 1; i >= 0; i -= 1) {
      drawCar(state.cars[i], i === 0, i);
    }
    if (screen === SCREEN_TITLE) {
      drawPanel(
        'NEON VELOCITY',
        [
          '3 laps around the neon circuit. Beat VOLT, NOVA and ORBIT.',
          'Brake early for the corners — the hairpin bites.',
          'Green pads boost you. Space spends your boost meter.',
          'Drive with ↑ ↓ ← → or W A S D, or hold the mouse.',
          best > 0 ? `Best race ${formatTime(best)}` : '',
        ],
        'Press Space or click to start',
      );
      return;
    }
    drawHud(state, screen);
    if (screen === SCREEN_PAUSED) drawPanel('Paused', ['The race will wait for you.'], 'Press P to resume');
    else if (screen === SCREEN_OVER) drawResults(state, best);
  }

  /** Convert a pointer's client coordinates into playfield coordinates. */
  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.x) / view.scale,
      y: (clientY - rect.top - view.y) / view.scale,
    };
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField };
}
