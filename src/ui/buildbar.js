// The building view's controls: what's in storage, how full the floor is, and a label that follows the mouse.
import { el } from './dom.js';
import { ITEMS, FURNITURE, CELL, floorSpace, footprint, sizeText, snap } from '../core/grid.js';

/** A little plan of what something covers. */
export function footprintIcon(type, rot = 0) {
  const [c, r] = footprint(type, rot);
  return el('span.foot-plan', { style: `--c:${c};--r:${r}`, ariaHidden: 'true' }, Array.from({ length: c * r }, () => el('i')));
}

export class BuildBar {
  constructor(root, game) {
    this.game = game;
    const button = (label, key, act, extra = {}) => el('button.tool', { onclick: () => { act(); this.update(); }, ...extra }, label, key && el('kbd', {}, key));
    const round = (sign, name, act) => el('button.round', { onclick: act, title: name, ariaLabel: name }, sign);
    this.title = el('h2');
    this.say = el('p');
    this.stock = el('div.stock-list');
    this.keys = el('div.build-keys');
    this.fill = el('i');
    this.next = el('i.next');
    this.room = el('span');
    this.undo = button('Undo', 'Ctrl Z', () => game.stepBack('undo'));
    this.redo = button('Redo', 'Ctrl Y', () => game.stepBack('redo'));
    this.node = el('section.buildbar', { ariaLabel: 'Building' },
      el('div.build-head', {}, el('div.build-what', {}, this.title, this.say),
        el('div.space', {}, this.room, el('div.gauge', {}, this.fill, this.next)),
        this.undo, this.redo, el('button.tool.primary', { onclick: () => game.stopBuilding() }, 'Done', el('kbd', {}, 'B'))),
      this.stock, this.keys, el('div.build-legend', {}, el('i.door'), 'Keep clear for the door', el('i.fixed'), 'Built in', el('i.grid'), 'Things snap to the small squares. Four make a floor tile.'));
    const b = () => game.builder;
    this.view = el('div.viewtools', { role: 'group', ariaLabel: 'View' },
      round('+', 'Zoom in (wheel)', () => b().zoom(0.8)), round('−', 'Zoom out (wheel)', () => b().zoom(1.25)),
      round('↺', 'Turn left (Q)', () => b().swing(-1)), round('↻', 'Turn right (E)', () => b().swing(1)), round('⌂', 'Whole room (C)', () => b().recentre()));
    this.tag = el('div.build-tag');
    // Clicking a button shouldn't leave it focused, or the next Space or Enter presses it again
    for (const n of [this.node, this.view]) n.addEventListener('mousedown', (e) => e.preventDefault());
    root.append(this.node, this.view, this.tag);
  }

  /** The first two steps of the first shift can be done from up here, so say how. */
  hint() {
    const { state, placement: { active } } = this.game;
    const step = state.step;
    if (step === 0) return active?.type === 'light' ? 'Next: click a clear spot for it' : 'Next: click the grow light in storage below';
    if (step === 1) return active?.type === 'pot' ? 'Next: click a ring under the light' : 'Next: put a pot under the light';
    return '';
  }

  update() {
    const { state, placement, builder, icons } = this.game;
    const a = placement.active;
    const over = builder.hover && state.item(builder.hover);
    this.follow(a, over);
    const stock = ['light', 'pot', ...FURNITURE].filter((t) => state.stock(t) > 0).map((t) => [t, state.stock(t)]);
    const { history } = state;
    const key = JSON.stringify([state.data.home, a && [a.type, a.id, a.rot, a.ok, a.why, a.tip, a.slot], over?.id, stock, history.past.length, history.future.length, state.placed.length, this.hint()]);
    if (key === this.key) return;
    this.key = key;
    const { def } = state.plan;
    const [t, rot] = a ? [a.type, a.rot] : over ? [over.type, over.rot] : [];
    this.title.textContent = t ? ITEMS[t].name : def.name;
    this.say.textContent = this.hint() || (t ? sizeText(t, rot) : `${def.size[0] * 2} × ${def.size[1] * 2} squares, ${(def.size[0] * CELL * 2).toFixed(1)} × ${(def.size[1] * CELL * 2).toFixed(1)} m`);
    this.undo.disabled = !history.canUndo && !a;
    this.redo.disabled = !history.canRedo;

    // How full the floor is, and what this would add
    const now = floorSpace(state.plan, state.onGrid());
    const then = a && !a.id && a.ok && !a.slot ? floorSpace(state.plan, [...state.onGrid(), { type: a.type, rot: a.rot, ...snap(state.plan, a.type, a.x, a.z, a.rot) }]) : now;
    const pct = (n) => `${(100 * n) / now.total}%`;
    this.fill.style.width = pct(now.used);
    this.next.style.width = pct(then.used - now.used);
    this.room.replaceChildren(el('b', {}, `${then.used}/${now.total}`), ` squares used, ${then.free} free`);

    this.stock.replaceChildren(...(stock.length ? stock.map(([s, n]) => el('button.stock-item', { onclick: () => this.game.startPlacing(s), ariaPressed: String(a?.type === s && !a.id), ariaLabel: `Place ${ITEMS[s].name}`, title: sizeText(s) },
      el('img.icon', { src: icons[s], alt: '' }), el('span', {}, el('b', {}, ITEMS[s].name), el('small', {}, footprintIcon(s), `${footprint(s).join(' × ')}`)), n > 1 && el('em', {}, `×${n}`))) : [el('p.sub', {}, 'Storage is empty. Put something away and it shows up here.')]));
    const row = a ? [['Click', 'Put down'], ['R', 'Turn'], a.id && ['X', 'Put away'], ['Esc', a.id ? 'Leave it' : 'Cancel']] : [['Click', 'Pick up'], ['Drag', 'Move view'], ['Wheel', 'Zoom'], ['Right drag', 'Tilt and turn'], over && ['X', 'Put away']];
    this.keys.replaceChildren(...row.filter(Boolean).map(([k, v]) => el('span', {}, el('kbd', {}, k), v)));
  }

  /** The label next to the mouse: whether it fits, or why not. */
  follow(a, over) {
    const { mouse, on } = this.game.builder;
    const text = a ? a.why || (a.tip ? `Fits. ${a.tip}` : a.slot ? 'Drops into the light\'s tray' : 'Fits here') : over ? ITEMS[over.type].name : '';
    this.tag.hidden = !on || !text || !this.game.placement.point || this.game.builder.away;
    if (this.tag.hidden) return;
    this.tag.className = `build-tag ${a ? (a.ok ? 'good' : 'bad') : ''}`;
    if (this.tag.textContent !== text) { this.tag.textContent = text; this.tagWide = this.tag.offsetWidth + 40; }
    const x = ((mouse.x + 1) / 2) * innerWidth;
    const left = x > innerWidth - this.tagWide;
    this.tag.style.transform = `translate(${x + (left ? -22 : 22)}px, ${((1 - mouse.y) / 2) * innerHeight + 18}px)${left ? ' translateX(-100%)' : ''}`;
  }
}
