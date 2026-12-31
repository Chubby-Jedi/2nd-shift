// Every sound in the game, worked out as plain samples. Knocks, mallets, water and cloth rather than bare beeps.
// No audio files to download, and playing one costs the browser no more than playing a recording.

const TAU = Math.PI * 2;
const NOTE = (n) => 261.63 * 2 ** (n / 12); // semitones above middle C

/** A small random generator, so every take is the same on every machine. */
const dice = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 31 - 1; };

class Take {
  constructor(seconds, rate, seed = 1) { this.rate = rate; this.data = new Float32Array(Math.ceil(seconds * rate)); this.rnd = dice(seed); }

  /** A tone that rings out. bend: how far it slides, as a ratio. soft: seconds to swell up, so it never starts with a click. */
  ring(freq, at, fade, gain, { bend = 1, soft = 0.003 } = {}) {
    const { data, rate } = this;
    const from = Math.floor(at * rate), n = Math.min(data.length - from, Math.ceil(fade * 7 * rate));
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      phase += (freq * (1 + (bend - 1) * Math.min(1, t / (fade * 2)))) / rate;
      data[from + i] += Math.sin(phase * TAU) * gain * Math.exp(-t / fade) * Math.min(1, t / soft);
    }
    return this;
  }

  /** Noise between two pitches, with a swell and a fade: cloth, grit, air, water. */
  air(low, high, at, length, gain, { swell = 0.15, power = 2 } = {}) {
    const { data, rate, rnd } = this;
    const from = Math.floor(at * rate), n = Math.min(data.length - from, Math.ceil(length * rate));
    const a = 1 - Math.exp((-TAU * high) / rate), b = 1 - Math.exp((-TAU * low) / rate);
    let l1 = 0, l2 = 0, h = 0;
    for (let i = 0; i < n; i++) {
      l1 += (rnd() - l1) * a; l2 += (l1 - l2) * a; h += (l2 - h) * b;
      const k = i / n;
      data[from + i] += (l2 - h) * gain * Math.min(1, k / swell) * (1 - k) ** power;
    }
    return this;
  }

  /** A wooden mallet bar: the note, and a short knock two octaves up. */
  bar(note, at, gain, fade = 0.13) { const f = NOTE(note); return this.ring(f, at, fade, gain).ring(f * 3.93, at, fade * 0.22, gain * 0.28, { soft: 0.001 }).ring(f * 0.5, at, fade * 0.6, gain * 0.2); }

  /** A small bell. */
  bell(note, at, gain, fade = 0.2) { const f = NOTE(note); return this.ring(f, at, fade, gain).ring(f * 2.01, at, fade * 0.6, gain * 0.35).ring(f * 2.99, at, fade * 0.3, gain * 0.16); }

  /** A dull knock on something solid. */
  knock(freq, at, gain, fade = 0.035) { return this.ring(freq, at, fade, gain, { bend: 0.62 }).ring(freq * 2.7, at, fade * 0.3, gain * 0.22, { bend: 0.8 }); }

  /** Scale to a set loudness and fade the very end, so nothing clicks or shouts. */
  done(peak) {
    const { data, rate } = this;
    let top = 0;
    for (const v of data) top = Math.max(top, Math.abs(v));
    const k = top ? peak / top : 0, tail = Math.min(data.length, Math.floor(rate * 0.015));
    for (let i = 0; i < data.length; i++) data[i] *= k * Math.min(1, (data.length - 1 - i) / tail);
    return data;
  }
}

const drops = (t, count, spread, low, high, gain) => { for (let i = 0; i < count; i++) { const u = (t.rnd() + 1) / 2; t.ring(low + (high - low) * ((t.rnd() + 1) / 2), u * spread, 0.012 + 0.012 * u, gain * (0.5 + u / 2), { bend: 1.35, soft: 0.004 }); } return t; };

/** name: [seconds, takes, how to make it]. Several takes keep repeated sounds from being identical. */
const RECIPES = {
  step: [0.16, 4, (t, i) => t.knock(78 + i * 5, 0.002, 0.7, 0.028).air(150, 900, 0, 0.07, 1.5).air(300, 1600, 0.045, 0.06, 0.7).done(0.13)],
  land: [0.2, 2, (t, i) => t.knock(66 + i * 5, 0.002, 1, 0.04).air(140, 800, 0, 0.09, 1.3).air(300, 1300, 0.03, 0.08, 0.5).done(0.16)],
  zip: [0.3, 2, (t, i) => { for (let k = 0; k < 13; k++) t.knock(900 + k * 65 + i * 40, 0.004 + k * 0.014, 0.35, 0.006); return t.air(1800, 5200, 0, 0.2, 0.7, { swell: 0.4, power: 1 }).knock(230, 0.2, 0.7, 0.02).done(0.15); }],
  click: [0.07, 1, (t) => t.knock(620, 0.001, 0.6, 0.009).air(700, 3000, 0, 0.02, 0.5).done(0.1)],
  pick: [0.09, 2, (t, i) => t.air(400, 2200, 0, 0.07, 1).knock(340 + i * 25, 0.012, 0.4, 0.012).done(0.12)],
  open: [0.26, 1, (t) => t.air(500, 2600, 0, 0.12, 0.5, { swell: 0.5 }).bar(12, 0.05, 0.5, 0.05).done(0.14)],
  tap: [0.14, 3, (t, i) => t.knock(190 + i * 12, 0.001, 1, 0.024).air(300, 1800, 0, 0.03, 0.8).done(0.24)],
  deny: [0.26, 1, (t) => t.knock(165, 0.002, 0.8, 0.03).knock(130, 0.105, 0.9, 0.038).done(0.2)],
  miss: [0.3, 1, (t) => t.bar(-10, 0.002, 0.7, 0.06).air(200, 900, 0, 0.09, 0.6).done(0.18)],
  rustle: [0.26, 3, (t) => { for (let k = 0; k < 4; k++) t.air(900, 4200, k * 0.05, 0.07 + 0.02 * (t.rnd() + 1), 0.7 + 0.3 * t.rnd(), { swell: 0.4 }); return t.done(0.12); }],
  snip: [0.16, 3, (t, i) => t.air(2200, 6500, 0, 0.03, 0.9).air(1800, 6000, 0.045, 0.045, 1.3).ring(2350 + i * 90, 0.05, 0.012, 0.1).knock(260, 0.055, 0.3, 0.014).done(0.13)],
  pour: [0.7, 3, (t) => drops(t.air(250, 1500, 0, 0.7, 1.1, { swell: 0.3, power: 1 }), 16, 0.55, 380, 1150, 0.2).done(0.14)],
  dig: [0.34, 2, (t) => t.air(180, 1500, 0, 0.13, 1.4).knock(95, 0.01, 0.5).air(160, 1300, 0.14, 0.15, 1.5).knock(85, 0.15, 0.5).done(0.22)],
  place: [0.26, 2, (t, i) => t.knock(98 + i * 7, 0.002, 1, 0.045).air(150, 1100, 0, 0.06, 1).done(0.3)],
  door: [0.42, 1, (t) => t.knock(420, 0.002, 0.25, 0.01).air(1200, 4000, 0, 0.02, 0.5).air(120, 700, 0.05, 0.22, 0.8, { swell: 0.5 }).knock(88, 0.24, 0.9, 0.04).done(0.24)],
  buzz: [0.42, 1, (t) => { for (const [f, g] of [[156, 0.5], [312, 0.3], [470, 0.12]]) for (let k = 0; k < 2; k++) t.ring(f, 0.01 + k * 0.17, 0.045, g, { soft: 0.012 }); return t.done(0.13); }],
  flap: [0.42, 2, (t) => { for (let k = 0; k < 6; k++) t.air(200, 1300, k * 0.06 + 0.004 * (t.rnd() + 1), 0.06, 1 - k * 0.12, { swell: 0.4 }); return t.done(0.12); }],
  text: [0.6, 1, (t) => t.bar(16, 0.002, 0.6, 0.08).bar(21, 0.12, 0.6, 0.11).done(0.2)],
  good: [0.5, 1, (t) => t.bar(9, 0.002, 0.8).done(0.2)],
  perfect: [0.8, 1, (t) => t.bar(12, 0.002, 0.7).bar(19, 0.07, 0.6).bell(24, 0.07, 0.12, 0.12).done(0.24)],
  ready: [0.9, 1, (t) => t.bar(7, 0.002, 0.6).bar(12, 0.15, 0.7, 0.17).done(0.22)],
  collect: [0.6, 1, (t) => t.bar(7, 0.002, 0.5, 0.07).bar(12, 0.07, 0.55, 0.08).bar(16, 0.14, 0.6, 0.1).done(0.2)],
  cash: [0.7, 1, (t) => t.air(2500, 6000, 0, 0.03, 0.5).air(2200, 6000, 0.05, 0.03, 0.5).bell(19, 0.07, 0.5, 0.1).bell(24, 0.13, 0.5, 0.13).knock(120, 0.065, 0.5, 0.03).done(0.2)],
  upgrade: [1.4, 1, (t) => { [0, 4, 7, 12, 16].forEach((n, i) => t.bar(n, 0.002 + i * 0.095, 0.55, 0.16)); return t.bell(24, 0.4, 0.14, 0.18).done(0.26); }],
};
/** Going up a friendly scale: each bud, or each hit in a row, a step higher. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
SCALE.forEach((n, i) => { RECIPES[`pluck${i}`] = [0.4, 1, (t) => t.bar(n + 3, 0.002, 0.7, 0.085).done(0.17)]; });
export const PLUCKS = SCALE.length;

export const NAMES = Object.keys(RECIPES);
export const takes = (name) => RECIPES[name]?.[1] ?? 0;
export function make(name, take = 0, rate = 44100) {
  const [seconds, , recipe] = RECIPES[name];
  return recipe(new Take(seconds, rate, 7 + take * 131 + name.length * 17), take);
}

/** Loops, joined to themselves without a seam. rain: patter on a roof. light: the faint sizzle of a grow light. */
export const LOOPS = ['rain', 'light'];
export function loop(name, rate = 44100) {
  const seconds = name === 'rain' ? 4 : 2, lap = 0.4;
  const t = new Take(seconds + lap, rate, 99);
  const flat = { swell: 0.0001, power: 0 };
  if (name === 'rain') { t.air(300, 2600, 0, seconds + lap, 1, flat); drops(t, 90, seconds, 700, 2200, 0.05); } else {
    t.air(1800, 4200, 0, seconds + lap, 0.35, flat);
    for (let i = 0; i < t.data.length; i++) t.data[i] = t.data[i] * (0.7 + 0.3 * Math.sin((i / rate) * TAU * 100)) + Math.sin((i / rate) * TAU * 100) * 0.02;
  }
  const n = Math.floor(seconds * rate), m = t.data.length - n, out = t.data.slice(0, n);
  let top = 0;
  for (let i = 0; i < m; i++) { const k = i / m; out[i] = t.data[i] * Math.sqrt(k) + t.data[n + i] * Math.sqrt(1 - k); }
  for (const v of out) top = Math.max(top, Math.abs(v));
  return out.map((v) => (v / top) * 0.5);
}
