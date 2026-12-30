// Modal panels. One at a time; the game asks `panels.open` whether the mouse belongs to the UI.
import { resolve, NAMES, SHADOWS } from '../render/quality.js';
import { el } from './dom.js';
import { STRAINS, STRAIN_IDS, NIGHT, CRISP_BONUS, DEMAND, CUSTOMERS, GEAR } from '../config.js';
import { ITEMS, FURNITURE, isItem, nearest, sizeText } from '../core/grid.js';
import { footprintIcon } from './buildbar.js';
import { GRADES, formatClock } from '../core/state.js';
import { Filler } from '../systems/filler.js';

const GRADE = { crisp: 'Crisp', plain: 'Plain' };
const pct = (n) => `${Math.round((n - 1) * 100)}%`;

export class Panels {
  constructor(root, game) {
    this.game = game;
    this.layer = el('div.layer');
    root.append(this.layer);
    this.kind = null;
    this.keys = {};
    this.ups = {};
    this.frame = null; // per-frame callback for the open panel
    addEventListener('pointerup', () => this.ups.pointer?.());
  }

  get open() { return this.kind !== null; }

  show(kind, node, keys = {}, ups = {}) {
    const scroll = this.kind === kind ? this.layer.querySelector('.scroll')?.scrollTop : 0;
    this.kind = kind;
    this.keys = keys;
    this.ups = ups;
    this.frame = null;
    this.layer.replaceChildren(node);
    this.layer.className = `layer on ${kind}`;
    const s = this.layer.querySelector('.scroll');
    if (s && scroll) s.scrollTop = scroll;
  }

  clear() {
    this.kind = null;
    this.keys = {};
    this.ups = {};
    this.frame = null;
    this.layer.replaceChildren();
    this.layer.className = 'layer';
  }

  key(code) { this.keys[code]?.(); }
  keyUp(code) { this.ups[code]?.(); }
  icon(key, cls = '') { return el(`img.icon${cls}`, { src: this.game.icons[key], alt: '' }); }
  closeButton() { return el('button.x', { onclick: () => this.game.closePanel(), ariaLabel: 'Close' }, '✕'); }
  head(title, sub) { return el('header', {}, el('div', {}, el('h2', {}, title), sub && el('p.sub', {}, sub)), this.closeButton()); }

  // ---- Conversations and pickers ----
  /** choices: [{ label, note, icon, act, disabled }] */
  dialog(name, text, choices) {
    const keys = {};
    const buttons = choices.map((c, i) => {
      const run = () => { this.game.sound.play(c.disabled ? 'deny' : 'click'); if (!c.disabled) c.act(); };
      keys[`Digit${i + 1}`] = run;
      return el('button.choice', { onclick: run, disabled: !!c.disabled }, el('kbd', {}, String(i + 1)), c.icon && this.icon(c.icon), el('span', {}, c.label), c.note && el('em', {}, c.note));
    });
    keys.KeyE = () => this.game.closePanel();
    this.show('dialog', el('section.card.talk', { role: 'dialog', ariaLabel: name }, el('h2', {}, name), el('p.line', {}, text), el('div.choices', {}, buttons)), keys);
  }

  // ---- Shop ----
  shop(line) {
    const { state } = this.game;
    const groups = Map.groupBy ? Map.groupBy(state.catalog(), (i) => i.group) : state.catalog().reduce((m, i) => m.set(i.group, [...(m.get(i.group) ?? []), i]), new Map());
    const money = state.data.money;
    const buyButton = (it, n) => el('button.buy', { disabled: money < it.price * n || (it.left !== undefined && it.left < n), onclick: () => this.game.buy(it, n), ariaLabel: `Buy ${n > 1 ? `${n} × ` : ''}${it.name}` }, n > 1 ? `${n} for $${it.price * n}` : `$${it.price}`);
    // Things that stand on the floor say how much of it they take, before you pay
    const size = (id) => {
      const type = id.replace('gear:', '');
      if (!isItem(type)) return null;
      const slot = type === 'pot' && state.lights.some((l) => state.freeSlots(l).length);
      const fits = slot || nearest(state.plan, state.onGrid(), type, state.plan.x, state.plan.z);
      return el('p.size', {}, footprintIcon(type), sizeText(type), slot ? ', or a free spot under a light' : '', !fits && el('b.bad', {}, 'No room for it right now'));
    };
    const spent = this.spent;
    this.spent = 0;
    const row = (it) => {
      const done = it.left !== undefined && it.left < 1;
      return el('div.ware', {},
        this.icon(it.icon),
        el('div', {}, el('h3', {}, it.name), el('p', {}, it.note), !done && size(it.id)),
        el('span.owned', {}, it.owned === undefined ? '' : `Have ${it.owned}`),
        el('div.buys', {}, done ? el('b.done', {}, 'Owned') : [buyButton(it, 1), it.many && buyButton(it, it.many)]),
        !done && money < it.price && el('div.short', {}, `$${it.price - money} short`));
    };
    this.show('shop', el('section.card.wide', { role: 'dialog', ariaLabel: 'Shop' },
      el('header', {}, el('div', {}, el('h2', {}, 'Mostly Open'), el('p.sub', {}, line)), el('b.cash', {}, `$${money}`, spent > 0 && el('i', {}, `-$${spent}`)), this.closeButton()),
      el('div.scroll', {}, [...groups].map(([g, items]) => el('div.wares', {}, el('h4', {}, g), items.map(row))))),
    { KeyE: () => this.game.closePanel() });
  }

  // ---- Packing ----
  pack(strain) {
    const g = this.game;
    const { state, sound } = g;
    const d = state.data;
    if (!strain || !d.buds[strain]) strain = [...STRAIN_IDS].sort((a, b) => d.buds[b] - d.buds[a])[0];
    this.filler = new Filler(state.packing.zone);
    const f = this.filler;

    const fill = el('i.fill', { style: `--c:${STRAINS[strain].bud}` });
    const band = el('i.sweet');
    const bag = el('div.bag', {}, el('i.zip'), el('div.inner', {}, fill, band));
    const say = el('p.line');
    const button = el('button.primary', {}, 'Hold to fill', el('kbd', {}, 'E'));
    const stock = el('div.stock');
    const tabs = el('div.tabs');
    const per = el('p.sub');
    const can = () => d.buds[strain] > 0 && d.baggies > 0;

    const refresh = () => {
      const cell = (icon, n, label) => el(`div${n ? '' : '.none'}`, {}, this.icon(icon), el('b', {}, String(n)), el('span', {}, label));
      stock.replaceChildren(
        cell(`bud:${strain}`, d.buds[strain], 'buds'), el('i.plus', {}, '+'), cell('baggies', d.baggies, 'baggies'), el('i.plus', {}, '='),
        cell(`bag:${strain}:crisp`, d.bags[strain].crisp, 'crisp'), cell(`bag:${strain}:plain`, d.bags[strain].plain, 'plain'));
      tabs.replaceChildren(...STRAIN_IDS.map((s) => el('button.tab', { onclick: () => { if (!f.pouring) this.pack(s); }, disabled: !d.buds[s] && s !== strain, ariaPressed: String(s === strain) }, STRAINS[s].name, el('em', {}, String(d.buds[s])))));
      const n = Math.min(state.perFill, d.buds[strain], d.baggies);
      per.textContent = `${state.packing.name}: ${state.perFill} bag${state.perFill > 1 ? 's' : ''} per fill${state.shelfHelps ? ', 1 thanks to the shelf' : ''}`;
      button.firstChild.textContent = can() ? `Hold to fill ${n > 1 ? `${n} bags` : 'a bag'}` : d.baggies ? 'No buds to pack' : 'Out of baggies';
      button.disabled = !can();
      band.style.cssText = `bottom:${(f.center - f.zone) * 100}%;height:${f.zone * 200}%`;
    };
    const start = () => {
      if (!can()) { sound.play('deny'); return; }
      if (f.pouring) return;
      f.start();
      bag.className = 'bag';
      sound.play('rustle');
    };
    const end = () => {
      const grade = f.release();
      if (!grade) return;
      if (grade === 'tap') { say.textContent = 'Hold it down a bit longer.'; f.level = 0; fill.style.height = '0'; return; }
      const off = f.level - f.center;
      const r = state.pack(strain, grade);
      if (!r.ok) { say.textContent = r.reason; sound.play('deny'); f.reset(); refresh(); return; }
      sound.play(grade === 'crisp' ? 'perfect' : 'good');
      bag.className = `bag ${grade} sealed`;
      say.textContent = grade === 'crisp' ? `+${r.count} Crisp. Sells for ${pct(CRISP_BONUS)} more.` : `+${r.count} Plain. ${off > 0 ? 'Overstuffed.' : 'A bit thin.'}`;
      f.reset();
      refresh();
    };
    button.onpointerdown = start;
    bag.onpointerdown = start;
    say.textContent = can() ? 'Let go inside the gold band for a Crisp bag.' : d.baggies ? 'Nothing to pack. Harvest something first.' : 'Pilar sells baggies at Mostly Open.';
    this.show('pack', el('section.card', { role: 'dialog', ariaLabel: 'Packing station' },
      el('header', {}, el('div', {}, el('h2', {}, 'Packing'), per), this.closeButton()),
      tabs, stock, bag, say, button),
    { KeyE: start, Space: start }, { KeyE: end, Space: end, pointer: end });
    refresh();
    this.frame = (dt) => {
      const burst = f.update(dt);
      if (f.pouring) fill.style.height = `${f.level * 100}%`;
      if (burst) end();
    };
  }

  // ---- Selling ----
  customer(id, line) {
    const g = this.game;
    const { state } = g;
    const c = state.data.customers[id];
    const name = CUSTOMERS[id].name;
    const cart = state.bestCart(id);
    const kept = Object.values(state.orders.promised).reduce((n, b) => n + b.crisp + b.plain, 0);
    const want = STRAINS[c.craving.strain];
    const rows = el('div.order');
    const go = el('button.primary');
    const sell = () => { const q = state.quote(id, cart); if (q.ok && q.count) g.sell(id, cart); else g.sound.play('deny'); };
    go.onclick = sell;
    const refresh = () => {
      const q = state.quote(id, cart);
      rows.replaceChildren(...STRAIN_IDS.flatMap((s) => GRADES.filter((k) => state.data.bags[s][k]).map((k) => {
        const have = state.data.bags[s][k];
        const step = (n) => () => { cart[s][k] += n; g.sound.play('click'); refresh(); };
        const lines = q.lines.filter((l) => l.strain === s && l.grade === k);
        const worth = lines.reduce((n, l) => n + l.total, 0);
        return el('div.item', {}, this.icon(`bag:${s}:${k}`),
          el('div', {}, el('b', {}, STRAINS[s].name), el('span', {}, `${GRADE[k]}, $${state.priceOf(s, k)} each${lines.some((l) => l.craved) ? `, wanted $${state.priceOf(s, k, true)}` : ''}`)),
          el('div.step', {}, el('button', { onclick: step(-1), disabled: !cart[s][k], ariaLabel: `One fewer ${GRADE[k]} ${STRAINS[s].name}` }, '−'), el('b', {}, `${cart[s][k]}/${have}`), el('button', { onclick: step(1), disabled: cart[s][k] >= have || q.count >= c.appetite, ariaLabel: `One more ${GRADE[k]} ${STRAINS[s].name}` }, '+')),
          el('strong', {}, `$${worth}`));
      })));
      go.replaceChildren(q.count ? `Sell ${q.count} for $${q.total}` : 'Nothing picked', q.count ? el('kbd', {}, 'E') : '');
      go.disabled = !q.count;
    };
    this.show('sell', el('section.card.talk', { role: 'dialog', ariaLabel: name },
      this.head(name), el('p.line', {}, line),
      el('div.wants', {}, this.icon(`bud:${c.craving.strain}`), el('p', {}, el('b', {}, `Wants ${c.craving.left} × ${want.name}`), el('span', {}, `Pays ${pct(DEMAND.cravingBonus)} extra for those. Will take ${c.appetite} bag${c.appetite === 1 ? '' : 's'} in total right now.`))),
      kept > 0 && el('p.sub', {}, `Left out ${kept} bag${kept === 1 ? '' : 's'} you promised to phone customers.`),
      rows, go), { KeyE: sell });
    refresh();
  }

  receipt(name, sale, thanks = 'No refunds. No survey.') {
    const { clock } = this.game.state.data;
    const row = (a, b, cls = '') => el(`div.r${cls}`, {}, el('span', {}, a), el('span', {}, b));
    this.show('receipt', el('section.paper', { role: 'dialog', ariaLabel: 'Receipt' },
      el('h2', {}, '2nd Shift'), el('p', {}, `Sold to ${name}`), el('p', {}, `Day ${clock.day}, ${formatClock(clock.minutes)}`), el('hr'),
      sale.lines.map((l) => [row(`${l.qty} × ${STRAINS[l.strain].name}`, `$${l.total}`), el('small', {}, `${GRADE[l.grade]}, $${l.unit} each${l.craved ? ', wanted' : ''}`)]),
      sale.quick > 0 && row('Quick delivery tip', `$${sale.quick}`), sale.regular > 0 && row('Regular tip', `$${sale.regular}`),
      sale.night && el('small.night', {}, `Night rate included (+${pct(NIGHT.bonus)})`), el('hr'),
      row('Earned', `+$${sale.total}`, '.total'), row('Cash now', `$${sale.balance}`),
      sale.rep > 0 && row('Reputation', `+${sale.rep}`),
      el('p.thanks', {}, thanks),
      el('button.primary', { onclick: () => this.game.closePanel() }, 'Done', el('kbd', {}, 'E'))),
    { KeyE: () => this.game.closePanel(), Space: () => this.game.closePanel() });
  }

  // ---- Inventory ----
  inventory() {
    const g = this.game;
    const { state } = g;
    const d = state.data;
    const slot = (icon, count, name, note, act) => el(`div.slot${count ? '' : '.none'}`, {}, this.icon(icon), el('b', {}, String(count)), el('span', {}, name), note && el('small', {}, note), act);
    const place = (type, count) => el('button', { disabled: !count, onclick: () => g.startPlacing(type) }, 'Place it');
    const group = (title, ...slots) => { const list = slots.flat().filter(Boolean); return list.length > 0 && el('div', {}, el('h4', {}, title), el('div.slots', {}, list)); };
    this.show('inventory', el('section.card.wide', { role: 'dialog', ariaLabel: 'Inventory' },
      this.head('Pockets', `$${d.money} in cash`),
      el('div.scroll', {},
        group('Gear',
          slot('light', d.lights, 'Grow light', `${state.lights.length} in use`, place('light', d.lights)),
          slot('pot', d.pots, 'Pot', `${state.pots.length} in use`, place('pot', d.pots)),
          slot(`can:${d.can.level}`, `${d.can.charges}/${state.can.charges}`, state.can.name, 'Refill at the kitchen sink'),
          slot('baggies', d.baggies, 'Empty baggies', 'One per bud')),
        group('Furniture in storage', FURNITURE.filter((t) => state.stock(t)).map((t) => slot(t, state.stock(t), ITEMS[t].name, GEAR[t]?.blurb, place(t, state.stock(t))))),
        group('Seeds', STRAIN_IDS.filter((s) => d.seeds[s]).map((s) => slot(`seed:${s}`, d.seeds[s], STRAINS[s].name, `${STRAINS[s].seconds}s to grow`))),
        group('Buds', STRAIN_IDS.filter((s) => d.buds[s]).map((s) => slot(`bud:${s}`, d.buds[s], STRAINS[s].name, 'Pack at the workbench'))),
        group('Ready to sell', STRAIN_IDS.flatMap((s) => GRADES.filter((k) => d.bags[s][k]).map((k) => slot(`bag:${s}:${k}`, d.bags[s][k], STRAINS[s].name, `${GRADE[k]}, $${state.priceOf(s, k)} each`))))),
      el('button', { onclick: () => { g.closePanel(); g.startBuilding(); } }, 'Rearrange the apartment from above ', el('kbd', {}, 'B')),
      el('p.foot', {}, `Harvested ${d.stats.harvested}, packed ${d.stats.packed}, sold ${d.stats.sold} for $${d.stats.earned}. Bags sell for ${pct(NIGHT.bonus)} more from 8 PM to 5 AM.`)), {});
  }

  // ---- Title and pause ----
  title(hasSave) {
    const g = this.game;
    let armed = false;
    const fresh = el('button', { onclick: () => {
      if (hasSave && !armed) { armed = true; fresh.textContent = 'Erase the save and start over?'; return; }
      g.newGame();
    } }, 'New game');
    this.show('title', el('section.title-block', {},
      el('h1', {}, el('span', {}, '2nd'), ' Shift'),
      el('p', {}, 'Small apartment, big electric bill. Grow it, bag it, sell it, buy another light.'),
      el('div.stack', {}, hasSave && el('button.primary', { onclick: () => g.play() }, `Continue, day ${g.state.data.clock.day}`), fresh, el('button', { onclick: () => this.graphics() }, 'Graphics')),
      this.controls()), {});
    if (!hasSave) fresh.classList.add('primary');
  }

  pause() {
    const g = this.game;
    const s = g.settings;
    const slider = (label, key, min, max, step) => el('label.set', {}, el('span', {}, label), el('input', { type: 'range', min, max, step, value: s[key], oninput: (e) => g.setSetting(key, Number(e.target.value)) }));
    const save = el('button', { onclick: () => { save.textContent = g.save() ? 'Saved' : 'This browser blocked saving'; } }, 'Save game');
    this.show('pause', el('section.card', { role: 'dialog', ariaLabel: 'Paused' },
      el('header', {}, el('h2', {}, 'On break')),
      el('div.stack', {}, el('button.primary', { onclick: () => g.play() }, 'Resume'), save, el('button', { onclick: () => this.graphics() }, 'Graphics'), el('button', { onclick: () => g.toTitle() }, 'Save and quit to title')),
      slider('Mouse speed', 'sensitivity', 0.2, 3, 0.1), slider('Volume', 'volume', 0, 1, 0.05), this.controls()), {});
  }

  graphics() {
    const g = this.game;
    const s = g.settings;
    const q = g.gfx;
    const chosen = Object.hasOwn(NAMES, s.quality) ? s.quality : 'auto';
    const title = g.mode === 'title';
    const back = () => (title ? this.title(g.hasSave) : this.pause());
    const row = (label, input) => el('label.set', {}, el('span', {}, label), input);
    const pick = (label, value, options, change) => row(label, el('select', { onchange: (e) => change(e.target.value) }, options.map(([v, text]) => el('option', { value: v, selected: String(v) === String(value) }, text))));
    const tune = (key, value) => { g.setSetting('gfx', { ...s.gfx, [key]: value }); note.textContent = said(); };
    const check = (label, key) => row(label, el('input', { type: 'checkbox', checked: s[key], onchange: (e) => g.setSetting(key, e.target.checked) }));
    const said = () => (Object.keys(s.gfx ?? {}).length ? 'Preset with your own changes. Picking a preset again resets them.' : g.eased ? `Your ${NAMES[chosen]} setting is saved, but this visit runs on ${NAMES[q.name]} because it was too slow to play.` : chosen === 'auto' ? `Automatic picked ${NAMES[q.name]}, and drops lower if the game runs slowly.` : ' ');
    const note = el('small', {}, said());
    const slider = (label, key, min, max, step) => row(label, el('input', { type: 'range', min, max, step, value: q[key], onchange: (e) => tune(key, Number(e.target.value)) }));
    const full = q.post;
    this.show('pause', el('section.card.graphics', { role: 'dialog', ariaLabel: 'Graphics' },
      el('header', {}, el('h2', {}, 'Graphics')),
      pick('Preset', chosen, [['auto', `Automatic (${NAMES[q.name]})`], ...Object.entries(NAMES)], (v) => { g.setSetting('quality', v); this.graphics(); }),
      pick('Shadows', q.shadows, SHADOWS.map((x, i) => [i, x.name]), (v) => tune('shadows', Number(v))),
      full && pick('Reflections', q.reflections, [[0, 'Sky only'], [1, 'Mirrors, half detail'], [2, 'Mirrors, full detail']], (v) => tune('reflections', Number(v))),
      slider('Particles', 'particles', 0, 1.6, 0.1), slider('Resolution', 'resolution', 0.5, 1.5, 0.05), full && slider('Motion blur', 'motionBlur', 0, 1, 0.05),
      pick('Weather', s.weather, [['auto', 'Let it decide'], ['clear', 'Clear'], ['overcast', 'Overcast'], ['rain', 'Rain']], (v) => g.setSetting('weather', v)),
      pick('Frame limit', s.limit, [[0, 'None'], [60, '60 FPS'], [30, '30 FPS, steady and cool']], (v) => g.setSetting('limit', Number(v))),
      pick('Show FPS', s.fps === 'full' ? 'full' : s.fps ? 'on' : 'off', [['off', 'Off'], ['on', 'FPS'], ['full', 'FPS, frame times and details']], (v) => g.setSetting('fps', v === 'full' ? v : v === 'on')),
      check('Moving title', 'scenery'),
      note, el('div.stack', {}, el('button.primary', { onclick: back }, 'Back'))), {});
  }

  lost() {
    this.show('pause', el('section.card', { role: 'alertdialog', ariaLabel: 'Graphics stopped' }, el('header', {}, el('h2', {}, 'Lights out')),
      el('p', {}, 'The browser took the graphics card away, usually because it ran out of memory. Your game is saved, and the next start will use lighter graphics.'),
      el('div.stack', {}, el('button.primary', { onclick: () => location.reload() }, 'Reload'))), {});
  }

  controls() {
    const rows = [['WASD', 'Move'], ['Mouse', 'Look'], ['Shift', 'Sprint'], ['E', 'Interact'], ['F', 'Move furniture'], ['B', 'Building view'], ['P', 'Phone'], ['Tab', 'Inventory'], ['Esc', 'Pause']];
    return el('dl.controls', {}, rows.map(([k, v]) => el('div', {}, el('dt', {}, el('kbd', {}, k)), el('dd', {}, v))));
  }
}
