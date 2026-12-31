// Modal panels. One at a time; the game asks `panels.open` whether the mouse belongs to the UI.
import { resolve, noCard, NAMES, SHADOWS } from '../render/quality.js';
import { el, morph } from './dom.js';
import { STRAINS, STRAIN_IDS, NIGHT_WATCH, SHIFT, DEMAND, CUSTOMERS } from '../config.js';
import { ITEMS, isItem, nearest, sizeText } from '../core/grid.js';
import { footprintIcon } from './buildbar.js';
import { formatClock } from '../core/state.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** Prices go in quarters: 4, 4.75. */
const money = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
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
    this.gone = null; // tidying up for when it closes
    this.refresh = null; // draw it again
    addEventListener('pointerup', () => this.ups.pointer?.());
  }

  get open() { return this.kind !== null; }

  show(kind, node, keys = {}, ups = {}) {
    this.leave();
    const again = this.kind === kind && (kind === 'phone' || kind === 'shop') && this.layer.firstChild;
    this.kind = kind;
    this.keys = keys;
    this.ups = ups;
    this.frame = null;
    this.layer.className = `layer on ${kind}`;
    if (again) return morph(again, node); // the same screen with new numbers on it
    this.layer.replaceChildren(node);
    return node;
  }

  leave() { const { gone } = this; this.gone = this.refresh = null; gone?.(); }

  clear() {
    this.leave();
    // The phone slides away instead of vanishing. What slides is only a picture of it: control is back already.
    const old = this.kind === 'phone' && !calm.matches && this.layer.firstChild;
    if (old) {
      const last = el('div.layer.on.phone.leaving', { ariaHidden: 'true' });
      old.classList.remove('fresh');
      last.append(old);
      this.layer.after(last);
      setTimeout(() => last.remove(), 190);
    }
    this.kind = null;
    this.keys = {};
    this.ups = {};
    this.frame = null;
    this.layer.replaceChildren();
    this.layer.className = 'layer';
  }

  key(code, e) { this.keys[code]?.(e); }
  keyUp(code) { this.ups[code]?.(); }
  icon(key, cls = '') { return el(`img.icon${cls}`, { src: this.game.icons[key], alt: '' }); }
  closeButton() { return el('button.x', { onclick: () => this.game.closePanel(), ariaLabel: 'Close' }, '✕'); }
  head(title, sub) { return el('header', {}, el('div', {}, el('h2', {}, title), sub && el('p.sub', {}, sub)), this.closeButton()); }

  // ---- Conversations and pickers ----
  /** choices: [{ label, note, icon, act, disabled }] */
  dialog(name, text, choices) {
    Object.values(this.game.npcs).find((n) => n.name === name)?.say(text);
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
  shop(line = this.said) {
    const g = this.game;
    const { state } = g;
    if (line !== this.said || this.kind !== 'shop') g.npcs.pilar.say(line);
    this.said = line;
    const items = state.catalog();
    const groups = [...new Set(items.map((i) => i.group))];
    if (!groups.includes(this.shelf)) [this.shelf] = groups;
    const { money } = state.data;
    const open = (name) => { this.shelf = name; g.sound.play('click'); this.shop(); const s = this.layer.querySelector('.scroll'); if (s) s.scrollTop = 0; };
    const buyButton = (it, n) => el('button.buy', { disabled: money < it.price * n || (it.left !== undefined && it.left < n), onclick: () => g.buy(it, n), ariaLabel: `Buy ${n > 1 ? `${n} × ` : ''}${it.name} for $${it.price * n}` }, el('span', {}, n > 1 ? `Buy ${n}` : 'Buy'), el('b', {}, `$${it.price * n}`));
    // Things that stand on the floor say how much of it they take, before you pay
    const size = (id) => {
      const type = id.replace('gear:', '');
      if (!isItem(type)) return null;
      const slot = type === 'pot' && state.lights.some((l) => state.freeSlots(l).length);
      const fits = slot || nearest(state.plan, state.onGrid(), type, state.plan.x, state.plan.z);
      return el('p.size', {}, footprintIcon(type), sizeText(type), slot ? ' or under a light' : '', !fits && el('b.bad', {}, 'No room for it right now'));
    };
    const { spent } = this;
    this.spent = 0;
    const row = (it) => {
      const done = it.left !== undefined && it.left < 1;
      const short = !done && money < it.price;
      const have = it.owned === undefined ? (done ? 'Yours' : 'Upgrade') : `You have ${it.owned}${it.left === undefined ? '' : ` of ${it.owned + it.left}`}`;
      return el(`article.ware${done ? '.sold' : short ? '.poor' : ''}`, { key: it.id },
        el('div.pic', {}, this.icon(it.icon)),
        el('div.about', {}, el('h3', {}, it.name), el('p', {}, it.note), !done && size(it.id)),
        el('span.owned', {}, have),
        // Always there, so a price you can't meet never pushes the other buttons around
        el('span.short', { ariaHidden: String(!short) }, short ? `$${it.price - money} short` : ''),
        el('div.buys', {}, done ? el('b.done', {}, 'Owned') : [buyButton(it, 1), it.many && buyButton(it, it.many)]));
    };
    const keys = { KeyE: () => g.closePanel() };
    groups.forEach((name, i) => { keys[`Digit${i + 1}`] = () => open(name); });
    this.show('shop', el('section.card.wide', { role: 'dialog', ariaLabel: 'Shop' },
      el('header', {}, el('div', {}, el('h2', {}, 'Mostly Open'), el('p.sub', {}, line)), el('b.cash', {}, `$${money}`, spent > 0 && el('i', { key: performance.now() }, `-$${spent}`)), this.closeButton()),
      el('nav.tabs', { ariaLabel: 'Shelves' }, groups.map((name, i) => el('button.tab', { onclick: () => open(name), ariaPressed: String(name === this.shelf) }, el('kbd', {}, String(i + 1)), name))),
      el('div.scroll', {}, el('div.wares', { key: this.shelf }, items.filter((i) => i.group === this.shelf).map(row)))),
    keys);
  }

  // ---- Selling ----
  customer(id, line) {
    const g = this.game;
    if (this.kind !== 'sell') g.npcs[id].say(line);
    const { state } = g;
    const c = state.data.customers[id];
    const name = CUSTOMERS[id].name;
    const cart = state.bestCart(id);
    const kept = Object.values(state.orders.promised).reduce((n, b) => n + b, 0);
    const want = STRAINS[c.craving.strain];
    const rows = el('div.order');
    const go = el('button.primary');
    const sell = () => { const q = state.quote(id, cart); if (q.ok && q.count) g.sell(id, cart); else g.sound.play('deny'); };
    go.onclick = sell;
    const refresh = () => {
      const q = state.quote(id, cart);
      const list = el('div.order', {}, STRAIN_IDS.filter((s) => state.data.bags[s]).map((s) => {
        const have = state.data.bags[s];
        const step = (n) => () => { cart[s] = Math.max(0, Math.min(have, cart[s] + n)); g.sound.play('click'); refresh(); };
        const lines = q.lines.filter((l) => l.strain === s);
        const worth = lines.reduce((n, l) => n + l.total, 0);
        return el('div.item', {}, this.icon(`bag:${s}`),
          el('div', {}, el('b', {}, STRAINS[s].name), el('span', {}, `$${money(state.priceOf(s))} each${lines.some((l) => l.craved) ? `, wanted $${money(state.priceOf(s, true))}` : ''}`)),
          el('div.step', {}, el('button', { onclick: step(-1), disabled: !cart[s], ariaLabel: `One fewer ${STRAINS[s].name}` }, '−'), el('b', {}, `${cart[s]}/${have}`), el('button', { onclick: step(1), disabled: cart[s] >= have || q.count >= c.appetite, ariaLabel: `One more ${STRAINS[s].name}` }, '+')),
          el('strong', {}, `$${worth}`));
      }));
      morph(rows, list);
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
      sale.lines.map((l) => [row(`${l.qty} × ${STRAINS[l.strain].name}`, `$${l.total}`), el('small', {}, `$${money(l.unit)} each${l.craved ? ', wanted' : ''}`)]),
      sale.quick > 0 && row('Quick delivery tip', `$${sale.quick}`), sale.regular > 0 && row('Regular tip', `$${sale.regular}`),
      sale.night && el('small.night', {}, `Night Watch rate included (+${pct(NIGHT_WATCH.sell)})`), el('hr'),
      row('Earned', `+$${sale.total}`, '.total'), row('Cash now', `$${sale.balance}`),
      sale.rep > 0 && row('Reputation', `+${sale.rep}`),
      sale.xp > 0 && row('XP when you sleep', `+${sale.xp}`),
      el('p.thanks', {}, thanks),
      el('button.primary', { onclick: () => this.game.closePanel() }, 'Done', el('kbd', {}, 'E'))),
    { KeyE: () => this.game.closePanel(), Space: () => this.game.closePanel() });
  }

  // ---- End of Shift ----
  /** night: what state.sleep() returned. It's all been paid out and saved already: this only tells you about it. */
  summary(night) {
    const { before, after } = night;
    const ups = after.level - before.level;
    const row = (a, b) => el('div.r', {}, el('span', {}, a), el('b', {}, b));
    const fill = el('i');
    const badge = el('b.badge', {}, String(before.level));
    const note = el('span');
    const top = after.need === Infinity;
    const close = () => this.game.closePanel();
    this.show('summary', el('section.card.shift-end', { role: 'dialog', ariaLabel: 'End of Shift' },
      el('header', {}, el('div', {}, el('h2', {}, 'End of Shift'), el('p.sub', {}, `Day ${night.day} is in the books.`))),
      el('div.tally', {}, row('Deliveries', String(night.delivered)), row('Bags sold', String(night.bags)), row('Earned', `$${night.earned}`), row('XP earned', `+${night.xp}`)),
      el('div.leveling', {}, badge, el('div', {}, el('b.up', {}, ups > 0 ? `Level ${before.level} to level ${after.level}` : `Level ${after.level}`), el('div.meter', { ariaHidden: 'true' }, fill), note)),
      el('p.sub', {}, night.xp ? '' : 'XP comes from phone orders. Say yes to one and turn up.'),
      el('p.line', {}, `It's ${formatClock(SHIFT.start)}, day ${night.day + 1}.`),
      el('button.primary', { onclick: close }, 'Start the shift', el('kbd', {}, 'E'))), { KeyE: close, Space: close, Enter: close });
    // The bar fills once per level gained, then stops where you are
    const at = (level, part, text) => { badge.textContent = String(level); fill.style.width = `${part * 100}%`; note.textContent = text; };
    const last = () => at(after.level, after.part, top ? 'Top level. Nobody saw that coming.' : `${after.into} of ${after.need} XP to level ${after.level + 1}`);
    if (calm.matches || !night.xp) { last(); return; }
    let t = -0.4;
    let shown = before.level;
    const from = before.level + before.part;
    const to = after.level + (top ? 0 : after.part);
    const seconds = Math.min(3.2, 0.9 + ups * 0.5);
    at(before.level, before.part, `+${night.xp} XP`);
    this.frame = (dt) => {
      if (t >= 1) return;
      t = Math.min(1, t + dt / seconds);
      const k = Math.max(0, t);
      const now = from + (to - from) * (1 - (1 - k) ** 2);
      const level = Math.min(after.level, Math.floor(now + 1e-6));
      if (level > shown) { shown = level; this.game.sound.play('upgrade'); badge.classList.remove('pop-up'); void badge.offsetWidth; badge.classList.add('pop-up'); }
      if (t >= 1) last(); else at(level, now - level, `+${night.xp} XP`);
    };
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
      this.noCard(),
      this.controls()), {});
    if (!hasSave) fresh.classList.add('primary');
  }

  /** Shown on the title and the pause menu while the browser is drawing with the processor. */
  noCard() {
    if (!noCard(this.game.gpu)) return null;
    return el('p.warn', { role: 'note' }, el('b', {}, "Your browser isn't using your graphics card."), /firefox/i.test(navigator.userAgent)
      ? ' That makes the game slow. In Firefox: Settings, General, Performance, tick "Use hardware acceleration when available", then restart Firefox.'
      : ' That makes the game slow. In Chrome or Edge: Settings, System, turn on "Use graphics acceleration when available", then relaunch.');
  }

  pause() {
    const g = this.game;
    const s = g.settings;
    const slider = (label, key, min, max, step) => el('label.set', {}, el('span', {}, label), el('input', { type: 'range', min, max, step, value: s[key], oninput: (e) => g.setSetting(key, Number(e.target.value)) }));
    const save = el('button', { onclick: () => { save.textContent = g.save() ? 'Saved' : 'This browser blocked saving'; } }, 'Save game');
    this.show('pause', el('section.card', { role: 'dialog', ariaLabel: 'Paused' },
      el('header', {}, el('h2', {}, 'On break')),
      this.noCard(),
      el('div.stack', {}, el('button.primary', { onclick: () => g.play() }, 'Resume'), save, el('button', { onclick: () => this.graphics() }, 'Graphics'), el('button', { onclick: () => g.toTitle() }, 'Save and quit to title')),
      slider('Mouse speed', 'sensitivity', 0.2, 3, 0.1), slider('Volume', 'volume', 0, 1, 0.05),
      el('label.set', {}, el('span', {}, 'Minigames'), el('span.check', {}, el('input', { type: 'checkbox', checked: !!s.steady, onchange: (e) => g.setSetting('steady', e.target.checked) }), 'The watering ring stands still')),
      el('label.set', {}, el('span', {}, 'Compass'), el('span.check', {}, el('input', { type: 'checkbox', checked: s.compass, onchange: (e) => g.setSetting('compass', e.target.checked) }), 'Along the top of the screen')), this.controls()), {});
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
    const said = () => (Object.keys(s.gfx ?? {}).length ? 'Preset with your own changes. Picking a preset again resets them.' : g.eased ? `Your ${NAMES[chosen]} setting is saved, but it was too slow to play here, so the game starts on ${NAMES[q.name]}.` : chosen === 'auto' ? `Automatic picked ${NAMES[q.name]}, and drops lower if the game runs slowly.` : ' ');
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
      note, el('div.stack', {}, g.eased && el('button', { onclick: () => { g.setSetting('quality', chosen); this.graphics(); } }, `Try ${NAMES[chosen]} again`), el('button.primary', { onclick: back }, 'Back'))), {});
  }

  lost() {
    this.show('pause', el('section.card', { role: 'alertdialog', ariaLabel: 'Graphics stopped' }, el('header', {}, el('h2', {}, 'Lights out')),
      el('p', {}, 'The browser took the graphics card away, usually because it ran out of memory. Your game is saved, and the next start will use lighter graphics.'),
      el('div.stack', {}, el('button.primary', { onclick: () => location.reload() }, 'Reload'))), {});
  }

  controls() {
    const rows = [['WASD', 'Move'], ['Mouse', 'Look'], ['Shift', 'Sprint'], ['Space', 'Jump'], ['E', 'Interact'], ['1 to 0, wheel', 'Hotbar'], ['Tab', 'Phone and character'], ['F', 'Move furniture'], ['B', 'Building view'], ['Esc', 'Pause']];
    return el('dl.controls', {}, rows.map(([k, v]) => el('div', {}, el('dt', {}, el('kbd', {}, k)), el('dd', {}, v))));
  }
}
