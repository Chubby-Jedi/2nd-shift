// Plays a whole cycle by hand at real speed:
// place gear, plant, water, wait, reload mid-growth, harvest, pack, sell, buy, expand, replant.
import assert from 'node:assert/strict';
import { makeBot } from './bot.mjs';

const bot = await makeBot(5192);
const { page, kb, G, data, log, walk, creep, use, choose, frames, until, idle, go, putDown, tend, packAll, sellTo, errors, close } = bot;
const SPOT = [-22.5, -11.9]; // stand here to work on the first light

try {
  await page.click('text=New game');
  await frames();
  log('pointer lock:', await G(() => window.__game.input.locked));

  // Place the light and both pots from the inventory
  await creep(...SPOT, 0.28);
  await kb.press('Tab');
  await page.locator('.slot', { hasText: 'Grow light' }).getByRole('button').click();
  await kb.press('KeyR');
  await putDown(-22.4, -13.2);
  await kb.press('Tab');
  await page.locator('.slot', { hasText: 'in use' }).last().getByRole('button').click();
  const slots = () => G(() => window.__game.state.freeSlots(window.__game.state.lights[0]));
  await putDown(...Object.values((await slots())[1]));
  await putDown(...Object.values((await slots())[0])); // the second pot follows without reopening Tab
  let d = await data();
  assert.deepEqual([d.lights, d.pots, d.placed.length], [0, 0, 3]);
  assert.equal(await G(() => window.__game.state.pots.filter((p) => window.__game.state.lightFor(p)).length), 2);
  log('placed a light and two pots');

  // Plant both
  const potIds = d.placed.filter((p) => p.type === 'pot').map((p) => p.id);
  for (const [i, id] of potIds.entries()) {
    await use(`item:${id}`, 'dialog');
    await choose('Porch Light');
    assert.equal((await data()).seeds.porch, 1 - i);
  }
  await tend();
  d = await data();
  assert.equal(d.can.charges, 2);
  log('planted and watered both, 2 pours left');
  await use(`item:${potIds[0]}`).catch(() => {}); // a full plant should offer no E action

  // Leave mid-growth and come back
  await until((id) => window.__game.state.plantInfo(window.__game.state.item(id)).stage >= 1, potIds[0], 60000);
  await kb.press('Escape');
  await until(() => window.__game.mode === 'pause');
  await page.click('text=Save game');
  const before = await data();
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await page.waitForTimeout(1500); // the title screen must not grow plants
  await page.click('text=Continue');
  d = await data();
  for (const k of ['money', 'seeds', 'baggies', 'buds', 'bags', 'can', 'customers', 'stats']) assert.deepEqual(d[k], before[k], k);
  for (const p of before.placed) {
    const q = d.placed.find((x) => x.type === p.type && Math.hypot(x.x - p.x, x.z - p.z) < 1e-6);
    assert.equal(q.plant?.strain, p.plant?.strain);
    if (p.plant) assert.ok(Math.abs(q.plant.grown - p.plant.grown) < 1.5, `grew from ${p.plant.grown} to ${q.plant.grown} across a reload`);
  }
  log(`reloaded at ${Math.round((before.placed.at(-1).plant.grown / 90) * 100)}% grown, everything intact`);

  // Look after them until ripe
  const seen = new Set();
  while (await G(() => window.__game.state.pots.some((p) => !window.__game.state.plantInfo(p).mature))) {
    await tend();
    seen.add(await G(() => window.__game.state.plantInfo(window.__game.state.pots[0]).stageName));
    await page.waitForTimeout(400);
  }
  log('ripe. Stages seen after the reload:', [...seen].join(', '));

  // Harvest: nothing changes until the animation ends, then the pot is free
  for (const id of (await data()).placed.filter((p) => p.type === 'pot').map((p) => p.id)) {
    const was = (await data()).buds.porch;
    await use(`item:${id}`);
    assert.equal((await data()).buds.porch, was);
    await until((i) => !window.__game.state.item(i).plant, id);
    await idle();
    assert.equal((await data()).buds.porch, was + 4);
  }
  log('harvested 8 buds, both bonus buds earned');

  await walk([-20.3, -12.4]);
  await packAll();
  d = await data();
  assert.deepEqual([d.buds.porch, d.baggies, d.bags.porch.crisp + d.bags.porch.plain], [0, 0, 8]);
  log(`packed 8 bags: ${d.bags.porch.crisp} crisp, ${d.bags.porch.plain} plain`);

  await walk([-20.5, -9.6]);
  await use('door');
  await go.dez();
  const earned = await sellTo('dez');
  assert.equal((await data()).money, 30 + earned);

  // Reinvest
  await go.pilarFromCourt();
  await use('pilar', 'shop');
  for (const what of ['Planting pot', '5 empty baggies', 'Couch Tax seed', 'Porch Light seed', 'Porch Light seed']) {
    const was = (await data()).money;
    const btn = page.getByRole('button', { name: `Buy ${what}`, exact: true });
    const price = Number((await btn.innerText()).slice(1));
    await btn.click();
    assert.equal((await data()).money, was - price, what);
  }
  await kb.press('Escape');
  d = await data();
  assert.deepEqual([d.pots, d.baggies, d.seeds.porch, d.seeds.couch], [1, 5, 2, 1]);
  log(`reinvested, $${d.money} left`);

  await go.homeFromStore();
  await walk(SPOT);
  await creep(...SPOT, 0.28);
  await kb.press('Tab');
  await page.locator('.slot', { hasText: 'in use' }).last().getByRole('button').click();
  await putDown(...Object.values((await slots())[0]));
  for (const [i, p] of (await data()).placed.filter((q) => q.type === 'pot').entries()) {
    await use(`item:${p.id}`, 'dialog');
    await choose(i ? 'Porch Light' : 'Couch Tax');
  }
  await tend();
  assert.equal(await G(() => window.__game.state.pots.filter((p) => p.plant?.water > 0).length), 3);
  assert.deepEqual(errors, []);
  log('second cycle growing with three pots. FULL CYCLE OK');
} catch (e) {
  await page.screenshot({ path: process.env.SHOT ?? 'e2e-failure.png' }).catch(() => {});
  console.error(e, errors);
  process.exitCode = 1;
} finally {
  await close();
}
