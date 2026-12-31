// The storage cabinet: slots that belong to a property, wherever the cabinet stands in it. Pure rules, no page.
// What's on you is counted in the save (buds, bags and so on) and shown in the hotbar. What's in here isn't counted there:
// every move takes from one side exactly what it adds to the other.
import { GEAR } from '../config.js';
import { countOf, addTo, isTool, isKind, SLOTS } from './hotbar.js';

export const newStorage = () => Array(GEAR.cabinet.slots).fill(null);
export const stash = (d, home = d.home) => d.properties[home].storage;
/** How many of something are put away, everywhere. */
export const stashed = (d, id) => Object.values(d.properties).reduce((n, p) => n + (p.storage ?? []).reduce((m, s) => m + (s?.id === id ? s.n : 0), 0), 0);
export const isEmpty = (d, home = d.home) => !stash(d, home).some(Boolean);

const no = (reason) => ({ ok: false, reason });
const ok = (how) => ({ ok: true, how });
const side = (d, name) => (name === 'store' ? stash(d) : d.bar.slots);
/** Something crossed over: what's on you goes up or down with it. */
const carry = (d, from, to, id, n) => { if (from !== to) addTo(d, id, to === 'bar' ? n : -n); };

/** Drag a stack onto a slot. from/to: ['bar' | 'store', slot]. Moves, combines or swaps, and never makes or loses anything. */
export function drag(d, [a, i], [b, j]) {
  const [A, B] = [side(d, a), side(d, b)];
  const s = A[i];
  if (!s || !(j in B) || (a === b && i === j)) return no('');
  const t = B[j];
  if (a !== b && (isTool(s.id) || (t && isTool(t.id)))) return no('You need that on you.');
  if (t?.id === s.id) { t.n += s.n; A[i] = null; carry(d, a, b, s.id, s.n); return ok('combined'); }
  A[i] = t;
  B[j] = s;
  carry(d, a, b, s.id, s.n);
  if (t) carry(d, b, a, t.id, t.n);
  return ok(t ? 'swapped' : 'moved');
}

/** Straight to the other side: onto the same thing if it's there, else into the first empty slot. */
export function send(d, [a, i]) {
  const s = side(d, a)[i];
  if (!s) return no('');
  if (isTool(s.id)) return no('You need that on you.');
  const b = a === 'bar' ? 'store' : 'bar';
  const B = side(d, b);
  let j = B.findIndex((x) => x?.id === s.id);
  if (j < 0) j = B.indexOf(null);
  if (j < 0) return no(b === 'bar' ? 'Your hotbar is full.' : 'The cabinet is full.');
  return drag(d, [a, i], [b, j]);
}

/** Half a stack into the first empty slot of the same side. */
export function halve(d, [a, i]) {
  const A = side(d, a);
  const s = A[i];
  if (!s || s.n < 2 || isTool(s.id)) return no('');
  const gap = A.indexOf(null);
  if (gap < 0) return no(a === 'bar' ? 'Inventory full. Empty a slot before splitting.' : 'The cabinet is full. Empty a slot before splitting.');
  const n = Math.floor(s.n / 2);
  s.n -= n;
  A[gap] = { id: s.id, n };
  return ok('split');
}

/** Everything on you that this property already has a stack of. Tools stay, and so does anything new. */
export function tidy(d) {
  let moved = 0;
  for (let i = 0; i < SLOTS; i++) {
    const s = d.bar.slots[i];
    if (s && !isTool(s.id) && stash(d).some((x) => x?.id === s.id)) { moved += s.n; send(d, ['bar', i]); }
  }
  return moved ? ok('moved') : no('Nothing on you matches what is in here.');
}

/** From a save. Slots past the end (someone made the cabinet smaller) go back in your pockets. */
export function readStorage(raw, d) {
  const out = newStorage();
  if (!Array.isArray(raw)) return out;
  raw.forEach((s, i) => {
    if (!isKind(s?.id) || isTool(s.id) || !Number.isInteger(s.n) || s.n < 1) return;
    if (i < out.length) out[i] = { id: s.id, n: s.n }; else addTo(d, s.id, s.n);
  });
  return out;
}

export { countOf };
