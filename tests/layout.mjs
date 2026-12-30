// Buys the gear that cares where it stands, places it with a real mouse, and checks it does what it says.
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';

const { page, errors, close } = await launch(5198, { width: 800, height: 500 });
const kb = page.keyboard;
const G = (fn, arg) => page.evaluate(fn, arg);
const frames = () => G(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))); }));
async function point(col, row) {
  await page.mouse.move(...await G(([c, r]) => {
    const g = window.__game;
    g.builder.look();
    const v = g.camera.position.clone().set(g.state.plan.x + c * 0.6, g.state.plan.floor, g.state.plan.z + r * 0.6).project(g.camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  }, [col, row]));
  await frames();
}
const click = async () => { await page.mouse.down(); await page.mouse.up(); await frames(); };
const says = () => page.locator('.build-head p').innerText();
const take = (name) => page.locator('.stock-item', { hasText: name }).click();
/** Turn what you're carrying until it faces the way you want. */
const face = async (rot) => { for (let i = 0; i < 4 && await G(() => window.__game.placement.active.rot) !== rot; i++) { await kb.press('KeyR'); await frames(); } };
const lane = () => G(() => window.__game.zones.fans[0]?.far);
const stand = async (x, z, tx, tz, pitch = -0.35) => { await G(([a, b, c, d, p]) => window.__game.player.place({ x: a, z: b, yaw: Math.atan2(-(c - a), -(d - b)), pitch: p }), [x, z, tx, tz, pitch]); await frames(); };

try {
  await page.click('text=New game');
  await G(() => { const g = window.__game; g.state.data.money = 500; g.openPanel(() => g.panels.shop('Test')); });
  for (const what of ['Water barrel', 'Fan', 'Supply shelf']) await page.getByRole('button', { name: `Buy ${what}`, exact: true }).click();
  assert.equal(await G(() => window.__game.state.data.money), 500 - 45 - 70 - 60);
  await kb.press('Escape');
  await kb.press('KeyB'); await frames();

  await take('Grow light'); await face(0); await point(8.5, 5); await click();
  await take('Pot'); await point(8.5, 5); await click();
  assert.equal(await G(() => window.__game.placement.active?.type), 'pot', 'the next pot should follow');
  await point(7.5, 5); await click();

  // Fan: wrong way round, then the right way
  await take('Fan'); await point(5.5, 4.5); await face(3);
  assert.match(await says(), /No plant spots|in its face/);
  await face(1);
  assert.match(await says(), /Breeze reaches 3 of 3 plant spots/);
  await click();
  const open = await lane();

  // Barrel: out of reach, then in reach
  await take('Water barrel'); await point(14.5, 11.5);
  assert.match(await says(), /Too far from your lights/);
  await point(8.5, 7.5); // a bit further than ideal
  assert.match(await says(), /Reaches 1 of 3 plant spots/);
  await point(8.5, 6.5);
  assert.match(await says(), /Reaches 3 of 3 plant spots/);
  await click();

  // Shelf: loose, then against the bench
  await take('Supply shelf'); await face(0); await point(12, 6.5); // would close off the kitchen
  assert.match(await says(), /couldn't get to the sink/);
  await point(9, 9.5);
  assert.match(await says(), /Not touching/);
  await point(15, 2.5);
  assert.match(await says(), /Side by side: \+1 bag per fill/);
  await click();
  console.log('bought and placed the gear, with the right advice at each spot');

  // Carrying the moving boxes into the lane shows the breeze stopping there
  await point(0.5, 6.5); await click();
  assert.equal(await G(() => window.__game.placement.active?.type), 'boxes');
  await point(6.5, 4.5);
  assert.match(await says(), /Blocks the breeze to 3 plant spots/);
  assert.ok(await lane() < open - 2, 'the lane on the floor should shrink');
  await kb.press('Escape'); await frames();
  assert.equal(await lane(), open);
  await kb.press('KeyB'); await frames();
  assert.equal(await G(() => window.__game.zones.floor.children.length), 0, 'floor markings left behind in normal play');
  console.log('furniture blocks the breeze, and the markings go away');

  // Plants really grow at that rate while you play
  const rate = await G(async () => {
    const { state } = window.__game;
    for (const p of state.pots) { state.data.seeds.porch = 5; state.plant(p.id, 'porch'); p.plant.water = 1; p.plant.watered = true; }
    const p = state.pots[0].plant;
    const [g, w, t] = [p.grown, p.water, state.data.clock.minutes];
    await new Promise((r) => { setTimeout(r, 4000); });
    const s = (state.data.clock.minutes - t) / 2;
    return { grow: (p.grown - g) / s, dry: ((w - p.water) * 50) / s };
  });
  assert.ok(Math.abs(rate.grow - 1.35) < 0.01 && Math.abs(rate.dry - 0.7) < 0.01, JSON.stringify(rate));

  // Fill the can at the barrel
  const at = (type) => G((t) => { const p = window.__game.state.placed.find((i) => i.type === t); return [p.x, p.z]; }, type);
  const [bx, bz] = await at('barrel');
  await G(() => { window.__game.state.data.can.charges = 0; });
  await stand(bx, bz + 1.1, bx, bz, -0.75);
  await page.waitForFunction(() => /Fill the can/.test(document.querySelector('.prompt.on')?.innerText ?? ''), null, { timeout: 5000 });
  await kb.press('KeyE');
  await page.waitForFunction(() => window.__game.state.data.can.charges === 4, null, { timeout: 8000 });

  // Look at a plant: it says what is helping
  const [px, pz] = await G(() => { const p = window.__game.state.pots[1]; return [p.x, p.z]; });
  await stand(px, pz + 1.3, px, pz, -0.65);
  await page.waitForFunction(() => /Barrel: stays wet 2×.*Breeze: grows 35% faster/.test(document.querySelector('.plant .help')?.innerText ?? ''), null, { timeout: 5000 });
  console.log('growth, water and refilling all match the label');

  // One fill, two bags
  await G(() => { window.__game.state.data.buds.porch = 4; });
  const [wx, wz] = await at('bench');
  await stand(wx - 1.5, wz, wx, wz, -0.2);
  await kb.press('KeyE');
  await page.waitForFunction(() => window.__game.panels.kind === 'pack', null, { timeout: 5000 });
  assert.match(await page.locator('.card').innerText(), /2 bags per fill, 1 thanks to the shelf/);
  await kb.down('KeyE');
  await page.waitForFunction(() => window.__game.panels.filler.level > 0.4, null, { polling: 'raf', timeout: 8000 });
  await kb.up('KeyE');
  await page.waitForFunction(() => window.__game.state.data.stats.packed === 2, null, { timeout: 5000 });
  await kb.press('Escape');

  const layout = () => G(() => window.__game.state.placed.map((p) => [p.type, p.x, p.z, p.rot].join()).sort());
  const before = await layout();
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await page.click('text=Continue');
  await frames();
  assert.deepEqual(await layout(), before);
  assert.deepEqual(await G(() => { const s = window.__game.state; return [s.perFill, s.plantInfo(s.pots[0]).help]; }), [2, { barrel: true, fan: true }]);
  assert.deepEqual(errors, []);
  console.log('LAYOUT OK');
} catch (e) {
  await page.screenshot({ path: process.env.SHOT ?? 'e2e-failure.png' }).catch(() => {});
  console.error(e, errors);
  process.exitCode = 1;
} finally {
  await close();
}
