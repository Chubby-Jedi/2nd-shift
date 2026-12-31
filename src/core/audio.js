// Plays the sounds from sounds.js.
import { NAMES, LOOPS, PLUCKS, make, takes, loop } from './sounds.js';

const VOICES = 14; // sounds at once; past that the oldest makes room
const GAP = 0.03; // seconds before the same sound may start again, so a pile-up isn't one loud bang

export class Sound {
  /** slow: the processor is busy drawing, so keep more sound ready ahead of time or it crackles. */
  constructor(volume, slow = false) { this.volume = volume; this.slow = slow; this.ctx = null; this.takes = {}; this.last = {}; this.live = new Set(); }

  /** Browsers only allow audio after a click or key press. */
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume(); return; }
    if (!window.AudioContext) return;
    this.ctx = new AudioContext({ latencyHint: this.slow ? 'playback' : 'interactive' });
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    // Evens out the moments when a lot happens at once
    this.master.connect(new DynamicsCompressorNode(this.ctx, { threshold: -12, ratio: 4, attack: 0.004, release: 0.18, knee: 10 })).connect(this.ctx.destination);
    this.beds = {};
    // Worked out a few at a time, so starting the game doesn't hitch
    const todo = [...LOOPS.map((n) => () => this.bed(n)), ...NAMES.map((n) => () => this.load(n))];
    const next = () => { todo.shift()?.(); if (todo.length) setTimeout(next, 15); };
    next();
  }

  /** Nothing plays on while the tab is in the background. */
  rest(hidden) { if (!this.ctx) return; if (hidden) this.ctx.suspend(); else this.ctx.resume(); }

  buffer(data) { const b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate); b.copyToChannel(data, 0); return b; }

  load(name) { return (this.takes[name] ??= Array.from({ length: takes(name) }, (_, i) => this.buffer(make(name, i, this.ctx.sampleRate)))); }

  bed(name) {
    const gain = new GainNode(this.ctx, { gain: 0 });
    const src = new AudioBufferSourceNode(this.ctx, { buffer: this.buffer(loop(name, this.ctx.sampleRate)), loop: true });
    src.connect(gain).connect(this.master);
    src.start();
    this.beds[name] = gain;
  }

  level(name, v, ease) {
    const bed = this.beds?.[name];
    if (!bed || Math.abs((bed.want ?? 0) - v) < 0.0004) return;
    bed.want = v;
    bed.gain.setTargetAtTime(v, this.ctx.currentTime, ease);
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }

  setRain(level) { this.level('rain', level * 0.12, 0.4); }

  /** Only heard right beside a grow light, and barely. */
  setHum(level) { this.level('light', Math.max(0, level * 1.5 - 0.5) ** 2 * 0.012, 0.3); }

  /** One note up a friendly scale: each bud, or each hit in a row, a step higher. */
  pluck(step) { this.play(`pluck${Math.min(PLUCKS - 1, Math.max(0, Math.round(step)))}`); }

  play(name) {
    const { ctx } = this;
    if (!ctx || ctx.state === 'closed' || !this.volume || !takes(name)) return;
    const now = ctx.currentTime;
    if (now - (this.last[name] ?? -1) < GAP) return;
    this.last[name] = now;
    const all = this.load(name);
    const src = new AudioBufferSourceNode(ctx, { buffer: all[Math.floor(Math.random() * all.length)], playbackRate: all.length > 1 ? 0.95 + Math.random() * 0.1 : 1 });
    if (this.live.size >= VOICES) this.live.values().next().value.stop();
    this.live.add(src);
    src.onended = () => this.live.delete(src);
    src.connect(this.master);
    src.start();
  }
}
