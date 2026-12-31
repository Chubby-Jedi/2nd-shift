// The rules of the three hands-on jobs: watering, harvesting and packing. No drawing, no clock of their own.
// They are told how much time has passed, or when something was pressed, so they play the same at 5 FPS and at 144.

const TICK = 1 / 120;
const PACE = 1.5; // how fast the ring goes round the pot, in radians a second: once every four seconds or so

/** Keep the pour on a ring that travels round the pot until the soil has had enough. */
export class WaterJob {
  /** wide: the shower head is easier to aim. steady: the ring stays in the middle. */
  constructor({ rng = Math.random, wide = false, steady = false } = {}) {
    Object.assign(this, { steady, need: 1.35, radius: steady ? 0.4 : wide ? 0.38 : 0.3, aim: { x: 0, y: 0 }, pouring: false, fill: 0, spilled: 0, time: 0 });
    this.phase = rng() * Math.PI * 2;
  }

  get target() {
    if (this.steady) return { x: 0, y: 0 };
    // Round and round the plant, never through the middle: holding still there waters nothing. It drifts in and out a little so it isn't a clock hand.
    const a = this.time * PACE + this.phase;
    const r = 0.6 + 0.06 * Math.sin(this.time * 2.1 + this.phase * 3);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  }
  get onTarget() { const t = this.target; return Math.hypot(this.aim.x - t.x, this.aim.y - t.y) <= this.radius; }
  get done() { return this.fill >= 1; }

  update(dt) {
    for (let left = dt; left > 1e-9 && !this.done; left -= TICK) {
      const h = Math.min(TICK, left);
      this.time += h;
      if (!this.pouring) continue;
      if (this.onTarget) this.fill = Math.min(1, this.fill + h / this.need);
      else { this.spilled += h; this.fill = Math.max(0, this.fill - h * 0.2); } // so parking in one spot and waiting for the ring to come by never adds up
    }
  }

  get verdict() { return this.spilled < 0.15 ? 'Not a drop wasted' : this.spilled < 0.8 ? 'Mostly in the pot' : 'The floor got some too'; }
}

/** Snip every bud once. */
export class HarvestJob {
  /** taken: bits for the ones already cut on an earlier visit. */
  constructor(count, taken = 0) { this.left = new Set(Array.from({ length: count }, (_, i) => i).filter((i) => !((taken >> i) & 1))); this.cut = []; this.count = count; this.streak = 0; this.last = -9; }
  get done() { return this.left.size === 0; }
  get progress() { return 1 - this.left.size / this.count; }
  /** Returns how many quick ones in a row this makes, or 0 if that one was already cut. */
  snip(i, t) {
    if (!this.left.delete(i)) return 0;
    this.cut.push(i);
    this.streak = t - this.last < 0.8 ? this.streak + 1 : 1;
    this.last = t;
    return this.streak;
  }
}
