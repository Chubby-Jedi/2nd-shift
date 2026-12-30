// The rules of the three hands-on jobs: watering, harvesting and packing. No drawing, no clock of their own.
// They are told how much time has passed, or when something was pressed, so they play the same at 5 FPS and at 144.

const TICK = 1 / 120;

/** Keep the pour on a wandering ring until the soil has had enough. */
export class WaterJob {
  /** wide: the shower head is easier to aim. easy: the ring stands still. */
  constructor({ rng = Math.random, wide = false, easy = false } = {}) {
    Object.assign(this, { easy, need: 1.35, radius: wide ? 0.5 : 0.36, aim: { x: 0, y: 0 }, pouring: false, fill: 0, spilled: 0, time: 0 });
    this.phase = rng() * Math.PI * 2;
  }

  get target() {
    if (this.easy) return { x: 0, y: 0 };
    const t = this.time * 1.5 + this.phase;
    return { x: Math.cos(t) * 0.5, y: Math.sin(t * 1.37) * 0.42 };
  }
  get onTarget() { const t = this.target; return Math.hypot(this.aim.x - t.x, this.aim.y - t.y) <= this.radius; }
  get done() { return this.fill >= 1; }

  update(dt) {
    for (let left = dt; left > 1e-9 && !this.done; left -= TICK) {
      const h = Math.min(TICK, left);
      this.time += h;
      if (!this.pouring) continue;
      if (this.onTarget) this.fill = Math.min(1, this.fill + h / this.need);
      else this.spilled += h;
    }
  }

  get verdict() { return this.spilled < 0.15 ? 'Not a drop wasted' : this.spilled < 0.8 ? 'Mostly in the pot' : 'The floor got some too'; }
}

/** Snip every bud once. */
export class HarvestJob {
  constructor(count) { this.left = new Set(Array.from({ length: count }, (_, i) => i)); this.count = count; this.streak = 0; this.last = -9; }
  get done() { return this.left.size === 0; }
  get progress() { return 1 - this.left.size / this.count; }
  /** Returns how many quick ones in a row this makes, or 0 if that one was already cut. */
  snip(i, t) {
    if (!this.left.delete(i)) return 0;
    this.streak = t - this.last < 0.8 ? this.streak + 1 : 1;
    this.last = t;
    return this.streak;
  }
}

export const LANES = 3;
export const RATINGS = { perfect: 1, good: 0.65, miss: 0 };
const CRISP_AT = 0.7;

/** Tokens roll down three lanes. Hit the matching stamp as each one crosses the line. */
export class PackJob {
  /** zone: how forgiving the packing station is, from config. easy: tokens wait for you, and only the match counts. */
  constructor({ zone = 0.07, beats = 5, rng = Math.random, easy = false } = {}) {
    const kind = zone / 0.07;
    Object.assign(this, { easy, perfect: 0.075 * kind, good: 0.17 * kind, lead: 1.5, combo: 0, best: 0 });
    let last = -1;
    this.tokens = Array.from({ length: beats }, (_, i) => {
      // Never three the same in a row, so it always reads as a pattern
      let lane = Math.floor(rng() * LANES);
      if (lane === last) lane = (lane + 1 + Math.floor(rng() * (LANES - 1))) % LANES;
      last = lane;
      return { lane, at: this.lead + i * 0.62, rating: null };
    });
  }

  get next() { return this.tokens.find((k) => !k.rating) ?? null; }
  get done() { return !this.next; }
  get score() { return this.tokens.reduce((n, k) => n + (RATINGS[k.rating] ?? 0), 0) / this.tokens.length; }
  get grade() { return this.score >= CRISP_AT ? 'crisp' : 'plain'; }

  rate(token, rating) {
    token.rating = rating;
    this.combo = rating === 'miss' ? 0 : this.combo + 1;
    this.best = Math.max(this.best, this.combo);
    return { token, rating, combo: this.combo };
  }

  /** t: seconds since the round began, taken when the key went down. slack: extra seconds either way on machines that draw slowly. */
  press(lane, t, slack = 0) {
    const k = this.next;
    if (!k) return null;
    if (this.easy) return this.rate(k, lane === k.lane ? 'perfect' : 'miss');
    const off = Math.abs(t - k.at);
    if (off > this.good + slack) return null; // nothing near the line: a stray press costs nothing
    if (lane !== k.lane) return this.rate(k, 'miss');
    return this.rate(k, off <= this.perfect + slack ? 'perfect' : 'good');
  }

  /** Tokens that rolled past. */
  update(t, slack = 0) {
    if (this.easy) return [];
    return this.tokens.filter((k) => !k.rating && t > k.at + this.good + slack).map((k) => this.rate(k, 'miss'));
  }
}
