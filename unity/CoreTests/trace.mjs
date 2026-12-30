// Plays the original JavaScript rules at random and records every call and result, for the C# port to replay.
import { writeFileSync } from 'node:fs';
import { GameState, newData } from '../../src/core/state.js';
import { sanitize } from '../../src/core/save.js';
import { STRAIN_IDS } from '../../src/config.js';

const lcg = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const clone = (x) => JSON.parse(JSON.stringify(x));
const games = [];
for (let seed = 1; seed <= 60; seed++) {
  const pick = lcg(seed * 7919);
  const one = (list) => list[Math.floor(pick() * list.length)];
  const g = new GameState(newData(), lcg(seed));
  if (seed % 3 === 0) g.data.money = 2000; // so the late upgrades get exercised too
  const start = clone(g.data);
  const steps = [];
  const spot = () => [Math.round((-27 + pick() * 8) * 10) / 10, Math.round((-15 + pick() * 6) * 10) / 10];
  for (let i = 0; i < 700; i++) {
    const id = one([...g.data.placed.map((p) => p.id), 99]);
    const slot = g.lights.flatMap((l) => g.freeSlots(l))[0];
    const at = slot && pick() < 0.7 ? [slot.x, slot.z] : spot();
    const strain = one([...STRAIN_IDS, 'nope']);
    const who = one(['dez', 'vern']);
    const ops = {
      tick: () => [Math.round(pick() * 200) / 10], sleep: () => [], buy: () => [one(['seed:porch', 'seed:couch', 'seed:midnight', 'pot', 'light', 'can', 'baggies', 'packing', 'bad']), one([1, 1, 3, 0, -1])],
      takeHandout: () => [], place: () => (pick() < 0.35 ? ['light', ...spot(), one([0, 1, 2, 3])] : ['pot', ...at, 0]), move: () => [id, ...at, one([0, 1, 2, 3])],
      stow: () => [id], plant: () => [id, strain], water: () => [id], fillCan: () => [], harvest: () => [id], pack: () => [strain, one(['crisp', 'plain', 'gold'])],
      sell: () => [who, pick() < 0.8 ? g.bestCart(who) : { porch: { crisp: Math.floor(pick() * 4), plain: Math.floor(pick() * 4) } }],
    };
    const weights = ['tick', 'tick', 'tick', 'tick', 'buy', 'buy', 'place', 'place', 'plant', 'plant', 'plant', 'water', 'water', 'water', 'harvest', 'harvest', 'harvest', 'pack', 'pack', 'pack', 'sell', 'fillCan', 'takeHandout', pick() < 0.15 ? 'move' : 'tick', pick() < 0.15 ? 'stow' : 'water', pick() < 0.1 ? 'sleep' : 'tick'];
    const op = one(weights);
    const args = clone(ops[op]());
    const r = g[op](...args);
    const cart = g.bestCart(who);
    steps.push({
      op, args, ok: r?.ok ?? true, reason: r?.reason ?? null, total: r?.total ?? null,
      goal: g.objective(i % 2 === 1), who, cart, catalog: g.catalog(),
      info: g.pots.map((p) => { const { empty, need, status, stage, left, perfect } = g.plantInfo(p); return { empty, need: need ?? null, status, stage: stage ?? 0, left: left ?? 0, perfect: perfect ?? false }; }),
      data: i % 10 === 9 ? clone(g.data) : undefined,
    });
  }
  games.push({ seed, start, steps });
}
const end = games[5].steps.at(-1).data;
const saves = [end, null, 7, [], { version: 99 }, { version: '2' }, { version: 2 },
  { version: 1, money: 50, jars: 2, hum: { flat: 0, clean: 1, resonant: 2 }, station: { level: 1, status: 'idle' }, clock: { day: 4, minutes: 1000 } },
  { version: 1, station: { batch: 4, quality: 'resonant', level: 9 } }, { version: 1, station: { batch: 4, quality: 'odd' }, hum: 3 },
  { version: 2, money: 'lots', seeds: { porch: -3 }, can: { level: 9 }, clock: { day: -4, minutes: 5000 }, placed: [null, 4, { type: 'toString', x: 0, z: 0 }, { type: 'pot', x: 1, z: 1, plant: { strain: 'constructor' } }, { type: 'pot', x: 'a', z: 1 }] },
  { version: 2, money: 12.9, packing: 44, seeds: 5, bags: { porch: { crisp: 2.5 } }, placed: Array.from({ length: 20 }, (_, i) => ({ type: i % 3 ? 'pot' : 'light', x: i, z: 1, rot: i, plant: { strain: 'couch', grown: 1e9, water: 4, watered: true } })), customers: { dez: { appetite: 99, regen: -2, craving: { strain: 'midnight', left: 50 } }, vern: 3 }, player: { x: 1, z: 2, yaw: 3 } },
].map((raw) => ({ raw: JSON.stringify(raw), want: sanitize(clone(raw)) }));
writeFileSync(new URL('./trace.json', import.meta.url), JSON.stringify({ games, saves }));
console.log(games.length, 'games', games.reduce((n, g) => n + g.steps.length, 0), 'steps', saves.length, 'saves');
const done = {};
for (const g of games) for (const s of g.steps) if (s.ok) done[s.op] = (done[s.op] ?? 0) + 1;
console.log('succeeded:', JSON.stringify(done));
