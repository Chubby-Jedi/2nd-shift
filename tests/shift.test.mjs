// Night Watch, the 3 AM stop, XP, the storage cabinet, and saves from before any of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GameState, newData } from '../src/core/state.js';
import { sanitize, pack } from '../src/core/save.js';
import { needFor, levelAt, deliveryXp } from '../src/core/levels.js';
import { drag, send, halve, tidy, stash, stashed } from '../src/core/storage.js';
import { countOf, loose, SLOTS } from '../src/core/hotbar.js';
import { SHIFT, NIGHT_WATCH, PROGRESSION, GEAR, STRAINS, CLIENTS } from '../src/config.js';
import { centre } from '../src/core/grid.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const reload = (g) => new GameState(sanitize(clone(pack(g.data))), () => 0.5);
const game = () => new GameState(newData(), () => 0.5);

// ---- The clock ----
test('Night Watch starts at 9 PM and the clock stops at exactly 3 AM, at any frame rate', () => {
  for (const dt of [1 / 144, 0.05, 0.5, 7, 100000]) {
    const g = game();
    const heard = [];
    for (const e of ['watch', 'over']) g.addEventListener(e, () => heard.push([e, g.data.clock.minutes]));
    g.data.clock.minutes = NIGHT_WATCH.from - 1;
    assert.equal(g.isNight, false);
    for (let i = 0; i < 400 * 1 / Math.min(dt, 1) && !g.shiftOver; i++) g.tick(dt);
    assert.equal(g.data.clock.minutes, 180, `dt ${dt}`);
    assert.deepEqual(heard.map(([e]) => e), ['watch', 'over'], 'each said once');
    assert.equal(heard[1][1], 180);
    const { day } = g.data.clock;
    for (let i = 0; i < 50; i++) g.tick(60);
    assert.deepEqual([g.data.clock, heard.length], [{ day, minutes: 180 }, 2], 'and it stays there');
    assert.equal(g.isNight, true, 'the watch is still out');
  }
});

test('at 3 AM the objective is your bed, and everything waits', () => {
  const g = game();
  g.data.stats.harvested = 1;
  const { item: light } = g.place('light', -22, -12, 0);
  const s = g.freeSlots(light)[0];
  const { item: pot } = g.place('pot', s.x, s.z);
  g.plant(pot.id, 'kush'); g.water(pot.id);
  g.orders.offer(); const [o] = g.orders.offers; g.orders.accept(o.id);
  g.data.clock.minutes = 179.999; g.tick(5);
  const { grown } = pot.plant; const { left } = o;
  g.tick(30);
  assert.deepEqual([pot.plant.grown, o.left], [grown, left]);
  assert.equal(g.objective().target, 'bed'); assert.match(g.objective().text, /8:00 AM/);
  g.sleep();
  assert.deepEqual(g.data.clock, { day: 2, minutes: SHIFT.start });
  assert.notEqual(g.objective().target, 'bed');
  g.tick(1); assert.ok(g.data.clock.minutes > SHIFT.start, 'and the clock runs again');
});

// ---- XP ----
test('levels: every level costs more, and the sums add up at every total', () => {
  for (let l = 1; l < 40; l++) assert.ok(needFor(l + 1) > needFor(l), `level ${l + 1}`);
  let sum = 0;
  for (let l = 1; l < 30; l++) { assert.deepEqual([levelAt(sum).level, levelAt(sum).into], [l, 0]); if (sum) assert.equal(levelAt(sum - 1).level, l - 1); sum += needFor(l); }
  const top = levelAt(1e12); assert.deepEqual([top.level, top.part], [PROGRESSION.max, 1]);
  assert.equal(levelAt(-5).level, 1);
  const mine = { needs: [10, 20], growth: 2, max: 5 };
  assert.deepEqual([0, 10, 29, 30, 1e6].map((x) => levelAt(x, mine).level), [1, 2, 2, 3, 5], 'any numbers work');
});

/** Put an order through for real. */
function deliver(g, bags = 5) {
  const o = { id: g.data.orders.nextId++, who: 'nadine', strain: 'kush', qty: bags, unit: 4, taken: true, left: 100, time: 200, line: 0, more: false };
  g.data.orders.list.push(o);
  g.data.bags.kush += bags;
  return g.orders.deliver(o.id);
}

test('deliveries earn XP that only counts once you sleep; street sales, refusals and misses earn none', () => {
  const g = game();
  const r = deliver(g, 10);
  assert.equal(r.xp, deliveryXp(10));
  assert.deepEqual([g.data.xp, g.data.shift.xp, g.data.shift.delivered, g.data.shift.earned], [0, r.xp, 1, r.total]);
  assert.equal(g.orders.deliver(1).ok, false);
  g.data.bags.kush = 5; g.sell('dez', { kush: 5 });
  assert.equal(g.data.shift.xp, r.xp); assert.equal(g.data.shift.bags, 15);
  g.data.clock.minutes = NIGHT_WATCH.from; assert.equal(deliver(g, 10).xp, deliveryXp(10, true)); assert.ok(deliveryXp(10, true) > deliveryXp(10));
});

test('one night can be worth several levels, and the summary says exactly what happened', () => {
  const g = game();
  for (let i = 0; i < 6; i++) deliver(g, 12);
  const { shift } = clone(g.data);
  const night = g.sleep();
  assert.ok(night.after.level - night.before.level >= 2, `${night.before.level} to ${night.after.level}`);
  assert.deepEqual([night.day, night.delivered, night.earned, night.xp], [1, 6, shift.earned, shift.xp]);
  assert.deepEqual(night.after, levelAt(shift.xp)); assert.equal(g.level.level, night.after.level);
});

test('XP is paid once: not again by the bed, by reloading, or by both', () => {
  const g = game();
  deliver(g, 10);
  const before = reload(g); // closed the tab before bed
  assert.deepEqual([before.data.xp, before.data.shift], [0, g.data.shift]);
  const { xp } = before.data.shift;
  before.sleep(); assert.equal(before.data.xp, xp);
  assert.equal(before.sleep().xp, 0); assert.equal(before.data.xp, xp, 'the bed again');
  const after = reload(before);
  assert.deepEqual([after.data.xp, after.data.shift.xp], [xp, 0]);
  after.sleep(); assert.equal(after.data.xp, xp, 'reload, then the bed');
  // Every save written along the way is either before or after, never both
  const h = game(); deliver(h, 10);
  h.addEventListener('change', () => { const s = pack(h.data); assert.equal(s.xp + s.shift.xp, xp); });
  h.sleep();
});

// ---- Storage ----
function kitted() {
  const g = game();
  const d = g.data;
  d.money = 500; assert.ok(g.buy('gear:cabinet').ok); assert.equal(g.buy('gear:cabinet').ok, false, 'one is the limit for now');
  Object.assign(d.seeds, { kush: 7, couch: 3 }); Object.assign(d.bags, { kush: 11 }); d.buds.kush = 9;
  g.changed();
  return g;
}
const all = (d) => ['can', 'scissors', 'light', 'pot', 'baggies', ...Object.keys(GEAR), ...Object.keys(STRAINS).flatMap((s) => [`seed:${s}`, `bud:${s}`, `bag:${s}`])]
  .map((id) => [id, countOf(d, id) + stashed(d, id)]);

test('twenty slots, and moving things about never makes or loses one', () => {
  const g = kitted();
  const { data: d } = g;
  assert.equal(stash(d).length, 20);
  const own = clone(all(d));
  let n = 3;
  const rnd = (k) => { n = (n * 16807) % 2147483647; return n % k; };
  for (let i = 0; i < 6000; i++) {
    const at = () => (rnd(2) ? ['bar', rnd(SLOTS)] : ['store', rnd(20)]);
    [() => drag(d, at(), at()), () => send(d, at()), () => halve(d, at()), () => tidy(d)][rnd(20) ? rnd(3) : 3]();
    g.changed();
    assert.deepEqual(all(d), own, `step ${i}`);
    for (const s of [...stash(d), ...d.bar.slots]) assert.ok(s === null || s.n > 0);
    assert.ok(stash(d).every((s) => !s || !['can', 'scissors'].includes(s.id)), 'tools stay on you');
  }
  assert.deepEqual(all(reload(g).data), own, 'and a reload keeps it');
});

test('split, combine, quick transfer, and saying no when it is full', () => {
  const g = kitted();
  const { data: d } = g;
  const slot = (id) => d.bar.slots.findIndex((s) => s?.id === id);
  assert.ok(send(d, ['bar', slot('bag:kush')]).ok); g.changed();
  assert.deepEqual([d.bags.kush, stash(d)[0]], [0, { id: 'bag:kush', n: 11 }]);
  assert.ok(halve(d, ['store', 0]).ok); assert.deepEqual(stash(d).slice(0, 2).map((s) => s.n), [6, 5]);
  assert.equal(drag(d, ['store', 1], ['store', 0]).how, 'combined'); assert.equal(stash(d)[0].n, 11);
  assert.equal(send(d, ['bar', slot('can')]).ok, false);
  assert.equal(drag(d, ['bar', 0], ['bar', 0]).ok, false);
  assert.equal(drag(d, ['bar', slot('seed:kush')], ['store', 99]).ok, false);
  assert.ok(send(d, ['store', 0]).ok); g.changed(); assert.equal(d.bags.kush, 11, 'and back');
  // Full cabinet: nothing new gets in, but the same thing still stacks
  for (let i = 0; i < 20; i++) stash(d)[i] = { id: 'seed:couch', n: 1 };
  const was = clone(d);
  assert.deepEqual(send(d, ['bar', slot('bag:kush')]), { ok: false, reason: 'The cabinet is full.' });
  assert.equal(halve(d, ['store', 0]).ok, false); assert.deepEqual(clone(d), was);
  assert.ok(send(d, ['bar', slot('seed:couch')]).ok);
  // Full hotbar
  for (let i = 0; i < SLOTS; i++) d.bar.slots[i] ??= { id: 'seed:midnight', n: (d.seeds.midnight += 1, 1) };
  stash(d)[5] = { id: 'bud:couch', n: 4 };
  assert.deepEqual(send(d, ['store', 5]), { ok: false, reason: 'Your hotbar is full.' }); assert.equal(stash(d)[5].n, 4);
});

test('the cabinet can be moved full but only put away empty, and undo cannot swallow what is in it', () => {
  const g = kitted();
  const at = centre(g.plan, { type: 'cabinet', col: 6, row: 3, rot: 0 });
  const { item } = g.place('cabinet', at.x, at.z, 0);
  const i = g.data.bar.slots.findIndex((s) => s?.id === 'bag:kush');
  send(g.data, ['bar', i]); g.changed();
  assert.match(g.stow(item.id).reason, /Empty the cabinet/);
  g.undo(); assert.ok(g.item(item.id), 'still standing');
  assert.ok(g.move(item.id, at.x, at.z + 1.2, 1).ok);
  assert.equal(reload(g).data.properties.apartment.storage[0].n, 11);
  send(g.data, ['store', 0]); g.changed();
  assert.ok(g.stow(item.id).ok);
});

test('what is put away still counts for limits, handouts and objectives, but cannot be sold from there', () => {
  const g = kitted();
  const { data: d } = g;
  for (const id of ['bag:kush', 'seed:kush', 'seed:couch', 'bud:kush', 'pot', 'baggies']) send(d, ['bar', d.bar.slots.findIndex((s) => s?.id === id)]);
  g.changed();
  d.money = 0;
  assert.equal(g.handout, null, 'hiding it is not being broke');
  assert.equal(g.ownedPots, 2); assert.equal(g.quote('dez', { kush: 1 }).ok, false);
  d.orders.list.push({ id: 1, who: 'nadine', strain: 'kush', qty: 5, unit: 4, taken: true, left: 100, time: 200, line: 0, more: false });
  assert.match(g.goals().find((o) => o.id === 'order:nadine').text, /cabinet/);
});

// ---- Objectives ----
test('orders outrank chores, and a pin outranks everything until it is done', () => {
  const g = game();
  const { data: d } = g;
  d.steps = 255; Object.assign(d.stats, { sold: 5, harvested: 5, packed: 5, delivered: 2 });
  const { item: light } = g.place('light', -22, -12, 0);
  const s = g.freeSlots(light)[0]; const { item: pot } = g.place('pot', s.x, s.z);
  g.plant(pot.id, 'kush');
  const [thirsty] = g.goals(); assert.ok(thirsty.chore);
  d.orders.list.push({ id: 9, who: 'nadine', strain: 'kush', qty: 5, unit: 4, taken: true, left: 100, time: 200, line: 0, more: false });
  assert.equal(g.objective().id, 'order:nadine');
  g.pin('water'); assert.deepEqual([g.objective().id, g.objective().pinned], ['water', true]);
  assert.equal(reload(g).objective().id, 'water', 'pins survive a reload');
  g.pin('order:nadine'); assert.equal(reload(g).objective().id, 'order:nadine', 'orders too, though they get new numbers');
  g.pin('water'); g.water(pot.id); assert.equal(d.pin, null, 'done, so it lets go'); assert.equal(g.objective().id, 'order:nadine');
});

// ---- Old saves ----
// Written by the published version before this one, not by hand
const V3 = JSON.parse(readFileSync(new URL('./fixtures/save-v3.json', import.meta.url)));

test('a real version 3 save keeps everything: Porch Light is Kush, and crisp and plain are one stack', () => {
  const d = sanitize(clone(V3));
  const sum = (b) => b.crisp + b.plain;
  assert.ok(V3.bags.porch.crisp && V3.bags.porch.plain, 'the save has both kinds in it');
  assert.deepEqual(d.bags, { kush: sum(V3.bags.porch), couch: sum(V3.bags.couch), midnight: sum(V3.bags.midnight) });
  for (const k of ['seeds', 'buds']) assert.deepEqual(d[k], { kush: V3[k].porch, couch: V3[k].couch, midnight: V3[k].midnight }, k);
  for (const k of ['money', 'baggies', 'packing', 'can', 'stats', 'rep', 'clients', 'pots', 'lights']) assert.deepEqual(clone(d[k]), V3[k], k);
  assert.deepEqual(clone(d.stored), { ...V3.stored, cabinet: 0 });
  assert.equal(d.bar.slots.filter((s) => s?.id === 'bag:kush').length, 1, 'one stack');
  assert.equal(d.bar.slots.find((s) => s?.id === 'bag:kush').n, d.bags.kush);
  assert.equal(d.bar.pick, V3.bar.pick);
  const plants = (list) => list.filter((p) => p.plant).map((p) => [p.plant.strain.replace('porch', 'kush'), p.plant.grown]).sort();
  assert.deepEqual(plants(d.properties.apartment.placed), plants(V3.properties.apartment.placed));
  assert.equal(d.properties.apartment.placed.length, V3.properties.apartment.placed.length, 'all the furniture');
  assert.deepEqual(d.orders.list.map((o) => [o.who, o.strain, o.qty, o.taken]), V3.orders.list.map((o) => [o.who, o.strain.replace('porch', 'kush'), o.qty, o.taken]));
  assert.deepEqual([d.xp, d.shift.xp, d.properties.apartment.storage.length, d.clock.day], [0, 0, 20, V3.clock.day - 1]);
  assert.ok(!/porch|crisp|plain/.test(JSON.stringify(d)));
  assert.deepEqual(clone(sanitize(clone(pack(d)))), clone(d), 'saving and loading it again changes nothing');
  const g = new GameState(d);
  const o = g.orders.active[0]; d.bags[o.strain] = o.qty; assert.ok(g.orders.deliver(o.id).ok, 'any bag will do now');
});

test('an old save from the small hours belongs to the evening before; times that no longer exist become 3 AM', () => {
  const at = (minutes, version) => { const raw = clone(pack(newData())); return sanitize({ ...raw, version, clock: { day: 5, minutes } }).clock; };
  assert.deepEqual([at(60, 3), at(1000, 3), at(60, 4)], [{ day: 4, minutes: 60 }, { day: 5, minutes: 1000 }, { day: 5, minutes: 60 }]);
  assert.equal(at(5 * 60, 3).minutes, SHIFT.end); assert.equal(at(5 * 60, 4).minutes, SHIFT.end);
});

test('broken XP, shift, pin and storage are repaired, not trusted', () => {
  const raw = clone(pack(newData()));
  for (const bad of [{ xp: 'lots' }, { xp: -4 }, { shift: 7 }, { shift: { xp: 'x', delivered: -1 } }, { pin: { a: 1 } }, { properties: { apartment: { placed: raw.properties.apartment.placed, storage: 'x' } } },
    { properties: { apartment: { placed: raw.properties.apartment.placed, storage: [{ id: 'gold', n: 3 }, { id: 'can', n: 1 }, { id: 'pot', n: -2 }, { id: 'baggies', n: 1.5 }] } } }]) {
    const d = sanitize({ ...clone(raw), ...bad });
    assert.deepEqual([d.xp, d.shift.xp, d.shift.delivered, stash(d).filter(Boolean).length], [0, 0, 0, 0], JSON.stringify(bad).slice(0, 80));
    new GameState(d).objective();
  }
  assert.equal(loose(newData()).length, 0);
  assert.ok(Object.values(CLIENTS).every((c) => c.likes.every((s) => STRAINS[s])));
});
