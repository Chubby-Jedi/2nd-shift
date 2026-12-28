import { newData } from './state.js';
import { STATION, QUALITY } from '../config.js';

const KEY = '2nd-shift/save';
const SETTINGS_KEY = '2nd-shift/settings';
const SETTINGS = { sensitivity: 1, volume: 0.6, quality: 'high' };

const count = (v, fallback) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);
const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);

/** Turn whatever was in storage into a valid game, or null if it is hopeless. */
export function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== 1) return null;
  const d = newData();
  d.money = count(raw.money, d.money);
  d.jars = count(raw.jars, d.jars);
  for (const q of Object.keys(d.hum)) d.hum[q] = count(raw.hum?.[q], 0);
  for (const s of Object.keys(d.stats)) d.stats[s] = count(raw.stats?.[s], 0);
  d.clock.day = Math.max(1, count(raw.clock?.day, 1));
  d.clock.minutes = num(raw.clock?.minutes, d.clock.minutes) % 1440;
  if (d.clock.minutes < 0) d.clock.minutes = 0;

  const s = raw.station ?? {};
  d.station.level = Math.min(count(s.level, 0), STATION.length - 1);
  const batch = Math.min(count(s.batch, 0), STATION[d.station.level].capacity);
  if (batch > 0 && ['tuning', 'running', 'ready'].includes(s.status)) {
    const def = STATION[d.station.level];
    const tuning = s.status === 'tuning'; // closed the tab mid-tune: it comes out Flat
    d.station.status = tuning ? 'running' : s.status;
    d.station.batch = batch;
    d.station.quality = !tuning && Object.hasOwn(QUALITY, s.quality ?? '') ? s.quality : 'flat';
    d.station.remaining = d.station.status === 'ready' ? 0
      : Math.min(def.seconds, Math.max(0, tuning ? def.seconds : num(s.remaining, def.seconds)));
  }
  const p = raw.player;
  if (p && [p.x, p.z, p.yaw, p.pitch].every(Number.isFinite)) d.player = { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch };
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
