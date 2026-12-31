// The phone, and the page about you next to it. Everything on it reads the real game: nothing here is for show unless it says Coming Soon.
import { el } from './dom.js';
import { CLIENTS, CUSTOMERS, STRAINS, STRAIN_IDS, RANKS, ORDERS, NIGHT_WATCH, SHIFT } from '../config.js';
import { formatClock } from '../core/state.js';
import { journal, ledger } from '../core/journal.js';
import { loose, describe, swapIn, keyFor } from '../core/hotbar.js';
import { doorOf } from '../world/doors.js';
import { HOUSES } from '../world/places.js';
import layout from '../world/layout.json';
import youUrl from '../assets/you.webp?url';

export const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const bonus = (n) => `${Math.round((n - 1) * 100)}%`;
const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids.flat(Infinity).filter(Boolean));
  return n;
};
const hearts = (n) => el('span.hearts', { role: 'img', ariaLabel: `${n} of ${ORDERS.hearts} hearts` }, Array.from({ length: ORDERS.hearts }, (_, i) => el(i < n ? 'i.full' : 'i', {}, '♥')));

/** name, tile colours, picture (24 × 24). soon: not built yet, and says so. */
const APPS = {
  messages: ['Messages', '#4fd07b', '#1f9d5a', '<path d="M4 5h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>'],
  journal: ['Journal', '#ffb75a', '#e8743a', '<path d="M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6V2zM4 5h1v2H4zm0 6h1v2H4zm0 6h1v2H4z"/><path d="M9 7h8v2H9zm0 4h8v2H9zm0 4h5v2H9z" fill="var(--b)"/>'],
  products: ['Products', '#b48ae0', '#7a55b8', '<path d="M7 7V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v2h2v3H5V7zM6 11h12v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z"/>'],
  contacts: ['Contacts', '#8d99b3', '#58647f', '<circle cx="12" cy="8" r="4.6"/><path d="M3 21c0-5 4-7.5 9-7.5s9 2.5 9 7.5z"/>'],
  map: ['Map', '#6fd3c8', '#1f8f9a', '<path d="M12 1.5a7.5 7.5 0 0 1 7.5 7.5c0 5.4-7.5 13.5-7.5 13.5S4.500 14.400 4.500 9A7.500 7.500 0 0 1 12 1.500zM12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" fill-rule="evenodd"/>'],
  dealers: ['Dealers', '#f08fb0', '#c44a78', '<circle cx="8" cy="8" r="3.6"/><circle cx="16.500" cy="8.500" r="3"/><path d="M1.500 19c0-4 2.800-6 6.500-6s6.500 2 6.500 6zM16 19c0-2-.5-3.800-1.500-5.200 4.500-1 8 1.200 8 5.200z"/>', true],
  deliveries: ['Deliveries', '#ffd257', '#d99a1c', '<path d="M1 6h13v10H1zM15 9h4l4 4v3h-8z"/><circle cx="6" cy="18" r="2.600"/><circle cx="18" cy="18" r="2.600"/>'],
};
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Phone {
  constructor(game) { this.game = game; this.page = 'phone'; this.app = null; }

  /** page: 'phone' or 'you'. app: one of APPS, or null for the home screen. */
  open(page = 'phone', app = null) {
    const g = this.game;
    const fresh = g.panels.kind !== 'phone';
    const from = this.app;
    Object.assign(this, { page, app: page === 'phone' ? app : null });
    const keys = { KeyE: () => g.closePanel(), Backspace: () => this.back(), KeyQ: () => this.go(page === 'you' ? 'phone' : 'you') };
    if (page === 'phone' && !app) Object.keys(APPS).forEach((id, i) => { keys[`Digit${i + 1}`] = () => this.go('phone', id); });
    const tab = (id, name) => el('button.side', { onclick: () => this.go(id), ariaPressed: String(id === page) }, name);
    const made = el(`section.phone-wrap${fresh ? '.fresh' : ''}`, { role: 'dialog', ariaLabel: page === 'you' ? 'Character' : 'Phone' },
      el('nav.sides', {}, tab('phone', 'Phone'), tab('you', 'Character'), el('span.shut', {}, el('kbd', {}, 'Tab'), 'Close')),
      page === 'you' ? this.you() : this.device(fresh || from !== this.app));
    const node = g.panels.show('phone', made, keys);
    const { orders } = g.state;
    const shape = () => orders.book.list.map((o) => `${o.id}${o.taken}${orders.ready(o)}`).join();
    const was = shape();
    g.panels.refresh = () => this.again();
    g.panels.frame = () => {
      const time = formatClock(g.state.data.clock.minutes);
      for (const n of node.querySelectorAll('.now')) if (n.textContent !== time) n.textContent = time;
      for (const n of node.querySelectorAll('.timer')) { const o = n.order; const t = clock(o.left); if (n.textContent !== t) n.textContent = t; n.classList.toggle('late', o.left < 45); }
      if (shape() !== was) this.again(); // someone texted, or gave up
    };
  }

  go(page, app = null) { this.game.sound.play('click'); this.open(page, app); }
  /** Draw it again without losing your place: panels.show() only touches what changed. */
  again() { this.open(this.page, this.app); }
  back() { if (this.app) this.go('phone'); }

  device(slide) {
    const { data } = this.game.state;
    const bar = el('div.status', {}, el('span.now', {}, formatClock(data.clock.minutes)), el('span', {}, `Day ${data.clock.day}`), el('span.bars', { ariaHidden: 'true' }, el('i'), el('i'), el('i'), el('i')), el('span.cell', { ariaHidden: 'true' }, el('i')));
    const inside = this.app ? this.screen(this.app) : this.home();
    if (slide && !calm.matches) inside.classList.add('in');
    return el('div.device', { key: 'device' }, el('div.glass', {}, bar, el('i.notch', { ariaHidden: 'true' }), inside, el('button.homebar', { onclick: () => (this.app ? this.go('phone') : this.game.closePanel()), ariaLabel: this.app ? 'Home screen' : 'Close phone' })));
  }

  home() {
    const { state } = this.game;
    const { orders, data } = state;
    const badge = { messages: orders.offers.length, deliveries: orders.active.length, journal: 0 };
    const tile = ([id, [name, a, b, art, soon]], i) => {
      const pic = el('i.tile', { style: `--a:${a};--b:${b}` });
      pic.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${art}</svg>`;
      return el(`button.app${soon ? '.soon' : ''}`, { onclick: () => this.go('phone', id), ariaLabel: `${name}${soon ? ', coming soon' : ''}${badge[id] ? `, ${badge[id]} new` : ''}` }, pic, badge[id] > 0 && el('em', {}, String(badge[id])), el('span', {}, name), soon && el('small', {}, 'Soon'));
    };
    const rank = RANKS[orders.rank];
    const next = RANKS[orders.rank + 1];
    return el('div.homescreen', { key: 'home' },
      el('div.widget', {}, el('b.now', {}, formatClock(data.clock.minutes)), el('span', {}, state.shiftOver ? `End of Shift. Sleep until ${formatClock(SHIFT.start)}` : state.isNight ? `Night Watch: bags sell for ${bonus(NIGHT_WATCH.sell)} more` : `Night Watch starts at ${formatClock(NIGHT_WATCH.from)}`)),
      el('div.widget.rank', {}, el('span', {}, rank.name), el('div.meter', { ariaHidden: 'true' }, el('i', { style: `width:${next ? ((data.rep - rank.at) / (next.at - rank.at)) * 100 : 100}%` })), el('span', {}, next ? `${data.rep} of ${next.at} to ${next.name}` : `${data.rep} reputation`)),
      el('div.apps', {}, Object.entries(APPS).map(tile)));
  }

  screen(id) {
    const [name, a, b, , soon] = APPS[id];
    const body = soon ? this.soon(name) : this[id]();
    return el('div.appscreen', { key: id, style: `--a:${a};--b:${b}` },
      el('header.app-head', {}, el('button.back', { onclick: () => this.back(), ariaLabel: 'Back to the home screen' }, '‹'), el('h2', {}, name)),
      el('div.app-body', {}, body));
  }

  soon(name) { return el('div.coming', {}, el('b', {}, 'Coming Soon'), el('p', {}, `${name} isn't built yet. One day other people will do the walking.`)); }

  // ---- Apps ----
  journal() {
    const steps = journal(this.game.state);
    const now = this.game.state.step;
    const { state } = this.game;
    const goals = state.goals(!this.game.atHome);
    const pin = (g) => el('button.pin', { onclick: () => { state.pin(state.data.pin === g.id ? null : g.id); this.game.sound.play('pick'); this.again(); }, ariaPressed: String(state.data.pin === g.id), ariaLabel: `${state.data.pin === g.id ? 'Unpin' : 'Pin'}: ${g.text}` }, state.data.pin === g.id ? 'Pinned' : 'Pin');
    return [
      el('div.todo', {}, el('h4', {}, 'Right now'), el('p.big', {}, state.objective(!this.game.atHome).text)),
      goals.length > 0 && el('div', {}, el('h4', {}, 'Worth doing'), el('p.sub', {}, 'Pin one to keep it up on screen until it is done.'),
        el('ul.goals', {}, goals.map((g) => el(`li${g.chore ? '.chore' : ''}`, { key: g.id }, el('span', {}, g.text), pin(g))))),
      el('div', {}, el('h4', {}, `First shift, ${steps.filter((s) => s.done).length} of ${steps.length}`),
        el('ol.steps', {}, steps.map((s, i) => el(`li${s.done ? '.done' : i === now ? '.next' : ''}`, {}, el('i', { ariaHidden: 'true' }, s.done ? '✓' : ''), el('div', {}, el('b', {}, s.text), i === now && el('span', {}, s.tip)))))),
      el('div', {}, el('h4', {}, 'So far'), el('dl.ledger', {}, ledger(this.game.state).map(([k, x]) => el('div', {}, el('dt', {}, k), el('dd', {}, String(x)))))),
    ];
  }

  products() {
    const { state, panels } = this.game;
    const { data: d } = state;
    return el('div.goods', {}, STRAIN_IDS.map((s) => {
      const def = STRAINS[s];
      if (!d.tried[s]) return el('article.unknown', {}, el('b', {}, 'Never grown'), el('p', {}, `Pilar has a $${def.seed} seed you haven't tried.`));
      return el('article', {}, el('div.want', {}, panels.icon(`bag:${s}`), el('p', {}, el('b', {}, def.name), el('span', {}, def.blurb))),
        el('dl.ledger', {}, [['Sells for', `$${state.priceOf(s)}`], ['Bags', d.bags[s]], ['Buds to pack', d.buds[s]], ['Seeds', d.seeds[s]], ['Grows in', `${def.seconds}s`]].map(([k, x]) => el('div', {}, el('dt', {}, k), el('dd', {}, String(x))))));
    }), el('p.sub', {}, `Prices are what Dez and Vern pay ${state.isNight ? 'tonight' : 'by day'}.`));
  }

  /** One text, with its buttons. */
  cards() {
    const g = this.game;
    const { orders } = g.state;
    const act = (fn, sound) => () => { const r = fn(); if (r.ok) g.sound.play(sound); else g.refuse(r); this.again(); };
    const card = (o) => {
      const c = CLIENTS[o.who];
      const time = el('b.timer', { order: o }, clock(o.left));
      const have = Math.min(orders.carrying(o), o.qty);
      let sure = false;
      const drop = el('button', { onclick: (e) => { if (o.taken && !sure) { sure = true; e.currentTarget.textContent = `Really? -${ORDERS.repMissed} reputation`; return; } act(() => orders.drop(o.id), 'click')(); } }, o.taken ? 'Cancel' : 'No thanks');
      return el(`article.text${o.taken ? '.taken' : ''}`, { key: o.id },
        el('div.from', {}, el('b', {}, c.name), el('span', {}, `The ${c.building}, ${c.unit}`), time),
        !o.taken && el('p.bubble', {}, c.asks[o.line]),
        el('div.want', {}, g.panels.icon(`bag:${o.strain}`),
          el('p', {}, el('b', {}, `${o.qty} × ${STRAINS[o.strain].name}`), el('span', {}, `${o.taken ? `You have ${have} of ${o.qty}.` : `${clock(o.time)} to deliver.`}`)),
          el('strong', {}, `$${Math.round(o.qty * o.unit)}`)),
        el('div.reply', {}, !o.taken && el('button.primary', { disabled: orders.active.length >= orders.calls, onclick: act(() => orders.accept(o.id), 'good') }, 'On my way'), o.taken && el('button', { onclick: () => this.show(c.building) }, 'Show on map'), drop));
    };
    return card;
  }

  messages() {
    const { orders } = this.game.state;
    const { active, offers } = orders;
    if (!orders.open) return el('p.line', {}, 'No messages. Word gets around once you have grown something.');
    return [
      el('div.texts', {}, offers.length ? offers.map(this.cards()) : el('p.sub', {}, 'Nothing new. Someone will want something.')),
      offers.length > 0 && active.length >= orders.calls && el('p.sub', {}, orders.calls === 1 ? 'Finish the one you promised first. People who are Somebody can take two.' : `${orders.calls} at once is your limit for now.`),
      active.length > 0 && el('button', { onclick: () => this.go('phone', 'deliveries') }, `You have ${active.length} to deliver`),
    ];
  }

  deliveries() {
    const { orders } = this.game.state;
    const { active } = orders;
    return [
      el('p.sub', {}, `${active.length} of ${orders.calls} at once. Turn up with half the time left and they tip ${Math.round(ORDERS.quickTip * 100)}%.`),
      active.length ? el('div.texts', {}, active.map(this.cards())) : el('p.line', {}, 'Nobody is waiting on you. Say yes to someone in Messages.'),
    ];
  }

  /** Open the map with a place already picked, so the marker and the compass point there. */
  show(id) { this.game.guide(id); this.go('phone', 'map'); }

  map() {
    const g = this.game;
    const { orders } = g.state;
    const { player } = g;
    const rect = (x0, z0, x1, z1, cls) => svg('rect', { x: x0, y: z0, width: x1 - x0, height: z1 - z0, class: cls, rx: 0.8 });
    // Anything named on the map can be picked. Pick it again to go back to the next job.
    const choose = (id) => { g.guide(g.waypoint === id ? null : id); this.again(); };
    const spot = (id, ...kids) => { const n = svg('g', { class: `spot${g.waypoint === id ? ' on' : ''}` }, ...kids); n.onclick = () => choose(id); return n; };
    const far = (id) => { const p = g.places[id].at(); return `${Math.round(Math.hypot(p.x - player.x, p.z - player.z))} m`; };
    const text = (x, z, s, cls = '') => { const t = svg('text', { x, y: z, class: cls }); t.textContent = s; return t; };
    const pin = (id) => {
      const c = CLIENTS[id];
      const o = orders.book.list.find((x) => x.who === id);
      if (!o) return null;
      const d = doorOf(c.building);
      const z = d.z + d.out * 1.6;
      return svg('circle', { cx: d.x, cy: z, r: 2.3, class: `pin ${stateOf(o)}` });
    };
    const stateOf = (o) => (o.taken ? (orders.ready(o) ? 'ready' : 'taken') : 'offer');
    const people = [['dez', 0.2, 13.2], ['vern', -18, 22.3], ['pilar', 1, -12.6]];
    // Numbers on the map, names underneath: a phone is too narrow for both in one place
    const houses = HOUSES.map((id) => layout.buildings.find((b) => b.id === id));
    const mid = (b) => [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2 + 1.9];
    const home = layout.buildings.find((b) => b.id === 'Dunmore');
    const view = svg('svg', { viewBox: '-47 -31 94 63', class: 'map', role: 'img', 'aria-label': 'Map of the block' },
      rect(-47, -31, 47, 32, 'ground'), rect(-29, 8.5, -8, 31, 'park'), rect(-8, 13, 14, 28, 'court'), rect(-47, -4, 47, 4, 'road'), rect(22, -31, 30, 32, 'road'),
      spot('home', rect(home.x0, home.z0, home.x1, home.z1, 'house home'), text(...mid(home), 'Home')), spot('shop', rect(-8, -18, 6, -8, 'house shop'), text(-1, -11.1, 'Shop')),
      houses.map((b, i) => spot(b.id, rect(b.x0, b.z0, b.x1, b.z1, 'house'), text(...mid(b), String(i + 1)))),
      people.filter(([id]) => id !== 'pilar').map(([id, x, z]) => spot(id, svg('rect', { x: x - 7, y: z - 3, width: 14, height: 11, fill: 'transparent' }), svg('g', { class: 'who' }, svg('circle', { cx: x, cy: z, r: 1.2 }), text(x, z + 6.2, CUSTOMERS[id].name)))),
      Object.keys(CLIENTS).map(pin),
      g.waypoint && svg('path', { class: 'way', d: 'M0 0 C-3 -3.600 -3.400 -5 -3.400 -6.400 A3.400 3.400 0 1 1 3.400 -6.400 C3.400 -5 3 -3.600 0 0 Z', transform: `translate(${g.places[g.waypoint].at().x} ${g.places[g.waypoint].at().z})${g.places[g.waypoint].at().z < 0 ? ' rotate(180)' : ''}` }),
      svg('path', { class: 'me', d: 'M0 -3.4 L2.5 2.5 L0 1.2 L-2.5 2.5 Z', transform: `translate(${player.x} ${player.z}) rotate(${(-player.yaw * 180) / Math.PI})` }));
    const stop = (id, badge, name, note) => el('li', {}, el('button', { onclick: () => choose(id), ariaPressed: String(g.waypoint === id), ariaLabel: `${g.waypoint === id ? 'Stop pointing to' : 'Point me to'} ${name}` }, badge, el('div', {}, el('b', {}, name), el('span', {}, note)), el('em', {}, far(id))));
    const rows = houses.map((b, i) => {
      const here = Object.entries(CLIENTS).filter(([id, c]) => c.building === b.id && orders.knows(id));
      const o = orders.book.list.find((x) => CLIENTS[x.who].building === b.id);
      return stop(b.id, el(`i${o ? `.${stateOf(o)}` : ''}`, {}, String(i + 1)), `The ${b.id}`, here.map(([, c]) => c.name).join(', ') || 'Nobody you know');
    });
    const near = [stop('home', el('i', {}, '⌂'), 'Home', 'Apartment 1B'), stop('shop', el('i', {}, '$'), 'Shop', 'Mostly Open'), ...['dez', 'vern'].map((id) => stop(id, el('i', {}, '•'), CUSTOMERS[id].name, id === 'dez' ? 'Basketball court' : 'The park'))];
    const now = g.waypoint
      ? el('div.guide.on', {}, el('p', {}, el('b', {}, `Pointing to ${g.places[g.waypoint].name}`), el('span', {}, 'Follow the blue-green marker.')), el('button', { onclick: () => choose(g.waypoint) }, 'Clear'))
      : el('div.guide', {}, el('p', {}, el('b', {}, 'Pick a place to be pointed there'), el('span', {}, 'Or follow the yellow marker to your next job.')));
    return [view, now, el('p.legend', {}, [['me', 'You'], ['offer', 'New message'], ['taken', 'Short on bags'], ['ready', 'Deliver now']].map(([k, t]) => el('span', {}, el(`i.${k}`), t))), el('ol.places', {}, near, rows)];
  }

  contacts() {
    const { orders, data } = this.game.state;
    const street = Object.entries(CUSTOMERS).map(([id, c]) => { const n = data.customers[id]; return el('article', {}, el('div.from', {}, el('b', {}, c.name), el('span', {}, id === 'dez' ? 'Basketball court' : 'The park')), el('p.sub', {}, n.appetite ? `Wants ${n.craving.left} ${STRAINS[n.craving.strain].name}. Will take ${n.appetite} bags right now.` : 'Stocked up. Give it a minute.')); });
    return el('div.folk', {}, street, Object.entries(CLIENTS).map(([id, c]) => {
      const k = data.clients[id];
      if (!orders.knows(id)) return el('article.unknown', {}, el('b', {}, 'Unknown number'), el('p', {}, `Someone at the ${c.building}. Reach "${RANKS[c.rank].name}" and they might text.`));
      return el('article', {}, el('div.from', {}, el('b', {}, c.name), el('span', {}, `The ${c.building}, ${c.unit}`), hearts(k.hearts)), el('p', {}, c.blurb),
        el('p.sub', {}, `Likes ${c.likes.map((s) => STRAINS[s].name).join(', ')}. Delivered ${k.done}${k.missed ? `, missed ${k.missed}` : ''}.`));
    }));
  }

  // ---- Character ----
  you() {
    const g = this.game;
    const { state, panels, hotbar } = g;
    const d = state.data;
    const extra = loose(d);
    const slot = d.bar.pick;
    const there = d.bar.slots[slot];
    const l = state.level;
    const wait = d.shift.xp;
    return el('div.you', { key: 'you' },
      el('div.figure', {}, el('img', { src: youUrl, alt: 'You, in the hoodie you always wear', draggable: false }), el('b', {}, 'You'), el('span', {}, `${RANKS[state.orders.rank].name}, day ${d.clock.day}`)),
      el('div.you-side', {},
        el('div.leveling', { role: 'img', ariaLabel: `Level ${l.level}, ${l.into} of ${l.need} XP` }, el('b.badge', {}, String(l.level)), el('div', {}, el('b', {}, `Level ${l.level}`),
          el('div.meter', {}, el('i', { style: `width:${l.part * 100}%` }), wait > 0 && l.need !== Infinity && el('i.wait', { style: `width:${Math.min(1 - l.part, wait / l.need) * 100}%` })),
          el('span', {}, l.need === Infinity ? 'Top level' : `${l.into} of ${l.need} XP to level ${l.level + 1}`), wait > 0 && el('span.waiting', {}, `+${wait} XP waiting. Sleep to add it.`))),
        el('div.locked', { ariaLabel: 'Backpack slot, locked' }, el('i.lock', { ariaHidden: 'true' }), el('div', {}, el('b', {}, 'Backpack'), el('span', {}, 'Locked. Coming Soon. It holds nothing yet.'))),
        el('dl.ledger', {}, [['Cash', `$${d.money}`], ...ledger(state).slice(0, 5)].map(([k, x]) => el('div', {}, el('dt', {}, k), el('dd', {}, String(x))))),
        el('div', {}, el('h4', {}, 'Your hotbar'), el('p.sub', {}, 'Drag to rearrange. Drop a stack on the same thing to combine it. Right-click splits a stack in half.')),
        extra.length > 0 && el('div', {}, el('h4', {}, 'No slot for these'), el('p.sub', {}, `Still yours, and still counted when you plant, pack or sell. Slot ${keyFor(slot)} is picked${there ? ` (${describe(d, there.id).name})` : ''}.`),
          el('div.loose', {}, extra.map((x) => { const i = describe(d, x.id); return el('button', { onclick: () => hotbar.act(() => swapIn(d, d.bar.pick, x.id)), title: `Put in slot ${keyFor(slot)}`, ariaLabel: `Put ${i.name} in slot ${keyFor(slot)}` }, panels.icon(i.icon), el('span', {}, i.name), el('b', {}, String(x.n))); }))),
        el('div.rearrange', {}, el('button', { disabled: !g.atHome, onclick: () => { if (!g.atHome) return; g.closePanel(); g.startBuilding(); } }, 'Rearrange the apartment from above ', el('kbd', {}, 'B')),
          !g.atHome && el('p.sub', {}, "You're not home. Moving furniture only works from inside the apartment."))));
  }
}
