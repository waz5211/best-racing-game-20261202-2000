// Keyboard + mouse input. The keyboard drives with arrows/WASD, Space is
// the handbrake, P pauses, R restarts, M mutes, Enter starts. The mouse
// clicks the on-screen buttons and, while racing, holds the touch pads:
// bottom-left steers, bottom-right is throttle and brake.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered keys, consumed each frame
    this.padSteer = 0; // -1 left, +1 right, from the steer pads
    this.padThrottle = false;
    this.padBrake = false;
    this.pointer = { x: 0, y: 0, down: false };
    this.activePads = new Map(); // pointerId -> 'left' | 'right' | 'throttle' | 'brake'

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
      if (!e.repeat) this.pressed.add(e.key.toLowerCase());
      this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.activePads.clear();
      this.padSteer = 0;
      this.padThrottle = false;
      this.padBrake = false;
    });

    canvas.addEventListener('pointermove', (e) => {
      const p = this.toGameCoords(e);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
    });
    // Clicks and pad holds are routed by the game itself (Game.handlePointerDown),
    // which owns the buttons; this class only tracks keys and pad state.
  }

  toGameCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 1280,
      y: ((e.clientY - rect.top) / rect.height) * 720,
    };
  }

  // True once for the frame after the key went down.
  wasPressed(key) {
    return this.pressed.has(key.toLowerCase());
  }

  consume() {
    this.pressed.clear();
    this.pointerDownAt = null;
  }

  // Driving input merged from keyboard and touch pads.
  drive() {
    let steer = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a')) steer -= 1;
    if (this.keys.has('arrowright') || this.keys.has('d')) steer += 1;
    steer += this.padSteer;
    let throttle = 0;
    if (this.keys.has('arrowup') || this.keys.has('w')) throttle = 1;
    if (this.padThrottle) throttle = 1;
    let brake = 0;
    if (this.keys.has('arrowdown') || this.keys.has('s')) brake = 1;
    if (this.padBrake) brake = 1;
    const handbrake = this.keys.has(' ');
    return {
      throttle,
      brake,
      steer: Math.max(-1, Math.min(1, steer)),
      handbrake,
    };
  }

  // Called by the game when a pointer goes down inside a named pad rect.
  pressPad(pointerId, pad) {
    this.activePads.set(pointerId, pad);
    this.recomputePads();
  }

  releasePad(pointerId) {
    this.activePads.delete(pointerId);
    this.recomputePads();
  }

  recomputePads() {
    let steer = 0;
    let throttle = false;
    let brake = false;
    for (const pad of this.activePads.values()) {
      if (pad === 'left') steer -= 1;
      if (pad === 'right') steer += 1;
      if (pad === 'throttle') throttle = true;
      if (pad === 'brake') brake = true;
    }
    this.padSteer = Math.max(-1, Math.min(1, steer));
    this.padThrottle = throttle;
    this.padBrake = brake;
  }
}
