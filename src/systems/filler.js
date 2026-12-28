// The packing interaction: hold to fill a bag, let go inside the marked band.
const SPEED = 0.7; // bags per second at the start; it speeds up as it pours

export class Filler {
  constructor(zone, rng = Math.random) { this.zone = zone; this.rng = rng; this.reset(); }

  reset() {
    this.level = 0;
    this.pouring = false;
    this.center = 0.6 + this.rng() * 0.27;
  }

  start() { if (!this.pouring) { this.level = 0; this.pouring = true; } }

  /** Returns true when it overflowed and must be let go. */
  update(dt) {
    if (!this.pouring) return false;
    this.level = Math.min(1, this.level + dt * SPEED * (0.6 + this.level));
    return this.level >= 1;
  }

  release() {
    if (!this.pouring) return null;
    this.pouring = false;
    if (this.level < 0.12) return 'tap'; // barely touched it: no bag used
    return Math.abs(this.level - this.center) <= this.zone ? 'crisp' : 'plain';
  }
}
