// The ten slots at the bottom of the screen. Your counts (seeds, bags and so on) stay where they always were in the save;
// this only decides which slot shows what. Whatever doesn't fit is "loose": still yours, and it moves in when a slot frees up.
import { STRAINS, STRAIN_IDS, GEAR, CANS } from '../config.js';
import { ITEMS } from './grid.js';

export const SLOTS = 10;
export const keyFor = (i) => String((i + 1) % 10); // 1 to 9, then 0

/** Everything that can sit in a slot, in the order new things are handed out. */
const KINDS = [
  'can', 'scissors', 'light', 'pot', ...STRAIN_IDS.map((s) => `seed:${s}`), 'baggies',
  ...STRAIN_IDS.map((s) => `bud:${s}`), ...STRAIN_IDS.map((s) => `bag:${s}`), ...Object.keys(GEAR),
];
export const isKind = (id) => KINDS.includes(id);
/** Tools can't be split or used up. */
export const isTool = (id) => id === 'can' || id === 'scissors';
/** Things you hold in order to put them down somewhere. */
export const isPlaceable = (id) => id === 'light' || id === 'pot' || Object.hasOwn(GEAR, id);

export function countOf(d, id) {
  const [kind, strain] = id.split(':');
  if (isTool(kind)) return 1;
  if (kind === 'seed') return d.seeds[strain];
  if (kind === 'bud') return d.buds[strain];
  if (kind === 'bag') return d.bags[strain];
  if (kind === 'light') return d.lights;
  if (kind === 'pot') return d.pots;
  if (kind === 'baggies') return d.baggies;
  return d.stored[kind] ?? 0;
}

/** More or fewer of something on you. */
export function addTo(d, id, n) {
  const [kind, strain] = id.split(':');
  if (kind === 'seed') d.seeds[strain] += n;
  else if (kind === 'bud') d.buds[strain] += n;
  else if (kind === 'bag') d.bags[strain] += n;
  else if (kind === 'light') d.lights += n;
  else if (kind === 'pot') d.pots += n;
  else if (kind === 'baggies') d.baggies += n;
  else d.stored[kind] += n;
}

export function describe(d, id) {
  const [kind, strain] = id.split(':');
  const name = STRAINS[strain]?.name;
  if (kind === 'can') return { icon: `can:${d.can.level}`, name: CANS[d.can.level].name, note: `${d.can.charges} of ${CANS[d.can.level].charges} pours left` };
  if (kind === 'scissors') return { icon: 'scissors', name: 'Scissors', note: 'For harvesting' };
  if (kind === 'seed') return { icon: id, name: `${name} seed`, note: 'Look at an empty pot under a light' };
  if (kind === 'bud') return { icon: id, name: `${name} buds`, note: 'Pack them at the workbench' };
  if (kind === 'bag') return { icon: id, name: `Packed ${name}`, note: 'Ready to sell' };
  if (kind === 'baggies') return { icon: id, name: 'Empty baggies', note: 'One unit each' };
  return { icon: id, name: ITEMS[id].name, note: 'E to pick a spot for it' };
}

const held = (bar, id) => bar.slots.reduce((n, s) => n + (s?.id === id ? s.n : 0), 0);
export const newBar = () => ({ slots: Array(SLOTS).fill(null), pick: 0 });

/** Make the slots agree with what you own. Safe to call any time: it never changes what you own. */
export function settle(d) {
  const bar = (d.bar ??= newBar());
  for (const id of KINDS) {
    let over = held(bar, id) - countOf(d, id);
    // Used some: take from the smallest stack, so split stacks tidy themselves up
    while (over > 0) {
      const i = bar.slots.reduce((best, s, k) => (s?.id === id && (best < 0 || s.n <= bar.slots[best].n) ? k : best), -1);
      const take = Math.min(over, bar.slots[i].n);
      bar.slots[i].n -= take;
      over -= take;
      if (!bar.slots[i].n) bar.slots[i] = null;
    }
  }
  for (const id of KINDS) {
    const spare = countOf(d, id) - held(bar, id);
    if (spare <= 0) continue;
    const there = bar.slots.find((s) => s?.id === id);
    const gap = bar.slots.indexOf(null);
    if (there) there.n += spare;
    else if (gap >= 0) bar.slots[gap] = { id, n: spare };
  }
  return bar;
}

/** What you own that has no slot. */
export const loose = (d) => KINDS.map((id) => ({ id, n: countOf(d, id) - held(d.bar, id) })).filter((s) => s.n > 0);

export const selected = (d) => d.bar.slots[d.bar.pick]?.id ?? null;
export function pick(d, i) { if (Number.isInteger(i) && i >= 0 && i < SLOTS) d.bar.pick = i; }
/** Wheel: one step at a time, round the ends. */
export function scroll(d, step) { d.bar.pick = (d.bar.pick + Math.sign(step) + SLOTS) % SLOTS; }
/** Bring something to hand if it has a slot. Returns whether it does. */
export function reach(d, id) {
  if (selected(d) === id) return true;
  const i = d.bar.slots.findIndex((s) => s?.id === id);
  if (i >= 0) d.bar.pick = i;
  return i >= 0;
}

/** Drag one slot onto another: moves, swaps, or combines two stacks of the same thing. */
export function move(d, from, to) {
  const { slots } = d.bar;
  if (from === to || !slots[from] || to < 0 || to >= SLOTS) return null;
  if (slots[to]?.id === slots[from].id) {
    slots[to].n += slots[from].n;
    slots[from] = null;
    return 'combined';
  }
  [slots[from], slots[to]] = [slots[to], slots[from]];
  return slots[from] ? 'swapped' : 'moved';
}

/** Half a stack into the first empty slot. */
export function split(d, from) {
  const { slots } = d.bar;
  const s = slots[from];
  const gap = slots.indexOf(null);
  if (!s || s.n < 2 || gap < 0) return false;
  const n = Math.floor(s.n / 2);
  s.n -= n;
  slots[gap] = { id: s.id, n };
  return true;
}

/** Give something loose the slot you choose. What was there becomes loose instead. */
export function swapIn(d, slot, id) {
  const l = loose(d).find((x) => x.id === id);
  if (!l || slot < 0 || slot >= SLOTS) return false;
  d.bar.slots[slot] = { id, n: l.n };
  return true;
}

/** From a save. Older ones have no slots yet, and get them filled in order. */
export function readBar(raw, d) {
  d.bar = newBar();
  if (Array.isArray(raw?.slots)) {
    raw.slots.slice(0, SLOTS).forEach((s, i) => {
      if (KINDS.includes(s?.id) && Number.isInteger(s.n) && s.n > 0) d.bar.slots[i] = { id: s.id, n: s.n };
    });
  }
  pick(d, raw?.pick);
  settle(d);
}
