// Synthesised sound: no audio files, everything is built with WebAudio.
// An engine hum that follows the player's speed, a skid hiss, countdown
// beeps and a little lap/finish chime. Silent until the first gesture.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skidSource = null;
    this.skidGain = null;
    this.skidFilter = null;
    this.muted = false;
  }

  // Call from a user gesture. Safe to call repeatedly.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);

      // Engine: a sawtooth plus a sub octave, pitched by speed.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'square';
      this.engineOsc2.frequency.value = 28;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const engineFilter = this.ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 900;
      this.engineOsc.connect(engineFilter);
      this.engineOsc2.connect(engineFilter);
      engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc.start();
      this.engineOsc2.start();

      // Skid: looped noise through a band-pass.
      const len = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.skidSource = this.ctx.createBufferSource();
      this.skidSource.buffer = buffer;
      this.skidSource.loop = true;
      this.skidFilter = this.ctx.createBiquadFilter();
      this.skidFilter.type = 'bandpass';
      this.skidFilter.frequency.value = 1100;
      this.skidFilter.Q.value = 1.2;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSource.connect(this.skidFilter);
      this.skidFilter.connect(this.skidGain);
      this.skidGain.connect(this.master);
      this.skidSource.start();
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.05);
    }
  }

  // Called every frame while racing: speedFrac 0..1, drifting bool.
  updateEngine(speedFrac, drifting, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 52 + speedFrac * 165 + (drifting ? 18 : 0);
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing ? 0.05 + speedFrac * 0.075 : 0, t, 0.1);
    this.skidGain.gain.setTargetAtTime(drifting && racing ? 0.06 : 0, t, 0.06);
  }

  beep(freq, duration, when = 0, type = 'sine', volume = 0.22) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  countdownTick(final) {
    this.beep(final ? 880 : 440, final ? 0.5 : 0.16, 0, 'square', 0.16);
  }

  lapChime() {
    this.beep(660, 0.14, 0, 'triangle', 0.2);
    this.beep(880, 0.22, 0.12, 'triangle', 0.2);
  }

  finishFanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.3, i * 0.13, 'triangle', 0.2));
  }

  bump() {
    this.beep(140, 0.09, 0, 'sawtooth', 0.12);
  }
}
