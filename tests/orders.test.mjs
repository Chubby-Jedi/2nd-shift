import test from 'node:test';
import assert from 'node:assert/strict';
import { GameState, newData } from '../src/core/state.js';
import { sanitize, pack } from '../src/core/save.js';
import { rankOf } from '../src/core/orders.js';
import { CLIENTS, ORDERS, RANKS, STRAINS } from '../src/config.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
function busy({ rep = 0, rng = () => 0, delivered = 1 } = {}) {
  const g = new GameState(newData(), rng);
  Object.assign(g.data.stats, { harvested: 5, delivered });
  g.data.rep = rep;
  return g;
}
/** Wait for the next text. */
function text(g) {
  const n = g.orders.offers.length;
  for (let i = 0; i < 200 && g.orders.offers.length <= n; i++) g.tick(1);
  return g.orders.offers.at(-1);
}

test('nobody texts before the first harvest, then someone does', () => {
  const g = new GameState(newData(), () => 0);
  g.tick(300);
  assert.equal(g.orders.offers.length, 0);
  g.data.stats.harvested = 4;
  const o = text(g);
  assert.equal(o.who, 'nadine');
  assert.equal(o.qty, 2, 'the first order is small');
  assert.equal(o.strain, 'porch', 'and for something you can grow');
});

test('a delivery pays exactly once and earns reputation and a heart', () => {
  const g = busy();
  const o = text(g);
  assert.ok(!g.orders.deliver(o.id).ok, 'not before saying yes');
  assert.ok(g.orders.accept(o.id).ok);
  assert.ok(!g.orders.accept(o.id).ok);
  assert.ok(!g.orders.deliver(o.id).ok, 'not without bags');
  g.data.bags.porch = { crisp: 1, plain: o.qty };
  const bill = g.orders.bill(o);
  const goods = o.qty * o.unit;
  assert.equal(bill.total, goods + Math.round(goods * ORDERS.quickTip));
  const before = g.data.money;
  assert.ok(g.orders.deliver(o.id).ok);
  assert.equal(g.data.money, before + bill.total);
  assert.deepEqual(g.data.bags.porch, { crisp: 1, plain: 0 }, 'plain bags go first');
  assert.equal(g.data.clients.nadine.hearts, 1);
  assert.equal(g.data.rep, o.qty * ORDERS.repBag + ORDERS.repTrip);
  const after = clone(g.data);
  assert.ok(!g.orders.deliver(o.id).ok);
  assert.deepEqual(clone(g.data), after, 'a second try changes nothing');
});

test('crisp-only customers turn plain bags down', () => {
  const g = busy({ rep: 30 });
  const o = { ...text(g), who: 'odette', crisp: true, strain: 'couch', qty: 2 };
  g.data.orders.list = [o];
  g.orders.accept(o.id);
  g.data.bags.couch = { crisp: 1, plain: 9 };
  assert.ok(!g.orders.deliver(o.id).ok);
  g.data.bags.couch.crisp = 2;
  assert.ok(g.orders.deliver(o.id).ok);
  assert.deepEqual(g.data.bags.couch, { crisp: 0, plain: 9 });
});

test('missing or cancelling a promise costs, ignoring a text does not', () => {
  const g = busy({ rep: 20 });
  let o = text(g);
  g.orders.drop(o.id);
  assert.equal(g.data.rep, 20);
  o = text(g);
  const ignored = o.id;
  for (let i = 0; i < ORDERS.waits + 1; i++) g.tick(1);
  assert.equal(g.orders.find(ignored), undefined);
  assert.equal(g.data.rep, 20);
  o = g.orders.offers[0] ?? text(g);
  g.orders.accept(o.id);
  g.data.clients[o.who].hearts = 2;
  g.orders.drop(o.id);
  assert.equal(g.data.rep, 20 - ORDERS.repMissed);
  assert.equal(g.data.clients[o.who].hearts, 1);
  o = g.orders.offers[0] ?? text(g);
  g.orders.accept(o.id);
  let missed = 0;
  g.addEventListener('missed', () => { missed++; });
  for (let i = 0; i < o.time + 5; i++) g.tick(1);
  assert.equal(missed, 1);
  assert.equal(g.data.rep, 20 - 2 * ORDERS.repMissed);
});

test('promised bags stay out of the default sale, but selling them is still your call', () => {
  const g = busy();
  const o = text(g);
  g.orders.accept(o.id);
  g.data.bags.porch = { crisp: 1, plain: 2 };
  assert.deepEqual(g.bestCart('dez').porch, { crisp: 1, plain: 0 });
  assert.ok(g.quote('dez', { porch: { crisp: 1, plain: 2 } }).ok);
  g.data.bags.porch = { crisp: 0, plain: 1 };
  assert.deepEqual(g.bestCart('dez').porch, { crisp: 0, plain: 0 }, 'all spoken for');
});

test('an extra bag only if they asked for one', () => {
  const g = busy();
  const o = text(g);
  g.orders.accept(o.id);
  g.data.bags.porch.plain = 10;
  o.more = false;
  assert.ok(!g.orders.deliver(o.id, true).ok);
  o.more = true;
  assert.equal(g.orders.deliver(o.id, true).count, o.qty + 1);
  assert.equal(g.data.bags.porch.plain, 10 - o.qty - 1);
});

test('ranks unlock people, and everyone texts sooner or later', () => {
  assert.deepEqual([0, 24, 25, 89, 90, 400, 9999].map(rankOf), [0, 0, 1, 1, 2, 4, 4]);
  const g = busy({ rep: RANKS[1].at - 1 });
  let up = 0;
  g.addEventListener('rank', () => { up++; });
  assert.ok(!g.orders.knows('odette'));
  g.data.bags.porch.plain = 1;
  g.sell('dez', { porch: { plain: 1, crisp: 0 } });
  assert.equal(up, 1);
  assert.ok(g.orders.knows('odette'));
  let n = 7;
  const h = busy({ rep: 500, rng: () => { n = (n * 16807) % 2147483647; return n / 2147483647; } });
  const seen = new Set();
  for (let i = 0; i < 6000; i++) { h.tick(1); h.orders.offers.forEach((o) => seen.add(o.who)); }
  assert.deepEqual([...seen].sort(), Object.keys(CLIENTS).sort());
});

test('deadlines wait while you sleep', () => {
  const g = busy();
  const o = text(g);
  g.orders.accept(o.id);
  const { left } = o;
  g.sleep();
  assert.equal(g.orders.find(o.id).left, left);
});

test('orders survive a save, old saves keep everything and start with the reputation they earned', () => {
  const g = busy({ rep: 120 });
  const o = text(g);
  g.orders.accept(o.id);
  g.tick(7.5);
  const saved = clone(pack(g.data));
  const back = sanitize(clone(saved));
  assert.equal(back.rep, 120);
  assert.deepEqual({ ...back.orders.list[0], id: 0 }, { ...g.orders.active[0], id: 0 });

  const { rep, orders, clients, ...old } = clone(saved);
  old.stats = { sold: 95, earned: 900, harvested: 100, packed: 95 };
  const d = sanitize(old);
  assert.equal(d.rep, 95);
  assert.equal(d.orders.list.length, 0);
  assert.equal(d.stats.delivered, 0);
  assert.equal(d.money, g.data.money);
});

test('nonsense in a save is dropped, and prices come from the rules', () => {
  const g = busy({ rep: 120 });
  const o = text(g);
  g.orders.accept(o.id);
  for (const bad of [{ who: 'constructor' }, { qty: 9999 }, { qty: -1 }, { left: 'x' }, { strain: 'toString' }, { time: 0 }]) {
    const raw = clone(pack(g.data));
    Object.assign(raw.orders.list[0], bad);
    assert.equal(sanitize(raw).orders.list.length, 0, JSON.stringify(bad));
  }
  const rich = clone(pack(g.data));
  rich.orders.list[0].unit = 99999;
  assert.equal(sanitize(rich).orders.list[0].unit, o.unit);
});

test('every order leaves enough time to grow it from seed', () => {
  for (const [id, c] of Object.entries(CLIENTS)) for (const s of c.likes) {
    const time = (ORDERS.base + STRAINS[s].seconds * ORDERS.perGrowth) * (c.hurry ?? 1);
    assert.ok(time > STRAINS[s].seconds + 90, `${id} wants ${s} in ${time}s`);
  }
});
