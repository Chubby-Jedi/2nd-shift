// Finds everywhere the player can physically stand, then checks there are no leaks and nothing is cut off.
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';

const { page, errors, close } = await launch(5191);

// Can the room really hold the maximum the shop will sell? Uses the same rules as placing by hand.
const room = await page.evaluate(() => {
  const g = window.__game;
  const s = g.state;
  const { state, placement: pl } = g;
  const spawn = { x: g.player.x, z: g.player.z };
  let best = 0;
  const spots = [];
  for (const rot of [1, 0]) for (let c = 0; c < 16; c++) for (let r = 0; r < 12; r++) spots.push({ x: s.plan.x + (c + (rot ? 1 : 1.5)) * 0.6, z: s.plan.z + (r + (rot ? 1.5 : 1)) * 0.6, rot });
  const clear = () => { s.placed = s.placed.filter((p) => !['light', 'pot'].includes(p.type)); s.changed('layout'); };
  g.player.x = -20.5; g.player.z = -9;
  for (const order of [spots, [...spots].reverse()]) {
    clear();
    s.data.lights = 4;
    for (const p of order) if (s.data.lights && !pl.problem({ type: 'light', id: null, ...p })) state.place('light', p.x, p.z, p.rot);
    best = Math.max(best, s.lights.length);
    if (best === 4) break;
  }
  s.data.pots = 12;
  for (const l of s.lights) for (const q of s.freeSlots(l)) state.place('pot', q.x, q.z);
  const out = { lights: best, lit: s.pots.filter((p) => s.lightFor(p)).length, refusals: [
    pl.problem({ type: 'light', id: null, x: -20.5, z: -9, rot: 0 }), pl.problem({ type: 'pot', id: null, x: -20.5, z: -6 }), pl.problem({ type: 'pot', id: null, x: -26.5, z: -13.7 }),
  ] };
  clear();
  Object.assign(g.player, spawn);
  return out;
});
const r = await page.evaluate(() => {
  const g = window.__game;
  const c = g.city.colliders;
  const R = 0.32;
  const S = 0.1;
  const flood = (doorOpen) => {
    g.city.apartment.door.collider.enabled = !doorOpen;
    const free = (x, z) => c.boxes.every((b) => !b.enabled || !c.overlaps(x, z, R - 1e-6, b));
    const seen = new Set();
    const spawn = [-22.4, -11.4];
    const todo = [[0, 0]];
    const box = [Infinity, -Infinity, Infinity, -Infinity];
    while (todo.length && seen.size < 900000) {
      const [i, j] = todo.pop();
      const k = `${i},${j}`;
      if (seen.has(k)) continue;
      const [x, z] = [spawn[0] + i * S, spawn[1] + j * S];
      if (!free(x, z)) continue;
      seen.add(k);
      box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], z); box[3] = Math.max(box[3], z);
      todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
    }
    const pts = [...seen].map((k) => k.split(',').map(Number)).map(([i, j]) => [spawn[0] + i * S, spawn[1] + j * S]);
    return { count: pts.length, box, pts };
  };
  const shut = flood(false);
  const open = flood(true);
  const near = (p) => open.pts.reduce((m, [x, z]) => Math.min(m, Math.hypot(x - p.x, z - p.z)), Infinity);
  const inside = (x0, x1, z0, z1) => open.pts.filter(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1).length;
  // Sprint a drunk through the city at 10 fps and make sure they never end up somewhere unreachable.
  const ok = new Set(open.pts.map(([x, z]) => `${Math.round(x * 2)},${Math.round(z * 2)}`));
  const p = g.player;
  let strays = 0;
  p.place({ x: -20.5, z: -6, yaw: 0, pitch: 0 });
  p.input.keys.add('KeyW'); p.input.keys.add('ShiftLeft');
  let travelled = 0;
  for (let n = 0; n < 40000; n++) {
    if (n % 25 === 0) p.yaw += (Math.random() - 0.5) * 4;
    const [x, z] = [p.x, p.z];
    p.update(0.1, true);
    travelled += Math.hypot(p.x - x, p.z - z);
    let hit = false;
    for (let a = -1; a <= 1 && !hit; a++) for (let b = -1; b <= 1 && !hit; b++) hit = ok.has(`${Math.round(p.x * 2) + a},${Math.round(p.z * 2) + b}`);
    if (!hit) strays++;
  }
  p.input.clear();
  return {
    shut: shut.box, shutCount: shut.count, open: open.box, strays, travelled,
    reach: Object.fromEntries(g.interactions.items.map((i) => [i.id, near(i.pos)])),
    solids: { dunmore: inside(-27.5, -14.5, -17.5, -16), neighbor: inside(11, 18, -18, -9), towerSide: inside(34, 44, 9, 18) },
    areas: { store: inside(-7, 5, -17, -9), court: inside(-6, 12, 12, 26), park: inside(-28, -10, 9, 30), alley: inside(-13, -9, -17, -9) },
  };
});
// People look at you, from any side, however long you stand there
const stares = await page.evaluate(() => {
  const g = window.__game;
  const V = g.camera.position.constructor;
  const out = [];
  for (const n of Object.values(g.npcs)) for (const a of [0, 0.7, -0.7]) for (const frames of [60, 300]) {
    const at = n.def.face + a;
    const you = { x: n.x + Math.sin(at) * 2, z: n.z + Math.cos(at) * 2 };
    if (frames === 60 && a) n.greet();
    for (let i = 0; i < frames; i++) n.update(1 / 30, you);
    n.model.root.updateMatrixWorld(true);
    const d = new V(0, 0, 1).transformDirection(n.model.bones.head.matrixWorld);
    const off = Math.atan2(d.x, d.z) - Math.atan2(you.x - n.x, you.z - n.z);
    out.push([n.id, a, frames, Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))]);
  }
  return out;
});
console.log(JSON.stringify({ room, ...r }, null, 1));
await close();
assert.ok(r.shut[0] > -28 && r.shut[1] < -18 && r.shut[2] > -15.5 && r.shut[3] < -8, 'closed apartment leaks');
assert.ok(r.open[0] > -45.3 && r.open[1] < 45.3 && r.open[2] > -29.4 && r.open[3] < 30.9, 'the world leaks');
for (const [id, d] of Object.entries(r.reach)) assert.ok(d < 2.4, `${id} is out of reach`);
for (const [k, n] of Object.entries(r.solids)) assert.equal(n, 0, `can stand inside ${k}`);
for (const [k, n] of Object.entries(r.areas)) assert.ok(n > 200, `${k} is cut off`);
assert.equal(room.lights, 4, 'room is too small for four lights');
assert.equal(room.lit, 12);
assert.ok(room.refusals.every(Boolean), 'placed furniture somewhere silly');
for (const [id, a, n, off] of stares) assert.ok(off < 0.35, `${id} looks ${off.toFixed(2)} rad past you (side ${a}, ${n} frames)`);
assert.equal(r.strays, 0, 'sprinting got through a wall');
assert.deepEqual(errors, []);
console.log('world ok');
