// Buying and selling with real clicks: the money and the goods must change exactly once, whatever the player's finger does.
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';

const { page, errors, close } = await launch(5221, { width: 1000, height: 700 });
const G = (fn, arg) => page.evaluate(fn, arg);
const data = () => G(() => structuredClone(window.__game.state.data));
const saved = () => G(() => JSON.parse(localStorage.getItem('2nd-shift/save')));
const shop = (money) => G((m) => { const g = window.__game; g.state.data.money = m; g.openPanel(() => g.panels.shop('Hi')); }, money);
const ware = (name) => page.locator('.ware', { has: page.locator('h3', { hasText: name }) });
const shelf = (name) => page.locator('.tab', { hasText: name }).click();
const kind = () => G(() => window.__game.panels.kind);
const giveBags = (n) => G((n) => { const g = window.__game, d = g.state.data; d.bags.porch.plain = n; d.customers.dez.appetite = 6; d.customers.dez.craving = { strain: 'porch', left: 2 }; g.openPanel(() => g.panels.customer('dez', 'Yo')); return d.money; }, n);
const receipt = () => page.waitForFunction(() => window.__game.panels.kind === 'receipt', null, { timeout: 15000 });

await page.click('button:has-text("New game")');

// One, then three at once
await shop(100);
let d0 = await data();
const seed = await G(() => window.__game.state.catalog()[0].price);
await ware('Porch').locator('.buy').first().click();
await ware('Porch').locator('.buy').nth(1).click();
let d = await data();
assert.deepEqual([d.seeds.porch - d0.seeds.porch, d0.money - d.money], [4, seed * 4]);
assert.equal(await page.locator('.cash').innerText().then((t) => /\$(\d+)/.exec(t)[1]), String(d.money));
assert.match(await page.locator('.cash i').innerText(), new RegExp(`-\\$${seed * 3}`));

// Thirty clicks in one instant are one click with a broken mouse button
await shop(seed * 5);
d0 = await data();
await ware('Porch').locator('.buy').first().evaluate((b) => { for (let i = 0; i < 30; i++) document.querySelector('.ware .buy').click(); });
d = await data();
assert.deepEqual([d.seeds.porch - d0.seeds.porch, d.money], [1, seed * 4]);
// Clicking quickly on purpose works, right down to the last dollar and no further
for (let i = 0; i < 6; i++) { await page.waitForTimeout(180); await ware('Porch').locator('.buy').first().evaluate((b) => b.click()); }
d = await data();
assert.deepEqual([d.seeds.porch - d0.seeds.porch, d.money], [5, 0]);
assert.ok(await ware('Porch').locator('.buy').first().isDisabled());
assert.match(await ware('Porch').innerText(), new RegExp(`\\$${seed} short`), 'it says how much is missing');

// A double-click on an upgrade buys one tier, not two
for (const [name, field] of [['can', (x) => x.can.level], ['packing', (x) => x.packing]]) {
  await shop(5000);
  await shelf(name === 'can' ? 'Growing' : 'Packaging');
  d0 = await data();
  const next = await G((id) => window.__game.state.catalog().find((i) => i.id === id), name);
  await ware(next.name).locator('.buy').dblclick();
  d = await data();
  assert.deepEqual([field(d) - field(d0), d0.money - d.money], [1, next.price], `double-click on ${next.name}`);
}

// Limits: the last one you can own turns the button into "Owned"
await shop(5000);
await shelf('Where you put it');
d0 = await data();
await ware('Supply shelf').locator('.buy').dblclick();
await page.waitForTimeout(100);
d = await data();
assert.deepEqual([d.stored.shelf, d0.money - d.money], [1, 60]);
assert.match(await ware('Supply shelf').innerText(), /Owned/);
// Size on the floor is shown before paying
await shelf('Growing');
assert.match(await ware('Grow light').innerText(), /1\.8 × 0\.8 m, 3 × 2 squares/);
assert.equal(await ware('Grow light').locator('.foot-plan i').count(), 6);

// Leaving without buying changes nothing
d0 = await data();
await page.keyboard.press('Escape');
d = await data();
assert.deepEqual([d.money, d.seeds, d.stored], [d0.money, d0.seeds, d0.stored]);
assert.equal(await kind(), null);
console.log('buying: single, bulk, too poor, too many, double-click, cancel');

// Selling: hammer the button and the key together
const things = await G(() => window.__game.scene.children.length);
let money = await giveBags(3);
const price = await page.locator('.card.talk button.primary').innerText().then((t) => Number(/\$(\d+)/.exec(t)[1]));
await G(() => { const b = [...document.querySelectorAll('.card.talk button.primary')].at(-1); for (let i = 0; i < 10; i++) { b.click(); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE' })); } });
await receipt();
d = await data();
assert.deepEqual([d.money - money, d.bags.porch.plain, d.stats.sold], [price, 0, 3], 'sold once');
assert.equal(await G(() => window.__game.scene.children.length), things, 'the bag and the cash are put away');
await page.waitForTimeout(1500);
assert.equal((await data()).money, d.money, 'and not again afterwards');
assert.equal((await saved()).money, d.money, 'saved straight away');
await page.keyboard.press('KeyE');

// Backing out of the order
money = await giveBags(2);
await page.keyboard.press('Escape');
d = await data();
assert.deepEqual([d.money, d.bags.porch.plain], [money, 2]);

// Pausing while the bag is in the air calls it off: no money, no lost bags, and it can be done again
money = await giveBags(2);
await page.keyboard.press('KeyE');
await page.waitForFunction(() => window.__game.actions.busy);
await G(() => window.__game.pause());
await page.waitForTimeout(300);
await page.click('button:has-text("Resume")');
await page.waitForTimeout(1500);
d = await data();
assert.deepEqual([d.money, d.bags.porch.plain], [money, 2], 'an interrupted sale changes nothing');
await giveBags(2);
await page.keyboard.press('KeyE');
await receipt();
assert.equal((await data()).bags.porch.plain, 0);
await page.keyboard.press('KeyE');
// Nothing to sell
await giveBags(0);
assert.ok(await page.locator('.card.talk button.primary').isDisabled());
await page.keyboard.press('KeyE');
await page.waitForTimeout(200);
assert.equal(await G(() => window.__game.actions.busy), false);
await page.keyboard.press('Escape');
console.log('selling: hammered, backed out, interrupted, repeated, empty-handed');

// Everything is still there after a reload, twice
await G(() => { const g = window.__game; g.state.place('shelf', ...Object.values({ x: -21.14, z: -10.9 }), 0); });
const keep = (x) => ({ money: x.money, seeds: x.seeds, bags: x.bags, can: x.can, packing: x.packing, stored: x.stored, pots: x.pots, lights: x.lights, stats: x.stats, placed: x.properties.apartment.placed.map(({ type, x: a, z }) => [type, a, z]).sort((p, q) => String(p).localeCompare(String(q))) });
const want = keep(await data());
for (let i = 0; i < 2; i++) {
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await page.click('button:has-text("Continue")');
  assert.deepEqual(keep(await data()), want, `reload ${i + 1}`);
}
// A browser that refuses to store anything says so instead of pretending
await G(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; window.__game.save(); });
assert.match(await page.locator('.toasts').innerText(), /isn't letting the game save/);
assert.deepEqual(errors, []);
console.log('persistence, and a warning when saving is blocked');
console.log('SHOP OK');
await close();
process.exit(0);
