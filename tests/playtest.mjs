// Fifteen minutes of actual play: real key presses and mouse, several full days of business, with the books checked at the end.
// Its browser profile is thrown away afterwards, so it never touches a real save.
//   node tests/playtest.mjs [minutes] [folder for pictures]     SITE=http://... to play a finished build
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { makeBot } from './bot.mjs';
import { ware } from './browser.mjs';

const minutes = Number(process.argv[2] ?? 15);
const shots = process.argv[3];
if (shots) mkdirSync(shots, { recursive: true });
const bot = await makeBot(5231);
const { page, kb, G, data, log, walk, creep, use, choose, frames, until, idle, go, putDown, carry, work, tend, packAll, sellTo, errors, close } = bot;
const began = Date.now();
const left = () => minutes * 60000 - (Date.now() - began);
const SPOT = [-22.5, -11.9];
const tally = { sales: 0, purchases: 0, harvests: 0, moves: 0, undos: 0, reloads: 0, pauses: 0, nights: 0, promised: 0, deliveries: 0 };
let cash = 30; // what the player should have, going only by what the screen said
const books = async (when) => assert.equal((await data()).money, cash, `the books don't balance after ${when}`);
const picture = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

// Frame times, by what was going on at the time
const watch = () => G(() => { if (window.__times) return; window.__times = {}; let last = 0; const tick = (now) => { const k = window.__phase; if (last && k && now - last < 5000) (window.__times[k] ??= []).push(now - last); last = now; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
const all = {};
const during = async (name, fn) => {
  await watch();
  await G((n) => { window.__phase = n; }, name);
  const r = await fn();
  const got = await G(() => { window.__phase = null; const t = window.__times; window.__times = {}; return t; }).catch(() => ({}));
  await G(() => { window.__times ??= {}; });
  for (const [k, v] of Object.entries(got)) (all[k] ??= []).push(...v);
  return r;
};
const slots = () => G(() => { const s = window.__game.state; return s.lights.flatMap((l) => s.freeSlots(l)); });
const placePots = async () => {
  while ((await data()).pots && (await slots()).length) {
    if (!(await G(() => window.__game.placement.active))) await carry('pot', -22.4, -12.4);
    await putDown(...Object.values((await slots())[0]));
  }
  if (await G(() => window.__game.placement.active)) await kb.press('KeyQ');
};
const plantAll = async () => {
  for (const p of (await data()).placed.filter((q) => q.type === 'pot' && !q.plant)) {
    const seeds = (await data()).seeds;
    const strain = seeds.couch ? 'Couch Tax' : seeds.kush ? 'Kush' : null;
    if (!strain) return;
    await use(`item:${p.id}`, 'dialog');
    await choose(strain);
    await frames();
  }
};
const reload = async () => {
  await kb.press('Escape');
  await until(() => window.__game.mode === 'pause');
  await page.click('button:has-text("Save game")');
  const was = await data();
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await page.click('button:has-text("Continue")');
  const is = await data();
  for (const k of ['money', 'seeds', 'baggies', 'buds', 'bags', 'can', 'stats', 'rep', 'clients', 'stored', 'pots', 'lights']) assert.deepEqual(is[k], was[k], `${k} changed across a reload`);
  assert.equal(is.placed.length, was.placed.length);
  tally.reloads++;
};
/** At 3 AM everything waits for you to sleep, so do what a player has to. From anywhere at home. */
const bedtime = async () => {
  if (!(await G(() => window.__game.state.shiftOver))) return;
  const was = await data();
  assert.equal(was.clock.minutes, 180);
  await walk([-24.4, -11.4], [-24.4, -12.7]);
  await use('bed', 'dialog');
  await choose('Sleep until');
  await until(() => window.__game.panels.kind === 'summary');
  const is = await data();
  assert.deepEqual([is.clock.day, is.clock.minutes, is.xp, is.shift.xp], [was.clock.day + 1, 480, was.xp + was.shift.xp, 0]);
  await page.waitForTimeout(3500);
  await picture(`night-${tally.nights + 1}`);
  log(`slept: ${(await page.locator('.shift-end').innerText()).replace(/\s+/g, ' ')}`);
  await kb.press('KeyE'); await frames();
  tally.nights++;
  await walk([-24.4, -11.4], SPOT); await creep(...SPOT, 0.28);
};
/** The building view: turn the couch, move the boxes, change our mind, change it back. */
const redecorate = async () => {
  const at = (c, r, h = 0) => G(([c, r, h]) => { const g = window.__game; g.builder.look(); const v = g.camera.position.clone().set(g.state.plan.x + c * 0.6, g.state.plan.floor + h, g.state.plan.z + r * 0.6).project(g.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; }, [c, r, h]);
  const layout = () => G(() => JSON.stringify(window.__game.state.placed.map((p) => [p.id, p.x, p.z, p.rot]).sort()));
  const middle = (type) => G((t) => { const { state } = window.__game; const i = state.placed.find((p) => p.type === t); return [(i.x - state.plan.x) / 0.6, (i.z - state.plan.z) / 0.6]; }, type);
  const click = async () => { await page.mouse.down(); await page.mouse.up(); await frames(); };
  const first = await layout();
  await kb.press('KeyB'); await frames();
  for (const type of ['couch', 'boxes']) {
    const [c, r] = await middle(type);
    await page.mouse.move(...await at(c, r, 0.3)); await frames();
    await click();
    if ((await G(() => window.__game.placement.active?.type)) !== type) { await kb.press('Escape'); await frames(); if (!(await G(() => window.__game.builder.on))) await kb.press('KeyB'); continue; }
    await kb.press('KeyR'); await kb.press('KeyR'); await frames();
    await page.mouse.move(...await at(type === 'boxes' ? c + 1 : c, r)); await frames();
    if (await G(() => window.__game.placement.active.ok)) { await click(); tally.moves++; } else await kb.press('Escape');
    await frames();
  }
  await picture('building');
  const second = await layout();
  assert.notEqual(second, first, 'nothing moved');
  while (await G(() => window.__game.state.history.canUndo) && (await layout()) !== first) { await kb.press('Control+KeyZ'); await frames(); tally.undos++; }
  assert.equal(await layout(), first, 'undo did not lead back to the start');
  while (await G(() => window.__game.state.history.canRedo)) { await kb.press('Control+KeyY'); await frames(); }
  assert.equal(await layout(), second);
  await page.mouse.wheel(0, -300); await kb.down('KeyE'); await page.waitForTimeout(300); await kb.up('KeyE'); await kb.press('KeyC'); await page.waitForTimeout(500);
  await kb.press('KeyB'); await frames();
};
const buy = async (what) => {
  await page.waitForTimeout(180); // a second click any sooner counts as the same one
  const btn = await ware(page, what);
  if (!(await btn.count()) || await btn.isDisabled()) return false;
  const price = Number(/\$(\d+)/.exec(await btn.innerText())[1]);
  await btn.click(); await frames();
  cash -= price; tally.purchases++;
  await books(`buying ${what}`);
  return true;
};
const outside = async () => {
  await walk([-20.5, -9.6]);
  if (await G(() => !window.__game.city.apartment.door.open)) await use('door');
  await walk([-20.5, -6.2]);
};
const NAMES = { nadine: 'Nadine', boyd: 'Boyd', odette: 'Odette', twins: 'Kip and Skip', fivec: 'Unit 5C' };
// From the pavement outside home to each door
const DOORS = { nadine: [[-36.5, -6.3]], boyd: [[-32.8, -6.2], [-32.8, 6], [-39.5, 6.3]], odette: [[-11, 0], [11.2, 0], [11.2, -5.9], [14.5, -6.3]], twins: [[-11, 0], [35, 0], [35, 6.2], [37.5, 6.3]], fivec: [[-11, 0], [35, 0], [35, -6.1], [40.5, -6.1]] };
/** Say yes to whoever texted by themselves, if we're carrying what they want. */
const answerTexts = async () => {
  const wanted = await G(() => { const { orders } = window.__game.state; return orders.offers.filter((o) => orders.ready(o)).map((o) => o.who); });
  if (!wanted.length) return;
  await kb.press('Tab');
  await frames();
  if (wanted.length) await page.locator('.app', { hasText: 'Messages' }).click();
  for (const who of wanted) {
    const yes = page.locator('.phone .text:not(.taken)', { hasText: NAMES[who] }).getByRole('button', { name: 'On my way' });
    if (!(await yes.count()) || await yes.isDisabled()) continue;
    await yes.click();
    await frames();
    tally.promised++;
  }
  await kb.press('Tab');
  await frames();
};
const deliverAll = async () => {
  const ready = () => G(() => window.__game.state.orders.deliverable.map((o) => o.who));
  for (const who of await ready()) {
    await walk(...DOORS[who]);
    if (!(await ready()).includes(who)) continue; // time ran out on the way
    await use(`door:${who}`, 'dialog');
    const pays = Number(/\$(\d+)/.exec(await page.locator('.choice').first().innerText())[1]);
    await kb.press('Digit1');
    await until(() => window.__game.panels.kind === 'receipt');
    cash += pays;
    tally.deliveries++;
    await books(`delivering to ${NAMES[who]}`);
    log(`delivered to ${NAMES[who]} for $${pays}`);
    await kb.press('KeyE');
    await frames();
    await walk(...[...DOORS[who]].reverse().slice(1), [-20.5, -6.2]);
  }
};
/** A lap of the block on one preset, picked through the menus like a person would. */
const lap = async (preset) => {
  await kb.press('Escape');
  await until(() => window.__game.mode === 'pause');
  tally.pauses++;
  await page.click('button:has-text("Graphics")');
  await page.selectOption('.graphics select >> nth=0', preset);
  await page.click('button:has-text("Back")');
  await page.click('button:has-text("Resume")');
  await G(() => window.__game.dressed);
  await page.waitForTimeout(1500);
  // Without a graphics card Medium and High are slow enough for the safety net to step in. Hold it back here, or this would time Low.
  await G((off) => { const { governor } = window.__game; if (off) governor.feed = () => null; else delete governor.feed; }, preset !== 'auto');
  await during(`street, ${preset}`, () => walk([-13, -6.2], [-20.5, -6.2]));
  await picture(`street-${preset}`);
  if (preset !== 'auto') assert.equal(await G(() => window.__game.gfx.name), preset);
};

try {
  await page.evaluate(() => localStorage.removeItem('2nd-shift/settings')); // a new player's settings
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await page.click('button:has-text("New game")');
  await until(() => window.__game.mode === 'play');
  log('a new player gets the preset:', await G(() => window.__game.gfx.name), 'on', await G(() => window.__game.gpu));
  await creep(...SPOT, 0.28);
  await carry('light', -22.4, -13.2);
  await kb.press('KeyR');
  await putDown(-22.4, -13.2);
  await placePots();
  const laps = ['low', 'medium', 'high', 'auto'];
  for (let round = 1; left() > 0; round++) {
    await during('apartment', async () => { await plantAll(); await tend(); });
    await during('building view', redecorate);
    await books('redecorating');
    await outside();
    if (round === 1) for (const p of laps) await lap(p);
    await walk([-20.5, -9.4], SPOT); await creep(...SPOT, 0.28);
    await reload();
    while (await G(() => { const s = window.__game.state; return s.pots.some((p) => p.plant && !s.plantInfo(p).mature); })) { await bedtime(); await during('apartment', tend); await page.waitForTimeout(500); }
    for (const p of (await data()).placed.filter((q) => q.plant)) {
      await use(`item:${p.id}`);
      await during('harvesting', work);
      assert.equal(await G((i) => window.__game.state.item(i).plant, p.id), null);
      tally.harvests++;
    }
    await walk([-20.3, -12.4]);
    await during('packing', packAll);
    await outside(); // a reload shuts the door again
    await answerTexts();
    await during('street, auto', deliverAll);
    await during('street, auto', () => go.dez(false));
    if (await G(() => { const s = window.__game.state; return Object.values(s.bestCart('dez')).some((n) => n > 0); })) { cash += await sellTo('dez'); tally.sales++; await books('selling to Dez'); }
    await go.pilarFromCourt();
    await use('pilar', 'shop');
    await during('shop open', async () => {
      const wants = (await data()).placed.filter((p) => p.type === 'pot').length + 1;
      for (let i = 0; i < wants; i++) await buy('Kush seed');
      while ((await data()).baggies < wants * 10 && await buy('10 empty baggies'));
      if ((await slots()).length > (await data()).pots) await buy('Planting pot');
      await buy('Big Can');
    });
    await kb.press('Escape');
    await go.homeFromStore();
    await walk(SPOT); await creep(...SPOT, 0.28);
    await placePots();
    log(`round ${round}: $${cash} in hand, ${JSON.stringify(tally)}`);
  }
  assert.ok(tally.nights > 0, 'never saw 3 AM');
  assert.ok(tally.deliveries > 0, 'nobody ever ordered anything we could deliver');
  await reload();
  await books('the last reload');
  await picture('end');
  assert.deepEqual(errors, []);
  const heap = await G(() => { const g = window.__game; return { geometries: g.renderer.info.memory.geometries, textures: g.renderer.info.memory.textures, shaders: g.renderer.info.programs.length, heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576) }; });
  log('left in memory:', JSON.stringify(heap));
  for (const [k, v] of Object.entries(all)) { const s = [...v].sort((a, b) => a - b); const avg = s.reduce((a, b) => a + b, 0) / s.length; log(`${k}: ${(1000 / avg).toFixed(1)} FPS, average frame ${avg.toFixed(0)} ms, 95% under ${s[Math.floor(s.length * 0.95)].toFixed(0)} ms, ${s.length} frames`); }
  log(`PLAYTEST OK after ${((Date.now() - began) / 60000).toFixed(1)} minutes, $${cash}, ${JSON.stringify(tally)}`);
} catch (e) {
  await page.screenshot({ path: `${shots ?? '.'}/playtest-failure.png` }).catch(() => {});
  console.error(e, errors);
  process.exitCode = 1;
} finally {
  await close();
}
