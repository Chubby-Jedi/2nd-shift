import test from 'node:test';
import assert from 'node:assert/strict';
import { GameState, newData, formatClock, toWorld, toLocal } from '../src/core/state.js';
import { sanitize } from '../src/core/save.js';
import { Filler } from '../src/systems/filler.js';
import { Colliders } from '../src/world/collision.js';
import { STRAINS, PLANT, CANS, DEMAND, STAGES } from '../src/config.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

/** A game with the starting light and both pots set up. */
function setUp() {
  const g = new GameState(newData(), () => 0.5);
  const { item: light } = g.place('light', -22, -12, 1);
  for (let i = 0; i < 2; i++) { const s = g.freeSlots(light)[0]; assert.ok(g.place('pot', s.x, s.z).ok); }
  return { g, light, pots: g.pots };
}
function grow(g, pot, { careless = false } = {}) {
  let t = 0;
  while (!g.plantInfo(pot).mature && t < 2000) {
    if (g.plantInfo(pot).water <= (careless ? 0 : PLANT.thirstyAt)) { g.fillCan(); assert.ok(g.water(pot.id).ok); }
    g.tick(0.5); t += 0.5;
  }
  return t;
}

test('starting kit completes a full cycle with exact books at every step', () => {
  const { g, pots } = setUp();
  const d = g.data;
  assert.deepEqual([d.money, d.seeds.porch, d.baggies, d.pots, d.lights], [30, 2, 8, 0, 0]);
  for (const p of pots) assert.ok(g.plant(p.id, 'porch').ok);
  assert.equal(d.seeds.porch, 0);
  assert.equal(g.harvest(pots[0].id).ok, false);
  g.water(pots[0].id); g.water(pots[1].id);
  assert.equal(d.can.charges, CANS[0].charges - 2);
  for (const p of pots) grow(g, p);
  for (const p of pots) { const r = g.harvest(p.id); assert.ok(r.ok); assert.equal(p.plant, null); }
  assert.ok(d.buds.porch >= 6);
  const buds = d.buds.porch;
  while (g.pack('porch', 'crisp').ok);
  assert.equal(d.bags.porch.crisp, buds);
  assert.equal(d.baggies, 8 - buds);
  const cart = g.bestCart('dez');
  const q = g.quote('dez', cart);
  const r = g.sell('dez', cart);
  assert.equal(r.total, q.total);
  assert.equal(d.money, 30 + r.total);
  assert.equal(r.lines.reduce((n, l) => n + l.qty * l.unit, 0), r.total);
  assert.equal(g.bagTotal, 0);
  assert.ok(d.money >= 90, `first cycle ends with $${d.money}`);
  assert.ok(g.buy('light').ok || g.buy('pot').ok, 'can reinvest after one cycle');
});

test('plants need light and water, and stop without them', () => {
  const { g, light, pots: [pot] } = setUp();
  g.plant(pot.id, 'porch');
  g.tick(30);
  assert.equal(pot.plant.grown, 0, 'dry');
  g.water(pot.id);
  g.tick(10);
  assert.equal(pot.plant.grown, 10);
  g.move(pot.id, -25, -11.5);
  assert.equal(g.plantInfo(pot).need, 'light');
  g.tick(5);
  assert.equal(pot.plant.grown, 10, 'dark');
  const s = g.freeSlots(light)[0];
  g.move(pot.id, s.x, s.z);
  g.tick(500); // one huge step can only grow as far as the water lasted
  assert.equal(Math.round(pot.plant.grown), 10 + PLANT.waterSeconds - 15);
  assert.equal(g.plantInfo(pot).need, 'water');
  assert.ok(pot.plant.dried);
});

test('care pays: a never-dry plant gives a bonus bud', () => {
  for (const careless of [false, true]) {
    const { g, pots: [pot] } = setUp();
    g.plant(pot.id, 'porch');
    g.water(pot.id);
    const seconds = grow(g, pot, { careless });
    assert.ok(seconds >= STRAINS.porch.seconds && seconds < STRAINS.porch.seconds + 10);
    assert.equal(g.harvest(pot.id).count, STRAINS.porch.yield + (careless ? 0 : PLANT.careBonus));
  }
});

test('every growth stage is reachable in order', () => {
  const { g, pots: [pot] } = setUp();
  g.plant(pot.id, 'midnight') ;
  assert.equal(pot.plant, null, 'no seed, no plant');
  g.data.seeds.midnight = 1;
  g.plant(pot.id, 'midnight');
  const seen = [];
  while (!g.plantInfo(pot).mature) { g.data.can.charges = 4; g.water(pot.id); g.tick(1); const s = g.plantInfo(pot).stage; if (seen.at(-1) !== s) seen.push(s); }
  assert.deepEqual(seen, STAGES.map((_, i) => i));
});

test('no action can overspend, oversell, over-pack or double-dip', () => {
  const { g, light, pots: [pot] } = setUp();
  const before = clone(g.data);
  for (const r of [
    g.buy('light'), g.buy('seed:porch', -1), g.buy('seed:porch', 1.5), g.buy('nope'), g.buy('can', 2), g.place('pot', 0, 0), g.plant(pot.id, 'couch'),
    g.water(pot.id), g.harvest(pot.id), g.fillCan(), g.pack('porch', 'plain'), g.pack('porch', 'gold'), g.stow(light.id),
    g.sell('dez', { porch: { crisp: 1 } }), g.sell('dez', { porch: { crisp: -1 } }), g.sell('dez', {}),
  ]) assert.equal(r.ok, false);
  assert.deepEqual(clone(g.data), before);
  g.plant(pot.id, 'porch');
  assert.equal(g.plant(pot.id, 'porch').ok, false);
  assert.equal(g.stow(pot.id).ok, false);
});

test('customers have limits, cravings pay extra, appetite comes back', () => {
  const { g } = setUp();
  g.data.bags.porch.plain = 30;
  const r = g.sell('dez', g.bestCart('dez'));
  assert.equal(r.count, DEMAND.appetite);
  assert.deepEqual(r.lines.map((l) => [l.craved, l.qty]), [[true, 4], [false, 8]]);
  assert.ok(r.lines[0].unit > r.lines[1].unit);
  assert.notEqual(g.data.customers.dez.craving.strain, 'porch');
  assert.ok(g.data.customers.dez.craving.left > 0);
  assert.equal(g.sell('dez', { porch: { plain: 1 } }).ok, false);
  g.tick(DEMAND.regenSeconds * 3);
  assert.equal(g.data.customers.dez.appetite, 3);
});

test('moving a light carries its pots; rotation maths round-trips', () => {
  const { g, light, pots } = setUp();
  g.plant(pots[0].id, 'porch');
  g.move(light.id, -24, -12.6, 2);
  assert.equal(g.potsUnder(light).length, 2);
  for (let rot = 0; rot < 4; rot++) {
    const it = { x: 3, z: -2, rot };
    const w = toWorld(it, 0.6, 0.2);
    const l = toLocal(it, w.x, w.z);
    assert.ok(Math.abs(l.x - 0.6) < 1e-9 && Math.abs(l.z - 0.2) < 1e-9);
  }
});

test('nobody can get permanently stuck', () => {
  const { g } = setUp();
  assert.equal(g.takeHandout().ok, false);
  g.data.money = 0; g.data.seeds.porch = 0;
  assert.equal(g.takeHandout().what, 'seed');
  assert.equal(g.takeHandout().ok, false);
  g.data.seeds.porch = 0; g.data.buds.porch = 3; g.data.baggies = 0;
  assert.equal(g.takeHandout().what, 'baggies');
});

test('better gear does what it says', () => {
  const { g, pots } = setUp();
  g.data.money = 1000;
  g.buy('can'); g.buy('can');
  assert.equal(g.buy('can').ok, false);
  for (const p of pots) g.plant(p.id, 'porch');
  assert.equal(g.water(pots[0].id).count, 2);
  g.buy('packing'); g.buy('packing');
  g.data.buds.porch = 6; g.data.baggies = 5;
  assert.equal(g.pack('porch', 'crisp').count, 4);
  assert.equal(g.pack('porch', 'crisp').count, 1);
  assert.equal(g.data.buds.porch, 1);
});

test('saves round-trip mid-growth; damaged ones are repaired; phase 1 saves are paid out', () => {
  const { g, pots } = setUp();
  g.plant(pots[0].id, 'porch'); g.water(pots[0].id); g.tick(17.25);
  g.data.bags.couch.crisp = 2; g.data.player = { x: 1, z: 2, yaw: 0, pitch: 0 };
  assert.deepEqual(sanitize(clone(g.data)), clone(g.data));
  assert.equal(sanitize(null), null);
  assert.equal(sanitize({ version: 99 }), null);
  const bad = sanitize({ version: 2, money: 'lots', seeds: { porch: -3 }, can: { level: 9 }, placed: [null, { type: 'toString', x: 0, z: 0 }, { type: 'pot', x: 1, z: 1, plant: { strain: 'constructor' } }, { type: 'pot', x: 'a', z: 1 }] });
  assert.deepEqual([bad.money, bad.seeds.porch, bad.can.level, bad.placed.length, bad.placed[0].plant, bad.lights], [0, 0, 2, 1, null, 1]);
  const old = sanitize({ version: 1, money: 50, jars: 2, hum: { flat: 0, clean: 1, resonant: 2 }, station: { level: 1, status: 'idle' }, clock: { day: 4, minutes: 1000 } });
  assert.equal(old.money, 50 + 8 + 11 + 34 + 70);
  assert.equal(old.clock.day, 4);
  assert.equal(old.seeds.porch, 2);
});

test('sleeping lands on the next 4 PM', () => {
  const g = new GameState();
  g.sleep();
  assert.deepEqual(g.data.clock, { day: 2, minutes: 960 });
  g.data.clock.minutes = 60;
  g.sleep();
  assert.deepEqual(g.data.clock, { day: 2, minutes: 960 });
  assert.equal(formatClock(0), '12:00 AM');
  assert.equal(formatClock(963), '4:00 PM');
});

test('filling a bag rewards letting go in the band', () => {
  const run = (at) => { const f = new Filler(0.07, () => 0.5); f.start(); while (f.level < at(f.center) && !f.update(0.01)); return f.release(); };
  assert.equal(run((c) => c), 'crisp');
  assert.equal(run((c) => c - 0.2), 'plain');
  assert.equal(run(() => 2), 'plain');
  assert.equal(run(() => 0.05), 'tap');
  assert.equal(new Filler(0.1).release(), null);
});

test('objectives walk a new player through the whole loop', () => {
  const g = new GameState(newData(), () => 0.5);
  const says = (re) => assert.match(g.objective().text, re);
  says(/place your grow light/);
  const { item: light } = g.place('light', -22, -12, 0); says(/place a pot/);
  while (g.data.pots) { const s = g.freeSlots(light)[0]; g.place('pot', s.x, s.z); }
  says(/Plant a seed/);
  for (const p of g.pots) g.plant(p.id, 'porch');
  says(/Water/);
  g.data.can.charges = 0; says(/sink/); g.fillCan();
  for (const p of g.pots) g.water(p.id);
  says(/Growing/);
  for (const p of g.pots) p.plant.grown = 90;
  says(/Harvest/);
  for (const p of g.pots) g.harvest(p.id);
  says(/Pack/);
  while (g.pack('porch', 'plain').ok);
  says(/Sell your bags to Dez/);
  g.sell('dez', g.bestCart('dez'));
  says(/Buy seeds/);
});

test('collision keeps a sprinting player out of walls and blocks reach', () => {
  const c = new Colliders();
  c.add(0, 0.2, -5, 5);
  const p = { x: -1, z: 0 };
  for (let i = 0; i < 200; i++) { p.x += 7 / 60; c.resolve(p, 0.3); }
  assert.ok(p.x <= -0.299);
  assert.ok(c.blocked(-1, 0, 1, 0));
  assert.ok(!c.blocked(-1, 0, -0.5, 4));
});
