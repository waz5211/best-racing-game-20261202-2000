// Car physics and the AI drivers. A car is a point with a heading and a
// velocity vector: the engine pushes along the heading, the tyres bleed off
// sideways slide (less so with the handbrake held, which is how you drift),
// and leaving the asphalt drags the car down hard.

import { PHYSICS, TRACK_HALF_WIDTH } from './config.js';

export class Car {
  constructor(spec, track, startS) {
    this.spec = spec;
    this.track = track;
    this.startS = startS;
    this.name = spec.name;
    this.driver = spec.driver;
    this.isPlayer = spec.isPlayer;
    // Pose.
    this.x = 0;
    this.y = 0;
    this.angle = 0;
    // Velocity vector; `speed` is the forward component, kept for the HUD.
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    // Race progress: unwrapped arc distance along the centreline.
    this.s = startS;
    this.lastRawS = startS;
    this.progress = 0; // s minus the start line, unwrapped
    this.lap = 1;
    this.finished = false;
    this.finishTime = null;
    this.lapTimes = [];
    this.lastLapMark = 0; // progress at the last completed lap
    this.offTrack = false;
    this.drifting = false;
    this.lateralSpeed = 0;
    // AI state.
    this.aiOffset = 0;
    this.aiOffsetTarget = 0;
    this.aiOffsetTimer = 0;
  }

  placeAt(s, lateral) {
    const p = this.track.pointAt(s);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    this.x = p.x + nx * lateral;
    this.y = p.y + ny * lateral;
    this.angle = p.angle;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.s = this.track.wrap(s);
    this.lastRawS = this.s;
    // Progress is measured from the start line, not from the spline's
    // origin: a car on the grid sits a few dozen px behind the line.
    const total = this.track.total;
    let rel = this.s - this.startS;
    if (rel > total / 2) rel -= total;
    if (rel < -total / 2) rel += total;
    this.progress = rel;
    this.lap = 1;
    this.finished = false;
    this.finishTime = null;
    this.lapTimes = [];
    this.lastLapMark = 0;
    this.offTrack = false;
    this.drifting = false;
  }

  // One physics step. `input` is { throttle 0..1, brake 0..1, steer -1..1,
  // handbrake bool }. The engine pushes along the heading, the heading
  // turns under the car, and the velocity keeps its old direction until
  // the tyres bleed the sideways slide off — that lag is the drift.
  step(dt, input) {
    const fx = Math.cos(this.angle);
    const fy = Math.sin(this.angle);
    const forward = this.vx * fx + this.vy * fy;

    // Engine, brake and reverse, applied to the velocity along the heading.
    let dv = 0;
    if (input.throttle > 0) dv += this.spec.accel * input.throttle * dt;
    if (input.brake > 0) {
      if (forward > 8) dv -= PHYSICS.brakeForce * input.brake * dt;
      else dv -= this.spec.accel * 0.55 * input.brake * dt; // reverse
    }
    this.vx += fx * dv;
    this.vy += fy * dv;

    // Steering: sharper at low speed, steadier at high speed, and weaker
    // when the car is barely moving or rolling backwards.
    const moved = forward + dv;
    const speedFrac = Math.min(1, Math.abs(moved) / this.spec.topSpeed);
    const turnRate =
      PHYSICS.maxSteerLow + (PHYSICS.maxSteerHigh - PHYSICS.maxSteerLow) * speedFrac;
    const steerAuthority = Math.max(-1, Math.min(1, moved / 70));
    this.angle += input.steer * turnRate * steerAuthority * dt;

    // Split the velocity against the NEW heading: the part along it is the
    // speed, the part across it is the slide the tyres must scrub off.
    const nfx = Math.cos(this.angle);
    const nfy = Math.sin(this.angle);
    let fwd = this.vx * nfx + this.vy * nfy;
    const latX = this.vx - nfx * fwd;
    const latY = this.vy - nfy * fwd;
    this.lateralSpeed = Math.hypot(latX, latY);

    // Drag + rolling resistance, and the dirt's extra drag and speed cap.
    const drag = PHYSICS.drag + (this.offTrack ? PHYSICS.offTrackDrag : 0);
    fwd *= Math.exp(-drag * dt);
    const top = this.offTrack
      ? Math.min(this.spec.topSpeed, PHYSICS.offTrackTopSpeed)
      : this.spec.topSpeed;
    if (fwd > top) fwd = top;
    if (fwd < -PHYSICS.reverseTopSpeed) fwd = -PHYSICS.reverseTopSpeed;
    if (input.handbrake) fwd *= Math.exp(-0.9 * dt);

    // Grip bleeds the slide away (slowly with the handbrake held).
    const grip = input.handbrake ? PHYSICS.handbrakeGrip : this.spec.grip;
    const slide = Math.exp(-grip * dt);
    this.vx = nfx * fwd + latX * slide;
    this.vy = nfy * fwd + latY * slide;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.speed = fwd;
    this.drifting = this.lateralSpeed > 55 && Math.abs(fwd) > 120;

    this.updateProgress(dt);
  }

  // Advance the car's progress along the track, guarded so cutting across
  // the infield can never teleport it forward: per-frame progress is
  // clamped to what the car could actually have covered.
  updateProgress(dt) {
    const near = this.track.nearest(this.x, this.y);
    const total = this.track.total;
    let delta = near.s - this.lastRawS;
    if (delta > total / 2) delta -= total;
    if (delta < -total / 2) delta += total;
    const maxStep = Math.abs(this.speed) * dt * 1.6 + 6;
    if (delta > maxStep) delta = maxStep;
    if (delta < -maxStep) delta = -maxStep;
    // Progress only counts while the car is on or just beside the asphalt;
    // lost in the desert, it stays where it was.
    if (near.dist < TRACK_HALF_WIDTH + 120) {
      this.s = this.track.wrap(this.lastRawS + delta);
      this.lastRawS = this.s;
      this.progress += delta;
    }
    this.offTrack = near.dist > TRACK_HALF_WIDTH + 4;
    this.nearDist = near.dist;
    this.nearIndex = near.index;
  }

  // What the AI wants to do this step: chase a point up the road, brake
  // for corners by their curvature, and ease off when tucked behind a
  // slower car. `others` are the other cars, for the follow behaviour.
  aiInput(dt, rng, others, rubberBand) {
    this.aiOffsetTimer -= dt;
    if (this.aiOffsetTimer <= 0) {
      this.aiOffsetTimer = 2.5 + rng() * 2.5;
      this.aiOffsetTarget = (rng() * 2 - 1) * 26;
    }
    this.aiOffset += (this.aiOffsetTarget - this.aiOffset) * Math.min(1, dt * 0.8);

    const speed = Math.max(0, this.speed);
    const lookahead = 70 + speed * 0.5;
    const target = this.track.pointAt(this.s + lookahead);
    const nx = -Math.sin(target.angle);
    const ny = Math.cos(target.angle);
    const tx = target.x + nx * this.aiOffset;
    const ty = target.y + ny * this.aiOffset;
    const desired = Math.atan2(ty - this.y, tx - this.x);
    let diff = desired - this.angle;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const steer = Math.max(-1, Math.min(1, diff * 2.4));

    // Corner speed: the tighter the bend ahead, the slower the target.
    const curv = Math.max(
      this.track.curvatureAt(this.s + 90),
      this.track.curvatureAt(this.s + 170),
    );
    let targetSpeed = this.spec.topSpeed * rubberBand;
    if (curv > 0.0004) {
      targetSpeed = Math.min(targetSpeed, Math.sqrt(620 / curv));
    }
    // Don't ram the car ahead: match its pace when close and in front.
    for (const other of others) {
      if (other === this || other.finished) continue;
      const gap = other.progress - this.progress;
      if (gap > 0 && gap < 55) {
        const ahead = this.track.pointAt(other.s);
        const dx = ahead.x - this.x;
        const dy = ahead.y - this.y;
        const along = dx * Math.cos(this.angle) + dy * Math.sin(this.angle);
        if (along > 0 && along < 70) targetSpeed = Math.min(targetSpeed, Math.max(120, other.speed));
      }
    }
    const throttle = speed < targetSpeed ? 1 : 0;
    const brake = speed > targetSpeed * 1.06 ? 1 : 0;
    return { throttle, brake, steer, handbrake: false };
  }
}

// Resolve a bumper-to-bumper touch between two cars: push them apart and
// scrub a little speed off both.
export function resolveCollision(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = PHYSICS.collisionRadius * 2;
  if (d === 0 || d >= min) return false;
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  a.vx *= 0.94;
  a.vy *= 0.94;
  b.vx *= 0.94;
  b.vy *= 0.94;
  return true;
}
