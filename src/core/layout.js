// What standing in the right place does for you. Pure rules, no three.js.
//   Water barrel: pots within reach stay wet longer.
//   Fan: blows in a straight lane. Plants in it grow faster and dry out faster. Furniture stops the breeze.
//   Supply shelf: touching the workbench, it adds bags to every fill.
import { GEAR, LIGHT } from '../config.js';
import { CELL, OUTSIDE, realSize, squares, snap } from './grid.js';

/** Offset a point by a local x/z on something turned `rot` quarter turns (matches three.js rotation.y). */
export function toWorld(item, lx, lz) {
  const c = [1, 0, -1, 0][item.rot & 3];
  const s = [0, 1, 0, -1][item.rot & 3];
  return { x: item.x + lx * c + lz * s, z: item.z - lx * s + lz * c };
}
export function toLocal(item, x, z) {
  const c = [1, 0, -1, 0][item.rot & 3];
  const s = [0, 1, 0, -1][item.rot & 3];
  const dx = x - item.x;
  const dz = z - item.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

// Lights are open frames and pots are low, so air gets past them
const LETS_AIR_BY = new Set(['light', 'pot', 'rug', 'fan']);

/** How far a fan's breeze gets, in metres from its middle, before a wall or furniture stops it. */
export function breeze(plan, placed, fan) {
  let far = GEAR.fan.reach;
  for (const o of placed) {
    if (LETS_AIR_BY.has(o.type) || o === fan) continue;
    const at = toLocal(fan, o.x, o.z);
    const [w, d] = realSize(o.type, o.rot + fan.rot); // its size as the fan sees it
    if (Math.abs(at.x) < GEAR.fan.width / 2 + w / 2 - 0.05 && at.z > 0) far = Math.min(far, Math.max(0, at.z - d / 2));
  }
  for (let z = 0; z < far; z += CELL / 4) {
    const p = toWorld(fan, 0, z);
    if (plan.at(...plan.cellAt(p.x, p.z)) === OUTSIDE) return z;
  }
  return far;
}

/** Which helpers reach a spot. Two of the same kind don't add up. */
export function boosts(plan, placed, { x, z }) {
  const out = { barrel: false, fan: false };
  for (const o of placed) {
    if (o.type === 'barrel' && !out.barrel) out.barrel = Math.hypot(o.x - x, o.z - z) <= GEAR.barrel.reach;
    if (o.type === 'fan' && !out.fan) {
      const p = toLocal(o, x, z);
      out.fan = p.z > 0 && Math.abs(p.x) <= GEAR.fan.width / 2 && p.z <= breeze(plan, placed, o);
    }
  }
  return out;
}
export const growSpeed = (b) => (b.fan ? GEAR.fan.grow : 1);
export const drySpeed = (b) => (b.fan ? GEAR.fan.dry : 1) / (b.barrel ? GEAR.barrel.wet : 1);

/** Is a supply shelf standing side by side with the workbench? Corners don't count. */
export function shelfAtBench(plan, placed) {
  const cells = (o) => [...squares({ type: o.type, rot: o.rot, ...snap(plan, o.type, o.x, o.z, o.rot) })];
  const bench = new Set(placed.filter((o) => o.type === 'bench').flatMap(cells).map(String));
  return placed.some((o) => o.type === 'shelf' && cells(o).some(([c, r]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => bench.has(String([c + a, r + b])))));
}

/** Everywhere a plant could stand under a light. */
export const plantSpots = (placed) => placed.filter((o) => o.type === 'light').flatMap((l) => LIGHT.slots.map((lx) => toWorld(l, lx, 0)));

/** What an arrangement is worth, for comparing before and after a move. */
export function tally(plan, placed) {
  const spots = plantSpots(placed).map((s) => boosts(plan, placed, s));
  return { spots: spots.length, fan: spots.filter((b) => b.fan).length, barrel: spots.filter((b) => b.barrel).length, shelf: shelfAtBench(plan, placed) };
}

/** One line on what `item` would do standing there. placed: everything, with `item` already in its new place. */
export function advice(plan, placed, item, before) {
  const now = tally(plan, placed);
  const of = (n) => `${n} of ${now.spots} plant spots`;
  if (item.type === 'barrel') {
    const n = plantSpots(placed).filter((s) => boosts(plan, [item], s).barrel).length;
    const pots = placed.filter((o) => o.type === 'pot');
    const wet = pots.filter((s) => boosts(plan, [item], s).barrel).length;
    return n || wet ? `Reaches ${n ? of(n) : 'no plant spots'}${pots.length ? `, ${wet} of ${pots.length} pot${pots.length > 1 ? 's' : ''}` : ''}` : 'Too far from your lights to help';
  }
  if (item.type === 'fan') {
    const n = plantSpots(placed).filter((s) => boosts(plan, placed.filter((o) => o.type !== 'fan' || o === item), s).fan).length;
    return n ? `Breeze reaches ${of(n)}` : breeze(plan, placed, item) < CELL * 1.5 ? 'Something is right in its face' : 'No plant spots in the breeze';
  }
  if (item.type === 'shelf' || (item.type === 'bench' && placed.some((o) => o.type === 'shelf'))) {
    return now.shelf ? `Side by side: +${GEAR.shelf.bags} bags per fill` : item.type === 'shelf' ? 'Not touching the workbench, so no bonus' : 'Not touching the shelf, so no bonus';
  }
  if (item.type === 'light') {
    const mine = LIGHT.slots.map((lx) => boosts(plan, placed, toWorld(item, lx, 0)));
    const got = [['barrel', 'barrel'], ['fan', 'breeze']].map(([k, name]) => [mine.filter((b) => b[k]).length, name]).filter(([n]) => n).map(([n, name]) => `${name} on ${n} of 3`);
    if (got.length) return got.join(', ').replace(/^./, (c) => c.toUpperCase());
  }
  if (item.type === 'pot') {
    const b = boosts(plan, placed, item);
    if (b.fan || b.barrel) return `In reach of the ${[b.barrel && 'barrel', b.fan && 'breeze'].filter(Boolean).join(' and the ')}`;
  }
  const lost = (before?.fan ?? 0) - now.fan;
  return lost > 0 && !LETS_AIR_BY.has(item.type) ? `Blocks the breeze to ${lost} plant spot${lost > 1 ? 's' : ''}` : '';
}
