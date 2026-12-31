// Game rules. No rendering and no DOM, so the whole economy can be unit tested.
import { History } from './history.js';
import {
  START, MINUTES_PER_SECOND, SHIFT_START, NIGHT, STRAINS, STRAIN_IDS, PLANT, STAGES, LIGHT, POT,
  BAGGIES, CANS, PACKING, CRISP_BONUS, CUSTOMERS, DEMAND, GEAR, CLIENTS,
} from '../config.js';
import { ITEMS, FURNITURE, isItem, planOf, snap, centre } from './grid.js';
import { settle } from './hotbar.js';
import { OrderBook, newOrders, newClients } from './orders.js';
import { STEPS, stepsDone, nextStep, LIGHT_UP, POT_UNDER, PLANT as PLANTED, WATER, HARVEST, PACK, SELL } from './journal.js';
import { toWorld, toLocal, boosts, growSpeed, drySpeed, shelfAtBench, advice, tally } from './layout.js';

export { toWorld, toLocal };

const DAY = 1440;
export const GRADES = ['crisp', 'plain'];
const ok = (extra = {}) => ({ ok: true, ...extra });
const no = (reason) => ({ ok: false, reason });
const perStrain = (fn) => Object.fromEntries(STRAIN_IDS.map((s) => [s, fn(s)]));
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

/** What a property comes with, standing where it always stood. */
export const startingItems = (home) => planOf(home).def.start.map((s) => ({ type: s.type, ...centre(planOf(home), s), rot: s.rot }));

export function newData() {
  const placed = startingItems('apartment').map((it, i) => ({ id: i + 1, ...it }));
  const d = {
    version: 3,
    money: START.money,
    seeds: perStrain((s) => START.seeds[s] ?? 0),
    pots: START.pots, // owned, not yet placed
    lights: START.lights,
    baggies: START.baggies,
    buds: perStrain(() => 0),
    bags: perStrain(() => ({ crisp: 0, plain: 0 })),
    can: { level: 0, charges: CANS[0].charges },
    packing: 0,
    home: 'apartment', // the property you are using now
    properties: { apartment: { placed } }, // each keeps its own layout: { id, type, x, z, rot (quarter turns), plant? }
    stored: Object.fromEntries(FURNITURE.map((t) => [t, 0])), // furniture that has been put away
    nextId: placed.length + 1,
    tried: perStrain((s) => (START.seeds[s] ?? 0) > 0),
    customers: Object.fromEntries(Object.entries(CUSTOMERS).map(([id, c]) => [id, { appetite: DEMAND.appetite, regen: 0, craving: { ...c.firstCraving } }])),
    clock: { day: 1, minutes: START.minutes },
    player: null,
    rep: 0,
    orders: newOrders(),
    clients: newClients(),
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
    if (type === 'change') settle(this.data);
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
  get bagTotal() { return Object.values(this.data.bags).reduce((n, b) => n + b.crisp + b.plain, 0); }
  get ownedPots() { return this.data.pots + this.everything.filter((p) => p.type === 'pot').length; }
  get ownedLights() { return this.data.lights + this.everything.filter((p) => p.type === 'light').length; }
  get isNight() {
    const m = this.data.clock.minutes;
    return m >= NIGHT.from || m < NIGHT.to;
  }

  owned(type) { return this.stock(type) + this.everything.filter((p) => p.type === type).length; }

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
      harvest: 'Ready to harvest.',
      light: 'Needs light. Move it under a grow light.',
      water: p.water > 0 ? 'Getting thirsty.' : p.watered ? 'Bone dry. Growth has stopped.' : 'Needs its first drink to start growing.',
    }[need] ?? (p.water > PLANT.refuseAbove ? 'Happy. Leave it alone.' : 'Growing. Could take a top-up.');
    return { empty: false, name: def.name, strain: p.strain, progress, mature, stage, stageName: STAGES[stage].name, water: p.water, lit, need, left, status, help, perfect: !p.dried };
  }

  // ---- Time ----
  tick(dt) {
    const { clock, customers } = this.data;
    clock.minutes += dt * MINUTES_PER_SECOND;
    while (clock.minutes >= DAY) { clock.minutes -= DAY; clock.day++; }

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
      else if (p.water === 0 && p.watered) p.dried = true;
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

  /** Skip to the next 4:00 PM. Plants only grow until their water runs out. */
  sleep() {
    const { clock } = this.data;
    const skipped = ((SHIFT_START - clock.minutes + DAY - 0.001) % DAY) + 0.001;
    this.asleep = true;
    this.tick(skipped / MINUTES_PER_SECOND);
    this.asleep = false;
    clock.minutes = SHIFT_START;
    this.changed();
  }

  // ---- Shop ----
  /** Everything Pilar sells right now, with live prices and limits. */
  catalog() {
    const d = this.data;
    const nextCan = CANS[d.can.level + 1];
    const nextPack = PACKING[d.packing + 1];
    return [
      ...STRAIN_IDS.map((s) => ({ id: `seed:${s}`, icon: `seed:${s}`, group: 'Seeds', name: `${STRAINS[s].name} seed`, note: `${STRAINS[s].blurb} ${STRAINS[s].seconds}s to grow, $${STRAINS[s].price} a bag.`, price: STRAINS[s].seed, owned: d.seeds[s], many: 3 })),
      { id: 'pot', icon: 'pot', group: 'Growing', name: 'Planting pot', note: 'Holds one plant. Reusable.', price: POT.price, owned: this.ownedPots, left: POT.max - this.ownedPots },
      { id: 'light', icon: 'light', group: 'Growing', name: 'Grow light', note: 'Fits three pots underneath.', price: LIGHT.price, owned: this.ownedLights, left: LIGHT.max - this.ownedLights },
      nextCan ? { id: 'can', icon: `can:${d.can.level + 1}`, group: 'Growing', name: nextCan.name, note: `${nextCan.blurb} Replaces your ${this.can.name}.`, price: nextCan.cost, left: 1 }
        : { id: 'can', icon: `can:${d.can.level}`, group: 'Growing', name: this.can.name, note: this.can.blurb, price: 0, left: 0 },
      { id: 'baggies', icon: 'baggies', group: 'Packaging', name: `${BAGGIES.count} empty baggies`, note: 'One bud each.', price: BAGGIES.price, owned: d.baggies, many: 3 },
      nextPack ? { id: 'packing', icon: 'packing', group: 'Packaging', name: nextPack.name, note: `${nextPack.blurb} Delivered to your bench.`, price: nextPack.cost, left: 1 }
        : { id: 'packing', icon: 'packing', group: 'Packaging', name: this.packing.name, note: this.packing.blurb, price: 0, left: 0 },
      ...Object.entries(GEAR).map(([t, g]) => ({ id: `gear:${t}`, icon: t, group: 'Where you put it matters', name: ITEMS[t].name, note: g.blurb, price: g.price, owned: this.owned(t), left: g.max - this.owned(t) })),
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
    if (this.bagTotal > 0) return null;
    if (this.budTotal > 0) return d.baggies === 0 && d.money < BAGGIES.price ? 'baggies' : null;
    if (this.seedTotal === 0 && !this.pots.some((p) => p.plant) && d.money < STRAINS.porch.seed) return 'seed';
    return null;
  }

  takeHandout() {
    const what = this.handout;
    if (!what) return no('You can pay.');
    if (what === 'seed') this.data.seeds.porch++;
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
    pot.plant = { strain, grown: 0, water: 0, watered: false, dried: false };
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

  harvest(potId) {
    const pot = this.item(potId);
    const p = pot?.plant;
    if (!p || p.grown < STRAINS[p.strain].seconds) return no('Not ready yet.');
    const count = STRAINS[p.strain].yield + (p.dried ? 0 : PLANT.careBonus);
    this.data.buds[p.strain] += count;
    this.data.stats.harvested += count;
    pot.plant = null;
    this.changed();
    return ok({ strain: p.strain, count, bonus: !p.dried });
  }

  // ---- Packaging ----
  pack(strain, grade) {
    const d = this.data;
    if (!GRADES.includes(grade) || !STRAINS[strain]) return no('Bad bag.');
    const count = Math.min(this.perFill, d.buds[strain], d.baggies);
    if (count < 1) return no(d.baggies < 1 ? 'Out of baggies.' : 'No buds to pack.');
    d.buds[strain] -= count;
    d.baggies -= count;
    d.bags[strain][grade] += count;
    d.stats.packed += count;
    this.changed();
    return ok({ count });
  }

  // ---- Selling ----
  priceOf(strain, grade, craved = false) {
    return Math.round(STRAINS[strain].price * (grade === 'crisp' ? CRISP_BONUS : 1) * (craved ? DEMAND.cravingBonus : 1) * (this.isNight ? NIGHT.bonus : 1));
  }

  /** Bags nobody has been promised. */
  get spare() {
    const kept = this.orders.promised;
    return Object.fromEntries(STRAIN_IDS.map((s) => [s, Object.fromEntries(GRADES.map((g) => [g, this.data.bags[s][g] - kept[s][g]]))]));
  }

  /** Fill an order with the most valuable bags this customer will take, leaving out what you promised someone else. */
  bestCart(customerId) {
    const { craving, appetite } = this.data.customers[customerId];
    const units = [];
    const { spare } = this;
    for (const s of STRAIN_IDS) for (const g of GRADES) for (let i = 0; i < spare[s][g]; i++) units.push([s, g]);
    units.sort((a, b) => (b[0] === craving.strain) - (a[0] === craving.strain) || this.priceOf(...b) - this.priceOf(...a));
    const cart = perStrain(() => ({ crisp: 0, plain: 0 }));
    for (const [s, g] of units.slice(0, appetite)) cart[s][g]++;
    return cart;
  }

  /** Price a cart. Craved units earn the bonus, crisp ones first. */
  quote(customerId, cart) {
    const { craving, appetite } = this.data.customers[customerId];
    const lines = [];
    let count = 0;
    let wanted = craving.left;
    for (const s of STRAIN_IDS) {
      for (const g of GRADES) {
        const n = cart[s]?.[g] ?? 0;
        if (!Number.isInteger(n) || n < 0 || n > this.data.bags[s][g]) return no('You do not have that.');
        if (!n) continue;
        count += n;
        const hot = s === craving.strain ? Math.min(n, wanted) : 0;
        wanted -= hot;
        for (const [qty, craved] of [[hot, true], [n - hot, false]]) {
          if (!qty) continue;
          const unit = this.priceOf(s, g, craved);
          lines.push({ strain: s, grade: g, craved, qty, unit, total: qty * unit });
        }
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
      d.bags[l.strain][l.grade] -= l.qty;
      if (l.craved) c.craving.left -= l.qty;
    }
    this.orders.gain(q.count);
    c.appetite -= q.count;
    d.money += q.total;
    d.stats.sold += q.count;
    d.stats.earned += q.total;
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
  /** What the player should probably do next. target: a place, a person or `item:<id>`. away: out of the apartment. */
  objective(away = false) {
    const d = this.data;
    const go = (text, target) => ({ text, target });
    const at = (pot) => `item:${pot.id}`;
    const pots = this.pots.map((pot) => ({ pot, info: this.plantInfo(pot) }));
    const needs = (n) => pots.find(({ info }) => !info.empty && info.need === n);
    const light = this.lights.find((l) => this.freeSlots(l).length);

    const { orders } = this;
    const [due] = orders.deliverable;
    const deliver = due && go(`Deliver ${due.qty} ${STRAINS[due.strain].name} to ${CLIENTS[due.who].name} at the ${CLIENTS[due.who].building}.`, `door:${due.who}`);
    if (away && deliver) return deliver;
    const { spare } = this;
    const has = (s) => spare[s].crisp + spare[s].plain > 0;
    const sell = () => {
      if (!STRAIN_IDS.some(has)) return null;
      const ids = Object.keys(CUSTOMERS).filter((id) => d.customers[id].appetite > 0);
      const id = ids.find((i) => has(d.customers[i].craving.strain)) ?? ids[0];
      return id ? go(`Sell your bags to ${CUSTOMERS[id].name} ${id === 'dez' ? 'at the basketball court' : 'in the park'}.`, id) : null;
    };
    const selling = sell();

    // The first shift goes in order, and only ever forward. If the next step needs something back that was put away, it says so.
    const empty = pots.find(({ info }) => info.empty && info.lit);
    const astray = light && pots.find(({ info }) => info.empty && !info.lit);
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
    if (lesson) return { text: lesson.first ? `${STEPS[step][0]}. First: ${lesson.text}` : lesson.text, target: lesson.target, step };

    if (away && selling) return selling; // finish the trip before nagging about chores at home

    if (!this.lights.length && d.lights) return go('Pick the grow light in your hotbar and press E to put it down.', 'room');
    const ripe = needs('harvest');
    if (ripe) return go(`Your ${ripe.info.name} is ready. Harvest it.`, at(ripe.pot));
    const dry = needs('water');
    if (dry && d.can.charges < 1) return go('A plant is thirsty and the can is empty. Fill it at the kitchen sink.', 'sink');
    if (dry) return go(`Water the ${dry.info.name}.`, at(dry.pot));
    const dark = needs('light');
    if (dark) return go('A plant is in the dark. Look at it and press F to move it.', at(dark.pot));
    if (astray && this.seedTotal && !pots.some(({ info }) => info.lit)) return go('That pot gets no light. Look at it and press F to move it under the grow light.', at(astray.pot));
    if (empty && this.seedTotal) return go('Plant a seed in the empty pot.', at(empty.pot));
    if (d.pots && light) return go('Pick a pot in your hotbar and press E to put it under the light.', `item:${light.id}`);
    if (this.budTotal && d.baggies) return go('Pack your buds at the workbench.', 'bench');
    if (deliver) return deliver;
    if (!d.stats.delivered && orders.offers.length && !orders.active.length) return go('Someone texted you. Press Tab for your phone.', 'room');
    if (selling) return selling;
    if (this.budTotal) return go('You need baggies. Pilar sells them at Mostly Open.', 'pilar');
    if (empty) return go('Buy seeds from Pilar at Mostly Open.', 'pilar');
    if (d.lights) return go('Pick the grow light in your hotbar and press E to put it down.', 'room');
    const gear = Object.keys(GEAR).find((t) => this.stock(t));
    if (gear) return go(`Press B and find a good spot for your ${ITEMS[gear].name.toLowerCase()}.`, gear === 'shelf' ? 'bench' : 'room');
    const growing = pots.filter(({ info }) => !info.empty);
    if (growing.length) {
      if (orders.offers.length && orders.active.length < orders.calls) return go('Someone wants a delivery. Press Tab for your phone.', 'room');
      const soon = Math.min(...growing.map(({ info }) => info.left));
      const want = this.catalog().find((i) => (['pot', 'light', 'can', 'packing'].includes(i.id) || i.id.startsWith('gear:')) && i.left > 0 && d.money >= i.price);
      if (want && soon > 25) return go(`Growing. ${soon}s to go. You can afford a ${want.name} at Mostly Open.`, 'pilar');
      return go(`Growing nicely. ${soon}s until the next harvest. Keep them watered.`, 'room');
    }
    return go('Visit Pilar at Mostly Open for supplies.', 'pilar');
  }
}

export function formatClock(minutes) {
  const m = Math.floor(minutes / 5) * 5; // tick in fives so the HUD isn't frantic
  const h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
