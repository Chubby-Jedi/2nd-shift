// Things players complained about: a blank picture after changing graphics, stale hotbar labels, buttons that jump, a phone that lets go of the mouse.
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';

const { page, errors, close } = await launch(5227, { width: 1280, height: 720 });
const G = (fn, arg) => page.evaluate(fn, arg);
const frames = (n = 3) => G((n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); }), n);
const label = () => G(() => document.querySelector('.hot-name').textContent);
const fill = (slots, pick = 0) => G(([slots, pick]) => { // own exactly what the slots say
  const g = window.__game, d = g.state.data;
  Object.assign(d, { lights: 0, pots: 0, baggies: 0 }); for (const k in d.seeds) { d.seeds[k] = 0; d.buds[k] = 0; d.bags[k] = 0; }
  for (const [id, n] of slots) { const [k, s] = id.split(':'); if (k === 'seed') d.seeds[s] += n; if (k === 'bud') d.buds[s] += n; if (k === 'bag') d.bags[s] += n; if (k === 'baggies') d.baggies += n; if (k === 'pot') d.pots += n; }
  d.bar = { slots: Array.from({ length: 10 }, (_, i) => (slots[i] ? { id: slots[i][0], n: slots[i][1] } : null)), pick };
  g.state.changed();
}, [slots, pick]);

await page.click('button:has-text("New game")');
await frames();

// ---- The picture never goes blank ----
const blank = await G(async () => {
  const g = window.__game, c = g.renderer.domElement, bad = [];
  const feed = g.governor.feed; g.governor.feed = () => null;
  let sized = null, why = '';
  const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
  Object.defineProperty(c, 'width', { configurable: true, get() { return d.get.call(c); }, set(v) { d.set.call(c, v); sized = why; } }); // setting the size wipes the canvas
  const draw = g.pipeline.render; g.pipeline.render = function (...a) { draw.apply(this, a); sized = null; };
  const shown = () => new Promise((f) => { const m = new MessageChannel(); m.port1.onmessage = () => { if (sized !== null) bad.push(sized); f(); }; m.port2.postMessage(0); });
  const watch = async (n) => { for (let i = 0; i < n; i++) { await new Promise((f) => requestAnimationFrame(f)); await shown(); } };
  for (const q of ['basic', 'low', 'basic']) { why = `preset ${q}`; g.setSetting('quality', q); await shown(); g.player.yaw += 1.5; await g.holding; await watch(4); }
  why = 'fewer pixels'; g.governor.feed = () => 'slow'; await watch(2); g.governor.feed = () => null; await watch(2);
  why = 'window size'; dispatchEvent(new Event('resize')); await shown(); await watch(2);
  delete c.width; g.governor.feed = feed; delete g.pipeline.render;
  return [...new Set(bad)];
});
assert.deepEqual(blank, [], 'an empty canvas reached the screen');

// ---- What the machine could handle is remembered, and a new choice starts clean ----
const kept = await G(() => { const g = window.__game; g.setSetting('quality', 'high'); g.eased = 'low'; g.applyQuality(); g.trim = 1; g.settle(); g.save(); return g.settings.stable; });
assert.deepEqual([kept.for, kept.name, kept.trim], ['high', 'low', 1]);
await page.reload(); await page.waitForSelector('body[data-ready]');
assert.deepEqual(await G(() => { const g = window.__game; return [g.settings.quality, g.gfx.name, g.trim]; }), ['high', 'low', 1], 'a refresh starts on what worked');
await page.click('button:has-text("Graphics")');
assert.match(await page.locator('.graphics small').innerText(), /High setting is saved.*starts on Low/);
await G(() => window.__game.setSetting('quality', 'low'));
assert.deepEqual(await G(() => { const g = window.__game; return [g.gfx.name, g.trim, g.settings.stable]; }), ['low', 0, null]);
await page.click('button:has-text("Back")');
await page.click('button:has-text("Continue")');
await frames();
console.log('picture stays up, stable preset remembered');

// ---- Hotbar: the label, the tooltip and the hand follow the slot ----
await fill([['can', 1], ['scissors', 1], ['seed:kush', 4], ['baggies', 9]], 2);
await frames(); assert.match(await label(), /seed/i);
await G(() => { const { slots } = window.__game.state.data.bar; [slots[2], slots[3]] = [slots[3], slots[2]]; });
await frames(); assert.equal(await label(), 'Empty baggies', 'swapped under the selection');
assert.match(await page.locator('.hot').nth(2).getAttribute('title'), /^Empty baggies/);
await page.waitForFunction(() => window.__game.hands.key === 'baggies');
for (const [key, slot] of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].entries()) { await page.keyboard.press(slot); assert.equal(await G(() => window.__game.state.data.bar.pick), key); }

// Splitting with nowhere to put the other half
const full = [['can', 1], ['scissors', 1], ['seed:kush', 4], ['baggies', 9], ['pot', 2], ['bud:kush', 6], ['bag:kush', 3], ['bag:couch', 5], ['seed:kush', 3], ['baggies', 1]];
await fill(full, 0);
const before = await G(() => JSON.stringify(window.__game.state.data.bar.slots));
await page.keyboard.press('Tab');
for (let i = 0; i < 3; i++) await page.locator('.hot').nth(2).click({ button: 'right' });
assert.equal(await G(() => [...document.querySelectorAll('.toast')].filter((t) => /Inventory full/.test(t.textContent)).length), 1, 'said once, not three times');
assert.equal(await G(() => JSON.stringify(window.__game.state.data.bar.slots)), before, 'nothing lost, nothing made');
const clear = await G(() => { const a = document.querySelector('.toast').getBoundingClientRect(), b = document.querySelector('.sides').getBoundingClientRect(); return a.top >= b.bottom || a.bottom <= b.top; });
assert.ok(clear, "messages don't cover the phone's tabs");
await page.keyboard.press('Tab');

// Starting over leaves nothing behind
await G(() => { const g = window.__game; g.governor.feed = () => null; g.newGame(); }); // a busy machine may say it is slow, which isn't what this is about
await frames();
const [name, first] = await G(() => { const g = window.__game; const s = g.state.data.bar; return [document.querySelector('.hot-name').textContent, s.slots[s.pick]?.id]; });
assert.equal(first, 'can'); assert.match(name, /can|cup|jug/i);
await page.waitForFunction(() => window.__game.hands.key === 'can:0');
assert.deepEqual(await page.locator('.toast').allInnerTexts(), []);
console.log('hotbar in step: swaps, keys, full bar, new game');

// ---- Shop: nothing moves when the money runs low ----
await G(() => { const g = window.__game; g.state.data.money = 24; g.openPanel(() => g.panels.shop('Hi')); });
const spots = () => G(() => [...document.querySelectorAll('.ware .buy, .tab, .ware')].map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); }));
const was = await spots();
await page.locator('.ware .buy').first().click();
assert.deepEqual(await spots(), was, 'buttons stayed where they were');
assert.ok(await page.locator('.ware.poor').count() > 0, 'and something is out of reach now');
const says = await G(() => [window.__game.state.data.money, document.querySelector('.cash').firstChild.data, document.querySelector('.money span').textContent]);
await frames(1);
assert.equal(says[1], `$${says[0]}`);
assert.equal(await page.locator('.money span').textContent(), `$${says[0]}`, 'the corner shows the real balance at once');
for (let i = 1; i <= 4; i++) { await page.keyboard.press(String(i)); assert.equal(await page.locator('.tab[aria-pressed=true] kbd').innerText(), String(i)); assert.ok(await page.locator('.ware').count() > 1); }
await page.keyboard.press('Escape');

// ---- Phone: a redraw keeps your place, your focus and the button under your finger ----
await G(() => { const g = window.__game; g.state.data.stats.harvested = 9; g.openPanel(() => g.phone.open('phone', 'journal')); });
await G(() => { const b = document.querySelector('.app-body'); b.scrollTop = 60; document.querySelector('.back').focus(); window.__nodes = [b, document.activeElement, document.querySelector('.homebar')]; window.__at = b.scrollTop; });
for (let i = 0; i < 5; i++) { await G(() => window.__game.panels.refresh()); await frames(1); }
assert.ok(await G(() => { const [b, f, h] = window.__nodes; return b.isConnected && f === document.activeElement && h.isConnected && b.scrollTop === window.__at; }), 'same nodes, same focus, same scroll');
const box = await page.locator('.back').boundingBox();
await page.mouse.move(box.x + 8, box.y + 8); await page.mouse.down(); await G(() => window.__game.panels.refresh()); await page.mouse.up();
assert.equal(await G(() => window.__game.phone.app), null, 'a redraw between press and release still counts as a click');
await page.keyboard.press('Tab');

// ---- Waypoints: pick on the map, follow, arrive or clear ----
const marker = () => G(() => { const m = window.__game.marker; return [m.position.x, m.position.z].map((n) => Math.round(n)); });
const goalAt = await marker();
await G(() => { const g = window.__game; g.openPanel(() => g.phone.open('phone', 'map')); });
await page.click('.places button:has-text("Shop")'); await frames();
assert.equal(await page.locator('.places button[aria-pressed=true]').count(), 1);
assert.deepEqual(await marker(), [-1, -7]);
await page.click('.guide button:has-text("Clear")'); await frames();
assert.deepEqual(await marker(), goalAt, 'back to the next job'); assert.equal(await page.locator('.compass p').isVisible(), false);
await page.locator('.map .spot', { hasText: 'Shop' }).click(); await page.keyboard.press('Tab'); await frames(); assert.match(await page.locator('.compass p').innerText(), /^Shop, \d+ m$/);
await G(() => window.__game.player.place({ x: -1, z: 4, yaw: 0, pitch: 0 })); await frames();
assert.ok(await G(() => Math.abs(new DOMMatrix(getComputedStyle(document.querySelector('.way-mark')).transform).e) < 2), 'straight ahead is the middle of the strip');
await page.screenshot({ path: process.env.SHOT ?? 'node_modules/.cache/polish.png' });
await G(() => window.__game.player.place({ x: -1, z: -6, yaw: 0, pitch: 0 })); await frames();
assert.equal(await G(() => window.__game.waypoint), null, 'arrived');
assert.deepEqual(errors, []);
console.log('shop and phone hold still');
console.log('POLISH OK');
await close();
process.exit(0);
