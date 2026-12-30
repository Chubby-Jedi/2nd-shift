import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/core/input.js';

// A browser that answers mouse capture requests only when told to, the way a busy one does.
function browser(t) {
  const on = {}, listen = (k, f) => { on[k] = f; }, queue = [];
  let now = 10_000;
  const canvas = { addEventListener() {}, requestPointerLock: async () => { queue.push(canvas); } };
  const old = { document: globalThis.document, addEventListener: globalThis.addEventListener };
  globalThis.document = { pointerLockElement: null, addEventListener: listen, exitPointerLock: () => { queue.push(null); } };
  globalThis.addEventListener = () => {};
  t.mock.method(performance, 'now', () => now);
  t.after(() => Object.assign(globalThis, old));
  const input = new Input(canvas);
  let pauses = 0;
  input.onLockLost = () => { pauses++; };
  const change = (to) => { document.pointerLockElement = to; on.pointerlockchange(); };
  return { input, wait: (ms) => { now += ms; }, settle: () => { while (queue.length) change(queue.shift()); }, esc: () => change(null), pauses: () => pauses };
}

test('a mouse release that arrives late does not pause the game', (t) => {
  const b = browser(t);
  b.input.lock(); b.settle(); b.wait(5000);
  b.input.unlock(); // a panel opens
  b.input.lock(); // and closes before the browser has let go
  b.wait(30); b.settle();
  assert.equal(b.pauses(), 0);
  assert.ok(b.input.locked, 'and the mouse is captured again');
});

test('Esc while playing still pauses', (t) => {
  const b = browser(t);
  b.input.lock(); b.settle(); b.wait(5000);
  b.esc();
  assert.equal(b.pauses(), 1);
});
