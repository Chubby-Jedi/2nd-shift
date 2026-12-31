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

// zone: how big the open end of the bag is to aim for. The sums are in core/jobs.js.
export const PACKING = [
  { name: 'Folding Table Method', perFill: 1, zone: 0.07, cost: 0, blurb: 'You, a scoop, and optimism.' },
  { name: 'Foot Sealer', perFill: 2, zone: 0.085, cost: 90, blurb: 'Two bags per fill, and they open wider.' },
  { name: 'Bag-O-Matic', perFill: 4, zone: 0.105, cost: 240, blurb: 'Four bags per fill, wide open. Rattles the neighbors.' },
];
// Gear that only helps from the right spot. The rules are in core/layout.js. Distances in metres.
export const GEAR = {
  barrel: { price: 45, max: 2, reach: 2.2, wet: 2, blurb: 'Pots close by stay wet twice as long. Refill your can from it, too.' },
  fan: { price: 70, max: 2, reach: 4.2, width: 1.6, grow: 1.35, dry: 1.4, blurb: 'Plants in the breeze grow 35% faster but dry out quicker. Point it, and keep furniture out of the way.' },
  shelf: { price: 60, max: 1, bags: 1, blurb: 'Stand it against the workbench: one more bag in every fill.' },
};
export const CRISP_BONUS = 1.25; // well-filled bags sell for this much more

export const CUSTOMERS = {
  dez: { name: 'Dez', firstCraving: { strain: 'porch', left: 4 } },
  vern: { name: 'Vern', firstCraving: { strain: 'couch', left: 3 } },
};
export const DEMAND = { appetite: 12, regenSeconds: 8, cravingBonus: 1.4, cravingMin: 3, cravingMax: 6 };

// ---- Phone orders ----
// Reputation: a bag sold in person is worth 1, a delivered one 2, plus a bit for turning up. calls: orders you can have on the go. every: seconds between texts.
export const RANKS = [
  { at: 0, name: 'Nobody', calls: 1, every: 40 },
  { at: 25, name: 'Somebody', calls: 2, every: 32 },
  { at: 90, name: "Somebody's Guy", calls: 2, every: 26 },
  { at: 200, name: 'Known Quantity', calls: 3, every: 20 },
  { at: 400, name: 'Local Institution', calls: 4, every: 15 },
];
export const ORDERS = {
  waits: 100, // how long a text stays open before they ask someone else
  base: 150, perGrowth: 1.6, // time to deliver: base + this many growth times of the strain
  quick: 0.5, quickTip: 0.15, // arrive with this much of the time left and they tip
  heartTip: 0.04, hearts: 5, // regulars tip a little more per heart
  repBag: 2, repTrip: 2, repMissed: 4,
  moreChance: 0.3,
};
// rank: index into RANKS where they get your number. bags: order size. pays: times the plain price. building: id in world/layout.json.
export const CLIENTS = {
  nadine: {
    name: 'Nadine', building: 'Marigold', unit: '2A', rank: 0, bags: [2, 3], pays: 1.5, likes: ['porch', 'couch'], blurb: 'Night nurse. Polite, exhausted, always about to nap.',
    asks: ['Hi, sorry, is this the number? I have eleven minutes until I fall asleep standing up.', 'Off shift. On couch. Please advise.', 'My coworker says you deliver. My coworker says a lot of things.'],
    thanks: ['You are the only thing that showed up on time all week.', 'Bless you. I am going to be horizontal by the time you reach the curb.', 'If I ever see you at work, we have never met. Also, wash your hands.'],
    idle: ['"If this is about the smoke alarm, I took the battery out on purpose."', '"I just closed my eyes. Text first, please."'],
  },
  boyd: {
    name: 'Boyd', building: 'Fernside', unit: '1F', rank: 0, bags: [2, 4], pays: 1.4, likes: ['porch', 'midnight'], blurb: 'Insists it is all for the iguana. The iguana is named Also Boyd.',
    asks: ["It's for the iguana.", 'The iguana is asking again. He gets like this.', "Hypothetically, if an iguana wanted some. How soon could that iguana have it?"],
    thanks: ['He says thanks. He blinked, which is how he says thanks.', "I'll put this directly in the terrarium. Where I also sit.", 'You have a gift with reptiles.'],
    idle: ['"The iguana is not receiving visitors."', '"Is this about the iguana? Nobody told you about the iguana."'],
  },
  odette: {
    name: 'Odette', building: 'Bluebell', unit: '3C', rank: 1, bags: [2, 4], pays: 1.5, crisp: true, likes: ['couch', 'midnight'], blurb: 'Retired proofreader. Crisp bags only, and yes, every bag gets checked.',
    asks: ['I require the following. Kindly note the spelling of "require".', 'Your last text had two errors. I would like some bags anyway.', 'Neatly sealed, please. I am not an animal, and neither is this a sandwich.'],
    thanks: ['Acceptable. Do not let it go to your head.', 'Straight edges. I could weep.', 'I have marked your bag. Nine out of ten. The tenth is for humility.'],
    idle: ['"It is \'whom\'. Good day."', '"No soliciting. Two Ls? No. One."'],
  },
  twins: {
    name: 'Kip and Skip', building: 'Tangerine', unit: '2B', rank: 2, bags: [4, 6], pays: 1.45, likes: ['porch', 'couch', 'midnight'], blurb: 'Twins with one phone. They finish each other\'s orders.',
    asks: ["Hey it's Kip. And Skip. Stop typing, Skip. YOU stop typing.", "We're having people over. The people are us.", 'Skip said four. I said more than four. We settled it with a fight.'],
    thanks: ['Kip will count it. Skip will count it again. We trust you, just not each other.', 'Same time tomorrow? Skip says no. Skip is wrong.', 'You are our favorite person who is not one of us.'],
    idle: ['"Did you order something?" "Did YOU order something?"', '"Nobody home!" "Why would you say that out loud?"'],
  },
  fivec: {
    name: 'Unit 5C', building: 'Rosewood', unit: '5C', rank: 3, bags: [5, 8], pays: 1.6, crisp: true, hurry: 0.75, likes: ['midnight', 'couch'], blurb: 'Nobody has seen who lives there. The money is always exact and slightly warm.',
    asks: ['the usual.', 'soon.', 'bring it. the hallway light will be off. that is normal.'],
    thanks: ['A hand takes the bags. The mail slot closes. It opens again. "good."', '"you were quiet on the stairs. we noticed."', 'The money comes out already counted, in an envelope that says YOU.'],
    idle: ['The intercom breathes, briefly, and hangs up.', '"not now."'],
  },
};
