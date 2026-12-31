// Jumping, keeping hold of the mouse, the building view's overlays, the first shift done from above, and that nothing piles up.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { makeBot } from './bot.mjs';

const { page, kb, G, data, log, frames, until, errors, close } = await makeBot(5271);
const PICS = process.env.PICS; if (PICS) mkdirSync(PICS, { recursive: true });
const snap = async (n) => { if (PICS) await page.screenshot({ path: `${PICS}/${n}.png` }); };
/** Where a spot on the floor is on screen. */
const spot = (x, z) => G(([x, z]) => { const g = window.__game; const v = g.camera.position.clone().set(x, g.state.plan.floor, z).project(g.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; }, [x, z]);
const place = (x, z, yaw = 0, pitch = 0) => G((a) => window.__game.player.place({ x: a[0], z: a[1], yaw: a[2], pitch: a[3] }), [x, z, yaw, pitch]);
const still = () => until(() => { const b = window.__game.builder; return Math.abs(b.yaw - b.goal.yaw) < 0.002 && Math.abs(b.far - b.goal.far) < 0.02; }, null, 15000);

try {
  await page.click('button:has-text("New game")');
  await until(() => window.__game.mode === 'play');

  // ---- Jumping ----
  await place(-22, -11);
  const hop = await G(async () => {
    const g = window.__game, p = g.player; let lands = 0; const real = p.onLand; p.onLand = () => { lands++; real(); };
    const high = []; p.jump();
    for (const h of [1 / 60]) for (let i = 0; i < 60; i++) { p.update(h, true); high.push(p.lift); if (i === 10) p.jump(); }
    const slow = []; p.jump(); for (let i = 0; i < 8; i++) { p.update(0.2 / 4, true); p.update(0.15, true); slow.push(p.lift); }
    p.onLand = real; return { high, slow, lands, eye: g.camera.position.y };
  });
  const top = Math.max(...hop.high);
  assert.ok(top > 0.55 && top < 0.7, `up ${top}`);
  assert.equal(hop.high.at(-1), 0, 'and back down'); assert.equal(hop.lands, 2, 'pressing again in the air is not a second jump');
  assert.ok(Math.max(...hop.slow) <= top + 0.01 && hop.slow.at(-1) === 0, `no higher at 5 FPS: ${hop.slow}`);
  const jumped = async () => { await kb.press('Space'); return until(() => !window.__game.player.grounded, null, 1500).then(() => true, () => false); };
  assert.ok(await jumped(), 'Space jumps'); await until(() => window.__game.player.grounded);
  await kb.press('Tab'); await kb.press('Space'); await frames(); assert.ok(await G(() => window.__game.player.grounded), 'not with the phone up'); await kb.press('Tab'); await frames();
  assert.ok(await G(() => window.__game.player.grounded), 'nor after putting it away');
  // Sprint-jumping at every wall and piece of furniture never gets you into one
  const inside = await G(() => {
    const g = window.__game, p = g.player, c = g.city.colliders; let bad = 0;
    for (let k = 0; k < 40; k++) { p.place({ x: -22, z: -11, yaw: k * 0.157, pitch: 0 }); g.input.keys.add('KeyW'); g.input.keys.add('ShiftLeft'); for (let i = 0; i < 90; i++) { p.jump(); p.update(1 / 60, true); if (c.boxes.some((b) => b.enabled && c.overlaps(p.x, p.z, 0.2, b))) bad++; } }
    g.input.keys.clear(); return bad;
  });
  assert.equal(inside, 0);
  log('Space jumps once, 0.6 m, the same at any frame rate, never through anything or with a panel up');

  // ---- The mouse ----
  await place(-22, -11);
  await page.mouse.click(480, 200); await until(() => window.__game.input.locked, null, 4000);
  for (let i = 0; i < 5; i++) { await kb.press('Tab'); await frames(); await kb.press('Tab'); await until(() => window.__game.input.locked, null, 4000); }
  await kb.down('KeyW'); await kb.press('Tab'); await kb.up('KeyW'); await kb.press('Tab'); await frames(3);
  assert.equal(await G(() => window.__game.input.keys.size), 0, 'nothing left pressed');
  await kb.press('KeyB'); await until(() => window.__game.builder.on); assert.equal(await G(() => window.__game.input.locked), false);
  await kb.press('KeyB'); await until(() => window.__game.input.locked, null, 4000);
  log('the mouse comes back by itself after the phone and the building view');

  // ---- The first shift from above ----
  await kb.press('KeyB'); await still();
  const goal = () => G(() => { const g = window.__game; return [g.state.step, g.state.objective().text]; });
  assert.match(await page.locator('.build-what p').innerText(), /grow light/);
  await page.locator('.stock-item', { hasText: 'Grow light' }).click();
  await page.mouse.move(...await spot(-22, -11.6)); await frames(3);
  assert.equal(await G(() => window.__game.placement.front.visible), false, 'a light looks the same from both sides');
  await page.mouse.click(...await spot(-22, -11.6)); await frames(3);
  assert.equal((await goal())[0], 1); assert.match(await page.locator('.build-what p').innerText(), /pot under/);
  await page.locator('.stock-item', { hasText: 'Pot' }).click();
  const ring = await G(() => { const s = window.__game.state; const f = s.freeSlots(s.lights[0])[0]; return [f.x, f.z]; });
  await page.mouse.click(...await spot(...ring)); await frames(3);
  assert.deepEqual([(await goal())[0], /Plant a seed/.test((await goal())[1])], [2, true]);
  await page.locator('.stock-item', { hasText: 'Pot' }).click();
  const ring2 = await G(() => { const s = window.__game.state; const f = s.freeSlots(s.lights[0])[0]; return [f.x, f.z]; });
  await page.mouse.click(...await spot(...ring2)); await frames(3);
  assert.equal((await goal())[0], 2, 'extra pots change nothing');
  log('light and pot from above tick off the same steps');

  // ---- Overlays, buttons and the meter ----
  const couch = await G(() => { const i = window.__game.state.placed.find((p) => p.type === 'couch'); return [i.x, i.z, i.id]; });
  await page.mouse.move(...await spot(couch[0], couch[1])); await until((id) => window.__game.builder.hover === id, couch[2]);
  const placedAt = () => G(() => JSON.stringify(window.__game.state.placed));
  const stood = await placedAt();
  for (const name of ['Turn right', 'Turn left', 'Zoom in', 'Zoom out', 'Whole room']) {
    await page.locator(`.viewtools button[title^="${name}"]`).click(); await frames(2);
    assert.deepEqual(await G(() => [window.__game.builder.hover, window.__game.builder.hoverSpots.count, !!window.__game.placement.active]), [null, 0, false], `${name} picks nothing`);
    await still(); assert.equal(await G(() => window.__game.builder.hover), null, 'even once the room has turned under it');
  }
  assert.equal(await page.locator('.build-tag').isVisible(), false);
  assert.equal(await placedAt(), stood);
  await still();
  await page.mouse.click(...await spot(couch[0], couch[1])); await frames(3);
  const facing = async () => G(() => { const f = window.__game.placement.front; const m = f.children[0].getWorldPosition(f.position.clone()); return [f.visible, Math.round((m.x - f.position.x) * 100), Math.round((m.z - f.position.z) * 100)]; });
  const turns = []; for (let i = 0; i < 4; i++) { turns.push(await facing()); await snap(`front-${i}`); await kb.press('KeyR'); await frames(2); }
  assert.ok(turns.every((t) => t[0])); assert.equal(new Set(turns.map((t) => `${Math.sign(t[1])},${Math.sign(t[2])}`)).size, 4, 'the arrow turns with it');
  await kb.press('Escape'); await frames(2); assert.equal(await G(() => window.__game.placement.front.visible), false);

  await G(() => { const { state } = window.__game; state.data.stored.barrel = 1; state.changed('layout'); state.changed(); });
  await page.locator('.stock-item', { hasText: 'Water barrel' }).click();
  const pots = await G(() => window.__game.state.lights.map((p) => [p.x + 1.1, p.z]));
  await page.mouse.move(...await spot(pots[0][0], pots[0][1])); await frames(4); await snap('barrel-near');
  const cover = () => G(() => { const z = window.__game.zones ?? window.__game.greenhouse.zones; const n = (mat) => z.floor.children.filter((m) => m.material === mat).length; return [n(z.mats.rim), n(z.mats.wet), n(z.mats.dry)]; });
  const near = await cover(); assert.deepEqual([near[0], near[2]], [1, 0]); assert.ok(near[1] >= 2, `marks what it reaches: ${near}`);
  assert.match(await page.locator('.build-tag').innerText(), /Reaches 3 of 3 plant spots, 2 of 2 pots/);
  await page.mouse.move(...await spot(-26, -14)); await frames(4); await snap('barrel-far');
  const far = await cover(); assert.ok(far[2] > 0, `and what it misses: ${far}`);
  await kb.press('Escape'); await frames(2);

  const meter = () => G(() => { const [used, total, free] = document.querySelector('.space span').textContent.match(/\d+/g).map(Number); const w = document.querySelector('.gauge').getBoundingClientRect().width; return { used, total, free, bar: [...document.querySelectorAll('.gauge i')].reduce((n, i) => n + i.getBoundingClientRect().width, 0) / w }; });
  const m = await meter(); assert.equal(m.used + m.free, m.total); assert.ok(Math.abs(m.bar - m.used / m.total) < 0.01, JSON.stringify(m));
  await page.locator('.stock-item', { hasText: 'Water barrel' }).click(); await page.mouse.move(...await spot(pots[0][0], pots[0][1])); await frames(4);
  const m2 = await meter(); assert.equal(m2.used, m.used + 1); assert.ok(Math.abs(m2.bar - m2.used / m2.total) < 0.01, 'the bar and the words agree while you carry something too');
  await kb.press('Escape'); await kb.press('KeyB'); await until(() => !window.__game.builder.on);
  log('front arrow, barrel coverage, meter, and buttons that only press buttons');

  // In first person too
  await place(-23.6, -11, 0.9, -0.5);
  await G((id) => { const g = window.__game; g.startPlacing('couch', id); }, couch[2]); await frames(3); await snap('front-walking');
  assert.ok((await facing())[0]); await kb.press('KeyR'); await frames(2); await kb.press('KeyF'); await frames(2);

  // ---- Out and about ----
  await place(-5, 0); await frames(3);
  const [to, door] = await G(() => { const g = window.__game; return [g.target('item:1'), g.places.home.at()]; });
  assert.ok(Math.hypot(to.x - door.x, to.z - door.z) < 0.01, 'the marker goes to your front door');
  await kb.press('Tab'); await page.click('.side:has-text("Character")');
  assert.ok(await page.locator('.rearrange button').isDisabled()); assert.match(await page.locator('.rearrange').innerText(), /not home/);
  await page.locator('.rearrange button').click({ force: true }).catch(() => {});
  assert.deepEqual(await G(() => [window.__game.panels.kind, window.__game.builder.on]), ['phone', false], 'and the phone stays up'); await snap('phone-outside');
  await kb.press('Tab'); await frames(2);
  log('outside: the way home is the door, and rearranging waits until you are in');

  // ---- Nothing piles up ----
  const load = await G(async () => {
    const g = window.__game, { state } = g, d = state.data; const wait = (n) => new Promise((r) => { const f = () => (n-- ? requestAnimationFrame(f) : r()); f(); });
    const draws = async () => { g.player.place({ x: 0.2, z: 11.4, yaw: 0.9, pitch: 0 }); await wait(8); let least = 1e9; for (let i = 0; i < 24; i++) { await wait(1); least = Math.min(least, g.renderer.info.render.calls); } return least; }; // the odd frame redraws shadows too
    g.governor.feed = () => null; d.clock.minutes = 960;
    const mem = () => ({ ...g.renderer.info.memory });
    const bare = await draws();
    d.lights = 1; for (const [x, z] of [[-24, -14]]) state.place('light', x, z, 0);
    d.pots = 8; for (const l of state.lights) for (const f of state.freeSlots(l)) state.place('pot', f.x, f.z);
    for (const p of state.pots) if (!p.plant) p.plant = { strain: 'midnight', grown: 60, water: 1, watered: true, dried: false }; state.changed('layout'); state.changed();
    const full = await draws();
    g.player.place({ x: -22, z: -10, yaw: 0, pitch: 0 }); await wait(8);
    const box = state.placed.find((p) => p.type === 'lamp'); const at = [box.x, box.z, box.rot];
    const moves = async (n) => { for (let i = 0; i < n; i++) { state.move(box.id, at[0] + (i % 2 ? 0 : 0.6), at[1], at[2]); await wait(1); } await wait(4); return mem(); };
    const [a, b] = [await moves(4), await moves(24)];
    d.bags.porch.plain = 300; const sales = async (n) => { for (let i = 0; i < n; i++) { d.customers.dez.appetite = 12; g.player.place({ x: 0.2, z: 11.6, yaw: Math.PI, pitch: 0 }); g.sell('dez', state.bestCart('dez')); for (let k = 0; k < 400 && g.panels.kind !== 'receipt'; k++) await wait(1); await wait(2); g.closePanel(); await wait(2); } return mem(); };
    const [c, e] = [await sales(2), await sales(4)];
    return { bare, full, a, b, c, e, kids: g.scene.children.length };
  });
  assert.ok(load.full <= load.bare + 3, `furniture behind a wall costs nothing from the street: ${load.bare} → ${load.full}`);
  assert.deepEqual(load.a, load.b, 'moving furniture'); assert.deepEqual(load.c, load.e, 'selling');
  log(`street draws ${load.bare} bare, ${load.full} furnished; ${load.b.geometries} shapes before and after 24 moves, ${load.e.geometries} after 6 sales`);

  // ---- Quick clicks while harvesting, at a few frames a second ----
  for (const lag of [0, 260]) {
    await G(() => { const g = window.__game, s = g.state; g.panels.open && g.closePanel(); const p = s.pots[0]; p.plant = { strain: 'midnight', grown: 999, water: 1, watered: true, dried: false }; s.changed(); g.player.place({ x: p.x + 1.1, z: p.z + 0.5, yaw: 0, pitch: 0 }); });
    await frames(3);
    await G(() => { const g = window.__game; g.input.unlock(); g.usePot(g.state.pots[0]); });
    await until(() => window.__game.jobs.job?.t > 0.5 && !window.__game.input.locked, null, 8000);
    // Every frame takes this much longer, like a slow machine
    await G((ms) => { const g = window.__game; g.realFrame ??= g.frame; g.frame = function (...a) { const t = performance.now(); while (performance.now() - t < ms); return g.realFrame.apply(this, a); }; g.renderer.setAnimationLoop((n) => g.frame(n)); }, lag);
    const left = () => G(() => window.__game.jobs.job?.rules.left.size ?? 0);
    const count = await left(); let clicks = 0;
    while (await left() > 1) {
      const n = await left();
      const [x, y] = await G(() => { const j = window.__game.jobs; const i = [...j.job.rules.left][0]; const p = j.onScreen(j.job.buds[i].home); return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight]; });
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up(); clicks++; // over before the next frame starts
      await until((n) => (window.__game.jobs.job?.rules.left.size ?? 0) < n, n, 3000).catch(() => assert.fail(`click ${clicks} did nothing at ${lag} ms a frame`));
    }
    assert.ok(clicks <= count - 1, `one click a bud: ${clicks} for ${count - 1}`);
    await G(() => { const g = window.__game; g.frame = g.realFrame; g.renderer.setAnimationLoop((n) => g.frame(n)); g.jobs.cancel(); });
    await frames(3);
  }
  log('every quick click on a bud cuts it, fast or slow');

  assert.deepEqual(errors, []);
  log('MOVES OK');
} catch (e) {
  await page.screenshot({ path: process.env.SHOT ?? 'moves-failure.png' }).catch(() => {});
  console.error(e, errors);
  process.exitCode = 1;
} finally {
  await close();
}
