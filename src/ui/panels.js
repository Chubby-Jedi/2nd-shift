// Modal panels. One at a time; the game asks `panels.open` whether the mouse belongs to the UI.
import { el } from './dom.js';
import { QUALITY, QUALITY_ORDER } from '../config.js';
import { Tuner, ROUNDS } from '../systems/tuner.js';

const jarIcon = (color) => el('i.jar', { style: `--c:${color}` });

export class Panels {
  constructor(root, game) {
    this.game = game;
    this.layer = el('div.layer');
    root.append(this.layer);
    this.kind = null;
    this.keys = {};
    this.frame = null; // per-frame callback for the open panel
    this.onLeave = null;
  }

  get open() { return this.kind !== null; }

  show(kind, node, keys = {}) {
    this.kind = kind;
    this.keys = keys;
    this.frame = null;
    this.layer.replaceChildren(node);
    this.layer.className = `layer on ${kind}`;
  }

  clear() {
    this.kind = null;
    this.keys = {};
    this.frame = null;
    this.layer.replaceChildren();
    this.layer.className = 'layer';
    const leave = this.onLeave;
    this.onLeave = null;
    leave?.();
  }

  key(code) {
    const fn = this.keys[code];
    if (fn) { fn(); return true; }
    return false;
  }

  // ---- Conversations ----
  /** choices: [{ label, note, act, disabled }] */
  dialog(name, text, choices) {
    const keys = {};
    const buttons = choices.map((c, i) => {
      const run = () => { if (!c.disabled) { this.game.sound.play('click'); c.act(); } else this.game.sound.play('deny'); };
      keys[`Digit${i + 1}`] = run;
      return el('button.choice', { onclick: run, disabled: !!c.disabled }, el('kbd', {}, String(i + 1)), el('span', {}, c.label), c.note && el('em', {}, c.note));
    });
    keys.KeyE = () => this.game.closePanel();
    this.show('dialog', el('section.card.talk', { role: 'dialog', ariaLabel: name }, el('h2', {}, name), el('p.line', {}, text), el('div.choices', {}, buttons)), keys);
  }

  // ---- Condenser ----
  station() {
    const { state } = this.game;
    const d = state.data;
    const def = state.stationDef;
    const next = state.nextStation;
    const st = d.station;
    if (st.status === 'tuning') return this.tuning();

    const load = Math.min(d.jars, def.capacity);
    let status;
    let primary;
    let act;
    if (st.status === 'ready') {
      status = `${st.batch} × ${QUALITY[st.quality].name}, still warm.`;
      primary = 'Collect jars';
      act = () => this.game.collect();
    } else if (st.status === 'running') {
      status = 'Listening to the building. Condensing.';
    } else {
      status = load ? 'Empty and quiet. Mostly.' : 'No empty jars. Pilar sells them at Mostly Open, across the alley.';
      primary = load ? `Load ${load} jar${load > 1 ? 's' : ''} and tune` : 'No jars to load';
      act = load ? () => this.game.startBatch() : null;
    }
    const bar = el('div.bar', {}, el('i'));
    const time = el('span.time');
    const go = primary && el('button.primary', { onclick: act, disabled: !act }, primary, act && el('kbd', {}, 'E'));
    const canBuy = next && d.money >= next.cost && st.status === 'idle';
    const buy = () => this.game.upgrade();

    this.show('station', el('section.card', { role: 'dialog', ariaLabel: 'Condenser' },
      el('header', {}, el('div', {}, el('h2', {}, def.name), el('p.sub', {}, `Holds ${def.capacity} jars, runs ${def.seconds} seconds`)), this.closeButton()),
      el('p.line', {}, status),
      st.status === 'running' && el('div.progress', {}, bar, time),
      go,
      next ? el('div.upgrade', {},
        el('div', {}, el('h3', {}, next.name),
          el('p', {}, `${def.capacity} → ${next.capacity} jars per batch, ${def.seconds} → ${next.seconds} seconds, wider tuning band`)),
        el('button', { onclick: buy, disabled: !canBuy }, `Upgrade $${next.cost}`),
        !canBuy && el('p.why', {}, d.money < next.cost ? `$${next.cost - d.money} short` : 'Empty the machine first'))
        : el('div.upgrade.max', {}, el('p', {}, 'Fully upgraded. The landlord has started asking questions.')),
    ), { KeyE: act ?? (() => this.game.closePanel()), Space: act ?? (() => {}), KeyU: canBuy ? buy : () => {} });

    if (st.status === 'running') {
      this.frame = () => {
        const s = state.data.station;
        if (s.status !== 'running') { this.station(); return; }
        bar.firstChild.style.width = `${(1 - s.remaining / state.stationDef.seconds) * 100}%`;
        time.textContent = `${Math.ceil(s.remaining)}s`;
      };
      this.frame(0);
    }
  }

  tuning() {
    const { state, sound } = this.game;
    const tuner = new Tuner(state.stationDef.zone);
    const needle = el('div.needle');
    const good = el('div.band');
    const perfect = el('div.band.perfect');
    const pips = Array.from({ length: ROUNDS }, () => el('i'));
    const say = el('p.line', {}, 'Stop the needle in the band. Dead center is best.');
    let hold = 0;
    let finished = false;

    const place = () => {
      const z = tuner.zone;
      good.style.cssText = `left:${(tuner.center - z) * 100}%;width:${z * 200}%`;
      perfect.style.cssText = `left:${(tuner.center - z * 0.4) * 100}%;width:${z * 80}%`;
    };
    const finish = (quality) => {
      if (finished) return;
      finished = true;
      state.finishTuning(quality);
    };
    const stop = () => {
      if (hold > 0 || tuner.done) return;
      needle.style.left = `${tuner.needle * 100}%`;
      const hit = tuner.stop();
      const i = tuner.hits.length - 1;
      pips[i].className = ['miss', 'good', 'perfect'][hit];
      sound.play(['miss', 'good', 'perfect'][hit]);
      say.textContent = [['Off key. The pipes object.', 'In tune.', 'Dead center.'][hit], tuner.done ? `This batch is ${QUALITY[tuner.quality].name}.` : ''].join(' ');
      hold = tuner.done ? 1.1 : 0.45;
    };
    this.show('tuning', el('section.card', { role: 'dialog', ariaLabel: 'Tune the condenser' },
      el('header', {}, el('div', {}, el('h2', {}, 'Tune it'), el('p.sub', {}, 'Walk away now and the batch comes out Flat')), el('div.pips', {}, pips)),
      say, el('div.dial', { onmousedown: stop }, good, perfect, needle),
      el('button.primary', { onclick: stop }, 'Stop the needle', el('kbd', {}, 'E'))), { KeyE: stop, Space: stop });
    this.onLeave = () => finish('flat');
    place();
    this.frame = (dt) => {
      if (hold > 0) {
        hold -= dt;
        if (hold > 0) return;
        if (tuner.done) { finish(tuner.quality); this.onLeave = null; this.station(); return; }
        place();
      }
      tuner.update(dt);
      needle.style.left = `${tuner.needle * 100}%`;
    };
    this.tuner = tuner;
  }

  // ---- Inventory ----
  inventory() {
    const { state } = this.game;
    const d = state.data;
    const slot = (color, name, count, note) => el(`div.slot${count ? '' : '.none'}`, {}, jarIcon(color), el('b', {}, String(count)), el('span', {}, name), el('small', {}, note));
    this.show('inventory', el('section.card.wide', { role: 'dialog', ariaLabel: 'Inventory' },
      el('header', {}, el('div', {}, el('h2', {}, 'Pockets'), el('p.sub', {}, `$${d.money} in cash`)), this.closeButton()),
      el('div.slots', {}, slot('#e8f4f4', 'Empty Jar', d.jars, 'Load these into the condenser.'),
        QUALITY_ORDER.map((q) => slot(QUALITY[q].color, QUALITY[q].name, d.hum[q], `$${state.priceOf(q)} each right now. ${QUALITY[q].blurb}`))),
      el('p.foot', {}, `Sold ${d.stats.sold} jars for $${d.stats.earned} across ${d.stats.batches} batches. Hum sells for 25% more from 8 PM to 5 AM.`)), {});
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
      el('p', {}, 'The city never shuts up. Bottle the noise, sell it to people who miss it, buy a bigger machine.'),
      el('div.stack', {}, hasSave && el('button.primary', { onclick: () => g.play() }, `Continue, day ${g.state.data.clock.day}`), fresh),
      this.controls()), {});
    if (!hasSave) fresh.classList.add('primary');
  }

  pause() {
    const g = this.game;
    const s = g.settings;
    const slider = (label, key, min, max, step) => el('label.set', {}, el('span', {}, label), el('input', { type: 'range', min, max, step, value: s[key], oninput: (e) => g.setSetting(key, Number(e.target.value)) }));
    const gfx = el('button', { onclick: () => { g.setSetting('quality', s.quality === 'high' ? 'low' : 'high'); gfx.textContent = `Graphics: ${s.quality}`; } }, `Graphics: ${s.quality}`);
    const save = el('button', { onclick: () => { save.textContent = g.save() ? 'Saved' : 'This browser blocked saving'; } }, 'Save game');
    this.show('pause', el('section.card', { role: 'dialog', ariaLabel: 'Paused' },
      el('header', {}, el('h2', {}, 'On break')),
      el('div.stack', {}, el('button.primary', { onclick: () => g.play() }, 'Resume'), save, gfx, el('button', { onclick: () => g.toTitle() }, 'Save and quit to title')),
      slider('Mouse speed', 'sensitivity', 0.2, 3, 0.1), slider('Volume', 'volume', 0, 1, 0.05), this.controls()), {});
  }

  controls() {
    const rows = [['WASD', 'Move'], ['Mouse', 'Look'], ['Shift', 'Sprint'], ['E', 'Interact'], ['Tab', 'Inventory'], ['Esc', 'Pause']];
    return el('dl.controls', {}, rows.map(([k, v]) => el('div', {}, el('dt', {}, el('kbd', {}, k)), el('dd', {}, v))));
  }

  closeButton() { return el('button.x', { onclick: () => this.game.closePanel(), ariaLabel: 'Close' }, '✕'); }
}
