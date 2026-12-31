// The first shift, step by step. One list for everything that talks about it: the HUD, the Journal and the building view.
// It's worked out from what you own and have done, so doing things early, out of order or from the building view ticks them off
// just the same. Once ticked, a step stays ticked (data.steps), whatever you put away or eat afterwards.
import { STRAINS } from '../config.js';

export const STEPS = [
  ['Set up the grow light', 'Pick it in your hotbar, then E to put it down. Or press B and place it from above.'],
  ['Put a pot under it', 'Pots snap into the tray under the light.'],
  ['Plant a seed', 'Look at an empty pot and press E.'],
  ['Water it', 'Hold E or the mouse button, and follow the ring round the pot.'],
  ['Harvest a plant', 'A green tick floats over it when it is done.'],
  ['Pack a bag', 'At the workbench. Drag the buds into the bag.'],
  ['Sell to Dez or Vern', 'Dez is at the court, Vern is in the park.'],
  ['Deliver a phone order', 'Texts arrive in Messages. Say yes, then go to their door.'],
];
export const [LIGHT_UP, POT_UNDER, PLANT, WATER, HARVEST, PACK, SELL, DELIVER] = STEPS.keys();
const ALL = (1 << STEPS.length) - 1;

/** Every step done so far, as bits. */
export function stepsDone(state) {
  const { stats, steps = 0 } = state.data;
  const plants = state.everything.filter((p) => p.plant).map((p) => p.plant);
  const now = [
    state.everything.some((p) => p.type === 'light'), state.pots.some((p) => state.lightFor(p)), plants.length > 0, plants.some((p) => p.watered),
    stats.harvested > 0, stats.packed > 0, stats.sold > 0, stats.delivered > 0,
  ];
  let bits = now.reduce((n, done, i) => n | (done << i), steps & ALL);
  // Anything later proves everything before it. Deliveries don't prove a sale, so those two stand alone.
  const last = bits & (1 << DELIVER) ? Math.max(PACK, 31 - Math.clz32(bits & 127)) : 31 - Math.clz32(bits & 127);
  if (last >= 0) bits |= (2 << last) - 1;
  return bits;
}
/** The first step that isn't done, or -1. */
export function nextStep(state) { const bits = stepsDone(state); return bits === ALL ? -1 : STEPS.findIndex((_, i) => !(bits & (1 << i))); }

export function journal(state) {
  const bits = stepsDone(state);
  return STEPS.map(([text, tip], i) => ({ text, tip, done: !!(bits & (1 << i)) }));
}

/** What the business has done so far. */
export function ledger(state) {
  const { stats, rep } = state.data;
  const best = Object.values(STRAINS).filter((s, i) => Object.values(state.data.tried)[i]).at(-1);
  return [['Earned', `$${stats.earned}`], ['Bags sold', stats.sold], ['Deliveries', stats.delivered], ['Harvested', stats.harvested], ['Packed', stats.packed], ['Reputation', rep], ['Fanciest strain', best?.name ?? 'None']];
}
