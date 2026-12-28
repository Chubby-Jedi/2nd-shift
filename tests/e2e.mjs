// Plays the game with real key presses and mouse movement: produce, collect, sell, rebuy, upgrade, save, reload.
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';

const { page, errors, close } = await launch(5192);
const kb = page.keyboard;
const G = (fn, arg) => page.evaluate(fn, arg);
const data = () => G(() => structuredClone(window.__game.state.data));
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(5), ...a);
const t0 = Date.now();
let cursor = [320, 180];

async function mouse(dx, dy) {
  while (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
    const sx = Math.max(-150, Math.min(150, dx));
    const sy = Math.max(-80, Math.min(80, dy));
    if (cursor[0] + sx < 5 || cursor[0] + sx > 635 || cursor[1] + sy < 5 || cursor[1] + sy > 355) {
      // Recenter without the game seeing it, as a real mouse has no edges under pointer lock.
      cursor = [320, 180];
      await G(() => { window.__game.settings.sensitivity = 0; });
      await page.mouse.move(...cursor);
      await frames();
      await G(() => { window.__game.settings.sensitivity = 1; });
    }
    cursor = [cursor[0] + sx, cursor[1] + sy];
    await page.mouse.move(...cursor);
    dx -= sx; dy -= sy;
  }
}
// Mouse input is applied on the next rendered frame, so wait for it before measuring again.
const frames = () => G(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))); }));
async function face(x, z, y = null) {
  for (let i = 0; i < 6; i++) {
    const [dyaw, dpitch] = await G(([tx, tz, ty]) => {
      const p = window.__game.player;
      const c = window.__game.camera.position;
      let d = Math.atan2(-(tx - p.x), -(tz - p.z)) - p.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const pitch = ty === null ? 0 : Math.atan2(ty - c.y, Math.hypot(tx - p.x, tz - p.z));
      return [d, pitch - p.pitch];
    }, [x, z, y]);
    if (Math.abs(dyaw) < 0.02 && Math.abs(dpitch) < 0.03) return;
    await mouse(-dyaw / 0.0022, -dpitch / 0.0022);
    await frames();
  }
}
async function walk(...points) {
  for (const [x, z] of points) {
    await face(x, z);
    await kb.down('ShiftLeft'); await kb.down('KeyW');
    const from = Date.now();
    for (;;) {
      const [d, p, off] = await G(([tx, tz]) => {
        const q = window.__game.player;
        const a = Math.atan2(-(tx - q.x), -(tz - q.z)) - q.yaw;
        return [Math.hypot(tx - q.x, tz - q.z), [q.x, q.z], Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))];
      }, [x, z]);
      if (d < 0.7) break;
      if (Date.now() - from > 45000) throw new Error(`stuck at ${p} heading for ${x},${z}`);
      if (d < 3) await kb.up('ShiftLeft');
      if (off > 0.12) { // stop and turn, or it runs wide at low frame rates
        await kb.up('KeyW');
        await face(x, z);
        await kb.down('KeyW');
      }
    }
    await kb.up('KeyW'); await kb.up('ShiftLeft');
  }
}
async function use(id, kind) {
  const pos = await G((i) => { const p = window.__game.interactions.items.find((n) => n.id === i).pos; return [p.x, p.z, p.y]; }, id);
  await face(...pos);
  await page.waitForFunction((i) => window.__game.interactions.current?.id === i, id, { timeout: 5000 });
  await kb.press('KeyE');
  if (kind) await page.waitForFunction((k) => window.__game.panels.kind === k, kind, { timeout: 5000 });
}
const choose = async (text) => page.locator('.choice', { hasText: text }).click();

const BENCH = [-20.3, -12.2];
const homeFromCourt = [[0.6, -5], [-20.5, -6.2], [-20.5, -9.2], BENCH];

async function batch() {
  await use('station', 'station');
  await kb.press('KeyE');
  await page.waitForFunction(() => window.__game.panels.kind === 'tuning');
  for (let i = 0; i < 3; i++) {
    await page.waitForFunction((n) => { const t = window.__game.panels.tuner; return t.hits.length === n && t.t > 0.05 && Math.abs(t.needle - t.center) < t.zone * 0.5; }, i, { polling: 'raf' });
    await kb.press('KeyE');
  }
  await page.waitForFunction(() => window.__game.state.data.station.status === 'running');
  await kb.press('Escape');
  await page.waitForFunction(() => window.__game.state.data.station.status === 'ready', null, { timeout: 60000 });
  await use('station');
  await page.waitForFunction(() => window.__game.state.data.station.status === 'idle');
  const h = (await data()).hum;
  log('batch collected, pockets:', JSON.stringify(h));
}
async function sell() {
  await use('dez', 'dialog');
  const before = (await data()).money;
  await choose('Sell all');
  const d = await data();
  assert.ok(d.money > before);
  assert.equal(d.hum.flat + d.hum.clean + d.hum.resonant, 0);
  log(`sold to Dez: $${before} -> $${d.money}`);
  await choose('Leave');
}

try {
  await page.click('text=New game');
  await page.waitForTimeout(400);
  log('fps:', await G(() => new Promise((r) => { let n = 0; const s = performance.now(); const f = () => { n++; performance.now() - s > 1000 ? r(n) : requestAnimationFrame(f); }; f(); })));
  log('pointer lock:', await G(() => window.__game.input.locked));
  let d = await data();
  assert.deepEqual([d.money, d.jars], [20, 2]);

  // A shut door really is shut
  await face(-20.5, -8);
  await walk([-20.5, -9.2]);
  await face(-20.5, 0);
  await kb.down('KeyW'); await page.waitForTimeout(1200); await kb.up('KeyW');
  assert.ok(await G(() => window.__game.player.z) < -8.4, 'walked through the closed door');
  log('closed door blocks the player');
  await walk(BENCH);

  await batch();
  await kb.press('Tab');
  await page.waitForFunction(() => window.__game.panels.kind === 'inventory');
  await kb.press('Tab');
  assert.equal(await G(() => window.__game.panels.open), false);
  log('inventory opens and closes on Tab');

  await walk([-20.5, -9.6]);
  await use('door');
  await walk(...homeFromCourt.slice(0, 2).reverse(), [0.4, 11.2]);
  await sell();

  let trips = 0;
  while ((await data()).station.level === 0) {
    assert.ok(++trips <= 6, 'upgrade took too many trips');
    await walk([0.6, -5], [-1, -6.2], [-1, -9.5], [1.5, -12.4]);
    await use('pilar', 'dialog');
    d = await data();
    const n = Math.min(4, Math.floor(d.money / 4));
    await page.locator('.choice:not(:disabled)', { hasText: `Buy ${n} jar` }).first().click();
    assert.equal((await data()).money, d.money - n * 4);
    log(`bought ${n} jars, $${(await data()).money} left`);
    await choose('Leave');
    await walk([-1, -9.5], [-1, -6.2], [-20.5, -6.2], [-20.5, -9.2], BENCH);
    while ((await data()).jars > 0) await batch();
    await walk([-20.5, -9.2], [-20.5, -6.2], [0.6, -5], [0.4, 11.2]);
    await sell();
    if ((await data()).money >= 70) {
      await walk(...homeFromCourt);
      await use('station', 'station');
      const cash = (await data()).money;
      await page.click('text=Upgrade $70');
      d = await data();
      assert.deepEqual([d.station.level, d.money], [1, cash - 70]);
      log(`UPGRADED after ${trips} supply run(s), $${d.money} left`);
      await kb.press('Escape');
    }
  }

  // Pause freezes time, and everything survives a reload
  await kb.press('Escape');
  await page.waitForFunction(() => window.__game.mode === 'pause');
  const c1 = (await data()).clock.minutes;
  await page.waitForTimeout(500);
  assert.equal((await data()).clock.minutes, c1);
  await page.click('text=Save game');
  const before = await data();
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await page.click('text=Continue');
  const after = await data();
  for (const k of ['money', 'jars', 'hum', 'station', 'stats']) assert.deepEqual(after[k], before[k]);
  assert.ok(Math.hypot(after.player.x - before.player.x, after.player.z - before.player.z) < 0.05);
  log('pause, save, reload and continue all match');

  // Sleep
  await walk([-24.4, -12.9]);
  await use('bed', 'dialog');
  await choose('Sleep until');
  await page.waitForFunction((day) => window.__game.state.data.clock.day > day, after.clock.day);
  assert.ok(Math.abs((await data()).clock.minutes - 960) < 20);
  log('slept to the next 4 PM');
  assert.deepEqual(errors, []);
  log('FULL LOOP OK');
} catch (e) {
  await page.screenshot({ path: process.env.SHOT ?? 'e2e-failure.png' }).catch(() => {});
  console.error(e, errors);
  process.exitCode = 1;
} finally {
  await close();
}
