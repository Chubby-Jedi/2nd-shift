// Character level. Only the total is saved; the level is worked out from it, so changing the numbers in config never breaks a save.
import { PROGRESSION as P, NIGHT_WATCH } from '../config.js';

/** XP needed to get from this level to the next, or Infinity at the top. */
export function needFor(level, p = P) {
  if (level >= p.max) return Infinity;
  const last = p.needs.length;
  return level <= last ? p.needs[level - 1] : Math.round((p.needs[last - 1] * p.growth ** (level - last)) / 10) * 10;
}

/** { level, into, need, part }: how far into the level this much XP gets you. */
export function levelAt(xp, p = P) {
  let level = 1;
  let into = Math.max(0, Math.floor(xp));
  while (into >= needFor(level, p)) into -= needFor(level++, p);
  const need = needFor(level, p);
  return { level, into, need, part: need === Infinity ? 1 : into / need };
}

/** What one delivery is worth. */
export const deliveryXp = (bags, night = false, p = P) => Math.round((p.perOrder + p.perBag * bags) * (night ? NIGHT_WATCH.xp : 1));
