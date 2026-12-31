// One evening, by hand: Night Watch, 3 AM, the walk home, the bed, the levels. Then the storage cabinet, pins and the map.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { makeBot } from './bot.mjs';
import { ware } from './browser.mjs';

// node tests/shift.mjs [folder for pictures] [evening|storage]: both halves, or one of them
const part = process.argv[3] ?? '';
const bot = await makeBot(part === 'storage' ? 5262 : 5261);
const { page, kb, G, data, log, walk, use, choose, frames, until, creep, carry, putDown, errors, close } = bot;
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const picture = async (name, size) => { if (!shots) return; if (size) await page.setViewportSize({ width: 1280, height: 720 }); await frames(); await page.screenshot({ path: `${shots}/${name}.png` }); if (size) await page.setViewportSize({ width: 640, height: 360 }); };
const saved = () => G(() => JSON.parse(localStorage.getItem('2nd-shift/save')));
const clock = () => G(() => window.__game.state.data.clock.minutes);
const reload = async () => { await page.reload(); await page.waitForSelector('body[data-ready]'); await page.click('text=Continue'); await until(() => window.__game.mode === 'play'); await frames(); };
const inPlay = async (after) => { await until(() => window.__game.mode === 'play' && !window.__game.panels.open); assert.deepEqual(await G(() => [window.__game.input.steering, document.documentElement.classList.contains('steering')]), [true, true], `the mouse turns your head and no pointer shows, right after ${after}`); };

async function play() {
  await page.click('text=New game');
  await frames();
  assert.equal(await clock() >= 480 && await clock() < 490, true, 'the first day starts at 8 AM');

  if (part !== 'storage') {
  // ---- Night Watch ----
  assert.deepEqual(await G(() => ['officer1', 'officer2'].map((id) => window.__game.npcs[id].model.root.visible)), [false, false], 'nobody on patrol by day');
  await walk([-20.5, -9.6]); await use('door'); await walk([-20.5, -6.2]);
  await G(() => { window.__game.state.data.clock.minutes = 21 * 60 - 1; });
  await until(() => window.__game.state.isNight);
  await until(() => /Night Watch/.test(document.querySelector('.banner.on')?.innerText ?? ''), null, 5000);
  await until(() => window.__game.npcs.officer1.model.root.visible && window.__game.npcs.officer2.model.root.visible, null, 5000);
  assert.doesNotMatch(await page.locator('body').innerText(), /curfew/i);
  const beat = () => G(() => ['officer1', 'officer2'].map((id) => [window.__game.npcs[id].x, window.__game.npcs[id].z]));
  const b0 = await beat(); await page.waitForTimeout(3000); const b1 = await beat();
  b0.forEach(([x, z], i) => { assert.ok(Math.abs(b1[i][0] - x) > 1, `officer ${i + 1} walks`); assert.equal(b1[i][1], z); });
  // Watch a whole beat go by, sped up: never through a wall, a lamp post or off the pavement
  const bumps = await G(() => {
    const g = window.__game; const far = { x: 999, z: 999 }; const out = [];
    for (const id of ['officer1', 'officer2']) {
      const n = g.npcs[id]; const was = { x: n.x, z: n.z, leg: n.leg }; let turns = 0;
      n.collider.enabled = false;
      for (let i = 0; i < 60 * 260; i++) { const leg = n.leg; n.patrol(1 / 60, far); n.collider.enabled = false; turns += leg !== n.leg; const p = { x: n.x, z: n.z }; if (i % 10 === 0) { g.city.colliders.resolve(p, 0.25); if (Math.hypot(p.x - n.x, p.z - n.z) > 0.02) out.push(`bump: ${id} ${n.x.toFixed(1)},${n.z.toFixed(1)}`); } }
      n.collider.enabled = true; out.push(`${id} turned ${turns} times`); Object.assign(n, was); n.place();
    }
    return [...new Set(out)];
  });
  assert.deepEqual(bumps.filter((b) => /bump/.test(b)), []); assert.ok(bumps.every((b) => Number(/turned (\d+)/.exec(b)[1]) >= 4), bumps.join());
  // Say hello
  await G(() => { const g = window.__game, n = g.npcs.officer1; g.player.place({ x: n.x - 1.5, z: n.z, yaw: -Math.PI / 2, pitch: 0 }); });
  await use('officer1', 'dialog'); assert.match(await page.locator('.card').innerText(), /Pell/);
  await picture('1-officer', true);
  await kb.press('KeyE'); await inPlay('talking to an officer');
  log('Night Watch: banner at 9 PM, two officers walking, one of them talks');

  // ---- 3 AM ----
  await G(() => { const g = window.__game, d = g.state.data; d.clock.minutes = 178; d.xp = 0; for (let i = 0; i < 5; i++) { const o = { id: d.orders.nextId++, who: 'nadine', strain: 'kush', qty: 10, unit: 4, taken: true, left: 100, time: 200, line: 0, more: false }; d.orders.list.push(o); d.bags.kush += 10; g.state.orders.deliver(o.id); } g.player.place({ x: -20.5, z: -6.2, yaw: 0, pitch: 0 }); });
  const pending = (await data()).shift;
  assert.ok(pending.xp > 200); assert.equal((await data()).xp, 0);
  await until(() => window.__game.state.shiftOver, null, 20000);
  await until(() => /End of Shift/.test(document.querySelector('.banner.on')?.innerText ?? ''), null, 5000);
  await picture('2-three-am', true);
  assert.equal(await clock(), 180);
  const day = (await data()).clock.day;
  await page.waitForTimeout(4000);
  assert.deepEqual((await data()).clock, { day, minutes: 180 }, 'the clock holds at 3:00');
  assert.match(await page.locator('.goal, .objective').first().innerText(), /bed|sleep/i);
  assert.match(await page.locator('.period').innerText(), /8:00 AM/);
  await reload();
  assert.deepEqual([(await data()).clock, (await data()).shift.xp], [{ day, minutes: 180 }, pending.xp], 'still 3 AM after a reload, XP still waiting');
  if (await G(() => !window.__game.city.apartment.door.open)) { await walk([-20.5, -6.9]); await use('door'); }
  await walk([-20.5, -9.6], [-22.4, -11.2]); // home on foot
  await G(() => window.__game.player.place({ x: -24.4, z: -12.9, yaw: 0, pitch: 0 }));
  await use('bed', 'dialog'); assert.match(await page.locator('.card').innerText(), new RegExp(`8:00 AM[\\s\\S]*${pending.xp} XP`));
  await choose('Stay up'); await inPlay('staying up'); assert.equal((await data()).shift.xp, pending.xp);
  await use('bed', 'dialog');
  await page.locator('.choice').first().evaluate((b) => { for (let i = 0; i < 12; i++) { b.click(); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1' })); window.__game.sleep(); } });
  await until(() => window.__game.panels.kind === 'summary');
  let d = await data();
  assert.deepEqual([d.clock.day, Math.floor(d.clock.minutes), d.xp, d.shift.xp], [day + 1, 480, pending.xp, 0], 'one night, paid once');
  const s = await saved(); assert.deepEqual([s.xp, s.shift.xp, s.clock.day], [pending.xp, 0, day + 1], 'already in the save while the summary is up');
  await until((n) => document.querySelector('.shift-end .leveling span')?.textContent.includes(' of '), null, 8000);
  const card = await page.locator('.shift-end').innerText();
  const level = await G(() => window.__game.state.level.level);
  assert.ok(level >= 3, `several levels at once: ${level}`);
  for (const re of [/Deliveries\s*5/, new RegExp(`Earned\\s*\\$${pending.earned}`), new RegExp(`\\+${pending.xp}`), new RegExp(`Level 1 to level ${level}`), new RegExp(`XP to level ${level + 1}`)]) assert.match(card, re);
  await picture('3-summary', true);
  await kb.press('KeyE'); await inPlay('the summary');
  await use('bed', 'dialog'); await choose('Sleep until'); await until(() => window.__game.panels.kind === 'summary'); await kb.press('KeyE');
  await reload();
  assert.deepEqual([(await data()).xp, (await data()).clock.day], [pending.xp, day + 2], 'the bed again and a reload: not a point more');
  await kb.press('Tab'); await page.click('.side:has-text("Character")');
  assert.match(await page.locator('.leveling').innerText(), new RegExp(`Level ${level}`));
  await picture('4-character', true);
  await kb.press('Tab'); await inPlay('the phone');
  log(`3 AM: clock stops, walk home, sleep, level 1 to ${level}, never paid twice`);

  }
  if (part === 'evening') { assert.deepEqual(errors, []); log('EVENING OK'); return; }

  // ---- The cabinet ----
  await G(() => { const g = window.__game; g.state.data.money = 200; g.player.place({ x: 1.5, z: -12.4, yaw: 0, pitch: 0 }); });
  await use('pilar', 'shop'); await (await ware(page, 'Storage cabinet')).click(); await kb.press('Escape'); await inPlay('the shop, by Escape');
  await G(() => window.__game.player.place({ x: -22.4, z: -11.2, yaw: 0, pitch: 0 }));
  await creep(-22.4, -11.2, 0.3); await carry('cabinet', -22.4, -13.0); await putDown(-22.4, -13.0);
  const cab = await G(() => window.__game.state.placed.find((p) => p.type === 'cabinet')?.id); assert.ok(cab, 'standing in the room');
  await G(() => { const d = window.__game.state.data; Object.assign(d.seeds, { kush: 7, couch: 4 }); d.buds.kush = 9; d.bags.kush = 13; window.__game.state.changed(); });
  const id = `item:${cab}`;
  await use(id, 'stash');
  const box = async (side, i) => { const b = await page.locator(`.stash .hot[data-side="${side}"][data-slot="${i}"]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const at = (thing) => G((t) => window.__game.state.data.bar.slots.findIndex((q) => q?.id === t), thing);
  const drag = async (a, b) => { await page.mouse.move(...await box(...a)); await page.mouse.down(); await page.mouse.move(...await box(...b), { steps: 5 }); await page.mouse.up(); await frames(); };
  const inside = () => G(() => window.__game.state.data.properties.apartment.storage.map((q) => q && `${q.id}x${q.n}`));
  const own = () => G(() => { const { data: q } = window.__game.state; const t = {}; for (const x of [...q.bar.slots, ...q.properties.apartment.storage]) if (x) t[x.id] = (t[x.id] ?? 0) + x.n; return JSON.stringify(Object.entries(t).sort()); });
  assert.equal(await page.locator('.stash .hot[data-side="store"]').count(), 20); assert.equal(await page.locator('.stash .hot[data-side="bar"]').count(), 10);
  const mine = await own();
  await drag(['bar', await at('bag:kush')], ['store', 7]); assert.equal((await inside())[7], 'bag:kushx13');
  await page.mouse.click(...await box('store', 7), { button: 'right' }); await frames(); assert.deepEqual((await inside()).filter(Boolean).sort(), ['bag:kushx6', 'bag:kushx7'], 'split');
  await drag(['store', (await inside()).indexOf('bag:kushx6')], ['store', 7]); assert.equal((await inside())[7], 'bag:kushx13', 'combined');
  await kb.down('Shift'); await page.mouse.click(...await box('bar', await at('seed:couch'))); await kb.up('Shift'); await frames(); assert.ok((await inside()).includes('seed:couchx4'), 'shift-click');
  await page.mouse.dblclick(...await box('bar', await at('bud:kush'))); await frames(); assert.ok((await inside()).includes('bud:kushx9'), 'double-click');
  await drag(['bar', await at('can')], ['store', 12]); assert.equal((await inside())[12], null, 'tools stay with you');
  assert.equal(await own(), mine);
  await picture('5-cabinet', true);
  // Let go of everything halfway through a drag
  await page.mouse.move(...await box('store', 7)); await page.mouse.down(); await page.mouse.move(...await box('store', 15), { steps: 4 }); await kb.press('Escape'); await page.mouse.up(); await inPlay('the cabinet, mid-drag, by Escape');
  assert.equal(await own(), mine, 'cancelled: nothing moved, nothing lost'); assert.equal((await inside())[7], 'bag:kushx13');
  const was = await inside();
  await reload(); assert.deepEqual(await inside(), was); assert.equal(await own(), mine);
  // Move it in building mode with everything in it
  await kb.press('KeyB'); await frames();
  assert.ok(await G((i) => { const s2 = window.__game.state, it = s2.item(i); const r = s2.move(i, it.x + 1.2, it.z + 0.6, 0); return r.ok || r.reason; }, await G(() => window.__game.state.placed.find((p) => p.type === 'cabinet').id)));
  await kb.press('KeyB'); await inPlay('building mode'); assert.deepEqual(await inside(), was);
  await kb.press('KeyB'); await frames(); await kb.press('Escape'); await until(() => !window.__game.builder.on); 
  log('cabinet: bought, placed, drag, split, combine, shift-click, double-click, cancel, reload, moved full');

  // ---- Pins and the map ----
  await G(() => { const g = window.__game, q = g.state.data; q.stats.harvested = 9; q.steps = 255; q.orders.list = [{ id: 900, who: 'nadine', strain: 'kush', qty: 30, unit: 4, taken: true, left: 400, time: 500, line: 0, more: false }]; g.state.changed(); });
  if (await G(() => window.__game.mode === 'pause')) await page.click('text=Resume');
  await G(() => { const g = window.__game; g.openPanel(() => g.phone.open('phone', 'journal')); });
  const pin = page.locator('.goals li').last(); const what = (await pin.locator('span').first().innerText()).trim();
  await pin.locator('.pin').click(); await frames(); assert.equal(await page.locator('.goals .pin[aria-pressed=true]').count(), 1);
  await picture('6-journal', true);
  await kb.press('Tab'); await frames();
  assert.match(await page.locator('.goal, .objective').first().innerText(), /Pinned/i); assert.ok((await page.locator('.goal, .objective').first().innerText()).includes(what.slice(0, 20)));
  await G(() => window.__game.state.pin(null)); await frames(); assert.equal(await G(() => window.__game.state.objective().id), 'order:nadine', 'an order in hand comes before chores');
  await G(() => { const g = window.__game; g.openPanel(() => g.phone.open('phone', 'deliveries')); });
  await page.click('button:has-text("Show on map")'); await frames();
  assert.equal(await G(() => window.__game.phone.app), 'map'); assert.equal(await page.locator('.places button[aria-pressed=true]').count(), 1); assert.match(await page.locator('.places button[aria-pressed=true]').innerText(), /Nadine/);
  await picture('7-map', true);
  await kb.press('Tab'); await frames(); assert.match(await page.locator('.compass p').innerText(), /Marigold/, 'the compass names her building'); assert.ok(await G(() => { const g = window.__game, to = g.places[g.waypoint].at(); return Math.hypot(g.marker.position.x - to.x, g.marker.position.z - to.z) < 1; }), 'and the marker stands there');
  assert.deepEqual(errors, []);
  log('SHIFT OK');
}

try {
  await play();
} catch (e) {
  await page.screenshot({ path: process.env.SHOT ?? 'shift-failure.png' }).catch(() => {});
  console.error(e, errors);
  process.exitCode = 1;
} finally {
  await close();
}
