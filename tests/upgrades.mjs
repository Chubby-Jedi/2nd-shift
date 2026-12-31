// Later-game checks from a prepared save: upgrades, moving furniture, sleeping, and quitting mid-action.
import assert from 'node:assert/strict';
import { makeBot } from './bot.mjs';
import { ware } from './browser.mjs';

const bot = await makeBot(5196);
const { page, kb, G, data, log, face, walk, creep, use, choose, frames, until, idle, work, packAll, sellTo, errors, close } = bot;

try {
  // An old phase 1 save should open as a bought-out business
  await G(() => localStorage.setItem('2nd-shift/save', JSON.stringify({ version: 1, money: 900, jars: 0, hum: { flat: 0, clean: 0, resonant: 1 }, station: { level: 2, status: 'idle' }, clock: { day: 3, minutes: 1000 }, player: { x: 1.5, z: -12.4, yaw: 0, pitch: 0 } })));
  await page.goto(page.url());
  await page.waitForSelector('body[data-ready]');
  await page.click('text=Continue, day 3');
  assert.equal((await data()).money, 900 + 17 + 250);
  log('phase 1 save converted, $1167');

  await use('pilar', 'shop');
  const buy = async (name) => { await (await ware(page, name)).click(); await page.waitForTimeout(180); await frames(); };
  const think = () => page.waitForTimeout(550); // the next tier can't be bought by the same double-click
  await buy('Big Can'); await think(); await buy('Shower Can'); await buy('Foot Sealer'); await think(); await buy('Bag-O-Matic'); await buy('Grow light');
  await buy('3 × 10 empty baggies');
  let d = await data();
  assert.equal(d.money, 1167 - 40 - 130 - 90 - 240 - 60 - 3 * 5);
  assert.deepEqual([d.can.level, d.packing, d.lights, d.baggies], [2, 2, 2, 50]);
  for (const shelf of ['Growing', 'Packaging']) { await page.locator('.tab', { hasText: shelf }).click(); assert.equal(await page.locator('.ware', { has: page.locator('.done') }).locator('.buy').count(), 0); assert.equal(await page.locator('.done').count(), 1, shelf); }
  log('bought every upgrade, books balance');
  await kb.press('Escape');

  // Jump home and set the table through the game's own rules
  await G(() => {
    const g = window.__game;
    const s = g.state;
    const l = s.place('light', -22.64, -13, 0).item;
    for (const q of s.freeSlots(l).slice(0, 2)) s.place('pot', q.x, q.z);
    s.data.seeds.kush = 2;
    for (const p of s.pots) s.plant(p.id, 'kush');
    g.player.place({ x: -22.4, z: -11.9, yaw: 0, pitch: 0 });
  });
  await use(`item:${(await data()).placed[1].id}`);
  await work();
  assert.ok(await G(() => window.__game.state.pots.every((p) => p.plant.water > 0.9)));
  log('Shower Can waters every pot under the light');

  // Move the whole station with F: the plants ride along
  const light = (await data()).placed[0];
  await use(`item:${light.id}`, null, 'KeyF');
  await creep(-22.4, -11.1); // close enough to still reach both pots afterwards
  await face(-23.4, -12.6, 0.15);
  await frames();
  await kb.press('KeyE');
  await frames();
  d = await data();
  assert.ok(Math.hypot(d.placed[0].x - light.x, d.placed[0].z - light.z) > 0.3, 'light did not move');
  assert.equal(await G(() => window.__game.state.potsUnder(window.__game.state.lights[0]).length), 2);
  log('moved a light with two live plants under it');

  // Take a pot out of the light: it stops growing and says why. Cancel leaves things alone.
  const pot = d.placed[1];
  await use(`item:${pot.id}`, null, 'KeyF');
  await kb.press('KeyQ');
  await frames();
  assert.ok((await data()).placed.some((p) => p.id === pot.id), 'a planted pot must not go in a pocket');
  await use(`item:${pot.id}`, null, 'KeyF');
  await kb.press('Escape');
  await until(() => window.__game.mode === 'pause');
  assert.deepEqual([(await data()).placed[1].x, await G(() => window.__game.placement.active)], [pot.x, null]);
  await page.click('text=Resume');
  log('cancelling a move changes nothing');

  // Quit halfway through a harvest: no loss, no duplicate
  await G(() => { for (const p of window.__game.state.pots) p.plant.grown = 90; });
  await use(`item:${pot.id}`);
  await until(() => window.__game.jobs.busy);
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await page.click('text=Continue');
  d = await data();
  assert.equal(d.buds.kush, 0);
  assert.equal(await G(() => window.__game.state.pots.filter((p) => window.__game.state.plantInfo(p).mature).length), 2);
  for (const p of d.placed.filter((q) => q.type === 'pot')) { await use(`item:${p.id}`); await work(); }
  assert.equal((await data()).buds.kush, 20);
  log('quit mid-harvest: plant kept, then harvested once');

  await G(() => window.__game.player.place({ x: -20.3, z: -12.4, yaw: 0, pitch: 0 }));
  await packAll();
  d = await data();
  assert.equal(d.bags.kush, 20);
  log('Bag-O-Matic packed 20 bags in rounds of 10');

  await G(() => window.__game.player.place({ x: -18.3, z: 19.8, yaw: 3.1, pitch: 0 }));
  await sellTo('vern');
  await G(() => window.__game.player.place({ x: -24.4, z: -12.9, yaw: 0, pitch: 0 }));
  const { day } = (await data()).clock;
  await use('bed', 'dialog');
  await choose('Sleep until');
  await until((n) => window.__game.state.data.clock.day > n, day);
  await until(() => window.__game.panels.kind === 'summary'); await page.keyboard.press('KeyE');
  assert.equal((await data()).customers.vern.appetite, 30);
  log('slept, customers are hungry again');
  assert.deepEqual(errors, []);
  log('UPGRADES OK');
} catch (e) {
  await page.screenshot({ path: process.env.SHOT ?? 'e2e-failure.png' }).catch(() => {});
  console.error(e, errors);
  process.exitCode = 1;
} finally {
  await close();
}
