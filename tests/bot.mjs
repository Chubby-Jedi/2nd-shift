// A bot that plays with real key presses and mouse movement, steering by reading the game's position.
import { launch } from './browser.mjs';

export async function makeBot(port) {
const { page, errors, close } = await launch(port);
const kb = page.keyboard;
const G = (fn, arg) => page.evaluate(fn, arg);
/** The save data, plus the pots and lights standing in the room (without the furniture). */
const data = () => G(() => { const s = window.__game.state; return structuredClone({ ...s.data, placed: s.placed.filter((p) => p.type === 'pot' || p.type === 'light') }); });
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
    if (await G(([tx, tz]) => Math.hypot(tx - window.__game.player.x, tz - window.__game.player.z) < 0.7, [x, z])) continue; // already there: a tap of the key would overshoot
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
/** Shuffle to an exact spot with short taps of the key, for work that depends on where you stand. */
async function creep(x, z, near = 0.4) {
  for (let i = 0; i < 20; i++) {
    await G(() => new Promise((r) => { setTimeout(r, 350); })); // come to a stop first
    if (await G(([tx, tz, n]) => Math.hypot(tx - window.__game.player.x, tz - window.__game.player.z) < n, [x, z, near])) return;
    await face(x, z);
    await kb.down('KeyW');
    await G(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }));
    await kb.up('KeyW');
  }
  throw new Error(`could not settle at ${x},${z}`);
}
async function use(id, kind, key = 'KeyE') {
  const pos = await G((i) => { const p = window.__game.interactions.items.find((n) => n.id === i).pos; return [p.x, p.z, p.y]; }, id);
  await face(...pos);
  await page.waitForFunction((i) => window.__game.interactions.current?.id === i, id, { timeout: 5000 });
  await kb.press(key);
  if (kind) await page.waitForFunction((k) => window.__game.panels.kind === k, kind, { timeout: 5000 });
}
const choose = async (text) => page.locator('.choice', { hasText: text }).click();


// ---- Routes and chores ----
const OUT = [[-20.5, -9.4], [-20.5, -6.2]];
const go = {
  dez: (home = true) => walk(...(home ? OUT : []), [0.6, -5], [0.4, 11.2]),
  pilarFromCourt: () => walk([0.6, -5], [-1, -6.2], [-1, -9.5], [1.5, -12.4]),
  homeFromStore: () => walk([-1, -9.5], [-1, -6.2], [-20.5, -6.2], [-20.5, -9.4]),
};
const until = (fn, arg, timeout = 20000) => page.waitForFunction(fn, arg, { timeout });
const idle = () => until(() => !window.__game.actions.busy);

/** Aim at a floor spot and set down whatever is being carried. */
async function putDown(x, z) {
  await face(x, z, 0.15);
  await frames();
  const a = await G(() => { const p = window.__game.placement.active; return { x: p.x, z: p.z, ok: p.ok, why: p.why }; });
  if (!a.ok) throw new Error(`does not fit: ${a.why} at ${a.x},${a.z}`);
  await kb.press('KeyE');
  await frames();
}
async function tend() {
  // Water anything thirsty, refilling at the sink when the can runs out.
  for (;;) {
    const id = await G(() => { const s = window.__game.state; return s.pots.find((p) => { const i = s.plantInfo(p); return !i.empty && !i.mature && i.left > 5 && i.water < 0.45; })?.id ?? null; });
    if (!id) return;
    if (!(await data()).can.charges) { await use('sink'); await idle(); log('refilled the can'); }
    await use(`item:${id}`);
    await until((i) => { const p = window.__game.state.item(i); return p.plant.water > 0.9 || window.__game.state.plantInfo(p).mature; }, id);
    await idle();
  }
}
/** Pack everything of one strain, letting go when the fill reaches the band. */
async function packAll() {
  await use('bench', 'pack');
  while (await G(() => { const d = window.__game.state.data; return d.baggies > 0 && window.__game.state.budTotal > 0; })) {
    const before = (await data()).stats.packed;
    await frames();
    await kb.down('KeyE');
    await page.waitForFunction(() => { const f = window.__game.panels.filler; return f.pouring && f.level > f.center - 0.05; }, null, { polling: 'raf', timeout: 8000 });
    await kb.up('KeyE');
    await until((n) => window.__game.state.data.stats.packed > n, before);
  }
  await kb.press('Escape');
}
async function sellTo(id) {
  await use(id, 'sell');
  const before = await data();
  await kb.press('KeyE');
  await until(() => window.__game.panels.kind === 'receipt');
  const after = await data();
  const text = await page.locator('.paper').innerText();
  const shown = Number(/\+\$(\d+)/.exec(text)[1]);
  if (shown !== after.money - before.money || !text.includes(`$${after.money}`) || text.includes('object')) throw new Error(`receipt is wrong: ${text}`);
  log(`sold to ${id}: $${before.money} -> $${after.money}, receipt agrees`);
  await kb.press('KeyE');
  return shown;
}
return { page, kb, G, data, log, face, walk, creep, use, choose, frames, until, idle, go, putDown, tend, packAll, sellTo, errors, close };
}
