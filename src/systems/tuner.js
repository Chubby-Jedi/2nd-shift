// The timing minigame: a needle sweeps a dial, stop it in the band three times.
export const ROUNDS = 3;
const SPEED = [0.62, 0.82, 1.05]; // dial widths per second

export class Tuner {
  constructor(zone, rng = Math.random) {
    this.zone = zone;
    this.rng = rng;
    this.hits = []; // 2 = dead center, 1 = in the band, 0 = miss
    this.nextRound();
  }

  get done() { return this.hits.length >= ROUNDS; }

  nextRound() {
    this.t = 0;
    this.center = 0.25 + this.rng() * 0.5;
  }

  /** Needle position, bouncing 0..1..0. */
  get needle() {
    const p = (this.t * SPEED[Math.min(this.hits.length, ROUNDS - 1)]) % 2;
    return p < 1 ? p : 2 - p;
  }

  update(dt) { if (!this.done) this.t += dt; }

  stop() {
    if (this.done) return null;
    const off = Math.abs(this.needle - this.center);
    const hit = off <= this.zone * 0.4 ? 2 : off <= this.zone ? 1 : 0;
    this.hits.push(hit);
    if (!this.done) this.nextRound();
    return hit;
  }

  get quality() {
    const score = this.hits.reduce((a, b) => a + b, 0);
    return score >= 5 ? 'resonant' : score >= 2 ? 'clean' : 'flat';
  }
}
