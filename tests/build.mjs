// Rearranges the apartment with a real mouse in the building view, then checks it survives a reload.
// Pass a folder to also save pictures of each step: node tests/build.mjs shots
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { launch } from './browser.mjs';

const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const { page, errors, close } = await launch(5197, shots ? { width: 1120, height: 700 } : { width: 800, height: 500 });
const kb = page.keyboard;
const G = (fn, arg) => page.evaluate(fn, arg);
const frames = () => G(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))); }));
const snapShot = async (name) => { // the nicer graphics are slow without a graphics card, so only for the picture
  if (!shots) return;
  await G(() => window.__game.setSetting('quality', 'medium'));
  await frames();
  await page.screenshot({ path: `${shots}/${name}.png` });
  await G(() => window.__game.setSetting('quality', 'low'));
  await frames();
};
const room = () => G(() => { const s = window.__game.state; return s.onGrid().map((i) => ({ ...i })).sort((a, b) => a.type.localeCompare(b.type) || a.col - b.col || a.row - b.row); });
const one = async (type) => (await room()).find((i) => i.type === type);
const active = () => G(() => { const a = window.__game.placement.active; return a && { type: a.type, col: a.col, row: a.row, rot: a.rot, ok: a.ok, why: a.why }; });
/** Point the mouse at a floor position given in squares from the back left corner. */
async function point(col, row, height = 0) {
  const at = await G(([c, r, h]) => {
    const g = window.__game;
    g.builder.look();
    const v = g.camera.position.clone().set(g.state.plan.x + c * 0.6, g.state.plan.floor + h, g.state.plan.z + r * 0.6).project(g.camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  }, [col, row, height]);
  await page.mouse.move(...at);
  await frames();
}
const click = async () => { await page.mouse.down(); await page.mouse.up(); await frames(); };
async function pick(type, col, row, height) {
  await point(col, row, height);
  await click();
  assert.equal((await active())?.type, type, `could not pick up the ${type}`);
}

try {
  await page.click('text=New game');
  await frames();
  await snapShot('1-normal-play');
  await kb.press('KeyB');
  await frames();
  assert.equal(await G(() => window.__game.builder.on && window.__game.builder.group.visible && !window.__game.input.locked), true);
  await snapShot('2-building-view');

  // The whole floor is on screen, clear of the bar
  const corners = await G(() => {
    const g = window.__game;
    const top = g.bar.node.getBoundingClientRect().top;
    return [[0, 0], [16, 0], [0, 12], [16, 12]].map(([c, r]) => { const v = g.camera.position.clone().set(g.state.plan.x + c * 0.6, g.state.plan.floor, g.state.plan.z + r * 0.6).project(g.camera); return Math.abs(v.x) < 1 && v.y < 1 && ((1 - v.y) / 2) * innerHeight < top; });
  });
  assert.deepEqual(corners, [true, true, true, true], 'part of the room is off screen');

  // Move and turn the couch
  await pick('couch', 5, 11, 0.4);
  await point(10.2, 7);
  await kb.press('KeyR');
  await frames();
  let a = await active();
  assert.deepEqual([a.rot, a.ok], [1, true], a.why);
  await snapShot('3-couch-fits');

  // Refusals: on the bed, off the floor, across the door
  for (const [name, col, row, why] of [['overlap', 2, 3, /bed is in the way/], ['off-floor', 16, 11.4, /on your floor/], ['door', 12, 10.4, /front door/]]) {
    await point(col, row);
    a = await active();
    assert.equal(a.ok, false, name);
    assert.match(a.why, why);
    await click(); // and clicking does nothing
    assert.equal((await active())?.type, 'couch');
    if (name !== 'off-floor') await snapShot(`4-refused-${name}`);
  }
  await point(10.2, 7);
  a = await active();
  await click();
  const couch = await one('couch');
  assert.deepEqual([couch.col, couch.row, couch.rot, await active()], [a.col, a.row, 1, null]);
  console.log('couch moved, turned, and refused three bad spots');

  // Put the lamp away, take it out again somewhere else
  await point(0.5, 10.5, 0.1);
  assert.equal(await G(() => { const g = window.__game; return g.state.item(g.builder.hover)?.type; }), 'lamp');
  await kb.press('KeyX');
  await frames();
  assert.equal(await one('lamp'), undefined);
  await page.locator('.stock-item', { hasText: 'Floor lamp' }).click();
  await point(6.5, 4.5);
  await click();
  const lamp = await one('lamp');
  assert.deepEqual([lamp.col, lamp.row], [6, 4]);

  // Undo all of that a step at a time, then redo it
  const ends = await room();
  await kb.press('Control+KeyZ'); await frames();
  assert.equal(await one('lamp'), undefined, 'undo takes the lamp back out');
  await kb.press('Control+KeyZ'); await kb.press('Control+KeyZ'); await frames();
  const start = await one('couch');
  assert.deepEqual([start.rot, await G(() => window.__game.state.history.canUndo)], [0, false], 'the couch is back where the game started');
  assert.ok(await page.locator('.tool', { hasText: 'Undo' }).isDisabled());
  await page.locator('.tool', { hasText: 'Redo' }).click(); await frames();
  await kb.press('Control+KeyY'); await kb.press('Control+Shift+KeyZ'); await frames();
  assert.deepEqual(await room(), ends, 'redo puts everything back');
  // While carrying, undo only lets go
  await pick('table', 5, 7.5, 0.3);
  await kb.press('Control+KeyZ'); await frames();
  assert.deepEqual([await active(), await room()], [null, ends]);
  console.log('undo and redo');

  // The floor meter counts what you hold, and the label by the mouse says what's wrong
  const free = () => page.locator('.space b').innerText().then(Number);
  const empty = await free();
  await page.locator('.stock-item', { hasText: 'Grow light' }).click();
  await point(10.5, 4); await frames();
  if (!(await active()).ok) { await kb.press('KeyR'); await frames(); }
  assert.equal(await free(), empty - 6, 'a light covers 3 by 2 squares');
  await point(16, 11.4);
  assert.match(await page.locator('.build-tag').innerText(), /on your floor/);
  assert.ok(await G(() => { const p = window.__game.placement; return p.edge.count === 4 && p.active.bad.size > 0 && p.active.bad.size < p.spots.count; }), 'only the squares off the floor are marked bad');
  await kb.press('Escape'); await frames();
  assert.equal(await free(), empty);

  // The workbench moves but can't be put away
  await point(15, 6, 0.9);
  await kb.press('KeyX');
  await frames();
  assert.ok(await one('bench'));

  // Escape cancels a move without touching anything
  const was = await one('table');
  await pick('table', 5, 7.5, 0.3);
  await point(12, 7);
  await kb.press('Escape');
  await frames();
  assert.deepEqual([await one('table'), await active()], [was, null]);

  // A light, and a pot that drops into its tray
  await page.locator('.stock-item', { hasText: 'Grow light' }).click();
  await point(10.5, 4);
  if ((await active()).rot % 2) await kb.press('KeyR');
  await frames();
  await click();
  assert.ok(await one('light'), 'light was refused');
  await page.locator('.stock-item', { hasText: 'Pot' }).click();
  await point(10.5, 4);
  await click();
  assert.equal(await G(() => { const s = window.__game.state; return s.pots.filter((p) => s.lightFor(p)).length; }), 1);
  console.log('lamp stored and replaced, light and pot placed, cancel is clean');

  await kb.press('Escape'); await frames(); // the next pot follows by itself; put it back

  // Camera: pan, turn, tilt, zoom
  const cam = () => G(() => { const b = window.__game.builder; return [b.target.x, b.yaw, b.tilt, b.far]; });
  const c0 = await cam();
  await kb.down('KeyD'); await frames(); await kb.up('KeyD');
  await kb.down('KeyE'); await frames(); await frames(); await kb.up('KeyE');
  await page.mouse.move(400, 160); await page.mouse.down({ button: 'right' }); await page.mouse.move(340, 110, { steps: 4 }); await page.mouse.up({ button: 'right' });
  await page.mouse.wheel(0, -300); await frames();
  (await cam()).forEach((v, i) => assert.ok(Math.abs(v - c0[i]) > 0.01, `camera control ${i} did nothing`));
  assert.equal(await active(), null, 'the camera drag picked something up');
  // The buttons: a quarter turn squares it up again, and the last one brings the whole room back
  await page.click('[aria-label^="Turn right"]'); await page.waitForTimeout(900);
  const square = (await cam())[1] / (Math.PI / 2);
  assert.ok(Math.abs(square - Math.round(square)) < 0.02, `turned to ${square} quarters`);
  await page.click('[aria-label^="Whole room"]'); await page.waitForTimeout(900);
  const whole = (v, i) => (i === 1 ? Math.atan2(Math.sin(v), Math.cos(v)) : v); // once round is home too
  (await cam()).forEach((v, i) => assert.ok(Math.abs(whole(v, i) - whole(c0[i], i)) < 0.05, `camera control ${i} did not come home: ${v}, was ${c0[i]}`));
  // Every corner of the room stays above the bar, all the way round, at any window size
  for (const [width, height] of [[640, 360], [900, 1100], [1914, 910], [1280, 720]]) {
    await page.setViewportSize({ width, height }); await frames(); await frames();
    const cut = await G(() => {
      const g = window.__game, b = g.builder, { plan } = g.state, bad = [], bar = g.bar.node.getBoundingClientRect().top;
      b.recentre(); b.glide(Infinity);
      for (const tilt of [0.7, 1.36, 1.5]) for (let yaw = 0; yaw < 6.3; yaw += 0.3) {
        b.goal.yaw = b.yaw = yaw; b.goal.tilt = b.tilt = tilt; b.glide(0.016); b.look(); g.camera.updateProjectionMatrix();
        for (const c of [0, plan.cols]) for (const r of [0, plan.rows]) for (const up of [0, 2]) {
          const p = g.camera.position.clone().set(plan.x + c * 0.6, plan.floor + up, plan.z + r * 0.6).project(g.camera);
          if (Math.abs(p.x) > 1 || p.y > 1 || ((1 - p.y) / 2) * innerHeight > bar) bad.push([tilt, yaw.toFixed(1), c, r, up]);
        }
      }
      b.goal.yaw = b.yaw = 0; b.recentre(); b.glide(Infinity);
      return bad;
    });
    assert.deepEqual(cut, [], `the room is cut off at ${width}x${height}`);
  }
  await snapShot('5-turned-view');

  // Back to normal: grid gone, camera restored, and you're not stuck inside the couch
  await G(() => { const g = window.__game; const c = g.state.placed.find((p) => p.type === 'couch'); g.player.x = c.x; g.player.z = c.z; });
  await kb.press('KeyB');
  await frames();
  const back = await G(() => { const g = window.__game; return { grid: g.builder.group.visible, spots: g.placement.spots.count + g.placement.edge.count, fov: g.camera.fov, clip: g.renderer.clippingPlanes.length, stuck: g.city.colliders.boxes.some((b) => b.enabled && g.city.colliders.overlaps(g.player.x, g.player.z, 0.3, b)) }; });
  assert.deepEqual(back, { grid: false, spots: 0, fov: 70, clip: 0, stuck: false });

  // Walk into the couch: it's solid where it stands now
  const solid = await G(() => {
    const g = window.__game;
    const c = g.state.placed.find((p) => p.type === 'couch');
    g.player.place({ x: c.x - 1.6, z: c.z, yaw: -Math.PI / 2, pitch: 0 });
    g.player.input.keys.add('KeyW');
    for (let i = 0; i < 60; i++) g.player.update(1 / 30, true);
    g.player.input.clear();
    return c.x - g.player.x;
  });
  assert.ok(solid > 0.7 && solid < 1.0, `stopped ${solid} m from the couch`);
  await G(() => { const g = window.__game; const c = g.state.placed.find((p) => p.type === 'couch'); g.player.place({ x: c.x - 3.4, z: c.z + 2.2, yaw: -1.1, pitch: -0.15 }); });
  await snapShot('6-in-the-room');

  // Save, reload, and everything is where it was
  const before = await room();
  const stored = await G(() => window.__game.state.data.stored);
  await kb.press('Escape');
  await page.click('text=Save game');
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await page.click('text=Continue');
  await frames();
  assert.deepEqual(await room(), before);
  assert.deepEqual(await G(() => window.__game.state.data.stored), stored);
  assert.equal(await G(() => { const s = window.__game.state; return s.pots.filter((p) => s.lightFor(p)).length; }), 1);
  await kb.press('KeyB'); await frames();
  await snapShot('7-after-reload');
  console.log('layout survived a reload, square for square');

  // An irregular floor: same room with a corner and a slab of wall cut out of the plan
  await kb.press('KeyB'); await frames();
  await G(() => {
    const { plan } = window.__game.state;
    for (let r = 0; r < plan.rows; r++) for (let c = 0; c < plan.cols; c++) if ((c < 5 && r > 5) || (c > 12 && r > 7)) plan.cells[r * plan.cols + c] = 0;
  });
  await kb.press('KeyB'); await frames();
  await pick('nightstand', 4.5, 0.5, 0.3);
  await point(3.5, 8.5);
  assert.match((await active()).why, /on your floor/);
  await snapShot('8-irregular-refused');
  await point(7.5, 8.5); // on the floor, but it would wall off the bed
  assert.match((await active()).why, /couldn't get to the bed/);
  await point(6.5, 10.5);
  assert.equal((await active()).why, '');
  await snapShot('9-irregular-fits');
  await click();
  assert.equal((await one('nightstand')).col, 6);
  console.log('irregular plan: cut-out squares refuse, the rest works');

  // A save from before the grid: free-standing gear lands on the nearest squares, plants and all
  await page.reload(); // leaving a game saves it, so plant the old save from the title screen
  await page.waitForSelector('body[data-ready]');
  await G(() => localStorage.setItem('2nd-shift/save', JSON.stringify({ version: 2, money: 77, seeds: { porch: 1 }, pots: 0, lights: 0, player: { x: -22.4, z: -12, yaw: 0, pitch: 0 }, placed: [
    { id: 1, type: 'light', x: -22.4, z: -13.3, rot: 0 }, { id: 2, type: 'light', x: -24.1, z: -12.9, rot: 1 },
    ...[[-23, -13.3], [-22.4, -13.3], [-21.8, -13.3], [-20.1, -13.1]].map(([x, z], i) => ({ id: 3 + i, type: 'pot', x, z, rot: 0, plant: { strain: 'porch', grown: 30, water: 0.6, watered: true, dried: false } })),
  ] })));
  await page.goto(page.url());
  await page.waitForSelector('body[data-ready]');
  await page.click('text=Continue');
  await frames();
  const old = await G(() => { const s = window.__game.state; return { money: s.data.money, lights: s.lights.length, plants: s.pots.filter((p) => p.plant).length, lit: s.pots.filter((p) => s.lightFor(p)).length, room: s.placed.length }; });
  assert.deepEqual(old, { money: 77, lights: 2, plants: 4, lit: 3, room: 14 });
  await kb.press('KeyB'); await frames();
  await snapShot('10-old-save');
  console.log('a save from before the grid opens with everything still in it');

  assert.deepEqual(errors, []);
  console.log('BUILD OK');
} catch (e) {
  await page.screenshot({ path: process.env.SHOT ?? 'e2e-failure.png' }).catch(() => {});
  console.error(e, errors);
  process.exitCode = 1;
} finally {
  await close();
}
