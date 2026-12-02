// Ember Ridge Grand Prix — game state, race logic and the main loop.
// States: title -> countdown -> racing -> finished (with pause over racing).
// The ?shot= URL parameter stages a deterministic scene for screenshots:
//   ?shot=title  the title screen (default)
//   ?shot=race   mid-race, lap 2, cars bunched through the S-curves
//   ?shot=corner the player drifting through the hairpin
//   ?shot=finish the results screen after a full simulated race

import { VIEW_WIDTH, VIEW_HEIGHT, RACE_LAPS, DRIVERS, START_ANCHOR, TRACK_CONTROL_POINTS, TRACK_HALF_WIDTH } from './config.js';
import { Track } from './track.js';
import { Car, resolveCollision } from './car.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { mulberry32 } from './random.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW_WIDTH, window.innerHeight / VIEW_HEIGHT);
  canvas.style.width = `${VIEW_WIDTH * scale}px`;
  canvas.style.height = `${VIEW_HEIGHT * scale}px`;
  canvas.width = VIEW_WIDTH;
  canvas.height = VIEW_HEIGHT;
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

const track = new Track(TRACK_CONTROL_POINTS, TRACK_HALF_WIDTH);
const startS = track.nearest(START_ANCHOR[0], START_ANCHOR[1]).s;

class Game {
  constructor() {
    this.track = track;
    this.startS = startS;
    this.drivers = DRIVERS;
    this.renderer = new Renderer(canvas, track);
    this.input = new Input(canvas);
    this.sound = new SoundBank();
    this.state = 'title';
    this.raceTime = 0;
    this.countdown = 0;
    this.lastCountTick = 4;
    this.rng = mulberry32(20261202);
    this.cars = [];
    this.marks = []; // tyre marks: {x1,y1,x2,y2,life}
    this.particles = []; // dust / smoke puffs
    this.frozen = false; // screenshot mode: render once, never advance
    this.shot = new URLSearchParams(location.search).get('shot') || 'title';
    this.seed = Number(new URLSearchParams(location.search).get('seed') || 7);
    this.buildGrid();
  }

  buildGrid() {
    this.cars = [];
    // Grid: two columns, rows 38px apart. The rivals take the front rows
    // and the player starts at the back, on the upper side of the grid so
    // the opening straight's gentle slope carries them toward the middle
    // of the track rather than toward its edge.
    const slots = [
      { row: 0, lat: -20 },
      { row: 0, lat: 20 },
      { row: 1, lat: 20 },
      { row: 1, lat: -20 },
    ];
    const ordered = [...DRIVERS].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    ordered.forEach((spec, i) => {
      const car = new Car(spec, track, this.startS);
      const slot = slots[i];
      car.placeAt(this.startS - 42 - slot.row * 38, slot.lat);
      car.aiOffsetTarget = slot.lat * 0.7;
      this.cars.push(car);
    });
    this.marks = [];
    this.particles = [];
    this.raceTime = 0;
    this.countdown = 0;
    this.lastCountTick = 4;
  }

  playerCar() {
    return this.cars.find((c) => c.isPlayer);
  }

  // Rank by progress (lap, then distance along the track).
  positionOf(car) {
    let pos = 1;
    for (const other of this.cars) {
      if (other === car) continue;
      if (other.progress > car.progress) pos++;
    }
    return pos;
  }

  sectorOf(car) {
    const total = this.track.total;
    const inLap = ((car.progress % total) + total) % total;
    return Math.min(3, Math.floor((inLap / total) * 3) + 1);
  }

  bestLap(car) {
    return car.lapTimes.length ? Math.min(...car.lapTimes) : null;
  }

  ordinal(n) {
    if (n === 1) return 'st';
    if (n === 2) return 'nd';
    if (n === 3) return 'rd';
    return 'th';
  }

  formatTime(t) {
    if (t == null || !isFinite(t)) return '—';
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${m}:${s.toFixed(3).padStart(6, '0')}`;
  }

  startRace() {
    this.buildGrid();
    this.state = 'countdown';
    this.countdown = 3.6; // 3-2-1 then GO
    this.lastCountTick = 4;
    this.sound.ensure();
    this.announce('Race starting. Five laps of the Ember Ridge Circuit.');
  }

  announce(text) {
    if (statusEl) statusEl.textContent = text;
  }

  // One fixed step of the race simulation. `autoPlayer` drives the player
  // car with the AI (used for the staged screenshots).
  step(dt, autoPlayer) {
    const player = this.playerCar();
    const total = this.track.total;
    if (this.state === 'countdown') {
      this.countdown -= dt;
      const tick = Math.ceil(this.countdown);
      if (tick !== this.lastCountTick && tick >= 0) {
        this.lastCountTick = tick;
        this.sound.countdownTick(tick === 0);
      }
      if (this.countdown <= 0) {
        this.state = 'racing';
        this.sound.countdownTick(true);
      }
    }
    if (this.state !== 'racing') return;

    this.raceTime += dt;
    const playerProgress = player.progress;
    for (const car of this.cars) {
      if (car.finished) continue;
      let input;
      if (car.isPlayer && !autoPlayer) {
        input = this.input.drive();
      } else {
        // Rubber-band: a rival far behind gets a nudge, one far ahead
        // eases off, so the field stays close for the whole race.
        let band = 1;
        if (!car.isPlayer) {
          const gap = playerProgress - car.progress;
          if (gap > 500) band = 1.045;
          else if (gap < -500) band = 0.965;
        }
        input = car.aiInput(dt, this.rng, this.cars, band);
      }
      const prevX = car.x;
      const prevY = car.y;
      const wasDrifting = car.drifting;
      car.step(dt, input);
      // Lap bookkeeping.
      const lapNow = Math.floor(car.progress / total) + 1;
      if (lapNow > car.lap && car.progress > 0) {
        const lapTime = this.raceTime - car.lastLapMark;
        car.lapTimes.push(lapTime);
        car.lastLapMark = this.raceTime;
        car.lap = lapNow;
        if (car.isPlayer) {
          this.sound.lapChime();
          this.announce(`Lap ${Math.min(lapNow, RACE_LAPS)} of ${RACE_LAPS}.`);
        }
      }
      if (car.progress >= RACE_LAPS * total && !car.finished) {
        car.finished = true;
        car.finishTime = this.raceTime;
        if (car.isPlayer) {
          this.state = 'finished';
          this.sound.finishFanfare();
          this.announce('Race finished.');
        }
      }
      // Tyre marks and dust while sliding or off the asphalt.
      if (car.drifting && Math.abs(car.speed) > 120) {
        this.marks.push({ x1: prevX, y1: prevY, x2: car.x, y2: car.y, life: 1 });
        if (this.marks.length > 300) this.marks.splice(0, this.marks.length - 300);
        if (Math.random() < 0.35) this.spawnPuff(car.x, car.y, 'rgba(200,200,200,A)');
      } else if (car.offTrack && Math.abs(car.speed) > 90 && Math.random() < 0.3) {
        this.spawnPuff(car.x, car.y, 'rgba(190,150,95,A)');
      }
      if (wasDrifting !== car.drifting && car.isPlayer && !autoPlayer) {
        // (kept simple: skid audio is driven from the frame update)
      }
    }
    // Bumper cars.
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        if (resolveCollision(this.cars[i], this.cars[j])) {
          if (this.cars[i].isPlayer || this.cars[j].isPlayer) this.sound.bump();
        }
      }
    }
    // Fade marks and particles.
    for (const m of this.marks) m.life -= dt * 0.12;
    this.marks = this.marks.filter((m) => m.life > 0);
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.98;
      p.vy *= 0.98;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  spawnPuff(x, y, color) {
    this.particles.push({
      x: x + (Math.random() - 0.5) * 14,
      y: y + (Math.random() - 0.5) * 14,
      vx: (Math.random() - 0.5) * 24,
      vy: (Math.random() - 0.5) * 24,
      life: 0.7,
      maxLife: 0.7,
      size: 5 + Math.random() * 5,
      color,
    });
  }

  render() {
    const r = this.renderer;
    const ctx = r.ctx;
    ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    r.drawBackground();
    r.drawTrack(this.startS);
    r.drawTyreMarks(this.marks);
    // Slowest first so the leader draws on top in a pile-up.
    const ordered = [...this.cars].sort((a, b) => a.progress - b.progress);
    for (const car of ordered) r.drawCar(car);
    r.drawParticles(this.particles);
    if (this.state === 'title') {
      r.drawTitle(this);
    } else if (this.state === 'paused') {
      r.drawHUD(this);
      r.drawPaused();
    } else if (this.state === 'finished') {
      r.drawHUD(this);
      r.drawFinish(this);
    } else {
      r.drawHUD(this);
    }
  }

  // --- input routing --------------------------------------------------

  hitButton(x, y) {
    for (const [name, r] of Object.entries(this.renderer.buttons)) {
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return name;
    }
    return null;
  }

  hitPad(x, y) {
    for (const [name, r] of Object.entries(this.renderer.pads)) {
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return name;
    }
    return null;
  }

  handlePointerDown(e) {
    const p = this.input.toGameCoords(e);
    this.sound.ensure();
    const button = this.hitButton(p.x, p.y);
    if (button === 'start') return this.startRace();
    if (button === 'again') return this.startRace();
    if (button === 'resume') {
      this.state = 'racing';
      return;
    }
    if (button === 'pause') {
      this.state = 'paused';
      return;
    }
    if (button === 'sound') {
      this.sound.setMuted(!this.sound.muted);
      return;
    }
    if (this.state === 'racing' || this.state === 'countdown') {
      const pad = this.hitPad(p.x, p.y);
      if (pad) this.input.pressPad(e.pointerId, pad);
    }
  }

  handlePointerUp(e) {
    this.input.releasePad(e.pointerId);
  }

  handleKeys() {
    const input = this.input;
    if (input.wasPressed('m')) this.sound.setMuted(!this.sound.muted);
    if (input.wasPressed('enter') && this.state === 'title') this.startRace();
    if (input.wasPressed('r') && (this.state === 'finished' || this.state === 'racing' || this.state === 'paused')) {
      this.startRace();
    }
    if (input.wasPressed('p')) {
      if (this.state === 'racing' || this.state === 'countdown') this.state = 'paused';
      else if (this.state === 'paused') this.state = 'racing';
    }
  }

  // --- deterministic screenshot staging --------------------------------

  // Run the simulation forward `seconds` at a fixed step with the AI
  // driving every car, then freeze on a single rendered frame.
  simulate(seconds, autoPlayer = true) {
    this.state = 'racing';
    this.countdown = 0;
    const dt = 1 / 60;
    const steps = Math.round(seconds / dt);
    for (let i = 0; i < steps; i++) this.step(dt, autoPlayer);
    this.frozen = true;
    this.render();
    window.__gameReady = true;
  }

  stageShot() {
    this.rng = mulberry32(this.seed);
    if (this.shot === 'race') {
      // Mid-race, lap 3, cars bunched through the S-curves at the top.
      this.startRace();
      this.countdown = 0;
      this.state = 'racing';
      this.simulate(31);
    } else if (this.shot === 'corner') {
      // The player on the brakes into the hairpin, tail already sliding.
      this.startRace();
      this.countdown = 0;
      this.state = 'racing';
      const player = this.playerCar();
      const hairpinS = this.track.nearest(1010, 185).s;
      player.placeAt(hairpinS - 130, 12);
      player.speed = 285;
      player.vx = Math.cos(player.angle) * 285;
      player.vy = Math.sin(player.angle) * 285;
      // The rivals: one just ahead in the hairpin, one alongside behind.
      const rivals = this.cars.filter((c) => !c.isPlayer);
      rivals[0].placeAt(hairpinS + 30, -14);
      rivals[0].speed = 210;
      rivals[1].placeAt(hairpinS - 210, 16);
      rivals[1].speed = 265;
      rivals[2].placeAt(hairpinS - 300, -10);
      rivals[2].speed = 255;
      // Throw the player into the hairpin: full lock and handbrake for the
      // turn-in so the tail steps out and lays rubber, then power out on
      // the racing line. Freeze mid-corner, mid-drift.
      const dt = 1 / 60;
      for (let i = 0; i < 64; i++) {
        for (const car of this.cars) {
          if (car.isPlayer) {
            const prevX = car.x;
            const prevY = car.y;
            let input;
            if (i < 42) {
              input = { throttle: 1, brake: 0, steer: -1, handbrake: true };
            } else {
              input = car.aiInput(dt, this.rng, this.cars, 1);
              input.throttle = Math.max(input.throttle, 0.6);
            }
            car.step(dt, input);
            if (car.drifting) {
              this.marks.push({ x1: prevX, y1: prevY, x2: car.x, y2: car.y, life: 1 });
            }
          } else {
            car.step(dt, car.aiInput(dt, this.rng, this.cars, 1));
          }
        }
        for (const m of this.marks) m.life -= dt * 0.02;
      }
      this.raceTime = 41.86;
      player.lap = 3;
      player.progress = this.track.total * 2.42;
      this.frozen = true;
      this.render();
      window.__gameReady = true;
    } else if (this.shot === 'finish') {
      // A whole race, simulated, ending with the results screen.
      this.startRace();
      this.countdown = 0;
      this.state = 'racing';
      const dt = 1 / 60;
      let steps = 0;
      while (this.state !== 'finished' && steps < 60 * 240) {
        this.step(dt, true);
        steps++;
      }
      // Let the rivals close out their own laps for a full table.
      for (const car of this.cars) {
        if (!car.finished && car.progress > this.track.total * (RACE_LAPS - 0.5)) {
          car.finished = true;
          car.finishTime = this.raceTime + (this.track.total * RACE_LAPS - car.progress) / 260;
        }
        if (car.lapTimes.length === 0) car.lapTimes = [this.raceTime / 3];
        if (car.lapTimes.length === 1) car.lapTimes.push(this.raceTime / 3);
        if (car.lapTimes.length === 2) car.lapTimes.push(this.raceTime / 3);
      }
      this.frozen = true;
      this.render();
      window.__gameReady = true;
    } else {
      // Title screen.
      this.render();
      window.__gameReady = true;
    }
  }

  // --- main loop ---------------------------------------------------------

  frame(now) {
    if (this.frozen) return;
    const dt = Math.min(0.05, (now - (this.lastNow || now)) / 1000 || 0.016);
    this.lastNow = now;
    this.handleKeys();
    if (this.state === 'racing' || this.state === 'countdown') {
      this.step(dt, false);
      const player = this.playerCar();
      this.sound.updateEngine(
        Math.min(1, Math.abs(player.speed) / player.spec.topSpeed),
        player.drifting,
        this.state === 'racing',
      );
    } else {
      this.sound.updateEngine(0, false, false);
    }
    this.render();
    this.input.consume();
    requestAnimationFrame((t) => this.frame(t));
  }

  run() {
    canvas.addEventListener('pointerdown', (e) => this.handlePointerDown(e));
    canvas.addEventListener('pointerup', (e) => this.handlePointerUp(e));
    canvas.addEventListener('pointercancel', (e) => this.handlePointerUp(e));
    if (this.shot && this.shot !== 'title') {
      this.stageShot();
      return;
    }
    this.render();
    window.__gameReady = true;
    requestAnimationFrame((t) => this.frame(t));
  }
}

const game = new Game();
window.__emberRidge = game;
game.run();
