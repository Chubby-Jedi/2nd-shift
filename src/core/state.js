// Game rules. No rendering and no DOM, so the whole economy can be unit tested.
import { History } from './history.js';
import {
  START, MINUTES_PER_SECOND, SHIFT, NIGHT_WATCH, STRAINS, STRAIN_IDS, PLANT, STAGES, LIGHT, POT,
  BAGGIES, CANS, PACKING, CUSTOMERS, DEMAND, GEAR, CLIENTS, ORDERS,
} from '../config.js';
import { ITEMS, FURNITURE, isItem, planOf, snap, centre } from './grid.js';
import { settle } from './hotbar.js';
import { OrderBook, newOrders, newClients } from './orders.js';
import { STEPS, stepsDone, nextStep, LIGHT_UP, POT_UNDER, PLANT as PLANTED, WATER, HARVEST, PACK, SELL } from './journal.js';
import { newStorage, stashed, isEmpty } from './storage.js';
import { levelAt } from './levels.js';
import { toWorld, toLocal, boosts, growSpeed, drySpeed, shelfAtBench, advice, tally } from './layout.js';

export { toWorld, toLocal };

const DAY = 1440;
/** Minutes since this shift began. The day's number only goes up when you sleep, so the small hours still belong to the day before. */
const into = (minutes) => (((minutes - SHIFT.start) % DAY) + DAY) % DAY;
export const SHIFT_LENGTH = into(SHIFT.end);
const fresh = () => ({ delivered: 0, bags: 0, earned: 0, xp: 0 });
/** Which of a plant's buds have been cut, as bits, and what that many are worth. The last cut always makes it come out at the full amount. */
const cutCount = (bits) => { let n = 0; for (let i = 0; i < PLANT.cuts; i++) n += (bits >> i) & 1; return n; };
const unitsFor = (cuts) => Math.round((PLANT.units * cuts) / PLANT.cuts);
const ok = (extra = {}) => ({ ok: true, ...extra });
const no = (reason) => ({ ok: false, reason });
const perStrain = (fn) => Object.fromEntries(STRAIN_IDS.map((s) => [s, fn(s)]));
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

/** What a property comes with, standing where it always stood. */
export const startingItems = (home) => planOf(home).def.start.map((s) => ({ type: s.type, ...centre(planOf(home), s), rot: s.rot }));

export function newData() {
  const placed = startingItems('apartment').map((it, i) => ({ id: i + 1, ...it }));
  const d = {
    version: 4,
    money: START.money,
    seeds: perStrain((s) => START.seeds[s] ?? 0),
    pots: START.pots, // owned, not yet placed
    lights: START.lights,
    baggies: START.baggies,
    buds: perStrain(() => 0),
    bags: perStrain(() => 0),
    can: { level: 0, charges: CANS[0].charges },
    packing: 0,
    home: 'apartment', // the property you are using now
    properties: { apartment: { placed, storage: newStorage() } }, // each keeps its own layout: { id, type, x, z, rot (quarter turns), plant? }, and what's in its cabinet
    stored: Object.fromEntries(FURNITURE.map((t) => [t, 0])), // furniture that has been put away
    nextId: placed.length + 1,
    tried: perStrain((s) => (START.seeds[s] ?? 0) > 0),
    customers: Object.fromEntries(Object.entries(CUSTOMERS).map(([id, c]) => [id, { appetite: DEMAND.appetite, regen: 0, craving: { ...c.firstCraving } }])),
    clock: { day: 1, minutes: START.minutes },
    player: null,
    rep: 0,
    orders: newOrders(),
    clients: newClients(),
    xp: 0, // all of it, ever. See core/levels.js
    shift: fresh(), // since you last slept. Its XP is yours when you do
    pin: null, // an objective to keep on screen, by id
    stats: { sold: 0, earned: 0, harvested: 0, packed: 0, delivered: 0 },
    steps: 0, // the first shift: one bit for each step that has ever been done
  };
  settle(d); // what's in which hotbar slot
  return d;
}

export class GameState extends EventTarget {
  constructor(data = newData(), rng = Math.random) {
    super();
    this.data = data;
    this.rng = rng;
    this.history = new History(this);
    this.orders = new OrderBook(this);
    this.news = null; // the order the last 'text' or 'missed' event was about
    if (data.stats) data.steps = stepsDone(this);
  }

  /** Everything that happens ends up here, whether it was done by hand, from the building view or on the phone. */
  changed(type = 'change') {
    if (type === 'change') { settle(this.data); if (this.data.pin && !this.goals().some((g) => g.id === this.data.pin)) this.data.pin = null; }
    this.dispatchEvent(new Event(type));
    if (type !== 'change') return;
    const steps = stepsDone(this);
    if (steps === this.data.steps) return;
    this.data.steps = steps;
    this.dispatchEvent(new Event('step'));
  }

  /** The first step of the first shift that isn't done, or -1. */
  get step() { return nextStep(this); }

  // ---- Lookups ----
  get plan() { return planOf(this.data.home); }
  get placed() { return this.data.properties[this.data.home].placed; }
  set placed(list) { this.data.properties[this.data.home].placed = list; }
  get everything() { return Object.values(this.data.properties).flatMap((p) => p.placed); }
  get lights() { return this.placed.filter((p) => p.type === 'light'); }
  get pots() { return this.placed.filter((p) => p.type === 'pot'); }
  item(id) { return this.placed.find((p) => p.id === id); }
  /** How many of something are waiting to be placed. */
  stock(type) { return type === 'light' ? this.data.lights : type === 'pot' ? this.data.pots : this.data.stored[type] ?? 0; }
  addStock(type, n) {
    if (type === 'light') this.data.lights += n;
    else if (type === 'pot') this.data.pots += n;
    else this.data.stored[type] += n;
  }
  /** What stands on the grid. Pots under a light share its squares, so they don't count. */
  onGrid(ignoreId = null) {
    return this.placed.filter((p) => p.id !== ignoreId && !(p.type === 'pot' && this.lightFor(p))).map((p) => ({ type: p.type, rot: p.rot, ...snap(this.plan, p.type, p.x, p.z, p.rot) }));
  }
  get can() { return CANS[this.data.can.level]; }
  get packing() { return PACKING[this.data.packing]; }
  get shelfHelps() { return shelfAtBench(this.plan, this.placed); }
  get perFill() { return this.packing.perFill + (this.shelfHelps ? GEAR.shelf.bags : 0); }
  get budTotal() { return sum(this.data.buds); }
  get seedTotal() { return sum(this.data.seeds); }
  get bagTotal() { return sum(this.data.bags); }
  get ownedPots() { return this.data.pots + stashed(this.data, 'pot') + this.everything.filter((p) => p.type === 'pot').length; }
  get ownedLights() { return this.data.lights + stashed(this.data, 'light') + this.everything.filter((p) => p.type === 'light').length; }
  /** Night Watch is on: officers are out, and everything pays a bit more. */
  get isNight() { return into(this.data.clock.minutes) >= into(NIGHT_WATCH.from); }
  /** The clock has run out and is waiting for you to go to bed. */
  get shiftOver() { return into(this.data.clock.minutes) >= SHIFT_LENGTH; }
  /** { level, into, need, part }. Ask `state.level.level >= n` for anything that should wait for a level. */
  get level() { return levelAt(this.data.xp); }

  owned(type) { return this.stock(type) + stashed(this.data, type) + this.everything.filter((p) => p.type === type).length; }

  /** What putting something down here would do for you, in one line. */
  advice({ type, id = null, x, z, rot }) {
    const old = id && this.item(id);
    const item = { ...old, type, x, z, rot };
    const riders = old && type === 'light' ? this.potsUnder(old) : [];
    return advice(this.plan, [...this.placed.filter((p) => p !== old && !riders.includes(p)), item], item, tally(this.plan, this.placed));
  }

  /** The grow light a pot is standing under, if any. */
  lightFor(pot, placed = this.placed) {
    return placed.find((l) => {
      if (l.type !== 'light') return false;
      const p = toLocal(l, pot.x, pot.z);
      return Math.abs(p.x) <= LIGHT.width / 2 && Math.abs(p.z) <= LIGHT.depth / 2;
    }) ?? null;
  }

  potsUnder(light) { return this.pots.filter((p) => this.lightFor(p) === light); }

  freeSlots(light, ignoreId) {
    const taken = this.potsUnder(light).filter((p) => p.id !== ignoreId);
    return LIGHT.slots.map((lx) => toWorld(light, lx, 0))
      .filter((s) => !taken.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 0.4));
  }

  /** Everything the UI needs to know about one pot. */
  plantInfo(pot) {
    const lit = !!this.lightFor(pot);
    const p = pot.plant;
    if (!p) return { empty: true, lit, need: lit ? null : 'light', status: lit ? 'Empty. Ready for a seed.' : 'Not under a grow light.' };
    const def = STRAINS[p.strain];
    const help = boosts(this.plan, this.placed, pot);
    const progress = Math.min(1, p.grown / def.seconds);
    const mature = progress >= 1;
    let stage = 0;
    while (stage < STAGES.length - 1 && progress >= STAGES[stage + 1].at) stage++;
    const need = mature ? 'harvest' : !lit ? 'light' : p.water <= PLANT.thirstyAt ? 'water' : null;
    const left = Math.ceil((def.seconds - p.grown) / growSpeed(help));
    const status = {
      harvest: p.cut ? `${PLANT.units - unitsFor(cutCount(p.cut))} of ${PLANT.units} left to harvest.` : 'Ready to harvest.',
      light: 'Needs light. Move it under a grow light.',
      water: p.water > 0 ? 'Getting thirsty.' : p.watered ? 'Bone dry. Growth has stopped.' : 'Needs its first drink to start growing.',
    }[need] ?? (p.water > PLANT.refuseAbove ? 'Happy. Leave it alone.' : 'Growing. Could take a top-up.');
    return { empty: false, name: def.name, strain: p.strain, progress, mature, stage, stageName: STAGES[stage].name, water: p.water, lit, need, left, status, help, cut: p.cut, units: PLANT.units - unitsFor(cutCount(p.cut)) };
  }

  // ---- Time ----
  /** dt: real seconds. Runs up to the end of the shift and not a moment past it: then everything waits until you've slept. */
  tick(dt) {
    const { clock } = this.data;
    if (this.shiftOver) return;
    const left = (SHIFT_LENGTH - into(clock.minutes)) / MINUTES_PER_SECOND;
    const night = this.isNight;
    const last = dt >= left;
    clock.minutes = last ? SHIFT.end : (clock.minutes + dt * MINUTES_PER_SECOND) % DAY;
    this.pass(Math.min(dt, left));
    if (!night && this.isNight) this.changed('watch');
    if (last) { this.changed('over'); this.changed(); }
  }

  /** Time goes by for plants and people, whatever the clock says. */
  pass(dt) {
    const { customers } = this.data;

    let ripe = 0;
    for (const [home, { placed }] of Object.entries(this.data.properties)) for (const pot of placed) {
      const p = pot.plant;
      if (!p) continue;
      const total = STRAINS[p.strain].seconds;
      if (p.grown >= total) continue;
      // Works for any dt: it can only grow for as long as the water lasts.
      const help = boosts(planOf(home), placed, pot);
      const drain = drySpeed(help) / PLANT.waterSeconds;
      const wet = Math.min(dt, p.water / drain);
      if (this.lightFor(pot, placed)) p.grown = Math.min(total, p.grown + wet * growSpeed(help));
      p.water = Math.max(0, p.water - dt * drain);
      if (p.grown >= total) ripe++;
    }
    for (const c of Object.values(customers)) {
      if (c.appetite >= DEMAND.appetite) { c.regen = 0; continue; }
      c.regen += dt;
      const n = Math.floor(c.regen / DEMAND.regenSeconds);
      c.regen -= n * DEMAND.regenSeconds;
      c.appetite = Math.min(DEMAND.appetite, c.appetite + n);
    }
    if (!this.asleep) this.orders.tick(dt); // nobody's deadline runs while you sleep
    if (ripe) { this.changed('ripe'); this.changed(); }
  }

  /**
   * On to the next morning. Plants only grow until their water runs out. The night's XP is added here and nowhere else, and what was
   * waiting is wiped in the same breath, so there's never a moment (or a save) in which it could be counted twice.
   */
  sleep() {
    const d = this.data;
    const { clock, shift } = d;
    const night = { day: clock.day, ...shift, before: this.level };
    d.xp += shift.xp;
    d.shift = fresh();
    this.asleep = true;
    this.pass((DAY - into(clock.minutes)) / MINUTES_PER_SECOND);
    this.asleep = false;
    clock.minutes = SHIFT.start;
    clock.day++;
    this.changed();
    return { ...night, after: this.level };
  }

  // ---- Shop ----
  /** Everything Pilar sells right now, with live prices and limits. */
  catalog() {
    const d = this.data;
    const nextCan = CANS[d.can.level + 1];
    const nextPack = PACKING[d.packing + 1];
    return [
      ...STRAIN_IDS.map((s) => ({ id: `seed:${s}`, icon: `seed:${s}`, group: 'Seeds', name: `${STRAINS[s].name} seed`, note: `${STRAINS[s].blurb} ${STRAINS[s].seconds}s to grow, ${PLANT.units} a plant, $${STRAINS[s].price} a bag.`, price: STRAINS[s].seed, owned: d.seeds[s], many: 3 })),
      { id: 'pot', icon: 'pot', group: 'Growing', name: 'Planting pot', note: 'Holds one plant. Reusable.', price: POT.price, owned: this.ownedPots, left: POT.max - this.ownedPots },
      { id: 'light', icon: 'light', group: 'Growing', name: 'Grow light', note: 'Fits three pots underneath.', price: LIGHT.price, owned: this.ownedLights, left: LIGHT.max - this.ownedLights },
      nextCan ? { id: 'can', icon: `can:${d.can.level + 1}`, group: 'Growing', name: nextCan.name, note: `${nextCan.blurb} Replaces your ${this.can.name}.`, price: nextCan.cost, left: 1 }
        : { id: 'can', icon: `can:${d.can.level}`, group: 'Growing', name: this.can.name, note: this.can.blurb, price: 0, left: 0 },
      { id: 'baggies', icon: 'baggies', group: 'Packaging', name: `${BAGGIES.count} empty baggies`, note: 'One unit each. Ten packs a whole plant.', price: BAGGIES.price, owned: d.baggies, many: 3 },
      nextPack ? { id: 'packing', icon: 'packing', group: 'Packaging', name: nextPack.name, note: `${nextPack.blurb} Delivered to your bench.`, price: nextPack.cost, left: 1 }
        : { id: 'packing', icon: 'packing', group: 'Packaging', name: this.packing.name, note: this.packing.blurb, price: 0, left: 0 },
      ...Object.entries(GEAR).map(([t, g]) => ({ id: `gear:${t}`, icon: t, group: g.group ?? 'Where you put it matters', name: ITEMS[t].name, note: g.blurb, price: g.price, owned: this.owned(t), left: g.max - this.owned(t) })),
    ];
  }

  buy(id, count = 1) {
    const d = this.data;
    const item = this.catalog().find((i) => i.id === id);
    if (!item || !(Number.isInteger(count) && count > 0)) return no('Bad order.');
    if (item.left !== undefined && item.left < count) return no('That is all you can have.');
    const cost = item.price * count;
    if (d.money < cost) return no('Not enough cash.');
    d.money -= cost;
    const [kind, strain] = id.split(':');
    if (kind === 'seed') { d.seeds[strain] += count; d.tried[strain] = true; }
    if (kind === 'pot') d.pots += count;
    if (kind === 'light') d.lights += count;
    if (kind === 'baggies') d.baggies += count * BAGGIES.count;
    if (kind === 'can') { d.can.level++; d.can.charges = this.can.charges; }
    if (kind === 'packing') d.packing++;
    if (kind === 'gear') this.addStock(strain, count);
    this.changed();
    return ok({ cost, name: item.name });
  }

  /** What you need but can't pay for with nothing left to sell. Pilar spots you, so nobody gets stuck. */
  get handout() {
    const d = this.data;
    // What's in a cabinet counts: hiding it all isn't being broke
    const put = (kind) => STRAIN_IDS.reduce((n, s) => n + stashed(d, `${kind}:${s}`), 0);
    if (this.bagTotal + put('bag') > 0) return null;
    if (this.budTotal + put('bud') > 0) return d.baggies + stashed(d, 'baggies') === 0 && d.money < BAGGIES.price ? 'baggies' : null;
    if (this.seedTotal + put('seed') === 0 && !this.pots.some((p) => p.plant) && d.money < STRAINS.kush.seed) return 'seed';
    return null;
  }

  takeHandout() {
    const what = this.handout;
    if (!what) return no('You can pay.');
    if (what === 'seed') this.data.seeds.kush++;
    else this.data.baggies += BAGGIES.count;
    this.changed();
    return ok({ what });
  }

  // ---- Furniture ----
  place(type, x, z, rot = 0) {
    const d = this.data;
    if (!isItem(type) || this.stock(type) < 1) return no('You have none to place.');
    this.addStock(type, -1);
    const item = { id: d.nextId++, type, x, z, rot, ...(type === 'pot' && { plant: null }) };
    this.history.record(() => this.placed.push(item));
    this.changed('layout'); this.changed();
    return ok({ item });
  }

  /** Moving a light carries the pots under it along. */
  move(id, x, z, rot = 0) {
    const item = this.item(id);
    if (!item) return no('Gone.');
    const riders = item.type === 'light' ? this.potsUnder(item).map((p) => [p, toLocal(item, p.x, p.z)]) : [];
    this.history.record(() => {
      Object.assign(item, { x, z, rot });
      for (const [p, l] of riders) Object.assign(p, toWorld(item, l.x, l.z));
    });
    this.changed('layout'); this.changed();
    return ok();
  }

  stow(id) {
    const item = this.item(id);
    if (!item) return no('Gone.');
    if (item.plant) return no('Something is growing in it.');
    if (item.type === 'light' && this.potsUnder(item).length) return no('Move the pots out first.');
    if (item.type === 'cabinet' && !isEmpty(this.data)) return no('Empty the cabinet first. You can still move it.');
    if (ITEMS[item.type].keep) return no(`You need the ${ITEMS[item.type].name.toLowerCase()}. Move it instead.`);
    this.history.record(() => { this.placed = this.placed.filter((p) => p !== item); });
    this.addStock(item.type, 1);
    this.changed('layout'); this.changed();
    return ok();
  }

  undo() { return this.history.step('undo'); }
  redo() { return this.history.step('redo'); }

  // ---- Growing ----
  plant(potId, strain) {
    const pot = this.item(potId);
    if (!pot || pot.type !== 'pot') return no('No pot there.');
    if (pot.plant) return no('That pot is taken.');
    if (!this.lightFor(pot)) return no('Put the pot under a grow light first.');
    if (!(this.data.seeds[strain] > 0)) return no('You have none of those seeds.');
    this.data.seeds[strain]--;
    pot.plant = { strain, grown: 0, water: 0, watered: false, cut: 0 };
    this.changed();
    return ok();
  }

  canWater(potId) {
    const p = this.item(potId)?.plant;
    if (!p) return no('Nothing to water.');
    if (p.grown >= STRAINS[p.strain].seconds) return no('It is done growing.');
    if (this.data.can.charges < 1) return no('The can is empty. Fill it at the kitchen sink.');
    if (p.water > PLANT.refuseAbove) return no("It's had plenty. Don't drown it.");
    return ok();
  }

  water(potId) {
    const can = this.canWater(potId);
    if (!can.ok) return can;
    const pot = this.item(potId);
    const light = this.lightFor(pot);
    const group = this.can.wide && light ? this.potsUnder(light) : [pot];
    let count = 0;
    for (const { plant: p } of group) {
      if (!p || p.grown >= STRAINS[p.strain].seconds) continue;
      p.water = 1;
      p.watered = true;
      count++;
    }
    this.data.can.charges--;
    this.changed();
    return ok({ count });
  }

  fillCan() {
    if (this.data.can.charges >= this.can.charges) return no('The can is already full.');
    this.data.can.charges = this.can.charges;
    this.changed();
    return ok();
  }

  /** cuts: which buds you snipped, by number. All of them unless you say otherwise. However many goes it takes, a plant gives PLANT.units and no more. */
  harvest(potId, cuts = null) {
    const pot = this.item(potId);
    const p = pot?.plant;
    if (!p || p.grown < STRAINS[p.strain].seconds) return no('Not ready yet.');
    const was = p.cut;
    p.cut = cuts ? cuts.reduce((bits, i) => (i >= 0 && i < PLANT.cuts ? bits | (1 << i) : bits), was) : (1 << PLANT.cuts) - 1;
    const count = unitsFor(cutCount(p.cut)) - unitsFor(cutCount(was));
    if (!count) return no('Nothing cut.');
    const left = PLANT.units - unitsFor(cutCount(p.cut));
    this.data.buds[p.strain] += count;
    this.data.stats.harvested += count;
    if (!left) pot.plant = null;
    this.changed();
    return ok({ strain: p.strain, count, left });
  }

  // ---- Packaging ----
  pack(strain) {
    const d = this.data;
    if (!Object.hasOwn(STRAINS, strain ?? '')) return no('Bad bag.');
    const count = Math.min(this.perFill, d.buds[strain], d.baggies);
    if (count < 1) return no(d.baggies < 1 ? 'Out of baggies.' : 'No buds to pack.');
    d.buds[strain] -= count;
    d.baggies -= count;
    d.bags[strain] += count;
    d.stats.packed += count;
    this.changed();
    return ok({ count });
  }

  // ---- Selling ----
  /** To the nearest quarter: at these prices whole dollars would swallow the bonuses. Totals are always whole. */
  priceOf(strain, craved = false) {
    return Math.round(STRAINS[strain].price * (craved ? DEMAND.cravingBonus : 1) * (this.isNight ? NIGHT_WATCH.sell : 1) * 4) / 4;
  }

  /** Bags nobody has been promised. */
  get spare() {
    const kept = this.orders.promised;
    return Object.fromEntries(STRAIN_IDS.map((s) => [s, this.data.bags[s] - kept[s]]));
  }

  /** Fill an order with the most valuable bags this customer will take, leaving out what you promised someone else. */
  bestCart(customerId) {
    const { craving, appetite } = this.data.customers[customerId];
    const units = [];
    const { spare } = this;
    for (const s of STRAIN_IDS) for (let i = 0; i < spare[s]; i++) units.push(s);
    units.sort((a, b) => (b === craving.strain) - (a === craving.strain) || this.priceOf(b) - this.priceOf(a));
    const cart = perStrain(() => 0);
    for (const s of units.slice(0, appetite)) cart[s]++;
    return cart;
  }

  /** Price a cart. Craved units earn the bonus. */
  quote(customerId, cart) {
    const { craving, appetite } = this.data.customers[customerId];
    const lines = [];
    let count = 0;
    let wanted = craving.left;
    for (const s of STRAIN_IDS) {
      const n = cart[s] ?? 0;
      if (!Number.isInteger(n) || n < 0 || n > this.data.bags[s]) return no('You do not have that.');
      if (!n) continue;
      count += n;
      const hot = s === craving.strain ? Math.min(n, wanted) : 0;
      wanted -= hot;
      for (const [qty, craved] of [[hot, true], [n - hot, false]]) {
        if (!qty) continue;
        const unit = this.priceOf(s, craved);
        lines.push({ strain: s, craved, qty, unit, total: Math.round(qty * unit) });
      }
    }
    if (count > appetite) return no('They will not take that many.');
    return ok({ lines, count, total: lines.reduce((n, l) => n + l.total, 0), night: this.isNight });
  }

  /** agreed: the quote the customer already said yes to. It holds even if the night rate starts while the money changes hands. */
  sell(customerId, cart, agreed = null) {
    let q = this.quote(customerId, cart);
    if (!q.ok) return q;
    if (agreed?.ok && agreed.count === q.count) q = agreed;
    if (!q.count) return no('Nothing to sell.');
    const d = this.data;
    const c = d.customers[customerId];
    for (const l of q.lines) {
      d.bags[l.strain] -= l.qty;
      if (l.craved) c.craving.left -= l.qty;
    }
    this.orders.gain(Math.max(1, Math.round(q.count * ORDERS.repSale)));
    c.appetite -= q.count;
    d.money += q.total;
    d.stats.sold += q.count;
    d.stats.earned += q.total;
    d.shift.bags += q.count;
    d.shift.earned += q.total;
    if (c.craving.left <= 0) c.craving = this.rollCraving(c.craving.strain);
    this.changed();
    return ok({ ...q, balance: d.money });
  }

  /** Someone wants something you've grown, or the next strain up. Rarely the same thing twice. */
  rollCraving(last) {
    const next = STRAIN_IDS.find((s) => !this.data.tried[s]);
    let pool = STRAIN_IDS.filter((s) => this.data.tried[s] || s === next);
    if (pool.length > 1) pool = pool.filter((s) => s !== last);
    const strain = pool[Math.floor(this.rng() * pool.length)];
    return { strain, left: DEMAND.cravingMin + Math.floor(this.rng() * (DEMAND.cravingMax - DEMAND.cravingMin + 1)) };
  }

  // ---- Guidance ----
  /**
   * Everything worth doing, most pressing first: { id, text, target, step?, chore? }. target: a place, a person or `item:<id>`.
   * Promises and money come before routine work. Chores only lead when nothing else is going on; the card up left counts them anyway.
   */
  goals(away = false) {
    const d = this.data;
    const go = (text, target) => ({ text, target });
    const at = (pot) => `item:${pot.id}`;
    const pots = this.pots.map((pot) => ({ pot, info: this.plantInfo(pot) }));
    const needs = (n, strain) => pots.find(({ info }) => !info.empty && info.need === n && (!strain || info.strain === strain));
    const light = this.lights.find((l) => this.freeSlots(l).length);
    const empty = pots.find(({ info }) => info.empty && info.lit);
    const astray = light && pots.find(({ info }) => info.empty && !info.lit);
    const put = (id) => stashed(d, id);
    const { orders, spare } = this;
    const list = [];
    const add = (id, goal, more) => { if (goal) list.push({ id, ...goal, ...more }); };

    if (this.shiftOver) add('bed', go(`Your shift is over. Go home and sleep until ${formatClock(SHIFT.start)}.`, 'bed'));

    // ---- What you promised people ----
    /** The next thing to do about an order you can't hand over yet. */
    const toward = (o) => {
      const { strain: s } = o;
      const { name } = STRAINS[s];
      if (put(`bag:${s}`)) return go(`take the ${name} out of your cabinet.`, 'cabinet');
      if (d.buds[s]) return d.baggies ? go(`pack your ${name} at the workbench.`, 'bench') : put('baggies') ? go('take baggies out of your cabinet.', 'cabinet') : go('buy baggies from Pilar at Mostly Open.', 'pilar');
      if (put(`bud:${s}`)) return go(`take the ${name} out of your cabinet and pack it.`, 'cabinet');
      const ripe = needs('harvest', s);
      if (ripe) return go(`harvest the ${name}.`, at(ripe.pot));
      const dry = needs('water', s);
      if (dry) return d.can.charges < 1 ? go(`the ${name} is thirsty. Fill the can at the kitchen sink.`, 'sink') : go(`water the ${name}.`, at(dry.pot));
      const dark = needs('light', s);
      if (dark) return go(`the ${name} is in the dark. Look at it and press F to move it.`, at(dark.pot));
      const growing = pots.filter(({ info }) => info.strain === s).sort((a, b) => a.info.left - b.info.left)[0];
      if (growing) return go(`${name} is growing, ${growing.info.left}s to go.`, at(growing.pot));
      if (!d.seeds[s]) return put(`seed:${s}`) ? go(`take ${name} seeds out of your cabinet.`, 'cabinet') : go(`buy ${name} seeds from Pilar at Mostly Open.`, 'pilar');
      return empty ? go(`plant ${name}.`, at(empty.pot)) : go(`you need a free pot under a light for ${name}.`, 'room');
    };
    const ready = orders.deliverable;
    const promise = (o) => {
      const { name, building } = CLIENTS[o.who];
      if (ready.includes(o)) return go(`Deliver ${o.qty} ${STRAINS[o.strain].name} to ${name} at the ${building}.`, `door:${o.who}`);
      const next = toward(o);
      return go(`${name}'s order, ${orders.carrying(o)} of ${o.qty}: ${next.text}`, next.target);
    };
    for (const o of ready) add(`order:${o.who}`, promise(o));

    // ---- The first shift: in order, and only ever forward. If the next step needs something back that was put away, it says so. ----
    const has = (s) => spare[s] > 0;
    const sell = () => {
      if (!STRAIN_IDS.some(has)) return null;
      const ids = Object.keys(CUSTOMERS).filter((id) => d.customers[id].appetite > 0);
      const id = ids.find((i) => has(d.customers[i].craving.strain)) ?? ids[0];
      return id ? go(`Sell your bags to ${CUSTOMERS[id].name} ${id === 'dez' ? 'at the basketball court' : 'in the park'}.`, id) : null;
    };
    const selling = sell();
    const first = (k) => { const l = lessons[k](); return l && { ...l, first: true }; };
    const lessons = {
      [LIGHT_UP]: () => d.lights && go('Pick the grow light in your hotbar and press E to put it down. Or press B to place it from above.', 'room'),
      [POT_UNDER]: () => (!this.lights.length ? d.lights && go('Your pot needs the grow light. Pick the light in your hotbar and press E.', 'room')
        : d.pots && light ? go('Pick a pot in your hotbar and press E to put it under the light.', `item:${light.id}`)
          : astray && go('That pot gets no light. Look at it and press F to move it under the grow light.', at(astray.pot))),
      [PLANTED]: () => (empty && this.seedTotal ? go('Plant a seed in the empty pot.', at(empty.pot)) : !this.seedTotal ? go('Buy seeds from Pilar at Mostly Open.', 'pilar') : first(POT_UNDER)),
      [WATER]: () => {
        const dry = needs('water');
        if (!dry) return first(PLANTED);
        return d.can.charges < 1 ? go('A plant is thirsty and the can is empty. Fill it at the kitchen sink.', 'sink') : go(`Water the ${dry.info.name}.`, at(dry.pot));
      },
      [HARVEST]: () => {
        const ripe = needs('harvest');
        if (ripe) return go(`Your ${ripe.info.name} is ready. Harvest it.`, at(ripe.pot));
        if (needs('water')) return first(WATER);
        const dark = needs('light');
        if (dark) return this.lights.length ? go('A plant is in the dark. Look at it and press F to move it.', at(dark.pot)) : first(POT_UNDER);
        const left = pots.filter(({ info }) => !info.empty).map(({ info }) => info.left);
        if (!left.length) return first(PLANTED);
        const wait = `Harvest a plant. Growing, ${Math.min(...left)}s to go.`;
        if (empty && this.seedTotal) return go(`${wait} Plant another while you wait.`, at(empty.pot));
        if (d.pots && light) return go(`${wait} Put another pot under the light while you wait.`, `item:${light.id}`);
        return go(wait, 'room');
      },
      [PACK]: () => (!this.budTotal ? first(HARVEST) : d.baggies ? go('Pack your buds at the workbench.', 'bench') : go('You need baggies. Pilar sells them at Mostly Open.', 'pilar')),
      [SELL]: () => selling ?? (STRAIN_IDS.some(has) ? go('Dez and Vern have all they want for now. Give them a minute.', 'dez') : first(PACK)),
    };
    const { step } = this;
    const lesson = lessons[step]?.();
    if (lesson) add('lesson', go(lesson.first ? `${STEPS[step][0]}. First: ${lesson.text}` : lesson.text, lesson.target), { step });

    for (const o of [...orders.active].sort((a, b) => a.left - b.left)) if (!ready.includes(o)) add(`order:${o.who}`, promise(o));
    if (step !== SELL) add('sell', selling);
    if (orders.offers.length && orders.active.length < orders.calls) add('text', go(d.stats.delivered ? 'Someone wants a delivery. Press Tab for your phone.' : 'Someone texted you. Press Tab for your phone.', null));

    // ---- Routine ----
    const chore = (id, goal) => add(id, goal, { chore: true });
    if (!this.lights.length && d.lights) chore('light', go('Pick the grow light in your hotbar and press E to put it down.', 'room'));
    const ripe = needs('harvest');
    if (ripe) chore('harvest', go(`Your ${ripe.info.name} is ready. Harvest it.`, at(ripe.pot)));
    const dry = needs('water');
    if (dry) chore('water', d.can.charges < 1 ? go('A plant is thirsty and the can is empty. Fill it at the kitchen sink.', 'sink') : go(`Water the ${dry.info.name}.`, at(dry.pot)));
    const dark = needs('light');
    if (dark) chore('dark', go('A plant is in the dark. Look at it and press F to move it.', at(dark.pot)));
    if (astray && this.seedTotal && !pots.some(({ info }) => info.lit)) chore('astray', go('That pot gets no light. Look at it and press F to move it under the grow light.', at(astray.pot)));
    if (this.budTotal && d.baggies) chore('pack', go('Pack your buds at the workbench.', 'bench'));
    if (empty && this.seedTotal) chore('plant', go('Plant a seed in the empty pot.', at(empty.pot)));
    if (d.pots && light) chore('pot', go('Pick a pot in your hotbar and press E to put it under the light.', `item:${light.id}`));
    if (this.budTotal && !d.baggies) chore('baggies', go('You need baggies. Pilar sells them at Mostly Open.', 'pilar'));
    if (empty && !this.seedTotal) chore('seeds', go('Buy seeds from Pilar at Mostly Open.', 'pilar'));
    if (d.lights && this.lights.length) chore('light', go('Pick the grow light in your hotbar and press E to put it down.', 'room'));
    const gear = Object.keys(GEAR).find((t) => this.stock(t));
    if (gear) chore('gear', go(`Press B and find a good spot for your ${ITEMS[gear].name.toLowerCase()}.`, gear === 'shelf' ? 'bench' : 'room'));
    const growing = pots.filter(({ info }) => !info.empty);
    if (growing.length) {
      const soon = Math.min(...growing.map(({ info }) => info.left));
      const want = this.catalog().find((i) => (['pot', 'light', 'can', 'packing'].includes(i.id) || i.id.startsWith('gear:')) && i.left > 0 && d.money >= i.price);
      chore('wait', want && soon > 25 ? go(`Growing. ${soon}s to go. You can afford a ${want.name} at Mostly Open.`, 'pilar') : go(`Growing nicely. ${soon}s until the next harvest. Keep them watered.`, 'room'));
    }
    if (!list.length) chore('shop', go('Visit Pilar at Mostly Open for supplies.', 'pilar'));
    // Out and about, don't send someone home for a chore while there's a chore out here
    if (away) list.sort((a, b) => !!a.chore - !!b.chore || (a.chore ? (b.target === 'pilar') - (a.target === 'pilar') : 0));
    return list;
  }

  /** The one to show: what you pinned, for as long as it lasts, or else the most pressing. */
  objective(away = false) {
    const goals = this.goals(away);
    const pinned = this.data.pin && goals.find((g) => g.id === this.data.pin);
    return pinned ? { ...pinned, pinned: true } : goals[0];
  }

  /** Keep one objective on screen. Pin it again to let go. */
  pin(id) { this.data.pin = this.data.pin === id ? null : id; this.changed(); }
}

export function formatClock(minutes) {
  const m = Math.floor(minutes / 5) * 5; // tick in fives so the HUD isn't frantic
  const h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
