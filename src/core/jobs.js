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

export const SYMBOLS = ['Moon', 'Star', 'Bolt', 'Drop'];
export const RULES = {
  forward: 'Left to right',
  backward: 'Right to left',
  skip: 'Skip the crossed-out one',
  twice: 'Stamp the marked one twice',
};
const TWISTS = ['backward', 'skip', 'twice'];
const CRISP_AT = 0.7;

/** Three labels a round. Each has a row of symbols and a rule: stamp them in the right order. A wrong stamp costs a bit of the label, never a step. */
export class LabelJob {
  /** zone: how much time the packing station gives you, from config. easy: no clock at all. avoid: the rules of the round before, so two rounds running are never the same. */
  constructor({ zone = 0.07, rng = Math.random, easy = false, avoid = [] } = {}) {
    const pick = (n) => Math.floor(rng() * n) % n;
    Object.assign(this, { easy, rng, combo: 0, best: 0, at: 0, since: 0.4 });
    const twists = [...TWISTS];
    const first = twists.splice(pick(3), 1)[0], second = twists.splice(pick(2), 1)[0];
    const rules = ['forward', first, second];
    if (rules.join() === avoid.join()) rules[2] = twists[0]; // the one left over
    this.labels = rules.map((rule, i) => {
      const symbols = [];
      while (symbols.length < 3 + i) {
        let s = pick(SYMBOLS.length);
        if (s === symbols.at(-1)) s = (s + 1 + pick(SYMBOLS.length - 1)) % SYMBOLS.length; // neighbours differ, so a double stamp is always the rule's doing
        symbols.push(s);
      }
      const mark = rule === 'skip' || rule === 'twice' ? pick(symbols.length) : -1;
      let order = symbols.map((_, k) => k); // places in the row, in the order they want stamping
      if (rule === 'backward') order.reverse();
      if (rule === 'skip') order = order.filter((k) => k !== mark);
      if (rule === 'twice') order.splice(mark, 0, mark);
      return { rule, symbols, mark, order, step: 0, wrong: 0, result: null, limit: (1.5 + 0.65 * order.length) * (zone / 0.07) };
    });
  }

  get label() { return this.labels[this.at] ?? null; }
  get done() { return this.at >= this.labels.length; }
  /** Place in the row that comes next, and the symbol there. */
  get place() { return this.label ? this.label.order[this.label.step] : -1; }
  get want() { return this.label ? this.label.symbols[this.place] : -1; }
  get rules() { return this.labels.map((l) => l.rule); }
  worth(l) { return (l.step / l.order.length) * Math.max(0.25, 1 - 0.2 * l.wrong); }
  get score() { return this.labels.reduce((n, l) => n + this.worth(l), 0) / this.labels.length; }
  get grade() { return this.score >= CRISP_AT ? 'crisp' : 'plain'; }
  /** How much of this label's time is left, 1 to 0. */
  left(t) { return this.easy || !this.label ? 1 : Math.max(0, Math.min(1, 1 - (t - this.since) / this.label.limit)); }

  close(t, result) {
    const { label } = this;
    label.result = result;
    this.at++;
    this.since = t + 0.25; // a moment to read the next one
    return label;
  }

  /** t: seconds since the round began, taken when the key went down. Returns null, or what that stamp did. */
  press(symbol, t) {
    const { label } = this;
    if (!label || !(symbol >= 0 && symbol < SYMBOLS.length)) return null;
    if (symbol !== this.want) { label.wrong++; this.combo = 0; return { ok: false, label }; }
    const { place } = this;
    const quick = this.left(t) > 0.35;
    label.step++;
    this.combo++;
    this.best = Math.max(this.best, this.combo);
    const sealed = label.step === label.order.length;
    if (sealed) this.close(t, label.wrong || !quick ? 'good' : 'perfect');
    return { ok: true, label, place, sealed, combo: this.combo };
  }

  /** Time's up on a label? It gets sealed the way it is. slack: extra seconds on machines that draw slowly. */
  update(t, slack = 0) {
    if (this.easy || this.done || t <= this.since + this.label.limit + slack) return null;
    this.combo = 0;
    return this.close(t, 'late');
  }
}
