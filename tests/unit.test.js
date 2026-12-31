import test from 'node:test';
import assert from 'node:assert/strict';
import { GameState, newData, formatClock, toWorld, toLocal } from '../src/core/state.js';
import { sanitize, pack } from '../src/core/save.js';
import { Plan, PROPERTIES, planOf, problem, nearest, snap, centre, squares, reachable, clashes, floorSpace, sizeText, OUTSIDE } from '../src/core/grid.js';
import { Colliders } from '../src/world/collision.js';
import { breeze, boosts, shelfAtBench } from '../src/core/layout.js';
import { STRAINS, PLANT, CANS, DEMAND, STAGES, GEAR, SHIFT, NIGHT_WATCH } from '../src/config.js';

import { detect, resolve, below, rescue, trimmed, measured, Governor, PRESETS } from '../src/render/quality.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

/** Pots and lights, without the furniture. */
const gear = (d) => d.properties.apartment.placed.filter((p) => p.type === 'pot' || p.type === 'light');

/** A game with the starting light and both pots set up. */
function setUp() {
  const g = new GameState(newData(), () => 0.5);
  const { item: light } = g.place('light', -21.74, -12.1, 1);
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
  assert.deepEqual([d.money, d.seeds.kush, d.baggies, d.pots, d.lights], [30, 2, 20, 0, 0]);
  for (const p of pots) assert.ok(g.plant(p.id, 'kush').ok);
  assert.equal(d.seeds.kush, 0);
  assert.equal(g.harvest(pots[0].id).ok, false);
  g.water(pots[0].id); g.water(pots[1].id);
  assert.equal(d.can.charges, CANS[0].charges - 2);
  for (const p of pots) grow(g, p);
  for (const p of pots) { const r = g.harvest(p.id); assert.ok(r.ok); assert.equal(p.plant, null); }
  assert.equal(d.buds.kush, 20, 'ten from each plant');
  const buds = d.buds.kush;
  while (g.pack('kush').ok);
  assert.equal(d.bags.kush, buds);
  assert.equal(d.baggies, 20 - buds);
  const cart = g.bestCart('dez');
  const q = g.quote('dez', cart);
  const r = g.sell('dez', cart);
  assert.equal(r.total, q.total);
  assert.equal(d.money, 30 + r.total);
  assert.equal(r.lines.reduce((n, l) => n + l.total, 0), r.total);
  assert.equal(g.bagTotal, 0);
  assert.ok(d.money >= 90, `first cycle ends with $${d.money}`);
  assert.ok(g.buy('light').ok || g.buy('pot').ok, 'can reinvest after one cycle');
});

test('plants need light and water, and stop without them', () => {
  const { g, light, pots: [pot] } = setUp();
  g.plant(pot.id, 'kush');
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
});

test('every plant gives exactly ten, however it was looked after and however many goes it takes', () => {
  for (const careless of [false, true]) {
    const { g, pots: [pot] } = setUp();
    g.plant(pot.id, 'kush');
    g.water(pot.id);
    const seconds = grow(g, pot, { careless });
    assert.ok(seconds >= STRAINS.kush.seconds && seconds < STRAINS.kush.seconds + 10);
    assert.equal(g.harvest(pot.id).count, 10);
  }
  for (const s of Object.keys(STRAINS)) for (const goes of [[[0], [1], [2], [3], [4]], [[4, 0], [0, 1, 2, 3]], [[2, 2, 2], [9, -1, 1], [0, 3, 4]], [[1], []]]) {
    const { g, pots: [pot] } = setUp();
    g.data.seeds[s] = 1; g.plant(pot.id, s); pot.plant.grown = 9999;
    let got = 0;
    for (const cuts of goes) { const r = g.harvest(pot.id, cuts); if (r.ok) { got += r.count; assert.equal(r.left, 10 - got); assert.equal(g.data.buds[s], got); } }
    if (pot.plant) got += g.harvest(pot.id).count;
    assert.equal(got, 10); assert.equal(pot.plant, null); assert.equal(g.harvest(pot.id).ok, false, 'and not one more');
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
    g.buy('light'), g.buy('seed:kush', -1), g.buy('seed:kush', 1.5), g.buy('nope'), g.buy('can', 2), g.place('pot', 0, 0), g.plant(pot.id, 'couch'),
    g.water(pot.id), g.harvest(pot.id), g.fillCan(), g.pack('kush'), g.pack('gold'), g.stow(light.id),
    g.sell('dez', { kush: 1 }), g.sell('dez', { kush: -1 }), g.sell('dez', {}),
  ]) assert.equal(r.ok, false);
  assert.deepEqual(clone(g.data), before);
  g.plant(pot.id, 'kush');
  assert.equal(g.plant(pot.id, 'kush').ok, false);
  assert.equal(g.stow(pot.id).ok, false);
});

test('customers have limits, cravings pay extra, appetite comes back', () => {
  const { g } = setUp();
  g.data.bags.kush = 50;
  const { left } = g.data.customers.dez.craving;
  const r = g.sell('dez', g.bestCart('dez'));
  assert.equal(r.count, DEMAND.appetite);
  assert.deepEqual(r.lines.map((l) => [l.craved, l.qty]), [[true, left], [false, DEMAND.appetite - left]]);
  assert.ok(r.lines[0].unit > r.lines[1].unit);
  assert.notEqual(g.data.customers.dez.craving.strain, 'kush');
  assert.ok(g.data.customers.dez.craving.left > 0);
  assert.equal(g.sell('dez', { kush: 1 }).ok, false);
  g.tick(DEMAND.regenSeconds * 3);
  assert.equal(g.data.customers.dez.appetite, 3);
});

test('moving a light carries its pots; rotation maths round-trips', () => {
  const { g, light, pots } = setUp();
  g.plant(pots[0].id, 'kush');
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
  g.data.money = 0; g.data.seeds.kush = 0;
  assert.equal(g.takeHandout().what, 'seed');
  assert.equal(g.takeHandout().ok, false);
  g.data.seeds.kush = 0; g.data.buds.kush = 3; g.data.baggies = 0;
  assert.equal(g.takeHandout().what, 'baggies');
});

test('better gear does what it says', () => {
  const { g, pots } = setUp();
  g.data.money = 1000;
  g.buy('can'); g.buy('can');
  assert.equal(g.buy('can').ok, false);
  for (const p of pots) g.plant(p.id, 'kush');
  assert.equal(g.water(pots[0].id).count, 2);
  g.buy('packing'); g.buy('packing');
  g.data.buds.kush = 16; g.data.baggies = 12;
  assert.equal(g.pack('kush').count, 10);
  assert.equal(g.pack('kush').count, 2, 'as many as there are baggies');
  assert.equal(g.data.buds.kush, 4);
});

test('saves round-trip mid-growth; damaged ones are repaired; phase 1 saves are paid out', () => {
  const { g, pots } = setUp();
  g.plant(pots[0].id, 'kush'); g.water(pots[0].id); g.tick(17.25);
  g.data.bags.couch = 2; g.data.player = { x: 1, z: 2, yaw: 0, pitch: 0 };
  assert.deepEqual(sanitize(clone(pack(g.data))), clone(g.data));
  assert.equal(sanitize(null), null);
  assert.equal(sanitize({ version: 99 }), null);
  const bad = sanitize({ version: 2, money: 'lots', seeds: { kush: -3 }, can: { level: 9 }, placed: [null, { type: 'toString', x: 0, z: 0 }, { type: 'pot', x: 1, z: 1, plant: { strain: 'constructor' } }, { type: 'pot', x: 'a', z: 1 }] });
  assert.deepEqual([bad.money, bad.seeds.kush, bad.can.level, gear(bad).length, gear(bad)[0].plant, bad.lights], [0, 0, 2, 1, null, 1]);
  const old = sanitize({ version: 1, money: 50, jars: 2, hum: { flat: 0, clean: 1, resonant: 2 }, station: { level: 1, status: 'idle' }, clock: { day: 4, minutes: 1000 } });
  assert.equal(old.money, 50 + 8 + 11 + 34 + 70);
  assert.equal(old.clock.day, 4);
  assert.equal(old.seeds.kush, 2);
});

test('a version 2 save keeps every light, pot and plant when it moves onto the grid', () => {
  let n = 7;
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 60; round++) {
    const placed = [];
    const lights = 1 + Math.floor(rnd() * 4);
    let pots = 0;
    for (let i = 0; i < lights; i++) {
      const l = { id: i + 1, type: 'light', x: -27 + rnd() * 8, z: -13.5 + rnd() * 4.5, rot: Math.floor(rnd() * 4) };
      placed.push(l);
      for (const lx of [-0.6, 0, 0.6]) if (rnd() < 0.7) placed.push({ id: 10 + pots++, type: 'pot', ...toWorld(l, lx, 0), rot: 0, plant: rnd() < 0.8 ? { strain: 'kush', grown: 40, water: 0.5, watered: true, dried: false } : null });
    }
    const loose = Math.min(2, 12 - pots);
    for (let i = 0; i < loose; i++, pots++) placed.push({ id: 40 + i, type: 'pot', x: -27 + rnd() * 8, z: -13.5 + rnd() * 4.5, rot: 0, plant: null });
    const plants = placed.filter((p) => p.plant).length;
    const d = sanitize({ version: 2, money: 5, seeds: { kush: 0 }, placed, pots: 0, lights: 0 });
    const now = gear(d);
    const has = (t) => now.filter((p) => p.type === t).length;
    assert.deepEqual([has('light') + d.lights, has('pot') + d.pots, now.filter((p) => p.plant).length + d.seeds.kush], [lights, pots, plants]);
    assert.equal(d.properties.apartment.placed.length - now.length + Object.values(d.stored).reduce((a, b) => a + b), planOf('apartment').def.start.length);
    const g = new GameState(d);
    for (const item of g.onGrid()) assert.equal(problem(g.plan, g.onGrid().filter((o) => o.col !== item.col || o.row !== item.row || o.type !== item.type), item), '');
    const again = sanitize(clone(pack(d)));
    delete d.moved;
    assert.deepEqual(gear(again).map((p) => [p.type, p.x, p.z]).sort(), now.map((p) => [p.type, p.x, p.z]).sort(), 'the layout drifts between saves');
  }
});

test('each property remembers its own layout', () => {
  const g = new GameState(newData());
  const couch = g.placed.find((p) => p.type === 'couch');
  assert.ok(g.move(couch.id, ...Object.values(centre(g.plan, { type: 'couch', col: 7, row: 6, rot: 1 })), 1).ok);
  assert.ok(g.stow(g.placed.find((p) => p.type === 'lamp').id).ok);
  assert.equal(g.stow(g.placed.find((p) => p.type === 'bench').id).ok, false);
  const back = new GameState(sanitize(clone(pack(g.data))));
  const c = back.placed.find((p) => p.type === 'couch');
  assert.deepEqual([snap(back.plan, 'couch', c.x, c.z, c.rot), c.rot], [{ col: 7, row: 6 }, 1]);
  assert.deepEqual([back.stock('lamp'), back.placed.some((p) => p.type === 'lamp')], [1, false]);
  // Properties that aren't built yet are ignored rather than trusted
  assert.deepEqual(Object.keys(sanitize({ ...clone(pack(g.data)), home: 'factory', properties: { ...pack(g.data).properties, factory: { placed: [] } } }).properties), ['apartment']);
});

test('the starting furniture obeys the rules', () => {
  const { plan } = new GameState();
  const all = plan.def.start;
  for (const s of all) assert.equal(problem(plan, all.filter((o) => o !== s), s), '', s.type);
});

test('the grid refuses overlaps, turns footprints, and keeps the door and paths clear', () => {
  const plan = planOf('apartment');
  const start = plan.def.start;
  const say = (type, col, row, rot = 0, others = start) => problem(plan, others, { type, col, row, rot });
  assert.equal(say('pot', 8, 6), '');
  assert.match(say('pot', 1, 1), /bed is in the way/);
  assert.match(say('pot', 16, 3), /on your floor/);
  assert.match(say('light', -1, 7, 0), /on your floor/);
  assert.match(say('pot', 7, 1), /built in/);
  assert.match(say('pot', 11, 9), /front door/);
  assert.equal(say('table', 5, 8, 0, start.filter((o) => o.type !== 'table')), '', 'things can stand on the rug');
  assert.match(say('rug', 2, 5, 0, [...start]), /rug is in the way/);
  // 3 wide by 2 deep fits the gap beside the bench one way round only
  assert.equal([...squares({ type: 'light', col: 0, row: 0, rot: 0 })].length, 6);
  assert.match(say('light', 12, 4, 0), /workbench is in the way/);
  assert.equal(say('light', 12, 4, 1), '');
  // A wall of couches across the doorway
  const wall = [{ type: 'bed', col: 10, row: 5, rot: 1 }, { type: 'light', col: 8, row: 9, rot: 1 }];
  assert.match(problem(plan, [...start.filter((o) => !['bed', 'couch', 'bench'].includes(o.type)), wall[0]], wall[1]), /couldn't get to|in the way/);
  assert.match(problem(plan, [], { type: 'pot', col: 8, row: 6, rot: 0 }, plan.middle(8, 6)), /standing there/);
});

test('L-shaped, notched and divided floor plans work', () => {
  const L = new Plan({ id: 'L', size: [6, 6], cut: [[3, 0, 3, 3]], fixed: [], landing: [[0, 5, 1, 1]] });
  const at = (type, col, row, rot = 0, others = []) => problem(L, others, { type, col, row, rot });
  assert.equal(L.cells.filter((c) => c !== OUTSIDE).length, 144 - 36);
  assert.equal(at('couch', 0, 0), '');
  assert.match(at('couch', 3, 2), /on your floor/, 'half over the missing corner');
  assert.equal(at('couch', 3, 6), '');
  assert.match(at('pot', 8, 3), /on your floor/);
  assert.match(at('couch', 7, 6, 0, [{ type: 'couch', col: 4, row: 6, rot: 0 }]), /couch is in the way/);
  // Pinching the only way round the corner cuts off what is behind it
  const pinch = [{ type: 'bed', col: 0, row: 0, rot: 0 }, { type: 'couch', col: 0, row: 7, rot: 0 }];
  assert.match(at('nightstand', 5, 7, 0, pinch), /couldn't get to the bed/);
  const spot = nearest(L, [], 'bed', 5.4, 1.2);
  assert.equal(at('bed', spot.col, spot.row, spot.rot), '');

  for (const def of PROPERTIES) {
    const plan = planOf(def.id);
    const walk = reachable(plan, () => false);
    let open = 0;
    for (let r = 0; r < plan.rows; r++) for (let c = 0; c < plan.cols; c++) if ([1, 3].includes(plan.at(c, r))) { open++; assert.ok(walk.has(r * plan.cols + c), `${def.name} has a cut-off corner at ${c},${r}`); }
    assert.ok(open > 100);
    assert.ok(plan.landing.length >= 6, `${def.name} has no way in`);
  }
});

/** A bare apartment with one planted light, running across the room. */
function bare(...gear) {
  const g = new GameState(newData(), () => 0.5);
  g.placed = [];
  g.changed('layout');
  const put = (type, col, row, rot = 0) => { const at = centre(g.plan, { type, col, row, rot }); g.addStock(type, 1); return g.place(type, at.x, at.z, rot).item; };
  const light = put('light', 6, 5);
  for (const s of g.freeSlots(light).slice(0, 2)) g.place('pot', s.x, s.z);
  for (const p of g.pots) { g.plant(p.id, 'kush'); g.water(p.id); }
  gear.forEach((a) => put(...a));
  return { g, put, light, pots: g.pots };
}

test('a fan speeds up plants in front of it, and only those', () => {
  const plain = bare();
  const front = bare(['fan', 3, 5, 1]); // to the left, blowing right, along the light
  const behind = bare(['fan', 3, 5, 3]); // same spot, wrong way round
  for (const x of [plain, front, behind]) x.g.tick(10);
  const grown = (x) => x.pots.map((p) => Math.round(p.plant.grown * 100) / 100);
  assert.deepEqual([grown(plain), grown(front), grown(behind)], [[10, 10], [13.5, 13.5], [10, 10]]);
  const water = (x) => x.pots[0].plant.water;
  assert.ok(Math.abs((1 - water(front)) / (1 - water(plain)) - GEAR.fan.dry) < 1e-9);
  assert.equal(water(behind), water(plain));
  assert.equal(front.g.plantInfo(front.pots[0]).left, Math.ceil((90 - 13.5) / 1.35), 'the countdown should match');
});

test('furniture and walls stop the breeze; lights and pots do not', () => {
  const { g, put, pots } = bare();
  const fan = put('fan', 2, 5, 1);
  const far = () => breeze(g.plan, g.placed, fan);
  assert.equal(far(), GEAR.fan.reach, 'a light in the lane is fine');
  const box = put('boxes', 4, 5);
  assert.ok(far() < 1.5);
  assert.deepEqual(boosts(g.plan, g.placed, pots[0]), { barrel: false, fan: false });
  g.stow(box.id);
  put('couch', 4, 8); // beside the lane
  assert.equal(far(), GEAR.fan.reach);
  const wall = put('fan', 14, 1, 1);
  assert.ok(breeze(g.plan, g.placed, wall) < 1.1);
  for (const rot of [0, 1, 2, 3]) { // the same in every direction
    const f = { type: 'fan', x: -22.9, z: -11.8, rot };
    const [dx, dz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][rot];
    const at = (n) => boosts(g.plan, [f], { x: f.x + dx * n, z: f.z + dz * n }).fan;
    assert.deepEqual([at(2), at(-2)], [true, false], `rot ${rot}`);
  }
});

test('a barrel keeps nearby pots wet twice as long, and two do not stack', () => {
  const plain = bare();
  const near = bare(['barrel', 7, 7]);
  const two = bare(['barrel', 7, 7], ['barrel', 6, 7]);
  const away = bare(['barrel', 13, 11]);
  for (const x of [plain, near, two, away]) x.g.tick(20);
  const used = (x) => Math.round((1 - x.pots[0].plant.water) * 1000) / 1000;
  assert.deepEqual([used(plain), used(near), used(two), used(away)], [0.4, 0.2, 0.2, 0.4]);
});

test('barrel and fan together: one drink takes a Kush all the way', () => {
  const both = bare(['fan', 3, 5, 1], ['barrel', 7, 7]);
  const fan = bare(['fan', 3, 5, 1]);
  for (const x of [both, fan]) x.g.tick(200);
  assert.deepEqual(both.g.plantInfo(both.pots[0]).mature, true);
  assert.equal(fan.g.plantInfo(fan.pots[0]).mature, false);
});

test('the shelf adds bags to a fill only when it touches the workbench', () => {
  const { g, put } = bare();
  put('bench', 14, 3);
  const shelf = put('shelf', 12, 1);
  assert.equal(g.perFill, 2, 'corner to corner is not touching');
  const at = centre(g.plan, { type: 'shelf', col: 14, row: 1, rot: 0 });
  g.move(shelf.id, at.x, at.z, 0);
  assert.equal(g.perFill, 2, 'a gap');
  const flush = centre(g.plan, { type: 'shelf', col: 14, row: 2, rot: 0 });
  g.move(shelf.id, flush.x, flush.z, 0);
  assert.equal(shelfAtBench(g.plan, g.placed), true);
  g.data.buds.kush = 5; g.data.baggies = 9;
  assert.equal(g.pack('kush').count, 2 + GEAR.shelf.bags);
});

test('gear: buying, limits, saving and advice', () => {
  const { g, light } = bare();
  g.data.money = 1000;
  assert.ok(g.buy('gear:barrel', 2).ok);
  assert.equal(g.buy('gear:barrel').ok, false, 'two is the limit');
  assert.ok(g.buy('gear:fan').ok && g.buy('gear:shelf').ok);
  assert.equal(g.data.money, 1000 - 90 - 70 - 60);
  const say = (type, col, row, rot = 0) => g.advice({ type, rot, ...centre(g.plan, { type, col, row, rot }) });
  assert.equal(say('barrel', 7, 7), 'Reaches 3 of 3 plant spots, 2 of 2 pots');
  assert.match(say('barrel', 13, 11), /Too far/);
  assert.equal(say('fan', 3, 5, 1), 'Breeze reaches 3 of 3 plant spots');
  assert.match(say('fan', 3, 5, 3), /No plant spots|in its face/);
  const at = centre(g.plan, { type: 'fan', col: 3, row: 5, rot: 1 });
  g.place('fan', at.x, at.z, 1);
  assert.equal(say('boxes', 4, 5), 'Blocks the breeze to 3 plant spots');
  assert.equal(g.advice({ type: 'light', id: light.id, x: light.x, z: light.z, rot: light.rot }), 'Breeze on 3 of 3');
  const back = new GameState(sanitize(clone(pack(g.data))));
  assert.deepEqual([back.stock('barrel'), back.stock('fan'), back.placed.filter((p) => p.type === 'fan').length, back.stock('shelf')], [2, 0, 1, 1]);
  // Hand-edited saves don't get a warehouse
  const rich = sanitize({ ...clone(pack(g.data)), stored: { barrel: 99, fan: 99 } });
  assert.deepEqual([rich.stored.barrel, rich.stored.fan], [2, 1]);
});

test('sleeping lands on the next morning, whichever side of midnight you go to bed', () => {
  const g = new GameState();
  g.sleep();
  assert.deepEqual(g.data.clock, { day: 2, minutes: SHIFT.start });
  g.data.clock.minutes = 60; // still day 2's shift
  g.sleep();
  assert.deepEqual(g.data.clock, { day: 3, minutes: SHIFT.start });
  assert.equal(formatClock(0), '12:00 AM');
  assert.equal(formatClock(SHIFT.start), '8:00 AM');
});

test('objectives walk a new player through the whole loop', () => {
  const g = new GameState(newData(), () => 0.5);
  const says = (re) => assert.match(g.objective().text, re);
  says(/grow light in your hotbar/);
  const { item: light } = g.place('light', -22, -12, 0); says(/pot in your hotbar/);
  while (g.data.pots) { const s = g.freeSlots(light)[0]; g.place('pot', s.x, s.z); }
  says(/Plant a seed/);
  for (const p of g.pots) g.plant(p.id, 'kush');
  says(/Water/);
  g.data.can.charges = 0; says(/sink/); g.fillCan();
  for (const p of g.pots) g.water(p.id);
  says(/^Harvest a plant. Growing/);
  for (const p of g.pots) p.plant.grown = 90;
  says(/Harvest/);
  for (const p of g.pots) g.harvest(p.id);
  says(/Pack/);
  while (g.pack('kush').ok);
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

test('graphics presets: detection, choices, overrides', () => {
  assert.equal(detect('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'), 'basic');
  assert.equal(detect('Microsoft Basic Render Driver'), 'basic');
  assert.equal(detect('ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11)'), 'low');
  for (const name of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)', 'Apple M2', 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)', '', undefined]) assert.equal(detect(name), 'medium', String(name));
  assert.deepEqual([resolve({ quality: 'ultra' }, 'SwiftShader').name, resolve({ quality: 'ultra' }).picked], ['ultra', true], 'a choice beats detection');
  const learned = (auto, autoFor, gpu) => resolve({ quality: 'auto', auto, autoFor }, gpu).name;
  assert.equal(learned('low', 'GeForce', 'GeForce'), 'low', 'what it learned beats detection');
  assert.equal(resolve({ quality: 'auto', auto: 'low', autoFor: 'GeForce' }, 'GeForce').picked, false);
  assert.equal(learned('basic', 'SwiftShader', 'GeForce'), 'medium', 'turning the graphics card on starts over');
  assert.equal(learned('high', null, 'GeForce'), 'high', 'players from before presets');
  for (const a of ['medium', 'high']) assert.equal(learned(a, null, 'SwiftShader'), 'basic', 'nothing learned earlier outranks having no graphics card');
  assert.deepEqual([rescue('medium', 'SwiftShader'), rescue('ultra', 'GeForce'), rescue('low', 'GeForce'), rescue('basic', 'GeForce')], ['basic', 'medium', 'basic', null]);
  const basic = resolve({}, 'SwiftShader');
  assert.equal(trimmed(basic, 1280, 720, 0, 'SwiftShader'), 0.5, 'a small window keeps its sharpness');
  const k = trimmed(basic, 1920, 1080, 0, 'SwiftShader');
  assert.ok(Math.abs(1920 * 1080 * k * k - 250000) < 1 && trimmed(basic, 1920, 1080, 2, 'SwiftShader') < k, 'a big one gets as many pixels as a small one');
  assert.equal(trimmed(basic, 1920, 1080, 0, 'GeForce'), 0.5);
  assert.equal(resolve({ quality: 'constructor', auto: 'toString' }).name, 'medium', 'junk settings');
  assert.deepEqual([resolve({ quality: 'low', gfx: { shadows: 9 } }).shadows, below('medium'), below('basic')], [3, 'low', null]);
  assert.ok(Object.values(PRESETS).every((p) => p.cap && p.lamps && p.far));
});

test('the governor waits out hiccups and only acts on real slowness', () => {
  const run = (g, ms, seconds) => { for (let t = 0; t < seconds * 1000; t += ms) { const v = g.feed(ms); if (v) return v; } return null; };
  assert.equal(run(new Governor(), 33.4, 60), null, 'a steady 30 FPS is fine');
  assert.equal(run(new Governor(), 50, 60), 'soft', 'close: fewer pixels first');
  assert.equal(run(new Governor(), 80, 60), 'slow');
  assert.equal(run(new Governor(), 400, 60), 'dire');
  assert.equal(run(new Governor(), 16, 60), 'fast');
  assert.equal(run(new Governor(), 2600, 30), 'dire', 'frames longer than two seconds count too');
  const g = new Governor();
  assert.equal(run(g, 200, 1.6), null, 'shaders compiling');
  for (let i = 0; i < 20; i++) { assert.notEqual(run(g, 20, 4), 'slow'); assert.equal(g.feed(900), null); }
});

test('opening your phone every few seconds does not hide a slow machine', () => {
  const g = new Governor();
  let played = 0;
  let verdict = null;
  while (!verdict && played < 60000) { g.hush(400); for (let i = 0; i < 6 && !verdict; i++) { verdict = g.feed(450); played += 450; } }
  assert.equal(verdict, 'dire'); assert.ok(played < 12000, `took ${played} ms of play`);
});

test('the start-up measurement picks something the machine can run, and leaves fast ones alone', () => {
  assert.deepEqual([3, 14, 35, 60, 110, 300, 900].map((ms) => measured('medium', ms)), ['medium', 'medium', 'medium', 'low', 'low', 'basic', 'basic']);
  assert.deepEqual([measured('low', 20), measured('low', 60), measured('basic', 900), measured('medium', NaN)], ['low', 'basic', 'basic', 'medium']);
});

test('undo and redo', () => {
  const { g, light, pots } = setUp();
  const at = () => clone(g.placed.map(({ id, x, z, rot }) => ({ id, x, z, rot })).sort((a, b) => a.id - b.id));
  g.data.seeds.kush = 2;
  const first = at();
  assert.ok(g.move(light.id, light.x, light.z + 0.6, 1).ok);
  const moved = at();
  assert.ok(g.plant(pots[0].id, 'kush').ok);
  const money = (g.data.money = 500);
  assert.ok(g.undo().ok);
  assert.deepEqual(at(), first, 'the pots ride back with the light');
  assert.deepEqual([g.item(pots[0].id).plant.strain, g.data.money], ['kush', money], 'and nothing else changes');
  assert.ok(g.redo().ok);
  assert.deepEqual(at(), moved);
  assert.ok(g.undo().ok);
  // Undoing the pot's own placement would throw a plant away, so it refuses, and stays possible later
  assert.ok(g.undo().ok, 'the empty pot goes back to storage');
  assert.deepEqual([g.data.pots, g.undo().reason], [1, 'Something is growing in it now.']);
  assert.ok(g.redo().ok);
  assert.equal(g.data.pots, 0);
  // Something new wipes the redo list, and ids survive the round trip
  const lamp = g.placed.find((p) => p.type === 'lamp');
  assert.ok(g.stow(lamp.id).ok);
  assert.equal(g.data.stored.lamp, 1);
  assert.ok(g.undo().ok);
  assert.deepEqual([g.data.stored.lamp, clone(g.item(lamp.id))], [0, clone(lamp)]);
  g.move(light.id, light.x, light.z, 1);
  assert.equal(g.history.canRedo, g.history.future.length > 0);
  const owned = () => ['pot', 'light', 'lamp', 'couch'].map((t) => g.owned(t));
  const had = owned();
  for (let i = 0; i < 100; i++) { g[i % 3 ? 'undo' : 'redo'](); assert.deepEqual(owned(), had, 'nothing is ever duplicated or lost'); }
  assert.equal(new GameState().redo().ok, false);
});

test('floor space, footprints and which squares clash', () => {
  const plan = planOf('apartment');
  const g = new GameState();
  const now = floorSpace(plan, g.onGrid());
  assert.equal(now.used + now.free, now.total);
  assert.deepEqual(floorSpace(plan, []).used, 0);
  assert.equal(floorSpace(plan, [{ type: 'rug', col: 4, row: 6, rot: 0 }]).used, 0, 'you can stand things on a rug');
  assert.equal(floorSpace(plan, [{ type: 'light', col: 6, row: 4, rot: 0 }]).used, 6);
  assert.deepEqual([sizeText('light'), sizeText('light', 1), sizeText('pot')], ['1.8 × 0.8 m, 3 × 2 squares', '0.8 × 1.8 m, 2 × 3 squares', '0.4 × 0.4 m, 1 × 1 square']);
  assert.deepEqual([...clashes(plan, [{ type: 'pot', col: 7, row: 5, rot: 0 }], { type: 'light', col: 6, row: 4, rot: 0 })], ['7,5']);
  // Whatever clashes() marks, problem() refuses, on every property
  for (const { id } of PROPERTIES) {
    const p = planOf(id);
    for (let row = -1; row <= p.rows; row++) for (let col = -1; col <= p.cols; col++) { const item = { type: 'couch', col, row, rot: row & 1 }; if (clashes(p, [], item).size) assert.ok(problem(p, [], item), `${id} ${col},${row}`); }
  }
});

test('buying: exact money, limits, and nothing on a refusal', () => {
  const g = new GameState();
  for (const it of g.catalog()) {
    for (const money of [it.price - 1, it.price]) {
      const s = new GameState();
      s.data.money = money;
      const before = clone(s.data);
      const r = s.buy(it.id);
      assert.equal(r.ok, money === it.price, it.id);
      if (r.ok) assert.equal(s.data.money, 0); else assert.deepEqual(clone(s.data), before, `${it.id} refused but changed something`);
    }
  }
  for (const bad of [0, -1, 1.5, NaN, '2', Infinity]) assert.equal(g.buy('baggies', bad).ok, false);
  g.data.money = 1e6;
  let pots = 0;
  while (g.buy('pot').ok) pots++;
  assert.equal(pots + 2, g.ownedPots);
  assert.equal(g.catalog().find((i) => i.id === 'pot').left, 0);
});

test('a sale pays what was agreed, once', () => {
  const g = new GameState(newData(), () => 0.5);
  g.data.bags.kush = 2;
  g.data.clock.minutes = NIGHT_WATCH.from - 1;
  const cart = g.bestCart('dez');
  const q = g.quote('dez', cart);
  g.data.clock.minutes = NIGHT_WATCH.from + 1; // the night rate starts while the bag changes hands
  const was = g.data.money;
  const r = g.sell('dez', cart, q);
  assert.deepEqual([r.total, g.data.money - was, g.bagTotal, r.balance], [q.total, q.total, 0, g.data.money]);
  assert.equal(g.sell('dez', cart, q).ok, false, 'the same bags can not be sold twice');
  assert.equal(g.data.money - was, q.total);
});
