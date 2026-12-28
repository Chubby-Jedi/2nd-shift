// All balance numbers live here. Pure data, no three.js.
export const START = { money: 20, jars: 2, minutes: 16 * 60 };
export const JAR_PRICE = 4;
export const MINUTES_PER_SECOND = 2; // one full day = 12 real minutes
export const SHIFT_START = 16 * 60;
export const NIGHT = { from: 20 * 60, to: 5 * 60, bonus: 1.25 };

export const QUALITY = {
  flat: { name: 'Flat Hum', price: 6, color: '#8fa3ad', blurb: 'Technically a sound.' },
  clean: { name: 'Clean Hum', price: 11, color: '#4fd0c0', blurb: 'Like a fridge that respects you.' },
  resonant: { name: 'Resonant Hum', price: 17, color: '#ffc145', blurb: 'You feel it in your fillings.' },
};
export const QUALITY_ORDER = ['resonant', 'clean', 'flat'];

// zone: half-width of the "good" band on the dial (dial runs 0..1).
export const STATION = [
  { name: 'Secondhand Condenser', capacity: 2, seconds: 14, zone: 0.1, cost: 0 },
  { name: 'Twin-Horn Condenser', capacity: 4, seconds: 12, zone: 0.125, cost: 70 },
  { name: 'Industrial Condenser', capacity: 8, seconds: 10, zone: 0.15, cost: 180 },
];
