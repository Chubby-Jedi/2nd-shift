// Keyboard and mouse. Uses pointer lock, and falls back to click-and-drag where a page can't have it.
const GAP = 4000; // ms to keep asking for the mouse, and to do without it

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.dx = 0;
    this.dy = 0;
    this.dragging = false;
    this.px = this.py = 0; // the pointer, for when it isn't captured
    this.moved = false;
    this.onKey = null; // (code, event) => void, ignores auto-repeat
    this.onKeyUp = null;
    this.onLockLost = null;
    this.wanted = false; // does the game want the mouse right now?
    this.askedAt = -1e9;
    this.lostAt = this.triedAt = -1e9;
    this.freeUntil = -1e9; // see `loose`
    this.presses = []; // clicks and E presses since the last look, with where the mouse was. A quick one can start and end between two frames

    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement && e.code !== 'Escape' && e.code !== 'Tab') return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code !== 'Escape' && e.code !== 'Tab') this.recapture();
      if (e.code === 'KeyE' || e.code === 'Space') this.press();
      this.onKey?.(e.code, e);
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.key === 'Meta') this.keys.clear(); // a Mac never says when keys pressed along with Command are let go
      this.onKeyUp?.(e.code);
    });
    canvas.addEventListener('wheel', (e) => { if (e.deltaY) this.onWheel?.(e.deltaY); }, { passive: true });
    addEventListener('blur', () => this.clear()); // keys let go in another window are never reported here
    canvas.addEventListener('mousedown', (e) => { if (e.button === 0) { this.dragging = true; this.px = e.clientX; this.py = e.clientY; this.press(true); } });
    addEventListener('pointerdown', () => this.recapture()); // a click is the one thing every browser accepts as asking
    addEventListener('mouseup', () => { this.dragging = false; });
    addEventListener('mousemove', (e) => {
      if (!e.shiftKey) { this.keys.delete('ShiftLeft'); this.keys.delete('ShiftRight'); } // both held and one let go: some browsers only report the last
      this.px = e.clientX; this.py = e.clientY; this.moved = true;
      if (!this.locked && !this.dragging && !this.loose) return;
      // Some browsers emit a rogue huge delta right after locking.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
    });
    document.addEventListener('pointerlockchange', () => {
      if (this.locked) {
        if (!this.wanted) this.unlock(); // granted late, after a panel already opened
        else { clearTimeout(this.retry); this.hide(true); }
        return;
      }
      this.settle(); // not clear(): whoever is still holding W means it
      if (!this.wanted) return; // the game let go of it
      // Panels opening and closing quickly: this is the last release arriving late, not the player pressing Esc
      if (performance.now() - this.askedAt < 400) { this.lock(); return; }
      this.lostAt = performance.now();
      this.hide(false);
      this.onLockLost?.();
    });
  }

  /** Is moving the mouse turning your head right now? */
  get steering() { return this.locked || this.loose; }

  get locked() { return document.pointerLockElement === this.canvas; }

  /**
   * After Esc a browser won't hand the mouse over again for a second or more. In that gap the pointer is hidden and moving it turns
   * your head all the same, so closing a screen gives you control right away, whether the browser has caught up or not.
   */
  get loose() { return this.wanted && !this.locked && performance.now() < this.freeUntil; }

  /** Show or hide the pointer. Only ever hidden while the mouse is steering. */
  hide(on) {
    clearTimeout(this.showing);
    this.canvas.ownerDocument?.documentElement?.classList.toggle('steering', on);
  }

  async lock() {
    this.wanted = true;
    this.freeUntil = performance.now() + GAP;
    this.hide(true);
    this.showing = setTimeout(() => { if (!this.locked) this.hide(false); }, GAP); // no luck: show it, so you can click or drag instead
    this.askedAt = performance.now(); // even if it still looks locked: a release may be on its way
    if (this.locked) return;
    this.ask();
  }

  /** Browsers refuse for about a second after Esc. Keep asking for a little while, so the mouse comes back by itself. */
  async ask(until = performance.now() + GAP) {
    clearTimeout(this.retry);
    if (!this.wanted || this.locked) return;
    this.triedAt = performance.now();
    try { await this.canvas.requestPointerLock(); } catch { /* drag to look still works */ }
    if (this.wanted && !this.locked && performance.now() < until) this.retry = setTimeout(() => this.ask(until), 200);
  }

  /** Playing without the mouse? Any key you press is another chance to get it back. */
  recapture() { if (this.wanted && !this.locked && performance.now() - Math.max(this.lostAt + 1000, this.triedAt) > 300) this.ask(0); }

  unlock() {
    this.wanted = false;
    this.hide(false);
    clearTimeout(this.retry);
    if (!this.locked) return;
    document.exitPointerLock();
  }

  held(code) { return this.keys.has(code) ? 1 : 0; }
  press(mouse = false) { this.presses.push({ mouse, dx: this.dx, dy: this.dy, px: this.px, py: this.py, locked: this.steering }); if (this.presses.length > 12) this.presses.shift(); }
  takePresses() { const p = this.presses; this.presses = []; return p; }
  /** Something else had the mouse for a while: forget what it did, but not which keys are down. */
  settle() { this.dragging = false; this.dx = this.dy = 0; this.presses = []; }
  clear() { this.keys.clear(); this.settle(); }
  takeLook() { const d = [this.dx, this.dy]; this.dx = this.dy = 0; return d; }
}
