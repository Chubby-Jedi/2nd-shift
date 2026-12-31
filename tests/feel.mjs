// The things your hands do, with real keys and mouse: hotbar, phone, cancelling a job, and never being paid twice.
import assert from 'node:assert/strict';
import { makeBot } from './bot.mjs';

const { page, kb, G, data, log, creep, use, frames, until, idle, work, dragBud, errors, close } = await makeBot(5251);
const pick = () => G(() => window.__game.state.data.bar.pick);
const bar = () => G(() => window.__game.state.data.bar.slots.map((s) => s && `${s.id}x${s.n}`));
const owned = () => G(() => { const { bar, orders, clock, customers, news, ...d } = window.__game.state.data; return JSON.stringify([d.money, d.seeds, d.buds, d.bags, d.baggies, d.pots, d.lights, d.can, d.stats]); });
const at = () => G(() => [window.__game.player.x, window.__game.player.z]);
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01; // coming to a stop takes a moment
const slot = async (i) => { const b = await page.locator(`.hot[data-slot="${i}"]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const drag = async (a, b) => { await page.mouse.move(...await slot(a)); await page.mouse.down(); await page.mouse.move(...await slot(b), { steps: 4 }); await page.mouse.up(); await frames(); };

try {
  await page.click('button:has-text("New game")');
  await until(() => window.__game.mode === 'play');
  await until(() => window.__game.hands.key === 'can:0');

  // ---- Hotbar ----
  assert.equal(await page.locator('.hotbar .hot').count(), 10);
  assert.deepEqual(await page.locator('.hot kbd').allInnerTexts(), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']);
  for (const [k, i, h] of [['Digit2', 1, 'scissors'], ['Digit3', 2, 'light'], ['Digit4', 3, 'pot'], ['Digit5', 4, 'seed:kush'], ['Digit0', 9, null], ['Digit1', 0, 'can:0']]) {
    await kb.press(k);
    assert.equal(await pick(), i, k);
    assert.equal(await page.locator('.hot[aria-pressed="true"]').getAttribute('data-slot'), String(i));
    await until((x) => window.__game.hands.key === x, h, 5000);
  }
  await page.mouse.wheel(0, 100); await frames(); assert.equal(await pick(), 1, 'wheel down goes right');
  await page.mouse.wheel(0, -100); await frames(); await page.mouse.wheel(0, -100); await frames();
  assert.equal(await pick(), 9, 'wheel wraps round');
  log('number keys and wheel pick slots, and the thing shows up in your hand');

  // ---- Phone ----
  await kb.press('Digit1');
  const p0 = await at();
  await kb.down('KeyW');
  await until(([x, z]) => Math.hypot(window.__game.player.x - x, window.__game.player.z - z) > 0.3, p0);
  await kb.press('Tab'); // still holding W
  assert.equal(await G(() => window.__game.panels.kind), 'phone');
  await page.waitForTimeout(300);
  const p1 = await at();
  const yaw = await G(() => window.__game.player.yaw);
  await page.waitForTimeout(700);
  assert.ok(near(await at(), p1), 'you stand still while using the phone');
  await kb.up('KeyW'); await kb.down('KeyD'); await page.mouse.move(100, 100); await page.waitForTimeout(500); await kb.up('KeyD');
  assert.ok(near(await at(), p1)); assert.equal(await G(() => window.__game.player.yaw), yaw, 'nor turn');
  for (const app of ['Messages', 'Journal', 'Products', 'Contacts', 'Map', 'Dealers', 'Deliveries']) {
    await page.locator('.app', { hasText: app }).click();
    assert.match(await page.locator('.app-head').innerText(), new RegExp(app, 'i'));
    assert.equal(/coming soon/i.test(await page.locator('.app-body').innerText()), app === 'Dealers', `${app} says what it is`);
    await kb.press('Backspace');
  }
  assert.equal(await pick(), 0, 'app shortcuts and clicks left the hotbar alone');
  await kb.press('KeyP'); assert.equal(await G(() => window.__game.panels.kind), 'phone', 'P does nothing now');
  await kb.press('Tab'); await frames();
  assert.equal(await G(() => window.__game.panels.kind), null);
  await kb.press('KeyP'); await frames(); assert.equal(await G(() => window.__game.panels.kind), null);
  for (let i = 0; i < 6; i++) await kb.press('Tab'); // hammer it
  await frames();
  assert.deepEqual(await G(() => [window.__game.panels.kind, window.__game.mode]), [null, 'play']);
  await kb.press('Tab'); await kb.press('Escape');
  await until(() => window.__game.mode === 'play' && !window.__game.panels.open);
  const p2 = await at(); await kb.down('KeyS'); await until(([x, z]) => Math.hypot(window.__game.player.x - x, window.__game.player.z - z) > 0.3, p2); await kb.up('KeyS');
  log('phone: Tab opens and closes, you stay put while it is up, every app opens, Escape gives control back');

  // ---- Rearranging, in the character page ----
  await kb.press('Tab');
  await page.click('.side:has-text("Character")');
  assert.match(await page.locator('.locked').innerText(), /Backpack[\s\S]*Locked[\s\S]*Coming Soon/);
  await page.locator('.hot[data-slot="5"]').click(); assert.equal(await pick(), 5, 'clicking picks');
  const before = await owned();
  await drag(0, 9);
  assert.deepEqual([(await bar())[0], (await bar())[9]], [null, 'canx1']);
  await page.locator('.hot[data-slot="5"]').click({ button: 'right' }); await frames();
  assert.deepEqual([(await bar())[0], (await bar())[5]], ['baggiesx10', 'baggiesx10'], 'right click splits');
  await drag(0, 5);
  assert.deepEqual([(await bar())[0], (await bar())[5]], [null, 'baggiesx20'], 'the same thing combines');
  await drag(1, 3); assert.deepEqual([(await bar())[1], (await bar())[3]], ['potx2', 'scissorsx1'], 'different things swap');
  await page.mouse.move(...await slot(3)); await page.mouse.down(); await page.mouse.move(320, 20, { steps: 4 }); await page.mouse.up(); await frames();
  assert.equal((await bar())[3], 'scissorsx1', 'dropped on nothing goes back');
  assert.equal(await owned(), before, 'moving things around never changes what you own');
  log('drag, combine, split, swap');

  // ---- More kinds of thing than slots ----
  await G(() => { const { state } = window.__game; const d = state.data; for (const s of ['kush', 'couch', 'midnight']) { d.seeds[s] += 2; d.buds[s] += 3; d.bags[s] += 3; } state.changed(); window.__game.panels.refresh(); });
  const rich = await owned();
  assert.ok((await bar()).every(Boolean), 'all ten are full');
  const extra = page.locator('.loose button');
  assert.ok((await extra.count()) >= 3, 'the rest is listed, not lost');
  const label = await extra.first().innerText();
  await page.locator('.hot[data-slot="4"]').click();
  await extra.first().click(); await frames();
  assert.notEqual(await extra.first().innerText(), label);
  assert.equal(await owned(), rich);
  await kb.press('Tab');
  // It all survives a reload, arrangement included
  const arranged = await bar();
  await kb.press('Escape'); await until(() => window.__game.mode === 'pause'); await page.click('button:has-text("Save game")');
  await page.reload(); await page.waitForSelector('body[data-ready]'); await page.click('button:has-text("Continue")');
  assert.deepEqual(await bar(), arranged); assert.equal(await owned(), rich);
  log('a full hotbar loses nothing, and the arrangement is saved');

  // ---- Jobs: walk away from each one, then do it for real ----
  await G(() => {
    const g = window.__game; const s = g.state; const d = s.data;
    const { item: l } = s.place('light', -22.4, -13.2, 0); d.pots = 3; for (const f of s.freeSlots(l)) s.place('pot', f.x, f.z);
    s.pots.forEach((p, i) => { s.plant(p.id, 'kush'); if (i < 2) { p.plant.watered = true; p.plant.water = 1; p.plant.grown = 90; } });
    s.changed();
  });
  await creep(-22.5, -11.9, 0.28);
  const [ripe, other, dry] = await G(() => window.__game.state.pots.map((p) => `item:${p.id}`));
  const start = await owned(); const buds0 = (await data()).buds.kush;
  const p3 = await at();
  const press = async (id) => { await use(id); await until(() => window.__game.jobs.busy, null, 5000); };
  const back = async () => { await frames(); assert.deepEqual(await G(() => [window.__game.jobs.busy, window.__game.panels.open, window.__game.greenhouse.bare]), [false, false, null]); };

  await press(dry); await kb.down('Space'); await page.waitForTimeout(700); await kb.up('Space');
  await kb.press('Digit7'); assert.notEqual(await pick(), 6, 'number keys do nothing during a job');
  await kb.press('KeyQ'); await back(); assert.equal(await owned(), start, 'watering called off');
  await press(ripe); await until(() => window.__game.jobs.job.t > 0.4);
  // Cut one, then leave
  await G(() => { const j = window.__game.jobs; const s = j.onScreen(j.job.buds[0].home); j.cursor.x = s.x; j.cursor.y = s.y; });
  await kb.press('Space', { delay: 250 });
  assert.ok(await G(() => window.__game.jobs.job.rules.left.size < window.__game.jobs.job.rules.count), 'one is cut');
  await kb.press('Escape'); // the browser gives the mouse back: stops the job, not the game
  await back(); assert.equal(await G(() => window.__game.mode), 'play');
  const banked = (await data()).buds.kush - buds0; assert.equal(banked % 2, 0); assert.ok(banked >= 2 && banked < 10, `kept what was cut: ${banked}`);
  assert.equal(await G((i) => window.__game.state.item(Number(i.slice(5))).plant.cut.toString(2).replace(/0/g, '').length, ripe), banked / 2, 'and the plant knows which');
  const partly = await owned(); assert.ok(await G((i) => window.__game.state.item(Number(i.slice(5))).plant, ripe));
  await press(ripe); await kb.press('Tab'); assert.equal(await G(() => window.__game.panels.kind), 'phone', 'Tab leaves the job for the phone'); await kb.press('Tab'); await back(); assert.equal(await owned(), partly);
  await press(ripe); await G(() => window.__game.pause()); await page.click('button:has-text("Resume")'); await back(); assert.equal(await owned(), partly);
  const p4 = await at(); assert.ok(Math.hypot(p4[0] - p3[0], p4[1] - p3[1]) < 0.01, 'the camera leaning in never moves you');
  log('called off by Q, Escape, Tab and pausing: nothing lost, nothing gained');

  const buds = (await data()).buds.kush;
  await press(ripe);
  await G(() => { const { state } = window.__game; const real = state.harvest.bind(state); window.__harvests = 0; state.harvest = (...a) => { window.__harvests++; return real(...a); }; });
  const hammer = G(() => new Promise((r) => { let n = 0; const t = setInterval(() => { dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' })); const { jobs } = window.__game; if (jobs.job) { for (const i of [...jobs.job.rules.left]) jobs.job.rules.snip(i, 0); jobs.finish(); } if (++n > 40 || !window.__game.jobs.busy) { clearInterval(t); r(); } }, 50); })).catch(() => {});
  await hammer; await idle();
  assert.equal(await G(() => window.__harvests), 1, 'finished once, however hard you hammer');
  assert.equal((await data()).buds.kush - buds, 10 - banked, 'one plant, ten in all');
  assert.ok(await G((i) => window.__game.state.item(Number(i.slice(5))).plant, other), 'the neighbour was left alone');
  const got = (await data()).buds.kush;
  await use(other); await work();
  assert.equal((await data()).buds.kush - got, 10); assert.equal(await G((i) => window.__game.state.item(Number(i.slice(5))).plant, other), null);
  const charges = (await data()).can.charges;
  await use(dry); await work();
  assert.equal((await data()).can.charges, charges - 1); assert.ok(await G((i) => window.__game.state.item(Number(i.slice(5))).plant.water > 0.9, dry));
  log('harvested and watered by hand, once each');

  // ---- Packing: drag it in ----
  await G(() => window.__game.player.place({ x: -20.3, z: -12.4, yaw: -1.5, pitch: -0.3 }));
  await use('bench', 'pack');
  const strain = await G(() => window.__game.packing.strain);
  const tally = async () => { const d = await data(); return [d.buds[strain], d.baggies, d.bags[strain], d.stats.packed]; };
  let was = await tally();
  const step = async (by, why) => { const now = await tally(); assert.deepEqual(now, was.map((n, i) => n + by[i]), why); was = now; };
  await dragBud('.packing h2'); await step([0, 0, 0, 0], 'dropped beside the bag: back on the tray');
  await dragBud(); await step([-2, -2, 2, 2], 'two at a time from the kitchen table');
  for (const at of ['.pack-goal .pack-note', '.pack-bag', '.pack-goal']) { await dragBud(at); await step([-2, -2, 2, 2], `${at}: anywhere on the mat will do`); }
  // Leaving with it in your fingers, letting go twice, losing the window
  const bud = await page.locator('.pack-bud').boundingBox(); const mouth = await page.locator('.pack-goal').boundingBox();
  const lift = async () => { await page.mouse.move(bud.x + 20, bud.y + 20); await page.mouse.down(); await page.mouse.move(mouth.x + mouth.width / 2, mouth.y + mouth.height / 2, { steps: 3 }); };
  await lift(); assert.equal(await page.locator('.pack-play.aiming.over').count(), 1, 'the target lights up');
  await G(() => dispatchEvent(new Event('blur'))); await page.mouse.up(); await step([0, 0, 0, 0], 'interrupted: nothing used');
  await lift(); await kb.press('Escape'); await page.mouse.up(); await frames(); await step([0, 0, 0, 0], 'left halfway: nothing used');
  assert.ok(await G(() => window.__game.greenhouse.bench.visible));
  await until(() => window.__game.mode === 'play' && !window.__game.panels.open);
  await use('bench', 'pack');
  // Letting go once is one bag, whatever else arrives with it
  await lift(); await page.mouse.up();
  await G(() => { const p = window.__game.packing; for (let i = 0; i < 9; i++) for (const t of ['pointerup', 'pointercancel']) dispatchEvent(new PointerEvent(t, { pointerId: 1 })); p.letGo(); });
  await step([-2, -2, 2, 2], 'one drop, one handful');
  await G(() => { window.__game.state.data.baggies = 1; window.__game.packing.refresh(); }); was = await tally();
  await kb.press('KeyE'); await page.waitForTimeout(300); await step([-1, -1, 1, 1], 'E packs too, and one baggie is one bag');
  await kb.press('KeyE'); await page.waitForTimeout(300); await kb.press('KeyE'); await step([0, 0, 0, 0], 'no baggies, no bag');
  assert.equal(await page.locator('.pack-bud').isVisible(), false); assert.match(await page.locator('.packing .line').innerText(), /Out of baggies/);
  await kb.press('Escape'); await frames(); await step([0, 0, 0, 0]);
  assert.equal(await page.locator('.symbol, .ticket, .pad').count(), 0);
  log('packing: drag and drop, a miss costs nothing, and one drop is one bag however it is interrupted');

  assert.deepEqual(errors, []);
  log('FEEL OK');
} catch (e) {
  await page.screenshot({ path: process.env.SHOT ?? 'feel-failure.png' }).catch(() => {});
  console.error(e, errors);
  process.exitCode = 1;
} finally {
  await close();
}
