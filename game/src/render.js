// Everything drawn on the canvas: the desert, the circuit, the cars, the
// tyre marks and dust, the HUD and the title / countdown / finish screens.
// The whole circuit is on screen at once, so one screenshot shows the
// track, the cars, the lap counter, the speed and the finish line.

import { VIEW_WIDTH, VIEW_HEIGHT, PALETTE, TRACK_HALF_WIDTH, RACE_LAPS, KMH_PER_PX_S } from './config.js';
import { mulberry32, range } from './random.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas, track) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.track = track;
    this.buttons = {}; // name -> {x,y,w,h} hit rects, refreshed each draw
    this.pads = {}; // pad name -> rect, refreshed each draw
    this.buildScenery();
    this.buildTrackPath();
  }

  // Deterministic desert dressing: dunes, scrub bushes and rocks, kept
  // clear of the asphalt.
  buildScenery() {
    const rng = mulberry32(20261202);
    this.dunes = [];
    for (let i = 0; i < 9; i++) {
      this.dunes.push({
        x: range(rng, -80, VIEW_WIDTH + 80),
        y: range(rng, -40, VIEW_HEIGHT + 40),
        rx: range(rng, 180, 420),
        ry: range(rng, 46, 110),
        light: rng() > 0.5,
      });
    }
    this.scrub = [];
    this.rocks = [];
    let guard = 0;
    while (this.scrub.length < 90 && guard++ < 3000) {
      const x = range(rng, 10, VIEW_WIDTH - 10);
      const y = range(rng, 10, VIEW_HEIGHT - 10);
      if (this.track.nearest(x, y).dist > TRACK_HALF_WIDTH + 34) {
        this.scrub.push({ x, y, r: range(rng, 4, 10), a: range(rng, 0.35, 0.8) });
      }
    }
    guard = 0;
    while (this.rocks.length < 26 && guard++ < 2000) {
      const x = range(rng, 10, VIEW_WIDTH - 10);
      const y = range(rng, 10, VIEW_HEIGHT - 10);
      if (this.track.nearest(x, y).dist > TRACK_HALF_WIDTH + 26) {
        this.rocks.push({ x, y, r: range(rng, 3, 8) });
      }
    }
    // A little grandstand block beside the start straight, clear of the HUD.
    this.grandstand = { x: 600, y: 645, w: 200, h: 30 };
  }

  buildTrackPath() {
    const pts = this.track.points;
    const path = new Path2D();
    path.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) path.lineTo(pts[i][0], pts[i][1]);
    path.closePath();
    this.trackPath = path;
    // Edge polylines, for the white lines and the kerbs.
    this.leftEdge = [];
    this.rightEdge = [];
    for (let i = 0; i < pts.length; i++) {
      const p = this.track.pointAt(this.track.cum[i]);
      const nx = -Math.sin(p.angle);
      const ny = Math.cos(p.angle);
      this.leftEdge.push([p.x + nx * TRACK_HALF_WIDTH, p.y + ny * TRACK_HALF_WIDTH]);
      this.rightEdge.push([p.x - nx * TRACK_HALF_WIDTH, p.y - ny * TRACK_HALF_WIDTH]);
    }
  }

  drawBackground() {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
    g.addColorStop(0, PALETTE.sandLight);
    g.addColorStop(0.55, PALETTE.sand);
    g.addColorStop(1, PALETTE.sandDark);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    for (const d of this.dunes) {
      ctx.fillStyle = d.light ? 'rgba(255, 225, 170, 0.20)' : 'rgba(140, 90, 40, 0.16)';
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.rx, d.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const s of this.scrub) {
      ctx.fillStyle = `rgba(90, 110, 52, ${s.a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(70, 88, 40, ${s.a})`;
      ctx.beginPath();
      ctx.arc(s.x - s.r * 0.4, s.y + s.r * 0.3, s.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const r of this.rocks) {
      ctx.fillStyle = PALETTE.rock;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Grandstand: three stepped rows with a tiny crowd of dots.
    const gs = this.grandstand;
    ctx.fillStyle = '#5d5348';
    ctx.fillRect(gs.x, gs.y, gs.w, gs.h);
    ctx.fillStyle = '#7a6c5c';
    ctx.fillRect(gs.x + 6, gs.y + 6, gs.w - 12, 8);
    ctx.fillStyle = '#e8e4d8';
    for (let i = 0; i < 26; i++) {
      ctx.fillRect(gs.x + 10 + i * 8, gs.y + 20 + (i % 3) * 3, 3, 3);
    }
  }

  drawTrack(startS) {
    const ctx = this.ctx;
    // Asphalt with a dark border, then the white edge lines.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = PALETTE.asphaltEdge;
    ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 16;
    ctx.stroke(this.trackPath);
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK_HALF_WIDTH * 2;
    ctx.stroke(this.trackPath);
    // Kerbs on top of the asphalt edge: red/white blocks only where the
    // circuit bends hard (the hairpin and the fold at the top).
    const step = 2;
    for (let side = 0; side < 2; side++) {
      const edge = side === 0 ? this.leftEdge : this.rightEdge;
      let block = 0;
      for (let i = 0; i < edge.length; i += step) {
        const curv = this.track.curvatureAt(this.track.cum[i]);
        if (curv < 0.009) continue;
        const a = edge[i];
        const b = edge[(i + step) % edge.length];
        ctx.strokeStyle = block % 2 === 0 ? PALETTE.kerbRed : PALETTE.kerbWhite;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
        block++;
      }
    }
    ctx.strokeStyle = 'rgba(232, 228, 216, 0.85)';
    ctx.lineWidth = 3;
    const edgePath = (edge) => {
      const p = new Path2D();
      p.moveTo(edge[0][0], edge[0][1]);
      for (let i = 1; i < edge.length; i++) p.lineTo(edge[i][0], edge[i][1]);
      p.closePath();
      return p;
    };
    ctx.stroke(edgePath(this.leftEdge));
    ctx.stroke(edgePath(this.rightEdge));
    // Centre dashes.
    ctx.strokeStyle = 'rgba(232, 228, 216, 0.28)';
    ctx.lineWidth = 3;
    ctx.setLineDash([20, 30]);
    ctx.stroke(this.trackPath);
    ctx.setLineDash([]);
    // Chequered start/finish line across the asphalt at startS.
    const p = this.track.pointAt(startS);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const cell = 13;
    const cols = Math.floor((TRACK_HALF_WIDTH * 2) / cell);
    const rows = 2;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f1e6';
        ctx.fillRect(-TRACK_HALF_WIDTH + c * cell, -7 + r * 7, cell, 7);
      }
    }
    ctx.restore();
  }

  drawTyreMarks(marks) {
    const ctx = this.ctx;
    ctx.lineCap = 'round';
    for (const m of marks) {
      ctx.strokeStyle = `rgba(20, 18, 16, ${0.3 * m.life})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
    }
  }

  drawParticles(particles) {
    const ctx = this.ctx;
    for (const pt of particles) {
      const a = Math.max(0, pt.life / pt.maxLife) * 0.28;
      ctx.fillStyle = pt.color.replace('A', a.toFixed(2));
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (1.6 - pt.life / pt.maxLife), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawCar(car) {
    const ctx = this.ctx;
    const spec = car.spec;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    roundRect(ctx, -12, -6, 28, 15, 5);
    ctx.fill();
    // Wheels.
    ctx.fillStyle = '#14161a';
    const wheels = [[-9, -8], [8, -8], [-9, 6], [8, 6]];
    for (const [wx, wy] of wheels) {
      const wide = spec.name === 'Dune Fox' ? 7 : 5;
      ctx.fillRect(wx - 2.5, wy - 1, 6, wide);
    }
    // Body: each driver has its own silhouette.
    const bodyLen = spec.name === 'Night Heron' ? 30 : 27;
    const bodyWid = spec.name === 'Dune Fox' ? 17 : 14;
    ctx.fillStyle = spec.color;
    roundRect(ctx, -bodyLen / 2, -bodyWid / 2, bodyLen, bodyWid, 5);
    ctx.fill();
    // Nose + tail shading.
    ctx.fillStyle = spec.dark;
    ctx.fillRect(bodyLen / 2 - 4, -bodyWid / 2, 4, bodyWid);
    // Comet carries a white centre stripe and a rear wing.
    if (spec.name === 'Comet') {
      ctx.fillStyle = spec.light;
      ctx.fillRect(-bodyLen / 2 + 2, -2, bodyLen - 6, 4);
      ctx.fillStyle = spec.dark;
      ctx.fillRect(-bodyLen / 2 - 2, -bodyWid / 2 - 2, 4, bodyWid + 4);
    }
    // Dune Fox gets a roof rack; the others a roof panel.
    if (spec.name === 'Dune Fox') {
      ctx.strokeStyle = spec.dark;
      ctx.lineWidth = 2;
      ctx.strokeRect(-6, -5, 12, 10);
    } else {
      ctx.fillStyle = 'rgba(20, 22, 28, 0.85)';
      roundRect(ctx, -5, -4.5, 11, 9, 3);
      ctx.fill();
    }
    // Windshield.
    ctx.fillStyle = 'rgba(200, 225, 240, 0.9)';
    ctx.fillRect(4, -4, 3, 8);
    // Headlights.
    ctx.fillStyle = '#fff6c8';
    ctx.fillRect(bodyLen / 2 - 1, -bodyWid / 2 + 1, 2, 2);
    ctx.fillRect(bodyLen / 2 - 1, bodyWid / 2 - 3, 2, 2);
    // Race number on the roof.
    ctx.fillStyle = '#f5f1e6';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(spec.number), 0, 0.5);
    ctx.restore();
  }

  // --- HUD & screens -------------------------------------------------

  panel(x, y, w, h) {
    const ctx = this.ctx;
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
  }

  drawHUD(game) {
    const ctx = this.ctx;
    const player = game.playerCar();
    const pos = game.positionOf(player);
    ctx.textBaseline = 'alphabetic';
    // Top-left: lap.
    this.panel(16, 14, 150, 64);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`LAP ${Math.min(player.lap, RACE_LAPS)}/${RACE_LAPS}`, 30, 42);
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText(player.finished ? 'FINISHED' : `SECTOR ${game.sectorOf(player)}`, 30, 64);
    // Top-centre: race time + best lap.
    this.panel(520, 14, 240, 64);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(game.formatTime(game.raceTime), 640, 42);
    ctx.fillStyle = '#cfc9b8';
    ctx.font = '13px system-ui, sans-serif';
    const best = game.bestLap(player);
    ctx.fillText(best ? `BEST ${game.formatTime(best)}` : 'BEST —', 640, 64);
    // Top-right: position.
    this.panel(1114, 14, 150, 64);
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${pos}${game.ordinal(pos)}`, 1248, 46);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(`OF ${game.cars.length}`, 1248, 66);
    // Bottom-right: speed.
    this.panel(1104, 606, 160, 100);
    const kmh = Math.round(Math.abs(player.speed) * KMH_PER_PX_S);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(kmh), 1212, 656);
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText('km/h', 1252, 656);
    const frac = Math.min(1, Math.abs(player.speed) / player.spec.topSpeed);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(1120, 672, 128, 8);
    ctx.fillStyle = frac > 0.85 ? '#ff5a3c' : PALETTE.hudAccent;
    ctx.fillRect(1120, 672, 128 * frac, 8);
    // Bottom-left: hint + off-track warning.
    ctx.fillStyle = 'rgba(16, 18, 24, 0.55)';
    roundRect(ctx, 16, 668, 300, 36, 8);
    ctx.fill();
    ctx.fillStyle = '#f5f1e6';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Arrows / WASD drive · Space drift · P pause · M sound', 28, 691);
    if (player.offTrack && game.state === 'racing') {
      ctx.fillStyle = '#ff5a3c';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — EASE OFF THE DIRT', 640, 700);
    }
    // Countdown lights.
    if (game.state === 'countdown') {
      const lit = 3 - Math.floor(game.countdown);
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(600 + i * 40, 120, 16, 0, Math.PI * 2);
        ctx.fillStyle = i < lit ? '#ff3b30' : 'rgba(20,20,20,0.55)';
        ctx.fill();
        ctx.strokeStyle = '#f5f1e6';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.fillStyle = PALETTE.hudText;
      ctx.font = 'bold 30px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lit > 0 ? String(4 - lit) : 'GO!', 640, 170);
    }
    this.drawPads(game);
    this.drawCornerButtons(game);
  }

  drawPads(game) {
    if (game.state !== 'racing' && game.state !== 'countdown') return;
    const ctx = this.ctx;
    // Bottom-left: steering pads. Bottom-right: brake (left) and
    // throttle (right), just above the speed panel.
    const pads = {
      left: { x: 16, y: 560, w: 64, h: 64, label: '◀' },
      right: { x: 92, y: 560, w: 64, h: 64, label: '▶' },
      brake: { x: 1120, y: 520, w: 64, h: 64, label: '▼' },
      throttle: { x: 1196, y: 520, w: 64, h: 64, label: '▲' },
    };
    this.pads = pads;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [name, r] of Object.entries(pads)) {
      const active =
        (name === 'left' && game.input.padSteer < 0) ||
        (name === 'right' && game.input.padSteer > 0) ||
        (name === 'throttle' && game.input.padThrottle) ||
        (name === 'brake' && game.input.padBrake);
      ctx.fillStyle = active ? 'rgba(255, 183, 3, 0.75)' : 'rgba(16, 18, 24, 0.45)';
      roundRect(ctx, r.x, r.y, r.w, r.h, 12);
      ctx.fill();
      // Arrowheads drawn as paths (a font glyph would not be reliable here).
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      ctx.fillStyle = '#f5f1e6';
      ctx.beginPath();
      if (name === 'left') {
        ctx.moveTo(cx + 9, cy - 12);
        ctx.lineTo(cx - 11, cy);
        ctx.lineTo(cx + 9, cy + 12);
      } else if (name === 'right') {
        ctx.moveTo(cx - 9, cy - 12);
        ctx.lineTo(cx + 11, cy);
        ctx.lineTo(cx - 9, cy + 12);
      } else if (name === 'throttle') {
        ctx.moveTo(cx - 12, cy + 9);
        ctx.lineTo(cx, cy - 11);
        ctx.lineTo(cx + 12, cy + 9);
      } else {
        ctx.moveTo(cx - 12, cy - 9);
        ctx.lineTo(cx, cy + 11);
        ctx.lineTo(cx + 12, cy - 9);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.textBaseline = 'alphabetic';
  }

  drawCornerButtons(game) {
    const ctx = this.ctx;
    this.buttons = {};
    const mk = (name, label, x, y, w = 92, h = 34) => {
      ctx.fillStyle = 'rgba(16, 18, 24, 0.6)';
      roundRect(ctx, x, y, w, h, 8);
      ctx.fill();
      ctx.fillStyle = '#f5f1e6';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + w / 2, y + h / 2 + 1);
      ctx.textBaseline = 'alphabetic';
      this.buttons[name] = { x, y, w, h };
    };
    mk('sound', game.sound.muted ? 'SOUND OFF' : 'SOUND ON', 16, 92);
    if (game.state === 'racing' || game.state === 'countdown') {
      mk('pause', 'II PAUSE', 118, 92);
    }
  }

  drawTitle(game) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(24, 16, 10, 0.55)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb703';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('MAKE.FUN · BEST RACING GAME', 640, 108);
    ctx.fillStyle = '#f5f1e6';
    ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.fillText('EMBER RIDGE', 640, 200);
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.fillStyle = '#ff8a7a';
    ctx.fillText('G R A N D   P R I X', 640, 252);
    ctx.fillStyle = '#f5f1e6';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('Five laps around a desert circuit. Brake late, drift the hairpin, beat three rivals.', 640, 296);
    // The grid.
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    let y = 350;
    for (const d of game.drivers) {
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(470, y - 5, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f5f1e6';
      ctx.fillText(`${d.number}  ${d.name} — ${d.driver}${d.isPlayer ? ' · your car' : ''}`, 492, y);
      y += 30;
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cfc9b8';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('Drive: Arrows or WASD · Handbrake / drift: Space · Pause: P · Sound: M · Mouse: on-screen pads', 640, 500);
    ctx.fillText('First across the line after 5 laps wins. Going wide onto the dirt costs you speed.', 640, 524);
    // Start button.
    const bw = 260;
    const bh = 62;
    const bx = 640 - bw / 2;
    const by = 556;
    ctx.fillStyle = '#e8483f';
    roundRect(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('START RACE', 640, by + bh / 2 + 1);
    ctx.textBaseline = 'alphabetic';
    this.buttons.start = { x: bx, y: by, w: bw, h: bh };
  }

  drawPaused() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(16, 18, 24, 0.6)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5f1e6';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText('PAUSED', 640, 330);
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('Press P or click Resume to keep racing', 640, 372);
    const bw = 220;
    const bh = 54;
    const bx = 640 - bw / 2;
    const by = 400;
    ctx.fillStyle = '#e8483f';
    roundRect(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('RESUME', 640, by + bh / 2 + 1);
    ctx.textBaseline = 'alphabetic';
    this.buttons.resume = { x: bx, y: by, w: bw, h: bh };
  }

  drawFinish(game) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(16, 18, 24, 0.62)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    const player = game.playerCar();
    const pos = game.positionOf(player);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb703';
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.fillText(pos === 1 ? 'YOU WIN THE EMBER RIDGE!' : `P${pos} — RACE OVER`, 640, 120);
    ctx.fillStyle = '#f5f1e6';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText(`Your time ${game.formatTime(game.raceTime)} · Best lap ${game.formatTime(game.bestLap(player) || 0)}`, 640, 158);
    // Results table.
    const rows = [...game.cars].sort((a, b) => game.positionOf(a) - game.positionOf(b));
    const tx = 340;
    const tw = 600;
    this.panel(tx, 190, tw, 46 + rows.length * 44);
    ctx.textAlign = 'left';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = '#cfc9b8';
    ctx.fillText('POS', tx + 24, 222);
    ctx.fillText('DRIVER', tx + 100, 222);
    ctx.fillText('CAR', tx + 260, 222);
    ctx.fillText('BEST LAP', tx + 420, 222);
    ctx.fillText('TIME / GAP', tx + 520, 222);
    let y = 258;
    for (const car of rows) {
      const p = game.positionOf(car);
      if (car.isPlayer) {
        ctx.fillStyle = 'rgba(255, 183, 3, 0.18)';
        ctx.fillRect(tx + 8, y - 26, tw - 16, 40);
      }
      ctx.fillStyle = car.isPlayer ? '#ffb703' : '#f5f1e6';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText(`${p}${game.ordinal(p)}`, tx + 24, y);
      ctx.fillStyle = car.spec.color;
      ctx.beginPath();
      ctx.arc(tx + 88, y - 6, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f5f1e6';
      ctx.fillText(car.driver, tx + 104, y);
      ctx.fillText(car.name, tx + 260, y);
      const best = game.bestLap(car);
      ctx.fillText(best ? game.formatTime(best) : '—', tx + 420, y);
      ctx.fillText(car.finishTime ? game.formatTime(car.finishTime) : `Lap ${car.lap}`, tx + 520, y);
      y += 44;
    }
    // Race again button.
    const bw = 260;
    const bh = 58;
    const bx = 640 - bw / 2;
    const by = 190 + 46 + rows.length * 44 + 28;
    ctx.fillStyle = '#e8483f';
    roundRect(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText('RACE AGAIN  (R)', 640, by + bh / 2 + 1);
    ctx.textBaseline = 'alphabetic';
    this.buttons.again = { x: bx, y: by, w: bw, h: bh };
  }
}
