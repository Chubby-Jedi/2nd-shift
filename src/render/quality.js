// Graphics presets, plus the sliders that override them, and the rules for picking one when the player hasn't.
// cap: most device pixels drawn per screen pixel. lamps: streetlights that really light things (the rest keep their glow on the ground). far: where the fog closes, and nothing past it is drawn.
// look: which materials (see surfaces.js). detail: metres out to where blocks switch to the light version of the city.
export const PRESETS = {
  basic: { shadows: 0, reflections: 0, particles: 0, resolution: 0.5, motionBlur: 0, post: false, samples: 0, ao: 0, bloom: false, volumetrics: false, cap: 1, lamps: 2, far: 62, look: 'simple', detail: 0 },
  low: { shadows: 0, reflections: 0, particles: 0.3, resolution: 0.75, motionBlur: 0, post: false, samples: 0, ao: 0, bloom: false, volumetrics: false, cap: 1, lamps: 4, far: 130, look: 'normal', detail: 10 },
  medium: { shadows: 1, reflections: 0, particles: 0.6, resolution: 1, motionBlur: 0, post: true, samples: 0, ao: 0, bloom: true, volumetrics: false, cap: 1.25, lamps: 6, far: 130, look: 'rich', detail: 35 },
  high: { shadows: 2, reflections: 1, particles: 1, resolution: 1, motionBlur: 0.35, post: true, samples: 4, ao: 8, bloom: true, volumetrics: true, cap: 2, lamps: 6, far: 130, look: 'rich', detail: 70 },
  ultra: { shadows: 3, reflections: 2, particles: 1.6, resolution: 1.5, motionBlur: 0.35, post: true, samples: 4, ao: 14, bloom: true, volumetrics: true, cap: 2, lamps: 6, far: 130, look: 'rich', detail: 999 },
};
export const NAMES = { basic: 'Bare minimum', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
const LADDER = Object.keys(PRESETS);
export const SHADOWS = [
  { name: 'Off' },
  { name: 'Low', size: 1024, radius: 1.6, lamps: false },
  { name: 'High', size: 2048, radius: 2.6, lamps: true },
  { name: 'Ultra', size: 4096, radius: 4.2, lamps: true },
];
export const TUNABLE = ['shadows', 'reflections', 'particles', 'resolution', 'motionBlur'];

/** Is the browser drawing with the processor, because it has no graphics card or won't use it? */
export const noCard = (gpu = '') => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu);

/** Starting preset for a graphics card, going by the name the browser gives it. Unknown names get Medium. */
export function detect(gpu = '') {
  if (noCard(gpu)) return 'basic'; // no graphics card at all
  if (/mali|adreno|powervr|videocore|intel.*(hd graphics|gma)/i.test(gpu)) return 'low';
  return 'medium';
}

/** What the game settled on last time, if it still counts. It doesn't without a graphics card, or when the card isn't the one it was learned on. */
function learned({ auto, autoFor }, gpu) {
  if (!Object.hasOwn(PRESETS, auto ?? '') || noCard(gpu)) return null;
  return autoFor === gpu || (!autoFor && auto === 'high') ? auto : null; // High without a name: players from before there were presets
}

/** What this machine could actually keep up with last time: { for, name, trim, gpu }. Only counts while the same preset is asked for on the same card. */
export function settled({ quality, stable }, gpu) {
  const asked = Object.hasOwn(PRESETS, quality) ? quality : 'auto';
  if (!stable || stable.for !== asked || stable.gpu !== gpu || !Object.hasOwn(PRESETS, stable.name ?? '')) return { eased: null, trim: 0 };
  return { eased: asked !== 'auto' && stable.name !== asked ? stable.name : null, trim: Math.max(0, Math.min(TRIMS.length - 1, Math.round(stable.trim) || 0)) };
}

/** The preset in use. `picked` is false when the game chose it, which means the game may also lower it. */
export function resolve(settings, gpu = '') {
  const picked = Object.hasOwn(PRESETS, settings.quality);
  const auto = learned(settings, gpu) ?? detect(gpu);
  const name = picked ? settings.quality : auto;
  const out = { ...PRESETS[name], name, picked };
  for (const k of TUNABLE) if (Number.isFinite(settings.gfx?.[k])) out[k] = settings.gfx[k];
  out.shadows = Math.max(0, Math.min(3, Math.round(out.shadows)));
  return out;
}

/** Without a graphics card every pixel is painted by the processor, so big windows get fewer of them. Then two more steps down if it's still slow. */
const PIXELS = 250000;
export const TRIMS = [1, 0.84, 0.7];
export const trimmed = (gfx, w, h, trim, gpu) => gfx.resolution * TRIMS[trim] * (gfx.name === 'basic' && noCard(gpu) ? Math.min(1, Math.sqrt(PIXELS / (w * h * gfx.resolution ** 2))) : 1);

/** Where to go when it can't be played: straight to the bottom without a graphics card, two steps with one. */
export const rescue = (name, gpu) => (name === 'basic' ? null : noCard(gpu) ? 'basic' : LADDER[Math.max(0, LADDER.indexOf(name) - 2)]);

export const below = (name) => LADDER[LADDER.indexOf(name) - 1] ?? null;

const WINDOW = 1500; // ms looked at in one go
const SETTLE = 2500; // ms ignored after a change, while shaders compile
const SLOW = 36; // average ms a frame, about 28 FPS
const FAST = 19; // keeping up with a 60 Hz screen, near enough
const DIRE = 125; // 8 FPS: not playable, whoever picked the preset

/** Watches frame times and says when to drop a preset: 'slow' after four bad windows in a row, 'dire' after two that can't be played, 'fast' after ten with time to spare. */
export class Governor {
  constructor() { this.reset(); }
  reset() { this.wait = SETTLE; this.time = 0; this.count = 0; this.bad = 0; this.dire = 0; this.good = 0; }
  feed(ms) {
    if (this.wait > 0) { this.wait -= ms; return null; }
    if (ms > 2000) return null; // a stall or a sleeping laptop says nothing about the preset
    this.time += ms; this.count++;
    if (this.time < WINDOW || this.count < 3) return null;
    const avg = this.time / this.count;
    this.time = this.count = 0;
    this.bad = avg > SLOW ? this.bad + 1 : 0;
    this.dire = avg > DIRE ? this.dire + 1 : 0;
    this.good = avg < FAST ? this.good + 1 : 0;
    if (this.dire >= 2) return 'dire';
    return this.bad >= 4 ? 'slow' : this.good >= 10 ? 'fast' : null;
  }
}
