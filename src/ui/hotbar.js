// The ten slots at the bottom of the screen. Drawn by the page, not the 3D view, so it stays sharp on any preset.
import { el } from './dom.js';
import { SLOTS, keyFor, describe, isTool, isPlaceable, pick, move, split, loose } from '../core/hotbar.js';

export class Hotbar {
  constructor(root, game) {
    this.game = game;
    this.cells = Array.from({ length: SLOTS }, (_, i) => {
      const img = el('img.icon', { alt: '', draggable: false });
      const n = el('b');
      const cell = el('button.hot', { tabIndex: -1 }, el('kbd', {}, keyFor(i)), img, n);
      cell.dataset.slot = i;
      cell.addEventListener('pointerdown', (e) => this.down(e, i));
      cell.addEventListener('contextmenu', (e) => { e.preventDefault(); this.act(() => split(this.data, i)); });
      return { cell, img, n, key: null };
    });
    this.name = el('p.hot-name');
    this.node = el('div.hotbar', { ariaLabel: 'Hotbar' }, this.name, el('div.hot-row', {}, this.cells.map((c) => c.cell)));
    this.ghost = el('img.hot-ghost', { alt: '' });
    root.append(this.node, this.ghost);
    addEventListener('pointermove', (e) => this.drag(e));
    addEventListener('pointerup', (e) => this.drop(e));
    addEventListener('pointercancel', () => this.let());
  }

  get data() { return this.game.state.data; }

  /** Change the arrangement, then save. What you own never changes here. */
  act(fn) { if (!fn()) return false; this.game.sound.play('click'); this.game.state.changed(); this.game.panels.refresh?.(); return true; }

  down(e, i) {
    if (e.button !== 0) return;
    e.preventDefault();
    this.from = { i, x: e.clientX, y: e.clientY, moving: false };
  }

  drag(e) {
    const f = this.from;
    if (!f || !this.data.bar.slots[f.i]) return;
    if (!f.moving && Math.hypot(e.clientX - f.x, e.clientY - f.y) > 6) {
      f.moving = true;
      this.ghost.src = this.cells[f.i].img.src;
      this.ghost.classList.add('on');
      this.cells[f.i].cell.classList.add('lifted');
    }
    if (f.moving) this.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%)`;
  }

  drop(e) {
    const f = this.from;
    if (!f) return;
    this.let();
    if (!f.moving) { this.choose(f.i); return; }
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.hot');
    if (over) this.act(() => move(this.data, f.i, Number(over.dataset.slot)));
  }

  let() { if (this.from) this.cells[this.from.i].cell.classList.remove('lifted'); this.from = null; this.ghost.classList.remove('on'); }

  choose(i) { if (this.data.bar.pick !== i) this.game.sound.play('click'); pick(this.data, i); this.say(); }

  /** Name what you just picked, for a moment. */
  say() {
    const s = this.data.bar.slots[this.data.bar.pick];
    this.name.textContent = s ? describe(this.data, s.id).name : 'Empty hands';
    this.name.classList.remove('on');
    void this.name.offsetWidth; // start the fade again
    this.name.classList.add('on');
  }

  update() {
    const { bar } = this.data;
    this.cells.forEach((c, i) => {
      const s = bar.slots[i];
      const d = s && describe(this.data, s.id);
      const count = !s ? '' : s.id === 'can' ? `${this.data.can.charges}` : isTool(s.id) ? '' : `${s.n}`;
      const key = `${d?.icon}${count}${bar.pick === i}`;
      if (c.key === key) return;
      c.key = key;
      c.img.hidden = !s;
      if (s) c.img.src = this.game.icons[d.icon];
      c.n.textContent = count;
      c.n.className = s?.id === 'can' ? `pours${this.data.can.charges ? '' : ' dry'}` : '';
      c.cell.setAttribute('aria-pressed', String(bar.pick === i));
      c.cell.title = d ? `${d.name}. ${d.note}.` : 'Empty';
      c.cell.setAttribute('aria-label', d ? `Slot ${keyFor(i)}: ${d.name}${count && `, ${count}`}` : `Slot ${keyFor(i)}: empty`);
    });
  }
}
export { isPlaceable, loose };
