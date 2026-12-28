import test from 'node:test';
import assert from 'node:assert/strict';
import { GameState, newData, formatClock } from '../src/core/state.js';
import { sanitize } from '../src/core/save.js';
import { Tuner } from '../src/systems/tuner.js';
import { Colliders } from '../src/world/collision.js';
import { STATION, QUALITY, JAR_PRICE } from '../src/config.js';

test('full loop: produce, collect, sell, rebuy, upgrade', () => {
  const g = new GameState();
  let guard = 0;
  while (g.data.station.level === 0 && guard++ < 30) {
    if (g.data.jars) {
      assert.ok(g.startBatch().ok);
      assert.ok(g.finishTuning('clean').ok);
      assert.equal(g.collect().ok, false);
      g.tick(60);
      assert.ok(g.collect().ok);
      assert.ok(g.sellAll().ok);
    }
    if (!g.upgradeStation().ok) g.buyJars(Math.min(2, Math.floor(g.data.money / JAR_PRICE)));
  }
  assert.equal(g.data.station.level, 1);
  assert.ok(guard < 12, `first upgrade took ${guard} batches`);
});

test('no action can overspend, oversell or double-dip', () => {
  const g = new GameState();
  assert.equal(g.buyJars(6).ok, false);
  assert.equal(g.buyJars(-1).ok, false);
  assert.equal(g.sell('clean').ok, false);
  assert.equal(g.sell('clean', -5).ok, false);
  assert.equal(g.upgradeStation().ok, false);
  assert.equal(g.data.money, 20);
  g.startBatch();
  assert.equal(g.startBatch().ok, false);
  assert.equal(g.finishTuning('flat').ok, true);
  assert.equal(g.finishTuning('resonant').ok, false);
});

test('even the worst quality turns a profit, and broke players get a jar', () => {
  assert.ok(QUALITY.flat.price > JAR_PRICE);
  const g = new GameState();
  assert.equal(g.takePityJar().ok, false);
  Object.assign(g.data, { money: 0, jars: 0 });
  assert.ok(g.takePityJar().ok);
  assert.equal(g.takePityJar().ok, false);
});

test('night pays more; sleeping always lands on the next 4 PM', () => {
  const g = new GameState();
  const day = g.priceOf('clean');
  g.data.clock.minutes = 22 * 60;
  assert.ok(g.priceOf('clean') > day);
  g.sleep();
  assert.deepEqual(g.data.clock, { day: 2, minutes: 960 });
  g.sleep();
  assert.deepEqual(g.data.clock, { day: 3, minutes: 960 });
  g.data.clock.minutes = 60;
  g.sleep();
  assert.deepEqual(g.data.clock, { day: 3, minutes: 960 });
  assert.equal(formatClock(0), '12:00 AM');
  assert.equal(formatClock(963), '4:00 PM');
});

test('saves round-trip; damaged ones are repaired or refused', () => {
  const g = new GameState();
  g.startBatch(); g.finishTuning('resonant'); g.tick(3);
  g.data.player = { x: 1, z: 2, yaw: 0, pitch: 0 };
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(g.data))), g.data);
  assert.equal(sanitize(null), null);
  assert.equal(sanitize({ version: 99 }), null);
  const bad = sanitize({ version: 1, money: 'lots', jars: -4, station: { level: 50, status: 'ready', batch: 2, quality: 'toString' } });
  assert.equal(bad.money, 20);
  assert.equal(bad.jars, newData().jars);
  assert.equal(bad.station.level, STATION.length - 1);
  assert.equal(bad.station.quality, 'flat');
  const mid = new GameState(); mid.startBatch();
  assert.deepEqual([sanitize(mid.data).station.status, sanitize(mid.data).station.quality], ['running', 'flat']);
});

test('tuner scores timing', () => {
  const play = (offset) => {
    const t = new Tuner(0.1, () => 0.5);
    while (!t.done) {
      while (Math.abs(t.needle - (t.center + offset)) > 0.01) t.update(0.004);
      t.stop();
    }
    return t.quality;
  };
  assert.equal(play(0), 'resonant');
  assert.equal(play(0.08), 'clean');
  assert.equal(play(0.3), 'flat');
});

test('collision keeps a sprinting player out of walls and blocks reach', () => {
  const c = new Colliders();
  c.add(0, 0.2, -5, 5);
  const p = { x: -1, z: 0 };
  for (let i = 0; i < 200; i++) { p.x += 7 / 60; c.resolve(p, 0.3); }
  assert.ok(p.x <= -0.299);
  assert.ok(c.blocked(-1, 0, 1, 0));
  assert.ok(!c.blocked(-1, 0, -0.5, 4));
});
