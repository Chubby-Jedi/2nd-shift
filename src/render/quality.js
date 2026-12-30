// Graphics presets, plus the sliders that override them.
export const PRESETS = {
  low: { shadows: 0, reflections: 0, particles: 0.3, resolution: 0.75, motionBlur: 0, post: false, samples: 0, ao: 0, bloom: false, volumetrics: false, city: 'low' },
  medium: { shadows: 1, reflections: 0, particles: 0.6, resolution: 1, motionBlur: 0, post: true, samples: 0, ao: 0, bloom: true, volumetrics: false, city: 'high' },
  high: { shadows: 2, reflections: 1, particles: 1, resolution: 1, motionBlur: 0.35, post: true, samples: 4, ao: 8, bloom: true, volumetrics: true, city: 'high' },
  ultra: { shadows: 3, reflections: 2, particles: 1.6, resolution: 1.5, motionBlur: 0.35, post: true, samples: 4, ao: 14, bloom: true, volumetrics: true, city: 'high' },
};
export const SHADOWS = [
  { name: 'Off' },
  { name: 'Low', size: 1024, radius: 1.6, lamps: false },
  { name: 'High', size: 2048, radius: 2.6, lamps: true },
  { name: 'Ultra', size: 4096, radius: 4.2, lamps: true },
];
export const TUNABLE = ['shadows', 'reflections', 'particles', 'resolution', 'motionBlur'];

/** The preset, with anything the player moved by hand on top. */
export function resolve(settings) {
  const base = PRESETS[settings.quality] ?? PRESETS.high;
  const out = { ...base, name: PRESETS[settings.quality] ? settings.quality : 'high' };
  for (const k of TUNABLE) if (Number.isFinite(settings.gfx?.[k])) out[k] = settings.gfx[k];
  out.shadows = Math.max(0, Math.min(3, Math.round(out.shadows)));
  return out;
}
