import { newData, startingItems, toWorld, GameState } from './state.js';
import { readBar, settle } from './hotbar.js';
import { readStorage, stashed } from './storage.js';
import { readOrders } from './orders.js';
import { FURNITURE, isItem, planOf, footprint, centre, snap, problem, nearest } from './grid.js';
import { STRAINS, STRAIN_IDS, CANS, PACKING, LIGHT, POT, DEMAND, GEAR, SHIFT, PLANT } from '../config.js';

const KEY = '2nd-shift/save';
const SETTINGS_KEY = '2nd-shift/settings';
const SETTINGS = { sensitivity: 1, volume: 0.6, quality: 'auto', auto: null, autoFor: null, gfx: {}, stable: null, weather: 'auto', scenery: false, fps: false, limit: 0, steady: false, compass: true };

const count = (v, fallback = 0) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);
const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);
const unit = (v) => Math.min(1, Math.max(0, num(v, 0)));

function common(raw, d) {
  const { clock } = d;
  clock.day = Math.max(1, count(raw.clock?.day, 1));
  clock.minutes = Math.max(0, num(raw.clock?.minutes, clock.minutes) % 1440);
  // The day used to turn over at midnight. Now it does when you sleep, so the small hours belong to the evening before.
  if (raw.version < 4 && clock.minutes < SHIFT.start) clock.day = Math.max(1, clock.day - 1);
  // There is no time between the end of a shift and the start of the next
  if (clock.minutes > SHIFT.end && clock.minutes < SHIFT.start) clock.minutes = SHIFT.end;
  const p = raw.player;
  if (p && [p.x, p.z, p.yaw, p.pitch].every(Number.isFinite)) d.player = { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch };
}

/**
 * Up to version 3 the starter strain was called `porch`, and bags came in crisp and plain. Same things, new labels:
 * every count is kept, and the two kinds of bag become one stack, in the slot the first of them had.
 */
function relabel(raw) {
  const old = structuredClone(raw);
  const strain = (s) => (s === 'porch' ? 'kush' : s);
  const byStrain = (o) => (o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([s, v]) => [strain(s), v])) : o);
  for (const k of ['seeds', 'buds', 'bags', 'tried']) old[k] = byStrain(old[k]);
  for (const [s, b] of Object.entries(old.bags ?? {})) if (b && typeof b === 'object') old.bags[s] = count(b.crisp) + count(b.plain);
  for (const list of [old.placed, ...Object.values(old.properties ?? {}).map((p) => p?.placed)]) {
    if (Array.isArray(list)) for (const p of list) if (p?.plant) p.plant.strain = strain(p.plant.strain);
  }
  for (const c of Object.values(old.customers ?? {})) { if (c?.craving) c.craving.strain = strain(c.craving.strain); if (c) delete c.appetite; } // they want more at a time now
  if (Array.isArray(old.orders?.list)) for (const o of old.orders.list) if (o) o.strain = strain(o.strain);
  if (Array.isArray(old.bar?.slots)) {
    const first = {};
    old.bar.slots = old.bar.slots.map((s) => {
      if (typeof s?.id !== 'string') return s;
      const [kind, of] = s.id.split(':');
      const id = ['seed', 'bud', 'bag'].includes(kind) ? `${kind}:${strain(of)}` : s.id;
      if (kind !== 'bag') return { ...s, id };
      if (first[id]) { first[id].n += count(s.n); return null; }
      return (first[id] = { id, n: count(s.n) });
    });
  }
  return old;
}

/** Phase 1 saves: the Hum business is bought out at full price, so nobody loses progress. */
function migrateV1(raw) {
  const d = newData();
  const hum = raw.hum ?? {};
  const st = raw.station ?? {};
  const inMachine = count(st.batch) * ({ flat: 6, clean: 11, resonant: 17 }[st.quality] ?? 6);
  d.money = Math.max(d.money, count(raw.money) + count(raw.jars) * 4 + count(hum.flat) * 6 + count(hum.clean) * 11 + count(hum.resonant) * 17
    + inMachine + [0, 70, 250][Math.min(2, count(st.level))]);
  common(raw, d);
  d.migrated = true;
  readBar(null, d);
  return d;
}

const plantIn = (p) => (p && Object.hasOwn(STRAINS, p.strain ?? '')
  ? { strain: p.strain, grown: Math.min(STRAINS[p.strain].seconds, Math.max(0, num(p.grown, 0))), water: unit(p.water), watered: !!p.watered, cut: count(p.cut) & ((1 << PLANT.cuts) - 1) }
  : null);

/**
 * Put a saved layout back on the grid. Since version 3 it's stored as squares; version 2 stored metres and had fixed furniture.
 * Anything that no longer fits goes to the closest spot that works, or back into storage, so nothing is ever lost.
 */
function layOut(home, list, version, room, d) {
  const plan = planOf(home);
  list = Array.isArray(list) ? list : [];
  const placed = [];
  const grid = [];
  const put = (type, rot, spot, plant) => {
    const item = { id: d.nextId++, type, ...spot, rot, ...(type === 'pot' && { plant }) };
    placed.push(item);
    return item;
  };
  const store = (type, plant) => {
    if (type === 'light') d.lights++;
    else if (type === 'pot') d.pots++;
    else d.stored[type]++;
    if (plant) d.seeds[plant.strain]++;
    d.moved = true;
  };
  const stand = (type, rot, col, row, x, z, plant) => {
    const [w, dd] = footprint(type, rot);
    let spot = { type, rot, col, row };
    const sane = col > -w && row > -dd && col < plan.cols && row < plan.rows;
    if (!sane || problem(plan, grid, spot)) spot = nearest(plan, grid, type, x, z, rot);
    if (!spot) { store(type, plant); return null; }
    grid.push(spot);
    return put(type, spot.rot, centre(plan, spot), plant);
  };

  if (version < 3) for (const s of startingItems(home)) { const c = snap(plan, s.type, s.x, s.z, s.rot); stand(s.type, s.rot, c.col, c.row, s.x, s.z, null); }
  const lights = new Map(); // where each saved light was, and where it is now
  const free = [];
  const allowed = version < 3 ? ['light', 'pot'] : null;
  const seen = {};
  for (const [i, it] of list.entries()) {
    if (!it || !isItem(it.type) || (allowed && !allowed.includes(it.type))) continue;
    if (it.type in room) { if (room[it.type] < 1) continue; } else if ((seen[it.type] = (seen[it.type] ?? 0) + 1) > (GEAR[it.type]?.max ?? 1)) continue;
    if (it.type === 'pot') { free.push(it); continue; }
    const rot = count(it.rot) % 4;
    let { x, z, col, row } = it;
    if (version < 3) { if (![x, z].every(Number.isFinite)) continue; ({ col, row } = snap(plan, it.type, x, z, rot)); } else {
      if (![col, row].every(Number.isInteger)) continue;
      ({ x, z } = centre(plan, { type: it.type, col, row, rot }));
    }
    if (it.type in room) room[it.type]--;
    const now = stand(it.type, rot, col, row, x, z, null);
    if (it.type === 'light') lights.set(i, { was: { x, z, rot }, now });
  }
  if (version >= 3 && ![...placed].some((p) => p.type === 'bench') && !d.stored.bench) {
    const s = startingItems(home).find((p) => p.type === 'bench');
    if (s) { const c = snap(plan, 'bench', s.x, s.z, s.rot); stand('bench', s.rot, c.col, c.row, s.x, s.z, null); }
  }
  const taken = new Set();
  const look = new GameState({ home, properties: { [home]: { placed } } });
  for (const it of free) {
    if (room.pot < 1) break;
    const plant = plantIn(it.plant);
    let on = null; // [light, slot]
    let { x, z } = it;
    if (version >= 3 && Array.isArray(it.on)) {
      on = [lights.get(it.on[0])?.now, count(it.on[1]) % LIGHT.slots.length];
      if (!on[0]) on = null;
      if (!on && !Number.isInteger(it.col)) { ({ x, z } = centre(plan, { type: 'pot', col: plan.cols >> 1, row: plan.rows >> 1 })); }
    } else if (version < 3) {
      if (![x, z].every(Number.isFinite)) continue;
      const under = look.lightFor(it, [...lights.values()].map((l) => ({ type: 'light', ...l.was, l })));
      if (under?.l.now) on = [under.l.now, LIGHT.slots.reduce((best, lx, i) => { const p = toWorld(under, lx, 0); const far = Math.hypot(p.x - x, p.z - z); return far < best[0] ? [far, i] : best; }, [9, 0])[1]];
    } else if (![it.col, it.row].every(Number.isInteger)) continue;
    room.pot--;
    if (on) {
      const key = ([l, s]) => `${l.id}:${s}`;
      const slot = [on[1], 0, 1, 2].find((s) => !taken.has(key([on[0], s])));
      if (slot !== undefined) { taken.add(key([on[0], slot])); put('pot', 0, toWorld(on[0], LIGHT.slots[slot], 0), plant); continue; }
    }
    let { col, row } = it;
    if (version < 3 || !Number.isInteger(col)) ({ col, row } = snap(plan, 'pot', x, z)); else ({ x, z } = centre(plan, { type: 'pot', col, row }));
    stand('pot', 0, col, row, x, z, plant);
  }
  return placed;
}

/** The saved form: grid squares instead of metres, so a building can move or be remodelled without breaking saves. */
export function pack(data) {
  settle(data);
  const state = new GameState(data);
  const properties = {};
  for (const [home, { placed, storage }] of Object.entries(data.properties)) {
    const plan = planOf(home);
    const order = [...placed].sort((a, b) => (a.type === 'pot') - (b.type === 'pot'));
    properties[home] = { storage, placed: order.map((p) => {
      const base = { type: p.type, rot: p.rot, ...(p.type === 'pot' && { plant: p.plant }) };
      const light = p.type === 'pot' && state.lightFor(p, placed);
      if (!light) return { ...base, ...snap(plan, p.type, p.x, p.z, p.rot) };
      const far = LIGHT.slots.map((lx) => { const s = toWorld(light, lx, 0); return Math.hypot(s.x - p.x, s.z - p.z); });
      return { ...base, on: [order.indexOf(light), far.indexOf(Math.min(...far))] };
    }) };
  }
  const { nextId, moved, migrated, ...rest } = data;
  return { ...rest, properties };
}

/** Turn whatever was in storage into a valid game, or null if it is hopeless. */
export function sanitize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.version === 1) return migrateV1(raw);
  if (![2, 3, 4].includes(raw.version)) return null;
  if (raw.version < 4) raw = relabel(raw);
  const d = newData();
  common(raw, d);
  for (const k of ['money', 'baggies']) d[k] = count(raw[k]);
  for (const s of STRAIN_IDS) {
    d.seeds[s] = count(raw.seeds?.[s]);
    d.buds[s] = count(raw.buds?.[s]);
    d.bags[s] = count(raw.bags?.[s]);
    d.tried[s] = !!raw.tried?.[s] || d.seeds[s] > 0;
  }
  for (const s of Object.keys(d.stats)) d.stats[s] = count(raw.stats?.[s]);
  d.steps = count(raw.steps) & 255;
  d.xp = count(raw.xp);
  for (const k of Object.keys(d.shift)) d.shift[k] = count(raw.shift?.[k]);
  d.pin = typeof raw.pin === 'string' ? raw.pin : null;
  readOrders(raw, d);
  d.can.level = Math.min(count(raw.can?.level), CANS.length - 1);
  d.can.charges = Math.min(count(raw.can?.charges), CANS[d.can.level].charges);
  d.packing = Math.min(count(raw.packing), PACKING.length - 1);

  const room = { light: LIGHT.max, pot: POT.max };
  d.stored = Object.fromEntries(FURNITURE.map((t) => [t, count(raw.stored?.[t])]));
  d.pots = 0; d.lights = 0; d.nextId = 1;
  const homes = raw.version >= 3 && raw.properties && typeof raw.properties === 'object' ? raw.properties : { apartment: { placed: raw.placed } };
  d.properties = {};
  for (const id of Object.keys(homes)) if (planOf(id)?.def.built) d.properties[id] = { placed: layOut(id, homes[id]?.placed, raw.version, room, d), storage: readStorage(homes[id]?.storage, d) };
  if (!d.properties.apartment) d.properties.apartment = { placed: layOut('apartment', null, 3, room, d), storage: readStorage(null, d) };
  // Never more of anything than you could own
  for (const t of FURNITURE) d.stored[t] = Math.min(d.stored[t], Math.max(0, (GEAR[t]?.max ?? 1) - Object.values(d.properties).reduce((n, p) => n + p.placed.filter((i) => i.type === t).length, stashed(d, t))));
  d.home = Object.hasOwn(d.properties, raw.home ?? '') ? raw.home : 'apartment';
  for (const [key, type] of [['pots', 'pot'], ['lights', 'light']]) room[type] -= stashed(d, type);
  for (const [key, type] of [['pots', 'pot'], ['lights', 'light']]) d[key] = Math.min(d[key] + count(raw[key]), room[type] + d[key]);
  // Never hand back a game with nothing to grow in.
  if (room.light === LIGHT.max && !d.lights) d.lights = 1;
  if (room.pot === POT.max && !d.pots) d.pots = 1;
  readBar(raw.bar, d);

  for (const [id, c] of Object.entries(d.customers)) {
    const r = raw.customers?.[id];
    c.appetite = Math.min(DEMAND.appetite, count(r?.appetite, DEMAND.appetite));
    c.regen = Math.max(0, num(r?.regen, 0));
    if (Object.hasOwn(STRAINS, r?.craving?.strain ?? '') && count(r.craving.left) > 0) c.craving = { strain: r.craving.strain, left: Math.min(DEMAND.cravingMax, count(r.craving.left)) };
  }
  return d;
}

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export const loadGame = () => sanitize(read(KEY));
export const saveGame = (data) => write(KEY, pack(data));
export function loadSettings() {
  const stored = read(SETTINGS_KEY);
  // Someone with a save but no settings has been playing on High, the old default. Leave them there; the game can still step down.
  if (!stored && read(KEY)) return { ...SETTINGS, auto: 'high' };
  // `easy` was one switch shared with the old packing game, so turning off its clock also stopped the watering ring. Start afresh.
  const { easy, ...rest } = stored ?? {};
  return { ...SETTINGS, ...rest };
}
export const saveSettings = (s) => write(SETTINGS_KEY, s);
