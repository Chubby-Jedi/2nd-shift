// Game rules. No rendering and no DOM, so the whole economy can be unit tested.
import { START, JAR_PRICE, MINUTES_PER_SECOND, SHIFT_START, NIGHT, QUALITY, QUALITY_ORDER, STATION } from '../config.js';

const DAY = 1440;
const ok = (extra = {}) => ({ ok: true, ...extra });
const no = (reason) => ({ ok: false, reason });

export function newData() {
  return {
    version: 1,
    money: START.money,
    jars: START.jars,
    hum: { flat: 0, clean: 0, resonant: 0 },
    station: { level: 0, status: 'idle', batch: 0, remaining: 0, quality: null },
    clock: { day: 1, minutes: START.minutes },
    player: null,
    stats: { sold: 0, earned: 0, batches: 0 },
  };
}

export class GameState extends EventTarget {
  constructor(data = newData()) {
    super();
    this.data = data;
  }

  changed(type = 'change') { this.dispatchEvent(new Event(type)); }

  get stationDef() { return STATION[this.data.station.level]; }
  get nextStation() { return STATION[this.data.station.level + 1] ?? null; }
  get humTotal() { return QUALITY_ORDER.reduce((n, q) => n + this.data.hum[q], 0); }
  get isNight() {
    const m = this.data.clock.minutes;
    return m >= NIGHT.from || m < NIGHT.to;
  }

  /** Advance game time by real seconds. */
  tick(dt) {
    const { clock, station } = this.data;
    clock.minutes += dt * MINUTES_PER_SECOND;
    while (clock.minutes >= DAY) { clock.minutes -= DAY; clock.day++; }
    if (station.status === 'running') {
      station.remaining = Math.max(0, station.remaining - dt);
      if (station.remaining === 0) {
        station.status = 'ready';
        this.changed('batch-ready');
        this.changed();
      }
    }
  }

  /** The clerk spots you one jar if you truly have nothing, so you can't get stuck. */
  get isStuck() {
    const d = this.data;
    return d.money < JAR_PRICE && d.jars === 0 && this.humTotal === 0 && d.station.status === 'idle';
  }

  takePityJar() {
    if (!this.isStuck) return no('You can afford a jar.');
    this.data.jars++;
    this.changed();
    return ok();
  }

  buyJars(count) {
    const cost = count * JAR_PRICE;
    if (!(Number.isInteger(count) && count > 0)) return no('Bad amount.');
    if (this.data.money < cost) return no('Not enough cash.');
    this.data.money -= cost;
    this.data.jars += count;
    this.changed();
    return ok({ cost });
  }

  /** Jars go in up front. Abandoning the tuning yields Flat, so quality can't be re-rolled. */
  startBatch() {
    const { station } = this.data;
    if (station.status !== 'idle') return no('The machine is busy.');
    if (this.data.jars < 1) return no('You need empty jars.');
    const batch = Math.min(this.data.jars, this.stationDef.capacity);
    this.data.jars -= batch;
    Object.assign(station, { status: 'tuning', batch, quality: null });
    this.changed();
    return ok({ batch });
  }

  finishTuning(quality) {
    const { station } = this.data;
    if (station.status !== 'tuning') return no('Nothing to tune.');
    Object.assign(station, { status: 'running', quality, remaining: this.stationDef.seconds });
    this.changed();
    return ok();
  }

  collect() {
    const { station, hum, stats } = this.data;
    if (station.status !== 'ready') return no('Nothing to collect.');
    const { batch, quality } = station;
    hum[quality] += batch;
    stats.batches++;
    Object.assign(station, { status: 'idle', batch: 0, quality: null, remaining: 0 });
    this.changed();
    return ok({ batch, quality });
  }

  priceOf(quality) {
    return Math.round(QUALITY[quality].price * (this.isNight ? NIGHT.bonus : 1));
  }

  sell(quality, count = this.data.hum[quality]) {
    const { hum, stats } = this.data;
    if (!(Number.isInteger(count) && count > 0) || hum[quality] < count) return no('You have none of that.');
    const earned = count * this.priceOf(quality);
    hum[quality] -= count;
    this.data.money += earned;
    stats.sold += count;
    stats.earned += earned;
    this.changed();
    return ok({ earned, count });
  }

  sellAll() {
    let earned = 0;
    let count = 0;
    for (const q of QUALITY_ORDER) {
      const r = this.sell(q);
      if (r.ok) { earned += r.earned; count += r.count; }
    }
    return count ? ok({ earned, count }) : no('You have nothing to sell.');
  }

  upgradeStation() {
    const next = this.nextStation;
    if (!next) return no('Already maxed out.');
    if (this.data.station.status !== 'idle') return no('Empty the machine first.');
    if (this.data.money < next.cost) return no('Not enough cash.');
    this.data.money -= next.cost;
    this.data.station.level++;
    this.changed('upgraded');
    this.changed();
    return ok({ name: next.name });
  }

  /** Skip to the next 4:00 PM. */
  sleep() {
    const { clock } = this.data;
    const skipped = ((SHIFT_START - clock.minutes + DAY - 0.001) % DAY) + 0.001;
    this.tick(skipped / MINUTES_PER_SECOND);
    clock.minutes = SHIFT_START;
    this.changed();
  }

  /** What the player should probably do next. */
  objective() {
    const d = this.data;
    const next = this.nextStation;
    const st = d.station.status;
    if (st === 'ready') return { text: 'Collect the finished jars from your condenser.', target: 'station' };
    if (st === 'idle' && next && d.money >= next.cost) return { text: `You can afford the ${next.name}. Upgrade at your bench.`, target: 'station' };
    if (this.humTotal > 0) return { text: 'Sell your Hum to Dez at the basketball court.', target: 'dez' };
    if (st === 'running') return { text: 'The condenser is running. Give it a few seconds.', target: 'station' };
    if (d.jars > 0) return { text: 'Load empty jars into the condenser in your apartment.', target: 'station' };
    return { text: 'Buy empty jars from Pilar at Mostly Open.', target: 'pilar' };
  }
}

export function formatClock(minutes) {
  const m = Math.floor(minutes / 5) * 5; // tick in fives so the HUD isn't frantic
  const h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
