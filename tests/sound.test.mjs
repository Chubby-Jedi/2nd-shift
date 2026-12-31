// The sounds as numbers. Whether they're nice is for ears; that they don't click, clip, whine or drone can be checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { NAMES, LOOPS, make, takes, loop } from '../src/core/sounds.js';

const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
const peak = (a) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

test('every sound starts and ends in silence, never clips, and stays in one loudness range', () => {
  for (const name of NAMES) for (let i = 0; i < takes(name); i++) for (const rate of [44100, 48000]) {
    const d = make(name, i, rate);
    assert.ok(d.every(Number.isFinite), `${name}: broken numbers`);
    assert.ok(Math.abs(d[0]) < 0.02 && Math.abs(d.at(-1)) < 0.001, `${name}: clicks at an end`);
    let jump = 0; for (let k = 1; k < d.length; k++) jump = Math.max(jump, Math.abs(d[k] - d[k - 1]));
    assert.ok(jump < 0.13, `${name}: jumps by ${jump}`);
    assert.ok(peak(d) > 0.08 && peak(d) < 0.32, `${name}: peak ${peak(d)}`);
    assert.ok(Math.abs(d.reduce((s, v) => s + v, 0) / d.length) < 0.004, `${name}: off centre`);
  }
});

test('repeated sounds have takes that differ', () => {
  for (const name of ['step', 'snip', 'pour', 'tap', 'rustle']) { assert.ok(takes(name) > 1); assert.notDeepEqual(make(name, 0).slice(200, 260), make(name, 1).slice(200, 260), name); }
});

test('loops join up, and the grow light stays far below everything else', () => {
  for (const name of LOOPS) {
    const d = loop(name), step = d.slice(1).reduce((m, v, i) => Math.max(m, Math.abs(v - d[i])), 0);
    assert.ok(Math.abs(d[0] - d.at(-1)) <= step, `${name}: seam`);
  }
  assert.ok(rms(loop('light')) * 0.012 < rms(make('step')) / 5, 'right next to it');
});

test('every sound the game asks for exists', () => {
  const files = ['src', 'src/systems', 'src/ui', 'src/core'].flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.js')).map((f) => readFileSync(`${d}/${f}`, 'utf8')));
  const used = new Set(files.flatMap((s) => [...s.matchAll(/sound\.play\(([^;]*?)\)/g), ...s.matchAll(/this\.cue\([^)]*?,\s*t,\s*('\w+')/g)].flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]))));
  assert.ok(used.size > 15, [...used].join());
  for (const n of used) assert.ok(NAMES.includes(n), `no sound called ${n}`);
});
