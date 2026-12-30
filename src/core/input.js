// Keyboard and mouse. Uses pointer lock, and falls back to click-and-drag where a page can't have it.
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
    this.lostAt = -1e9;

    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement && e.code !== 'Escape' && e.code !== 'Tab') return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.onKey?.(e.code, e);
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); this.onKeyUp?.(e.code); });
    canvas.addEventListener('wheel', (e) => { if (e.deltaY) this.onWheel?.(e.deltaY); }, { passive: true });
    addEventListener('blur', () => this.clear());
    canvas.addEventListener('mousedown', (e) => { if (e.button === 0) this.dragging = true; this.onPress?.(e); });
    addEventListener('mouseup', () => { this.dragging = false; });
    addEventListener('mousemove', (e) => {
      this.px = e.clientX; this.py = e.clientY; this.moved = true;
      if (!this.locked && !this.dragging) return;
      // Some browsers emit a rogue huge delta right after locking.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
    });
    document.addEventListener('pointerlockchange', () => {
      if (this.locked) {
        if (!this.wanted) this.unlock(); // granted late, after a panel already opened
        return;
      }
      this.clear();
      if (!this.wanted) return; // the game let go of it
      // Panels opening and closing quickly: this is the last release arriving late, not the player pressing Esc
      if (performance.now() - this.askedAt < 400) { this.lock(); return; }
      this.lostAt = performance.now();
      this.onLockLost?.();
    });
  }

  get locked() { return document.pointerLockElement === this.canvas; }

  async lock() {
    this.wanted = true;
    this.askedAt = performance.now(); // even if it still looks locked: a release may be on its way
    if (this.locked) return;
    try { await this.canvas.requestPointerLock(); } catch { /* drag to look still works */ }
  }

  unlock() {
    this.wanted = false;
    if (!this.locked) return;
    document.exitPointerLock();
  }

  held(code) { return this.keys.has(code) ? 1 : 0; }
  clear() { this.keys.clear(); this.dragging = false; this.dx = this.dy = 0; }
  takeLook() { const d = [this.dx, this.dy]; this.dx = this.dy = 0; return d; }
}
