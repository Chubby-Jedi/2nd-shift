// The strip along the bottom of the building view: what's in storage, and what the keys do.
import { el } from './dom.js';
import { ITEMS, FURNITURE } from '../core/grid.js';

export class BuildBar {
  constructor(root, game) {
    this.game = game;
    this.title = el('h2');
    this.say = el('p');
    this.stock = el('div.stock-list');
    this.keys = el('div.build-keys');
    this.node = el('section.buildbar', { ariaLabel: 'Building' },
      el('div.build-head', {}, el('div', {}, this.title, this.say), el('button.primary', { onclick: () => game.stopBuilding() }, 'Done', el('kbd', {}, 'B'))),
      this.stock, this.keys);
    root.append(this.node);
  }

  update() {
    const { state, placement, builder, icons } = this.game;
    const a = placement.active;
    const over = builder.hover && state.item(builder.hover);
    const stock = ['light', 'pot', ...FURNITURE].filter((t) => state.stock(t) > 0).map((t) => [t, state.stock(t)]);
    const key = JSON.stringify([state.data.home, a && [a.type, a.id, a.why, a.tip], over?.id, stock]);
    if (key === this.key) return;
    this.key = key;
    const { def } = state.plan;
    this.title.textContent = a ? ITEMS[a.type].name : over ? ITEMS[over.type].name : def.name;
    this.say.textContent = a ? a.why || (a.tip ? `Fits here. ${a.tip}.` : 'Fits here') : over ? 'Click to pick it up' : `${def.size[0]} by ${def.size[1]} tiles. Click something to move it.`;
    this.say.className = a ? (a.why ? 'bad' : 'good') : '';
    this.stock.replaceChildren(...(stock.length ? stock.map(([t, n]) => el('button.stock-item', { onclick: () => this.game.startPlacing(t), ariaPressed: String(a?.type === t && !a.id), ariaLabel: `Place ${ITEMS[t].name}` },
      el('img.icon', { src: icons[t], alt: '' }), el('b', {}, String(n)), el('span', {}, ITEMS[t].name))) : [el('p.sub', {}, 'Storage is empty. Put something away and it shows up here.')]));
    const row = a ? [['Click', 'Put down'], ['R', 'Turn'], a.id && ['X', 'Put away'], ['Esc', a.id ? 'Leave it' : 'Cancel']] : [['WASD', 'Move view'], ['Q E', 'Turn view'], ['Right drag', 'Tilt'], ['Wheel', 'Zoom'], over && ['X', 'Put away']];
    this.keys.replaceChildren(...row.filter(Boolean).map(([k, v]) => el('span', {}, el('kbd', {}, k), v)));
  }
}
