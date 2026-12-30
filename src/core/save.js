import { newData } from './state.js';
import { STRAINS, STRAIN_IDS, CANS, PACKING, LIGHT, POT, DEMAND } from '../config.js';

const KEY = '2nd-shift/save';
const SETTINGS_KEY = '2nd-shift/settings';
const SETTINGS = { sensitivity: 1, volume: 0.6, quality: 'high', gfx: {}, weather: 'auto', fps: false };

const count = (v, fallback = 0) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);
const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);
const unit = (v) => Math.min(1, Math.max(0, num(v, 0)));

function common(raw, d) {
  d.clock.day = Math.max(1, count(raw.clock?.day, 1));
  d.clock.minutes = Math.max(0, num(raw.clock?.minutes, d.clock.minutes) % 1440);
  const p = raw.player;
  if (p && [p.x, p.z, p.yaw, p.pitch].every(Number.isFinite)) d.player = { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch };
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
  return d;
}

/** Turn whatever was in storage into a valid game, or null if it is hopeless. */
export function sanitize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.version === 1) return migrateV1(raw);
  if (raw.version !== 2) return null;
  const d = newData();
  common(raw, d);
  for (const k of ['money', 'baggies']) d[k] = count(raw[k]);
  for (const s of STRAIN_IDS) {
    d.seeds[s] = count(raw.seeds?.[s]);
    d.buds[s] = count(raw.buds?.[s]);
    for (const g of ['crisp', 'plain']) d.bags[s][g] = count(raw.bags?.[s]?.[g]);
    d.tried[s] = !!raw.tried?.[s] || d.seeds[s] > 0;
  }
  for (const s of Object.keys(d.stats)) d.stats[s] = count(raw.stats?.[s]);
  d.can.level = Math.min(count(raw.can?.level), CANS.length - 1);
  d.can.charges = Math.min(count(raw.can?.charges), CANS[d.can.level].charges);
  d.packing = Math.min(count(raw.packing), PACKING.length - 1);

  const room = { light: LIGHT.max, pot: POT.max };
  for (const it of Array.isArray(raw.placed) ? raw.placed : []) {
    if (!it || !Object.hasOwn(room, it.type ?? '') || ![it.x, it.z].every(Number.isFinite) || room[it.type] < 1) continue;
    room[it.type]--;
    const item = { id: d.nextId++, type: it.type, x: it.x, z: it.z, rot: count(it.rot) % 4 };
    if (it.type === 'pot') {
      const p = it.plant;
      item.plant = p && Object.hasOwn(STRAINS, p.strain ?? '')
        ? { strain: p.strain, grown: Math.min(STRAINS[p.strain].seconds, Math.max(0, num(p.grown, 0))), water: unit(p.water), watered: !!p.watered, dried: !!p.dried }
        : null;
    }
    d.placed.push(item);
  }
  d.pots = Math.min(count(raw.pots), room.pot);
  d.lights = Math.min(count(raw.lights), room.light);
  // Never hand back a game with nothing to grow in.
  if (room.light === LIGHT.max && !d.lights) d.lights = 1;
  if (room.pot === POT.max && !d.pots) d.pots = 1;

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
export const saveGame = (data) => write(KEY, data);
export const loadSettings = () => ({ ...SETTINGS, ...read(SETTINGS_KEY) });
export const saveSettings = (s) => write(SETTINGS_KEY, s);
