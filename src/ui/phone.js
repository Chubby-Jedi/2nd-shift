// The phone: orders, a map of the block, and the people who have your number.
import { el } from './dom.js';
import { CLIENTS, CUSTOMERS, STRAINS, RANKS, ORDERS } from '../config.js';
import { doorOf } from '../world/doors.js';
import layout from '../world/layout.json';

export const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const TABS = { orders: 'Orders', map: 'Map', people: 'People' };
const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids.flat(Infinity).filter(Boolean));
  return n;
};
const hearts = (n) => el('span.hearts', { role: 'img', ariaLabel: `${n} of ${ORDERS.hearts} hearts` }, Array.from({ length: ORDERS.hearts }, (_, i) => el(i < n ? 'i.full' : 'i', {}, '♥')));

export class Phone {
  constructor(game) { this.game = game; this.tab = 'orders'; }

  open(tab = this.tab) {
    const g = this.game;
    const { orders, data } = g.state;
    this.tab = tab;
    this.timers = [];
    const rank = RANKS[orders.rank];
    const next = RANKS[orders.rank + 1];
    const from = rank.at;
    const body = { orders: () => this.orders(), map: () => this.map(), people: () => this.people() }[tab]();
    const keys = { KeyP: () => g.closePanel(), KeyE: () => g.closePanel() };
    Object.keys(TABS).forEach((t, i) => { keys[`Digit${i + 1}`] = () => { g.sound.play('click'); this.open(t); }; });
    g.panels.show('phone', el('section.card.phone', { role: 'dialog', ariaLabel: 'Phone' },
      el('header', {}, el('div', {}, el('h2', {}, rank.name), el('p.sub', {}, next ? `${data.rep} of ${next.at} reputation to ${next.name}` : `${data.rep} reputation. Nowhere left to climb on this block.`)), g.panels.closeButton()),
      el('div.gauge', { ariaHidden: 'true' }, el('i', { style: `width:${next ? ((data.rep - from) / (next.at - from)) * 100 : 100}%` })),
      el('div.tabs', {}, Object.entries(TABS).map(([t, name], i) => el('button.tab', { onclick: () => { g.sound.play('click'); this.open(t); }, ariaPressed: String(t === tab) }, el('kbd', {}, String(i + 1)), name, t === 'orders' && orders.offers.length > 0 && el('em', {}, `${orders.offers.length} new`)))),
      el('div.scroll', {}, body)), keys);
    const shape = () => orders.book.list.map((o) => `${o.id}${o.taken}${orders.ready(o)}`).join();
    const was = shape();
    g.panels.frame = () => {
      for (const [node, o] of this.timers) { const t = clock(o.left); if (node.textContent !== t) node.textContent = t; node.classList.toggle('late', o.left < 45); }
      if (shape() !== was) this.open(tab); // someone texted, or gave up
    };
  }

  orders() {
    const g = this.game;
    const { orders } = g.state;
    const act = (fn, sound) => () => { const r = fn(); if (r.ok) g.sound.play(sound); else g.refuse(r); this.open('orders'); };
    const card = (o) => {
      const c = CLIENTS[o.who];
      const time = el('b.timer', {}, clock(o.left));
      this.timers.push([time, o]);
      const have = Math.min(orders.carrying(o), o.qty);
      let sure = false;
      const drop = el('button', { onclick: () => { if (o.taken && !sure) { sure = true; drop.textContent = `Really? -${ORDERS.repMissed} reputation`; return; } act(() => orders.drop(o.id), 'click')(); } }, o.taken ? 'Cancel' : 'No thanks');
      return el(`article.text${o.taken ? '.taken' : ''}`, {},
        el('div.from', {}, el('b', {}, c.name), el('span', {}, `The ${c.building}, ${c.unit}`), time),
        !o.taken && el('p.bubble', {}, c.asks[o.line]),
        el('div.want', {}, g.panels.icon(`bag:${o.strain}:${o.crisp ? 'crisp' : 'plain'}`),
          el('p', {}, el('b', {}, `${o.qty} × ${STRAINS[o.strain].name}`), el('span', {}, `${o.crisp ? 'Crisp only. ' : ''}${o.taken ? `You have ${have} of ${o.qty}.` : `${clock(o.time)} to deliver.`}`)),
          el('strong', {}, `$${o.qty * o.unit}`)),
        el('div.reply', {}, !o.taken && el('button.primary', { disabled: orders.active.length >= orders.calls, onclick: act(() => orders.accept(o.id), 'good') }, 'On my way'), drop));
    };
    const { active, offers } = orders;
    if (!orders.open) return el('p.line', {}, 'No messages. Word gets around once you have grown something.');
    return [
      active.length > 0 && el('div.texts', {}, el('h4', {}, `Promised, ${active.length} of ${orders.calls} at once`), active.map(card)),
      el('div.texts', {}, el('h4', {}, 'Messages'), offers.length ? offers.map(card) : el('p.sub', {}, 'Nothing new. Someone will want something.'),
        offers.length > 0 && active.length >= orders.calls && el('p.sub', {}, orders.calls === 1 ? 'Finish the one you promised first. People who are Somebody can take two.' : `${orders.calls} at once is your limit for now.`)),
      el('p.sub', {}, `Turn up with half the time left and they tip ${Math.round(ORDERS.quickTip * 100)}%.`),
    ].filter(Boolean);
  }

  map() {
    const g = this.game;
    const { orders } = g.state;
    const { player } = g;
    const rect = (x0, z0, x1, z1, cls) => svg('rect', { x: x0, y: z0, width: x1 - x0, height: z1 - z0, class: cls, rx: 0.8 });
    const text = (x, z, s, cls = '') => { const t = svg('text', { x, y: z, class: cls }); t.textContent = s; return t; };
    const pin = (id) => {
      const c = CLIENTS[id];
      const o = orders.book.list.find((x) => x.who === id);
      if (!o) return null;
      const d = doorOf(c.building);
      const z = d.z + d.out * 1.6;
      return svg('g', { class: `pin ${o.taken ? (orders.ready(o) ? 'ready' : 'taken') : 'offer'}` }, svg('circle', { cx: d.x, cy: z, r: 1.7 }), text(d.x, z + 3.9 * d.out + (d.out > 0 ? 0 : 1.6), c.name));
    };
    const names = { Dunmore: 'Home' };
    const people = [['dez', 0.2, 13.2], ['vern', -18, 22.3], ['pilar', 1, -12.6]];
    const view = svg('svg', { viewBox: '-47 -31 94 63', class: 'map', role: 'img', 'aria-label': 'Map of the block' },
      rect(-47, -31, 47, 32, 'ground'), rect(-29, 8.5, -8, 31, 'park'), rect(-8, 13, 14, 28, 'court'), rect(-47, -4, 47, 4, 'road'), rect(22, -31, 30, 32, 'road'),
      layout.buildings.map((b) => [rect(b.x0, b.z0, b.x1, b.z1, `house${b.id === 'Dunmore' ? ' home' : ''}`), text((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2 + 0.8, names[b.id] ?? b.id)]),
      rect(-8, -18, 6, -8, 'house shop'), text(-1, -14.6, 'Mostly Open'),
      people.map(([id, x, z]) => svg('g', { class: 'who' }, svg('circle', { cx: x, cy: z, r: 0.9 }), text(x, z + 3.3, CUSTOMERS[id]?.name ?? 'Pilar'))),
      Object.keys(CLIENTS).map(pin),
      svg('path', { class: 'me', d: 'M0 -2 L1.5 1.5 L0 0.7 L-1.5 1.5 Z', transform: `translate(${player.x} ${player.z}) rotate(${(-player.yaw * 180) / Math.PI})` }));
    return [view, el('p.legend', {}, el('i.me'), 'You', el('i.ready'), 'Deliver now', el('i.taken'), 'Promised, short on bags', el('i.offer'), 'New message')];
  }

  people() {
    const { orders, data } = this.game.state;
    return el('div.folk', {}, Object.entries(CLIENTS).map(([id, c]) => {
      const k = data.clients[id];
      if (!orders.knows(id)) return el('article.unknown', {}, el('b', {}, 'Unknown number'), el('p', {}, `Someone at the ${c.building}. Reach "${RANKS[c.rank].name}" and they might text.`));
      return el('article', {}, el('div.from', {}, el('b', {}, c.name), el('span', {}, `The ${c.building}, ${c.unit}`), hearts(k.hearts)), el('p', {}, c.blurb),
        el('p.sub', {}, `Likes ${c.likes.map((s) => STRAINS[s].name).join(', ')}.${c.crisp ? ' Crisp bags only.' : ''} Delivered ${k.done}${k.missed ? `, missed ${k.missed}` : ''}.`));
    }));
  }
}
