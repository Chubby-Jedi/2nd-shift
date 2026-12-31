import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/core/input.js';

// A browser that answers mouse capture requests only when told to, the way a busy one does.
function browser(t) {
  const on = {}, listen = (k, f) => { on[k] = f; }, queue = [];
  let now = 10_000;
  const canvas = { addEventListener: listen, requestPointerLock: async () => { queue.push(canvas); } };
  const old = { document: globalThis.document, addEventListener: globalThis.addEventListener };
  globalThis.document = { pointerLockElement: null, addEventListener: listen, exitPointerLock: () => { queue.push(null); } };
  globalThis.addEventListener = listen;
  const none = class {}; globalThis.HTMLInputElement ??= none;
  t.mock.method(performance, 'now', () => now);
  t.after(() => Object.assign(globalThis, old));
  const input = new Input(canvas);
  let pauses = 0;
  input.onLockLost = () => { pauses++; };
  const change = (to) => { document.pointerLockElement = to; on.pointerlockchange(); };
  return { input, wait: (ms) => { now += ms; }, settle: () => { while (queue.length) change(queue.shift()); }, esc: () => change(null), on, key: (code, more) => ({ code, target: null, preventDefault() {}, ...more }), pauses: () => pauses };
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

test('keys held through a panel still work after it, and nothing sticks', (t) => {
  const { input, on, key } = browser(t);
  on.keydown(key('KeyW')); on.keydown(key('KeyD'));
  input.unlock(); on.pointerlockchange(); on.keyup(key('KeyD'));
  assert.deepEqual([input.held('KeyW'), input.held('KeyD')], [1, 0]);
  on.keydown(key('ShiftLeft')); on.mousemove({ shiftKey: false, movementX: 0, movementY: 0 }); assert.equal(input.held('ShiftLeft'), 0);
  on.keyup(key('MetaLeft', { key: 'Meta' })); assert.equal(input.held('KeyW'), 0, 'Command swallows other key releases');
  on.keydown(key('KeyW')); on.blur(); assert.equal(input.held('KeyW'), 0, 'gone to another window');
});

test('a click that starts and ends between two frames is not lost', (t) => {
  const { input, on } = browser(t);
  on.mousedown({ button: 0, clientX: 40, clientY: 50 }); on.mouseup({});
  assert.equal(input.dragging, false);
  assert.deepEqual(input.takePresses().map((p) => [p.mouse, p.px, p.py]), [[true, 40, 50]]);
  assert.equal(input.takePresses().length, 0, 'and counts once');
});

test('when the browser refuses the mouse, the next key asks again', (t) => {
  const b = browser(t);
  let asked = 0; b.input.canvas.requestPointerLock = async () => { asked++; throw new Error('too soon'); };
  b.input.lock(); assert.equal(asked, 1);
  b.wait(4000); b.on.keydown(b.key('KeyW')); assert.equal(asked, 2);
  b.input.unlock(); b.wait(4000); b.on.keydown(b.key('KeyW')); assert.equal(asked, 2, 'not while a panel is up');
});
