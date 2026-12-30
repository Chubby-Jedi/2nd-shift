// The building grid: which squares are floor, what covers them, and what may go where.
// Pure rules, no three.js and no DOM, so every floor plan can be unit tested.
import properties from '../world/properties.json' with { type: 'json' };
import items from '../world/items.json' with { type: 'json' };

export const TILE = properties.tile;
export const CELL = TILE / 2; // things snap to half tiles
export const ITEMS = items;
export const isItem = (type) => typeof type === 'string' && type !== 'note' && Object.hasOwn(items, type);
export const FURNITURE = Object.keys(items).filter((k) => !['note', 'light', 'pot'].includes(k));

export const OUTSIDE = 0;
export const FLOOR = 1;
export const FIXED = 2;
export const LANDING = 3;
const WALK = 2; // you need a gap this many squares wide to get through

/** A property's floor plan as a grid of squares. */
export class Plan {
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.cols = Math.round(def.size[0] * 2);
    this.rows = Math.round(def.size[1] * 2);
    this.x = def.origin?.x ?? 0;
    this.z = def.origin?.z ?? 0;
    this.floor = def.floor ?? 0;
    this.cells = new Uint8Array(this.cols * this.rows).fill(FLOOR);
    for (const [key, kind] of [['cut', OUTSIDE], ['fixed', FIXED], ['landing', LANDING]]) {
      for (const [x, y, w, d] of def[key] ?? []) {
        for (let r = Math.round(y * 2); r < Math.round((y + d) * 2); r++) for (let c = Math.round(x * 2); c < Math.round((x + w) * 2); c++) if (this.inside(c, r)) this.cells[r * this.cols + c] = kind;
      }
    }
  }

  inside(c, r) { return c >= 0 && r >= 0 && c < this.cols && r < this.rows; }
  at(c, r) { return this.inside(c, r) ? this.cells[r * this.cols + c] : OUTSIDE; }
  cellAt(x, z) { return [Math.floor((x - this.x) / CELL), Math.floor((z - this.z) / CELL)]; }
  /** Middle of a square, in the world. */
  middle(c, r) { return { x: this.x + (c + 0.5) * CELL, z: this.z + (r + 0.5) * CELL }; }
  get landing() {
    const all = [];
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.at(c, r) === LANDING) all.push([c, r]);
    return all;
  }
}

const plans = new Map(properties.list.map((def) => [def.id, new Plan(def)]));
export const PROPERTIES = properties.list;
export const planOf = (id) => plans.get(id);

/** How many squares something covers, once turned. */
export function footprint(type, rot = 0) {
  const [w, d] = items[type].size.map((m) => Math.max(1, Math.ceil(m / CELL - 0.02)));
  return rot % 2 ? [d, w] : [w, d];
}
/** Its real size in metres, once turned. */
export function realSize(type, rot = 0) { const [w, d] = items[type].size; return rot % 2 ? [d, w] : [w, d]; }

/** Squares for something centred near x, z. */
export function snap(plan, type, x, z, rot = 0) {
  const [w, d] = footprint(type, rot);
  return { col: Math.round((x - plan.x) / CELL - w / 2), row: Math.round((z - plan.z) / CELL - d / 2) };
}
export function centre(plan, { type, col, row, rot = 0 }) {
  const [w, d] = footprint(type, rot);
  const tidy = (n) => Math.round(n * 1000) / 1000;
  return { x: tidy(plan.x + (col + w / 2) * CELL), z: tidy(plan.z + (row + d / 2) * CELL) };
}
export function* squares({ type, col, row, rot = 0 }) {
  const [w, d] = footprint(type, rot);
  for (let r = row; r < row + d; r++) for (let c = col; c < col + w; c++) yield [c, r];
}

/** Squares you can walk to from the front door, given a test for blocked squares. */
export function reachable(plan, blocked) {
  const { cols, rows } = plan;
  const open = (c, r) => plan.at(c, r) !== OUTSIDE && plan.at(c, r) !== FIXED && !blocked(c, r);
  const fits = (c, r) => { for (let a = 0; a < WALK; a++) for (let b = 0; b < WALK; b++) if (!open(c + a, r + b)) return false; return true; };
  const seen = new Set();
  const reached = new Set();
  const todo = plan.landing.filter(([c, r]) => fits(c, r));
  while (todo.length) {
    const [c, r] = todo.pop();
    const k = r * cols + c;
    if (c < 0 || r < 0 || c >= cols || r >= rows || seen.has(k) || !fits(c, r)) continue;
    seen.add(k);
    for (let a = 0; a < WALK; a++) for (let b = 0; b < WALK; b++) reached.add((r + b) * cols + c + a);
    todo.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
  }
  return reached;
}

/** Squares of `item` that can't be used, as "col,row": off the floor, built in, in the doorway, or under something else. */
export function clashes(plan, others, item) {
  const flat = !!items[item.type].flat;
  const taken = new Set();
  for (const o of others) if (!!items[o.type].flat === flat) for (const [c, r] of squares(o)) taken.add(`${c},${r}`);
  const bad = new Set();
  for (const [c, r] of squares(item)) {
    const k = plan.at(c, r);
    if (k === OUTSIDE || k === FIXED || (!flat && k === LANDING) || taken.has(`${c},${r}`)) bad.add(`${c},${r}`);
  }
  return bad;
}

/** Squares you could furnish, and how many are taken. Rugs don't count: things stand on them. */
export function floorSpace(plan, things) {
  let total = 0;
  for (const k of plan.cells) if (k === FLOOR) total++;
  const used = new Set();
  for (const o of things) if (!items[o.type].flat) for (const [c, r] of squares(o)) if (plan.at(c, r) === FLOOR) used.add(`${c},${r}`);
  return { total, used: used.size, free: total - used.size };
}

/** Size in words: real measurements, then what it covers on the grid. */
export function sizeText(type, rot = 0) {
  const [w, d] = realSize(type, rot);
  const [c, r] = footprint(type, rot);
  return `${w.toFixed(1)} × ${d.toFixed(1)} m, ${c} × ${r} square${c * r > 1 ? 's' : ''}`;
}

/**
 * Why `item` can't go there, or '' if it can.
 * others: what is already on the grid, as { type, col, row, rot }. you: where the player stands, if that matters.
 */
export function problem(plan, others, item, you = null) {
  const me = items[item.type];
  const mine = [...squares(item)];
  if (mine.some(([c, r]) => plan.at(c, r) === OUTSIDE)) return 'It has to stay on your floor';
  if (mine.some(([c, r]) => plan.at(c, r) === FIXED)) return 'That part is built in';
  if (!me.flat && mine.some(([c, r]) => plan.at(c, r) === LANDING)) return 'That would block the front door';

  const taken = new Map();
  for (const o of others) if (!!items[o.type].flat === !!me.flat) for (const [c, r] of squares(o)) taken.set(r * plan.cols + c, o.type);
  const hit = mine.map(([c, r]) => taken.get(r * plan.cols + c)).find(Boolean);
  if (hit) return `The ${items[hit].name.toLowerCase()} is in the way`;
  if (me.flat) return '';

  if (you) {
    const { x, z } = centre(plan, item);
    const [w, d] = realSize(item.type, item.rot);
    if (Math.hypot(Math.max(0, Math.abs(you.x - x) - w / 2), Math.max(0, Math.abs(you.z - z) - d / 2)) < 0.34) return "You're standing there";
  }

  // Could you still walk to everything you use?
  for (const [c, r] of mine) taken.set(r * plan.cols + c, item.type);
  const walk = reachable(plan, (c, r) => taken.has(r * plan.cols + c));
  const near = (c, r, reach) => {
    const n = Math.ceil(reach);
    for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) if (Math.hypot(a, b) <= reach && plan.inside(c + a, r + b) && walk.has((r + b) * plan.cols + c + a)) return true;
    return false;
  };
  for (const o of [item, ...others]) {
    if (!items[o.type].use) continue;
    if (![...squares(o)].some(([c, r]) => near(c, r, 2))) return `You couldn't get to the ${items[o.type].name.toLowerCase()}`;
  }
  const { sink } = plan.def;
  if (sink && !near(...plan.cellAt(sink.x, sink.z), 4)) return "You couldn't get to the sink";
  if (you && !near(...plan.cellAt(you.x, you.z), 1.5)) return "You'd be stuck behind it";
  return '';
}

/** The closest spot to where something was, or null if it fits nowhere. */
export function nearest(plan, others, type, x, z, rot = 0) {
  let tries = [];
  for (const turn of [rot, rot + 1]) {
    const [w, d] = footprint(type, turn);
    for (let row = 0; row <= plan.rows - d; row++) for (let col = 0; col <= plan.cols - w; col++) {
      const item = { type, col, row, rot: turn % 4 };
      const p = centre(plan, item);
      tries.push([Math.hypot(p.x - x, p.z - z) + (turn === rot ? 0 : 0.5), item]);
    }
  }
  tries = tries.sort((a, b) => a[0] - b[0]);
  return tries.find(([, item]) => !problem(plan, others, item))?.[1] ?? null;
}
