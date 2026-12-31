// Phone orders by hand: read the texts, walk to every front door, deliver, miss one, reload in the middle.
//   node tests/orders.mjs [folder for pictures]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { makeBot } from './bot.mjs';

const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const bot = await makeBot(5241);
const { page, kb, G, data, log, walk, use, frames, until, errors, close } = bot;
const picture = async (name) => { if (!shots) return; await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${name}.png` }); await page.setViewportSize({ width: 640, height: 360 }); await page.waitForTimeout(300); };
const props = () => G(() => window.__game.scene.children.filter((o) => o.visible).length);
const kind = () => G(() => window.__game.panels.kind);
/** Put a certain text on the phone. Everything after that is done by hand. */
const send = (who, qty, strain, more = false) => G(([who, qty, strain, more]) => {
  const { orders, data } = window.__game.state;
  data.orders.next = 9999;
  data.orders.list = data.orders.list.filter((o) => o.who !== who);
  const o = { ...orders.offer(), who, qty, strain, more };
  o.crisp = ['odette', 'fivec'].includes(who);
  o.unit = orders.unit(who, strain);
  data.orders.list = [...data.orders.list.filter((x) => x.id !== o.id), o];
}, [who, qty, strain, more]);
const app = async (name) => { await page.locator('.phone .app', { hasText: name }).click(); await frames(); };
const say = async (label) => { await page.locator('.phone .text', { hasText: label }).getByRole('button', { name: 'On my way' }).click(); await frames(); };

try {
  await page.click('button:has-text("New game")');
  await until(() => window.__game.mode === 'play');
  await kb.press('Tab');
  assert.equal(await kind(), 'phone');
  await app('Messages');
  assert.equal(await page.locator('.phone .text').count(), 0, 'quiet until the first harvest');
  await kb.press('Tab');
  assert.equal(await kind(), null);

  // The first text arrives by itself
  await G(() => { window.__game.state.data.stats.harvested = 4; });
  await until(() => window.__game.state.orders.offers.length === 1);
  await until(() => document.querySelector('.phone-chip').classList.contains('new'));
  log('first text arrived');
  await kb.press('Tab');
  await picture('phone-home');
  await app('Messages');
  await picture('phone-orders');
  const name = await page.locator('.phone .from b').first().innerText();
  await say(name);
  assert.equal(await G(() => window.__game.state.orders.active.length), 1);
  await kb.press('Backspace');
  await app('Map');
  for (const n of ['Home', 'Shop', 'Dez', 'Vern']) assert.ok(await page.locator('.map text', { hasText: n }).count(), `${n} is on the map`);
  for (const n of ['Marigold', 'Fernside', 'Bluebell', 'Rosewood', 'Tangerine', name]) assert.ok(await page.locator('.places li', { hasText: n }).count(), `${n} is under the map`);
  await picture('phone-map');
  await kb.press('Backspace');
  await app('Contacts');
  await picture('phone-people');
  await kb.press('Escape');
  await until(() => window.__game.mode === 'play' && !window.__game.panels.open);

  // Backing out of a promise asks first, then costs reputation
  await G(() => { window.__game.state.data.rep = 500; });
  await kb.press('Tab');
  await app('Deliveries');
  const cancel = page.locator('.phone .taken .reply button');
  await cancel.click();
  assert.equal(await G(() => window.__game.state.orders.active.length), 1, 'asks first');
  await cancel.click();
  assert.deepEqual(await G(() => [window.__game.state.orders.active.length, window.__game.state.data.rep]), [0, 496]);
  await kb.press('Tab');
  log('accepted, cancelled, reputation down');

  // Every door in the neighborhood, on foot
  await G(() => { const g = window.__game; g.state.data.orders.list = []; for (const b of Object.values(g.state.data.bags)) Object.assign(b, { crisp: 20, plain: 20 }); });
  await walk([-20.5, -9.6]);
  if (await G(() => !window.__game.city.apartment.door.open)) await use('door');
  const trips = [
    { who: 'nadine', name: 'Nadine', qty: 2, strain: 'porch', way: [[-20.5, -6.2], [-36.5, -6.3]] },
    { who: 'boyd', name: 'Boyd', qty: 3, strain: 'midnight', more: true, way: [[-32.8, -6], [-32.8, 6], [-39.5, 6.3]] },
    { who: 'odette', name: 'Odette', qty: 3, strain: 'couch', way: [[-30, 6.2], [-30, 0], [11.2, 0], [11.2, -5.9], [14.5, -6.3]] },
    { who: 'fivec', name: 'Unit 5C', qty: 6, strain: 'midnight', way: [[15, -6], [40.5, -6.1]] },
    { who: 'twins', name: 'Kip and Skip', qty: 5, strain: 'porch', way: [[35, -6.2], [35, 6.2], [37.5, 6.3]] },
  ];
  for (const t of trips) {
    await send(t.who, t.qty, t.strain, t.more);
    await kb.press('Tab');
    await app('Messages');
    await say(t.name);
    await kb.press('Tab');
    const goal = await page.locator('.goal p').innerText().catch(() => '');
    await frames();
    await walk(...t.way);
    assert.match(await page.locator('.goal p').innerText(), new RegExp(t.name), `the goal points at ${t.name}, was "${goal}"`);
    await use(`door:${t.who}`, 'dialog');
    if (t.who === 'nadine' || t.who === 'boyd') await picture(`door-${t.who}`);
    const was = await data();
    const things = await props();
    const buttons = page.locator('.choice');
    assert.equal(await buttons.count(), t.more ? 3 : 2);
    const chosen = buttons.nth(t.more ? 1 : 0);
    const pays = Number(/\$(\d+)/.exec(await chosen.innerText())[1]);
    // Hammer it: the button several times over, and the keys on top
    await chosen.evaluate((b, key) => { for (let i = 0; i < 8; i++) { b.click(); window.dispatchEvent(new KeyboardEvent('keydown', { code: key })); } }, t.more ? 'Digit2' : 'Digit1');
    await until(() => window.__game.panels.kind === 'receipt');
    if (t.who === 'nadine') await picture('receipt');
    await page.waitForTimeout(400);
    const now = await data();
    const n = t.qty + (t.more ? 1 : 0);
    assert.equal(await props(), things, 'the bag and the cash are put away');
    assert.equal(now.money - was.money, pays, 'paid what the button said, once');
    assert.equal(now.stats.delivered - was.stats.delivered, 1);
    const count = (d) => d.bags[t.strain].crisp + d.bags[t.strain].plain;
    assert.equal(count(was) - count(now), n);
    assert.equal(now.clients[t.who].hearts, 1);
    assert.equal(await G(() => JSON.parse(localStorage.getItem('2nd-shift/save')).money), now.money, 'saved straight away');
    await kb.press('KeyE');
    await until(() => !window.__game.panels.open && window.__game.mode === 'play');
    log(`delivered ${n} to ${t.name} for $${pays}`);
  }
  await picture('street-after');

  // A door you owe nothing, and one you're short for
  await use('door:twins', 'dialog');
  assert.equal(await page.locator('.choice').count(), 1);
  await kb.press('KeyE');
  await send('twins', 6, 'couch');
  await G(() => Object.assign(window.__game.state.data.bags.couch, { crisp: 1, plain: 2 }));
  await kb.press('Tab'); await app('Messages'); await say('Kip and Skip'); await kb.press('Tab');
  await use('door:twins', 'dialog');
  assert.match(await page.locator('.line').innerText(), /You have 3/);
  await kb.press('KeyE');

  // Leave with a promise outstanding and come back to it
  await kb.press('Escape');
  await until(() => window.__game.mode === 'pause');
  await page.click('button:has-text("Save game")');
  const was = await data();
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await page.click('button:has-text("Continue")');
  const is = await data();
  assert.equal(is.rep, was.rep);
  assert.deepEqual(is.clients, was.clients);
  const [a, b] = [was, is].map((d) => d.orders.list.find((o) => o.who === 'twins'));
  assert.ok(b.taken && b.qty === a.qty && b.unit === a.unit && Math.abs(a.left - b.left) < 3, JSON.stringify([a, b]));
  log('reloaded with the promise intact');

  // And let it run out
  await G(() => { window.__game.state.orders.active[0].left = 1; });
  await until(() => window.__game.state.orders.active.length === 0);
  const end = await data();
  assert.deepEqual([end.rep, end.clients.twins.missed, end.clients.twins.hearts], [is.rep - 4, 1, 0]);
  assert.deepEqual(errors, []);
  log('missed one, reputation down. ORDERS OK');
} catch (e) {
  await page.screenshot({ path: `${shots ?? '.'}/orders-failure.png` }).catch(() => {});
  console.error(e, errors);
  process.exitCode = 1;
} finally {
  await close();
}
