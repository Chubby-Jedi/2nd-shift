// Tiny synthesized sounds, so there are no audio files to ship.
export class Sound {
  constructor(volume) { this.volume = volume; this.ctx = null; }

  /** Browsers only allow audio after a click or key press. */
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    // The condenser: two detuned drones, louder when you're near
    this.hum = this.ctx.createGain();
    this.hum.gain.value = 0;
    this.hum.connect(this.master);
    for (const f of [82, 123.5]) {
      const o = this.ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.connect(this.hum);
      o.start();
    }
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  setHum(level) { if (this.ctx) this.hum.gain.setTargetAtTime(level * 0.12, this.ctx.currentTime, 0.15); }

  note(freq, at = 0, length = 0.12, type = 'sine', gain = 0.2, slide = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * slide, t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + length + 0.02);
  }

  play(name) {
    const n = (...a) => this.note(...a);
    ({
      step: () => n(95 + Math.random() * 25, 0, 0.07, 'triangle', 0.1, 0.5),
      click: () => n(520, 0, 0.05, 'triangle', 0.1),
      deny: () => { n(180, 0, 0.1, 'square', 0.05); n(140, 0.09, 0.14, 'square', 0.05); },
      door: () => n(150, 0, 0.22, 'sawtooth', 0.05, 1.7),
      cash: () => { n(988, 0, 0.08, 'square', 0.06); n(1319, 0.07, 0.25, 'square', 0.06); },
      miss: () => n(160, 0, 0.2, 'sawtooth', 0.08, 0.6),
      good: () => n(660, 0, 0.18, 'sine', 0.2),
      perfect: () => { n(784, 0, 0.2); n(1175, 0.05, 0.3); },
      ready: () => { n(659, 0, 0.2); n(880, 0.14, 0.4); },
      collect: () => { n(523, 0, 0.1); n(659, 0.07, 0.1); n(784, 0.14, 0.2); },
      upgrade: () => [392, 523, 659, 784, 1047].forEach((f, i) => n(f, i * 0.09, 0.3, 'triangle', 0.2)),
    })[name]?.();
  }
}
