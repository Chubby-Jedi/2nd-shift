// The hotbar, the three hands-on jobs, and that old saves still work with both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GameState, newData } from '../src/core/state.js';
import { sanitize, pack, loadSettings } from '../src/core/save.js';
import { SLOTS, keyFor, settle, loose, selected, pick, scroll, reach, move, split, swapIn, countOf } from '../src/core/hotbar.js';
import { WaterJob, HarvestJob, landing, mouthSize, MOUTH } from '../src/core/jobs.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const ids = (d) => d.bar.slots.map((s) => s && `${s.id}×${s.n}`);
/** Nothing invented, nothing lost: slots plus loose always equal what the save says you own. */
function whole(d) {
  const sum = {};
  for (const s of [...d.bar.slots.filter(Boolean), ...loose(d)]) sum[s.id] = (sum[s.id] ?? 0) + s.n;
  for (const [id, n] of Object.entries(sum)) assert.equal(n, countOf(d, id), id);
  for (const s of d.bar.slots) assert.ok(s === null || s.n > 0);
}
/** One of absolutely everything. */
function hoarder() {
  const g = new GameState();
  const d = g.data;
  for (const s of Object.keys(d.seeds)) { d.seeds[s] = 3; d.buds[s] = 4; d.bags[s] = { crisp: 5, plain: 6 }; }
  g.changed();
  return g;
}

test('a new game has its things in the slots, tools first', () => {
  const d = newData();
  assert.deepEqual(ids(d), ['can×1', 'scissors×1', 'light×1', 'pot×2', 'seed:porch×2', 'baggies×8', null, null, null, null]);
  assert.equal(selected(d), 'can');
  assert.deepEqual([keyFor(0), keyFor(8), keyFor(9)], ['1', '9', '0']);
});

test('picking slots by number, wheel and by what you need', () => {
  const d = newData();
  pick(d, 9); assert.equal(selected(d), null);
  scroll(d, 1); assert.equal(d.bar.pick, 0, 'wraps round the end');
  scroll(d, -1); assert.equal(d.bar.pick, 9);
  for (const bad of [-1, 10, 1.5, undefined, NaN]) pick(d, bad);
  assert.equal(d.bar.pick, 9, 'nonsense is ignored');
  assert.ok(reach(d, 'scissors')); assert.equal(selected(d), 'scissors');
  assert.equal(reach(d, 'bud:porch'), false); assert.equal(selected(d), 'scissors');
});

test('things you get and use keep the slots up to date', () => {
  const g = new GameState();
  const d = g.data;
  d.money = 100;
  g.buy('seed:porch', 3);
  assert.equal(d.bar.slots[4].n, 5, 'joins the stack that is there');
  g.buy('seed:couch');
  assert.deepEqual(d.bar.slots[6], { id: 'seed:couch', n: 1 }, 'a new kind takes the first empty slot');
  g.place('light', -21.74, -12.1, 1);
  assert.equal(d.bar.slots[2], null, 'used up, so the slot is free');
  whole(d);
});

test('dragging: move, swap, split and combine', () => {
  const d = newData();
  assert.equal(move(d, 4, 9), 'moved');
  assert.deepEqual([d.bar.slots[4], d.bar.slots[9]], [null, { id: 'seed:porch', n: 2 }]);
  assert.equal(move(d, 9, 0), 'swapped'); assert.equal(d.bar.slots[0].id, 'seed:porch');
  assert.ok(split(d, 5)); assert.deepEqual([d.bar.slots[5].n, d.bar.slots[4]], [4, { id: 'baggies', n: 4 }]);
  assert.equal(split(d, 9), false, 'one can is one can');
  whole(d);
  assert.equal(move(d, 4, 5), 'combined'); assert.deepEqual([d.bar.slots[4], d.bar.slots[5].n], [null, 8]);
  assert.equal(move(d, 4, 5), null); assert.equal(move(d, 5, 5), null); assert.equal(move(d, 5, 12), null);
  whole(d);
});

test('using from a split stack empties the smaller one first', () => {
  const d = newData();
  split(d, 5); d.baggies = 3; settle(d);
  assert.equal(d.bar.slots.filter((s) => s?.id === 'baggies').reduce((n, s) => n + s.n, 0), 3);
  assert.equal(d.bar.slots.filter((s) => s?.id === 'baggies').length, 1);
});

test('full slots never delete anything, and loose things move in when there is room', () => {
  const g = hoarder();
  const d = g.data;
  assert.equal(d.bar.slots.filter(Boolean).length, SLOTS);
  const waiting = loose(d);
  assert.ok(waiting.length > 3);
  whole(d);
  const want = waiting.at(-1);
  const out = d.bar.slots[3];
  assert.ok(swapIn(d, 3, want.id));
  assert.deepEqual(d.bar.slots[3], want);
  assert.ok(loose(d).some((s) => s.id === out.id), 'what was there is loose now');
  whole(d);
  g.changed(); assert.deepEqual(d.bar.slots[3], want, 'and it stays where you put it');
  d.baggies = 0; d.seeds.porch = 0; g.changed();
  assert.equal(d.bar.slots.filter(Boolean).length, SLOTS, 'freed slots fill up again');
  whole(d);
  // Loose things still count everywhere
  assert.ok(g.quote('dez', { midnight: { plain: 6 } }).ok);
});

test('saves: the arrangement survives, old saves get slots, broken ones are repaired', () => {
  const g = hoarder();
  move(g.data, 0, 7); split(g.data, 3); pick(g.data, 6);
  const back = sanitize(clone(pack(g.data)));
  assert.deepEqual(back.bar, g.data.bar);
  const old = clone(pack(newData())); delete old.bar;
  assert.deepEqual(sanitize(old).bar, newData().bar);
  assert.equal(old.version, 3, 'same save version, so the live game can still read it');
  for (const bar of [7, {}, { slots: 'x' }, { slots: [{ id: 'gold', n: 9 }, { id: 'baggies', n: 999 }, { id: 'can', n: 4 }, { id: 'pot', n: -2 }, null], pick: 44 }]) {
    const d = sanitize({ ...clone(pack(newData())), bar });
    whole(d); assert.equal(d.baggies, 8); assert.equal(d.bar.slots.length, SLOTS); assert.ok(d.bar.pick >= 0 && d.bar.pick < SLOTS);
  }
});

// ---- Jobs ----
const at = (fps, seconds, fn) => { for (let i = 0; i < Math.round(seconds * fps); i++) fn(1 / fps); };

test('watering fills at the same speed at any frame rate', () => {
  const times = [5, 24, 60, 144].map((fps) => {
    const j = new WaterJob({ steady: true }); j.pouring = true;
    let t = 0; while (!j.done && t < 9) { j.update(1 / fps); t += 1 / fps; }
    return t;
  });
  for (const t of times) assert.ok(Math.abs(t - 1.35) <= 0.21, `${times}`);
  const follow = (fps) => { const j = new WaterJob({ rng: () => 0.3 }); j.pouring = true; at(fps, 1, (dt) => j.update(dt)); return j.fill + j.spilled / 1.35; };
  assert.ok(Math.abs(follow(5) - follow(144)) < 0.02);
});

test('watering: off the ring is a mess, not progress, and letting go costs nothing', () => {
  const j = new WaterJob({ steady: true });
  j.update(2); assert.deepEqual([j.fill, j.spilled], [0, 0]);
  j.aim = { x: 1, y: 1 }; j.pouring = true; j.update(1);
  assert.equal(j.fill, 0); assert.ok(j.spilled > 0.9);
  j.aim = { x: 0, y: 0 }; j.update(5);
  assert.ok(j.done); assert.equal(j.fill, 1);
});

test('harvest: every bud counts once', () => {
  const j = new HarvestJob(4);
  assert.equal(j.snip(1, 0), 1); assert.equal(j.snip(1, 0.1), 0, 'already in the bag');
  assert.equal(j.snip(9, 0.1), 0); assert.equal(j.snip(0, 0.5), 2); assert.equal(j.done, false);
  assert.equal(j.snip(2, 3), 1, 'the streak ran out'); j.snip(3, 3.1);
  assert.ok(j.done); assert.equal(j.progress, 1);
});

test('the ring goes all the way round the pot, and holding still never fills the plant', () => {
  for (const wide of [false, true]) for (const phase of [0, 0.35, 0.8]) {
    const angles = new Set();
    for (const [x, y] of [[0, 0], [0.6, 0], [0, 0.6], [-0.45, 0.45]]) {
      const j = new WaterJob({ wide, rng: () => phase });
      Object.assign(j, { aim: { x, y }, pouring: true });
      for (let t = 0; t < 6; t += 1 / 60) { j.update(1 / 60); const r = j.target; angles.add(Math.floor((Math.atan2(r.y, r.x) + Math.PI) / (Math.PI / 4))); assert.ok(Math.hypot(r.x, r.y) > 0.5 && Math.hypot(r.x, r.y) < 0.7); if (j.done) assert.fail(`filled from ${x},${y} by ${t.toFixed(1)}s without moving`); }
    }
    assert.ok(angles.size >= 8, 'every side of the pot');
  }
  const j = new WaterJob({ rng: () => 0.2 }); j.pouring = true; let t = 0;
  while (!j.done && t < 9) { const a = j.target; j.aim = { x: a.x, y: a.y }; j.update(1 / 60); t += 1 / 60; }
  assert.ok(t < 1.5, `following it takes ${t}`);
});

test('packing: the open end makes Crisp, the rest of the bag Plain, and a miss goes back', () => {
  assert.equal(landing(0, MOUTH, 0.07), 'crisp'); assert.equal(landing(0, 0.8, 0.07), 'plain');
  for (const [x, y] of [[-3, 0], [0, 3], [2, 2], [0, -2.5]]) assert.equal(landing(x, y, 0.07), null);
  assert.ok(mouthSize(0.105) > mouthSize(0.07), 'a better station opens wider');
  assert.equal(landing(0, 0.8, 0.07, true), 'crisp', 'easier aiming: anywhere on the bag');
  assert.equal(landing(-3, 0, 0.07, true), null);
});

test('the old no-timing switch no longer stops the watering ring', () => {
  const kept = new Map([['2nd-shift/settings', JSON.stringify({ easy: true, volume: 0.3 })]]);
  const old = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  try { const s = loadSettings(); assert.deepEqual([s.steady, s.easy, s.volume], [false, undefined, 0.3]); } finally { globalThis.localStorage = old; }
});

test('the HUD and the Journal always name the same next step, by hand or from above, and never go back', async () => {
  const { journal } = await import('../src/core/journal.js');
  const words = [/grow light/i, /pot/i, /plant a seed/i, /water|thirsty/i, /harvest/i, /pack|baggies/i, /sell|Dez/i];
  const g = new GameState(newData(), () => 0.5);
  let far = 0;
  const same = (step) => {
    const next = journal(g).findIndex((s) => !s.done);
    assert.equal(next, step); assert.equal(g.step, step); assert.ok(next >= far, 'only ever forward'); far = next;
    for (const away of [false, true]) { const o = g.objective(away); assert.match(o.text, words[step]); assert.equal(o.step, step); }
  };
  const heard = []; g.addEventListener('step', () => heard.push(g.step));
  same(0);
  const { item: light } = g.place('light', -22, -12, 0); same(1);
  const s = g.freeSlots(light)[0]; const { item: pot } = g.place('pot', s.x, s.z); same(2);
  // Change your mind: undo the pot, put the light away. The next step is still the next step, and says what it needs
  assert.ok(g.undo().ok); same(2); assert.ok(g.redo().ok); same(2);
  assert.ok(g.stow(pot.id).ok && g.stow(light.id).ok);
  assert.deepEqual([journal(g).findIndex((x) => !x.done), g.step], [2, 2]); assert.match(g.objective().text, /grow light/);
  const { item: lamp } = g.place('light', -22, -12, 0); const f = g.freeSlots(lamp)[0];
  const { item: home } = g.place('pot', f.x, f.z); same(2);
  g.plant(home.id, 'porch'); same(3);
  g.data.can.charges = 0; assert.match(g.objective().text, /sink/); g.fillCan();
  g.water(home.id); same(4);
  home.plant.grown = 90; g.harvest(home.id); same(5);
  g.pack('porch', 'crisp'); same(6);
  g.sell('dez', g.bestCart('dez')); assert.equal(g.step, 7);
  assert.deepEqual(heard, [1, 2, 3, 4, 5, 6, 7]);
  // It is in the save, and an old save works it out
  const { sanitize: read, pack: write } = await import('../src/core/save.js');
  const raw = JSON.parse(JSON.stringify(write(g.data)));
  assert.equal(new GameState(read(raw)).step, 7); delete raw.steps; assert.equal(new GameState(read(raw)).step, 7);
  assert.equal(read({ ...raw, steps: 'x' }).steps, 0);
});

test('the journal ticks things off as they are true, in any order', async () => {
  const { journal, ledger } = await import('../src/core/journal.js');
  const g = new GameState(newData(), () => 0.5);
  const done = () => journal(g).map((s) => Number(s.done)).join('');
  assert.equal(done(), '00000000');
  const { item: light } = g.place('light', -22, -12, 0);
  assert.equal(done(), '10000000');
  const s = g.freeSlots(light)[0];
  const { item: pot } = g.place('pot', s.x, s.z);
  assert.equal(done(), '11000000');
  g.plant(pot.id, 'porch'); g.water(pot.id);
  assert.equal(done(), '11110000');
  pot.plant.grown = 90; g.harvest(pot.id);
  assert.equal(done(), '11111000', 'an empty pot after harvesting does not untick planting');
  // A bought-out business that put its light in storage has still set one up
  g.data.stats.sold = 4;
  assert.equal(done(), '11111110');
  g.data.stats.sold = 0; g.data.stats.delivered = 1;
  g.data.steps = 0;
  assert.equal(done(), '11111101', 'a delivery proves packing, not selling on the street');
  assert.ok(ledger(g).every(([k, v]) => k && v !== undefined));
});

test('what a plant says and what you can do to it agree at every water level', () => {
  const g = new GameState(newData(), () => 0.5);
  const { item: light } = g.place('light', -22, -12, 0);
  const s = g.freeSlots(light)[0];
  const { item: pot } = g.place('pot', s.x, s.z);
  g.plant(pot.id, 'porch'); g.water(pot.id);
  for (let w = 0; w <= 1.0001; w += 0.05) {
    pot.plant.water = Math.min(1, w);
    const { status } = g.plantInfo(pot);
    assert.equal(g.canWater(pot.id).ok, !/Leave it alone/.test(status), `${w.toFixed(2)}: ${status}`);
  }
});

test('a pot standing in the dark is pointed out', () => {
  const g = new GameState(newData(), () => 0.5);
  g.place('light', -22, -12, 0);
  const spot = [[-26, -10], [-25, -10], [-24, -10]].find(([x, z]) => g.place('pot', x, z).ok);
  assert.ok(spot);
  g.data.pots = 0; // the other one is gone
  assert.match(g.objective().text, /gets no light/);
});

test('compass: north is up on the map, and it knows which way to turn', async () => {
  const { bearing, heading, turnTo } = await import('../src/core/bearing.js');
  const near = (a, b) => assert.ok(Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-9, `${a} ${b}`);
  const o = { x: 0, z: 0 }, q = Math.PI / 2;
  near(bearing(o, { x: 0, z: -5 }), 0); near(bearing(o, { x: 5, z: 0 }), q); near(bearing(o, { x: 0, z: 5 }), 2 * q); near(bearing(o, { x: -5, z: 0 }), -q);
  near(heading(0), 0); near(heading(-q), q); // turning right lowers yaw
  near(turnTo(o, 0, { x: 5, z: 0 }), q); near(turnTo(o, -q, { x: 5, z: 0 }), 0); near(turnTo(o, 9 * q, { x: -5, z: 0 }), 0);
});
