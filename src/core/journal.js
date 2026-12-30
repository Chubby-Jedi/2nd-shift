// The first shift, step by step. Worked out from what you own and have done, every time it's read, so it can't fall behind:
// doing things early or out of order ticks them off just the same.
import { STRAINS } from '../config.js';

export function journal(state) {
  const { stats } = state.data;
  const plants = state.everything.filter((p) => p.plant).map((p) => p.plant);
  const lit = state.pots.some((p) => state.lightFor(p));
  const steps = [
    ['Set up the grow light', state.everything.some((p) => p.type === 'light'), 'Pick it in your hotbar, then E to put it down.'],
    ['Put a pot under it', lit, 'Pots snap into the tray under the light.'],
    ['Plant a seed', plants.length > 0, 'Look at an empty pot and press E.'],
    ['Water it', plants.some((p) => p.watered), 'Hold E or the mouse button and keep the pour on the ring.'],
    ['Harvest a plant', stats.harvested > 0, 'A green tick floats over it when it is done.'],
    ['Pack a bag', stats.packed > 0, 'At the workbench. You need empty baggies.'],
    ['Sell to Dez or Vern', stats.sold > 0, 'Dez is at the court, Vern is in the park.'],
    ['Deliver a phone order', stats.delivered > 0, 'Texts arrive in Messages. Say yes, then go to their door.'],
  ];
  // Anything later proves everything before it. Deliveries don't prove a sale, so those two stand alone.
  const main = steps.slice(0, 7);
  const last = Math.max(main.findLastIndex((s) => s[1]), stats.delivered > 0 ? 5 : -1);
  return steps.map(([text, done, tip], i) => ({ text, tip, done: done || (i < 7 && i <= last) }));
}

/** What the business has done so far. */
export function ledger(state) {
  const { stats, rep } = state.data;
  const best = Object.values(STRAINS).filter((s, i) => Object.values(state.data.tried)[i]).at(-1);
  return [['Earned', `$${stats.earned}`], ['Bags sold', stats.sold], ['Deliveries', stats.delivered], ['Harvested', stats.harvested], ['Packed', stats.packed], ['Reputation', rep], ['Fanciest strain', best?.name ?? 'None']];
}
