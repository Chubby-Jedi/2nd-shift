// The storage cabinet, open: its slots on top, your ten underneath. The rules are in core/storage.js; nothing changes hands until you
// let go, so closing the cabinet halfway through a drag leaves everything where it was.
import { el } from './dom.js';
import { describe, isTool, keyFor, SLOTS } from '../core/hotbar.js';
import { stash, drag, send, halve, tidy } from '../core/storage.js';

export class Stash {
  constructor(game) {
    this.game = game;
    this.from = null; // { at: [side, slot], x, y, moving }
    this.ghost = el('img.hot-ghost', { alt: '' });
    game.hotbar.ghost.after(this.ghost);
    addEventListener('pointermove', (e) => this.move(e));
    addEventListener('pointerup', (e) => this.drop(e));
    addEventListener('pointercancel', () => this.let());
    addEventListener('blur', () => this.let());
  }

  get data() { return this.game.state.data; }

  open() {
    const { panels } = this.game;
    this.cells = { store: this.row('store', stash(this.data).length), bar: this.row('bar', SLOTS) };
    this.count = el('p.sub');
    this.say = el('p.stash-say', { role: 'status' });
    const close = () => this.game.closePanel();
    panels.show('stash', el('section.card.stash', { role: 'dialog', ariaLabel: 'Storage cabinet' },
      el('header', {}, el('div', {}, el('h2', {}, 'Storage cabinet'), this.count), panels.closeButton()),
      el('div.slots', { ariaLabel: 'In the cabinet' }, this.cells.store.map((c) => c.cell)),
      el('div.slots-head', {}, el('h4', {}, 'On you'), el('button', { onclick: () => this.act(() => tidy(this.data)) }, 'Put matching away ', el('kbd', {}, 'R'))),
      el('div.slots', { ariaLabel: 'Your hotbar' }, this.cells.bar.map((c) => c.cell)),
      this.say,
      el('p.sub', {}, 'Drag to move. Shift-click or double-click sends a stack across. Right-click splits it.'),
      el('button.primary', { onclick: close }, 'Done', el('kbd', {}, 'E'))),
    { KeyE: close, KeyQ: close, KeyR: () => this.act(() => tidy(this.data)) });
    panels.gone = () => this.let();
    panels.refresh = () => this.draw();
    this.draw();
  }

  row(side, n) {
    return Array.from({ length: n }, (_, i) => {
      const img = el('img.icon', { alt: '', draggable: false });
      const b = el('b');
      const at = [side, i];
      const cell = el('button.hot', { onpointerdown: (e) => this.down(e, at), ondblclick: () => this.act(() => send(this.data, at)),
        onkeydown: (e) => { if (e.code === 'Enter') { e.preventDefault(); this.act(() => send(this.data, at)); } },
        oncontextmenu: (e) => { e.preventDefault(); this.act(() => halve(this.data, at)); } }, side === 'bar' && el('kbd', {}, keyFor(i)), img, b);
      cell.dataset.side = side; cell.dataset.slot = i;
      return { cell, img, b };
    });
  }

  slots(side) { return side === 'store' ? stash(this.data) : this.data.bar.slots; }

  draw() {
    const { data, game } = this;
    for (const side of ['store', 'bar']) this.cells[side].forEach((c, i) => {
      const s = this.slots(side)[i];
      const d = s && describe(data, s.id);
      c.img.hidden = !s;
      if (s) c.img.src = game.icons[d.icon];
      c.b.textContent = s && !isTool(s.id) ? String(s.n) : '';
      c.cell.classList.toggle('stays', !!s && isTool(s.id));
      c.cell.title = d ? `${d.name}${isTool(s.id) ? '. You need this on you.' : `, ${s.n}`}` : 'Empty';
      c.cell.setAttribute('aria-label', `${side === 'store' ? 'Cabinet' : 'Hotbar'} slot ${i + 1}: ${d ? `${d.name}, ${s.n}` : 'empty'}`);
    });
    const used = stash(data).filter(Boolean).length;
    this.count.textContent = `${used} of ${stash(data).length} slots used. It stays with this apartment.`;
  }

  /** The only place anything moves. */
  act(fn) {
    const r = fn();
    this.say.textContent = r.ok ? '' : r.reason;
    if (!r.ok) { if (r.reason) this.game.sound.play('deny'); return; }
    this.game.sound.play('click');
    this.game.state.changed();
    this.draw();
  }

  down(e, at) {
    if (e.button !== 0) return;
    e.preventDefault();
    if (e.shiftKey) { this.act(() => send(this.data, at)); return; }
    this.from = { at, x: e.clientX, y: e.clientY, moving: false };
  }

  move(e) {
    const f = this.from;
    if (!f || !this.slots(f.at[0])[f.at[1]]) return;
    const c = this.cells[f.at[0]][f.at[1]];
    if (!f.moving && Math.hypot(e.clientX - f.x, e.clientY - f.y) > 6) { f.moving = true; this.ghost.src = c.img.src; this.ghost.classList.add('on'); c.cell.classList.add('lifted'); }
    if (f.moving) this.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%)`;
  }

  drop(e) {
    const f = this.from;
    if (!f) return;
    this.let();
    if (!f.moving || this.game.panels.kind !== 'stash') return;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.stash .hot');
    if (over) this.act(() => drag(this.data, f.at, [over.dataset.side, Number(over.dataset.slot)]));
  }

  let() {
    if (this.from) this.cells[this.from.at[0]][this.from.at[1]].cell.classList.remove('lifted');
    this.from = null;
    this.ghost.classList.remove('on');
  }
}
