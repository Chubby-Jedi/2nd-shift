// All balance numbers live here. Pure data, no three.js.
// Everything is invented for the game: timers are arcade timers, strains and prices are made up.
export const MINUTES_PER_SECOND = 2; // one full day = 12 real minutes
export const SHIFT_START = 16 * 60;
export const NIGHT = { from: 20 * 60, to: 5 * 60, bonus: 1.2 };

export const START = {
  money: 30,
  minutes: SHIFT_START,
  seeds: { porch: 2 },
  pots: 2,
  lights: 1,
  baggies: 8,
};

// seconds: real seconds of lit, watered growth. price: what a plain bag sells for.
export const STRAINS = {
  porch: { name: 'Porch Light', seed: 4, seconds: 90, yield: 3, price: 9, bud: '#a5d64f', accent: '#ffb547', blurb: 'Quick and cheap. Always left on.' },
  couch: { name: 'Couch Tax', seed: 10, seconds: 130, yield: 4, price: 14, bud: '#b48ae0', accent: '#ff8fb0', blurb: 'You sit down. It collects.' },
  midnight: { name: 'Midnight Oil', seed: 22, seconds: 180, yield: 5, price: 21, bud: '#5f8fe6', accent: '#7ff0d8', blurb: 'Slow, blue, worth the wait.' },
};
export const STRAIN_IDS = Object.keys(STRAINS);

export const PLANT = {
  waterSeconds: 50, // a full drink lasts this long
  thirstyAt: 0.3, // asks for water below this
  refuseAbove: 0.75, // won't take more above this
  careBonus: 1, // extra buds if it never ran dry
};
// Growth fraction where each visible stage begins.
export const STAGES = [
  { at: 0, name: 'Sprout' }, { at: 0.12, name: 'Seedling' }, { at: 0.3, name: 'Young plant' },
  { at: 0.52, name: 'Bushy' }, { at: 0.76, name: 'Budding' }, { at: 1, name: 'Mature' },
];

export const LIGHT = { price: 60, max: 4, slots: [-0.6, 0, 0.6], width: 1.8, depth: 0.8 };
export const POT = { price: 15, max: 12, size: 0.42 };
export const BAGGIES = { price: 5, count: 5 };

export const CANS = [
  { name: 'Tin Can', charges: 4, cost: 0, blurb: 'Four pours. Leaks a little.' },
  { name: 'Big Can', charges: 10, cost: 40, blurb: 'Ten pours before you see the sink again.' },
  { name: 'Shower Can', charges: 16, cost: 130, wide: true, blurb: 'One pour waters every pot under the same light.' },
];

// zone: half-width of the sweet spot on the fill gauge (0..1).
export const PACKING = [
  { name: 'Folding Table Method', perFill: 1, zone: 0.07, cost: 0, blurb: 'You, a scoop, and optimism.' },
  { name: 'Foot Sealer', perFill: 2, zone: 0.085, cost: 90, blurb: 'Two bags per fill, bigger sweet spot.' },
  { name: 'Bag-O-Matic', perFill: 4, zone: 0.105, cost: 240, blurb: 'Four bags per fill. Rattles the neighbors.' },
];
// Gear that only helps from the right spot. The rules are in core/layout.js. Distances in metres.
export const GEAR = {
  barrel: { price: 45, max: 2, reach: 1.5, wet: 2, blurb: 'Pots close by stay wet twice as long. Refill your can from it, too.' },
  fan: { price: 70, max: 2, reach: 4.2, width: 1.6, grow: 1.35, dry: 1.4, blurb: 'Plants in the breeze grow 35% faster but dry out quicker. Point it, and keep furniture out of the way.' },
  shelf: { price: 60, max: 1, bags: 1, blurb: 'Stand it against the workbench: one more bag in every fill.' },
};
export const CRISP_BONUS = 1.25; // well-filled bags sell for this much more

export const CUSTOMERS = {
  dez: { name: 'Dez', firstCraving: { strain: 'porch', left: 4 } },
  vern: { name: 'Vern', firstCraving: { strain: 'couch', left: 3 } },
};
export const DEMAND = { appetite: 12, regenSeconds: 8, cravingBonus: 1.4, cravingMin: 3, cravingMax: 6 };
