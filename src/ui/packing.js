// The packing station: a row of symbols on each label, a rule for the order, four stamps. Rules in core/jobs.js.
// The bench, the bag and your hand are 3D. Everything you have to read is drawn by the page, so it stays sharp and quick on any preset.
import * as THREE from 'three';
import { el } from './dom.js';
import { Batch } from '../world/kit.js';
import { model, bagParts } from '../world/growmodels.js';
import { LabelJob, SYMBOLS, RULES } from '../core/jobs.js';
import { STRAINS, STRAIN_IDS, CRISP_BONUS } from '../config.js';

const COLOURS = ['#5b6fd6', '#e39a1f', '#d5493d', '#23918a'];
const ART = [
  '<path d="M15.500 2.500a9.700 9.700 0 1 0 6 14.200A8.200 8.200 0 0 1 15.500 2.500z"/>',
  '<path d="m12 1.800 3.100 6.600 7.200.9-5.300 5 1.400 7.100L12 17.900l-6.400 3.500L7 14.300l-5.300-5 7.200-.9z"/>',
  '<path d="M14.500 1 4 13.500h6.200L8.500 23 20 9.500h-6.500z"/>',
  '<path d="M12 1.500c4 5.200 7 9 7 13a7 7 0 0 1-14 0c0-4 3-7.800 7-13z"/>',
];
const KEYS = [['1', 'KeyA', 'ArrowLeft'], ['2', 'KeyS', 'ArrowDown'], ['3', 'KeyD', 'ArrowUp'], ['4', 'KeyF', 'ArrowRight']];
const WORD = { perfect: 'Perfect', good: 'Sealed', late: 'Too slow' };
const NOTE = { perfect: 'Clean and quick', good: 'It will do', late: 'Ran out of time' };
const v = new THREE.Vector3();
const art = (i) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ART[i]}</svg>`;

/** Play a CSS animation from the start. */
const replay = (node, name) => { node.classList.remove(name); void node.offsetWidth; node.classList.add(name); };

export class Packing {
  constructor(game) { this.game = game; }

  build() {
    const b = new Batch();
    b.rbox(0, 0, 0, 0.68, 0.03, 0.66, 0.012, '#2c3a52');
    b.box(0, 0.028, 0, 0.6, 0.004, 0.58, '#3d4d6b');
    COLOURS.forEach((c, i) => b.cyl((i - 1.5) * 0.13, 0.03, 0.22, 0.045, 0.045, 0.006, c, 'solid', {}, 20)); // ink pads
    this.stage = new THREE.Group();
    this.stage.add(b.build());
    // Your hand, with a stamp in it
    this.hand = this.game.hands.hand('grip');
    const s = new Batch();
    s.cyl(0, -0.075, 0, 0.013, 0.013, 0.13, '#8a5a3c', 'solid', {}, 10); s.cyl(0, -0.105, 0, 0.056, 0.058, 0.032, '#d94f43', 'solid', {}, 20); s.cyl(0, 0.045, 0, 0.026, 0.02, 0.03, '#a8703f', 'solid', {}, 12);
    const stamp = s.build();
    stamp.rotation.x = 0.28; // flat on the mat, with the arm level above the bench
    this.hand.add(stamp);
    this.hand.rotation.set(-0.28, 0.35, 0);
    this.stage.add(this.hand);
    this.bag = new THREE.Group();
    this.bag.position.set(0, 0.03, -0.2);
    this.bag.rotation.set(-0.35, 0, 0);
    this.stage.add(this.bag);
    this.game.hands.dressUp(this.stage);
  }

  get can() { const d = this.game.state.data; return d.buds[this.strain] > 0 && d.baggies > 0; }

  open(strain) {
    const g = this.game;
    const { state, panels, settings } = g;
    const d = state.data;
    if (!strain || !d.buds[strain]) strain = [...STRAIN_IDS].sort((a, b) => d.buds[b] - d.buds[a])[0];
    this.strain = strain;
    this.job = null;
    if (!this.stage) this.build();
    const bench = g.greenhouse.bench;
    this.stage.position.copy(bench.position);
    this.stage.rotation.copy(bench.rotation);
    bench.parent.add(this.stage);
    bench.visible = false;
    this.bag.clear();
    this.bag.add(model(bagParts, strain, false));
    g.hands.dressUp(this.bag);

    this.say = el('p.line');
    this.go = el('button.primary', { onclick: () => this.start() }, 'Start', el('kbd', {}, 'E'));
    this.stock = el('div.stock');
    this.tabs = el('div.tabs');
    this.per = el('p.sub');
    const easy = el('input', { type: 'checkbox', checked: !!settings.easy, onchange: (e) => { g.setSetting('easy', e.target.checked); e.target.blur(); this.stop(); this.idle(); } });
    this.card = el('section.card.packing', { role: 'dialog', ariaLabel: 'Packing station' },
      el('header', {}, el('div', {}, el('h2', {}, 'Packing'), this.per), panels.closeButton()),
      this.tabs, this.stock, this.say, this.go,
      el('label.check', {}, easy, 'No timing, and point at the next one'));

    // The part you play with
    this.count = el('span');
    this.combo = el('b.combo');
    this.rule = el('p.rule', { ariaLive: 'polite' });
    this.row = el('div.symbols');
    this.clock = el('i');
    this.ticket = el('div.ticket', {}, this.rule, this.row, el('div.meter', { ariaHidden: 'true' }, this.clock));
    this.pop = el('b.pop');
    this.results = el('div.results', { role: 'status' });
    this.pads = KEYS.map(([name], i) => {
      const n = el('button.pad', { tabIndex: -1, ariaLabel: `${SYMBOLS[i]}, key ${name}`, style: `--c:${COLOURS[i]}` });
      n.innerHTML = `${art(i)}<kbd>${name}</kbd>`;
      n.onpointerdown = (e) => { e.preventDefault(); this.press(i, e); };
      return n;
    });
    this.play = el('div.press', {}, el('div.press-top', {}, this.count, this.combo), el('div.press-mid', {}, this.ticket, this.results, this.pop), el('div.pads', {}, this.pads));

    const keys = { KeyE: (e) => { if (!e?.repeat) this.start(); }, Space: (e) => { e?.preventDefault?.(); if (!e?.repeat) this.start(); } };
    KEYS.forEach(([digit, ...codes], i) => [`Digit${digit}`, `Numpad${digit}`, ...codes].forEach((c) => { keys[c] = (e) => { if (!e?.repeat) this.press(i, e); }; }));
    panels.show('pack', el('div.pack-view', {}, this.play, this.card), keys);
    panels.frame = (dt) => this.frame(dt);
    panels.gone = () => this.close();
    this.aim();
    this.strike = { x: 0, z: 0.22, t: 9 };
    this.hop = 0;
    this.t = 0;
    this.refresh();
    this.idle();
  }

  /** Forget the round without packing anything. */
  stop() { this.job = null; this.over = 0; this.play.className = 'press'; }

  /** Put the bench back the way it was. A round that wasn't finished never happened. */
  close() {
    this.job = null;
    this.stage.removeFromParent();
    this.game.greenhouse.bench.visible = true;
    this.game.jobs.shot = null;
    this.bag.traverse((o) => o.geometry?.dispose());
  }

  /** Lean over the bench, with the mat in the part of the window the card leaves free. */
  aim() {
    const { stage, game } = this;
    stage.updateWorldMatrix(true, false);
    const free = this.card.getBoundingClientRect().left / innerWidth;
    this.play.style.width = `${free * 100}vw`;
    const { camera } = game;
    const wide = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    const back = free > 0.35 ? Math.max(0.92, 0.42 / (wide * free)) : 1.3;
    const off = free > 0.35 ? (1 - free) * wide * back : 0;
    game.jobs.shot = { eye: stage.localToWorld(new THREE.Vector3(off, back * 0.8, back * 0.6 + 0.02)), look: stage.localToWorld(new THREE.Vector3(off, 0, 0.0)) };
    this.width = innerWidth + innerHeight;
  }

  idle() {
    const d = this.game.state.data;
    this.go.hidden = false;
    this.go.disabled = !this.can;
    const n = Math.min(this.game.state.perFill, d.buds[this.strain], d.baggies);
    this.go.firstChild.textContent = this.can ? `Pack ${n > 1 ? `${n} bags` : 'a bag'}` : d.baggies ? 'No buds to pack' : 'Out of baggies';
    if (!this.sealed) this.say.textContent = this.can ? 'Three labels. Read the rule, then stamp the symbols in that order.' : d.baggies ? 'Nothing to pack. Harvest something first.' : 'Pilar sells baggies at Mostly Open.';
    this.sealed = false;
  }

  refresh() {
    const g = this.game;
    const { state } = g;
    const d = state.data;
    const s = this.strain;
    const cell = (icon, n, label) => el(`div${n ? '' : '.none'}`, {}, g.panels.icon(icon), el('b', {}, String(n)), el('span', {}, label));
    this.stock.replaceChildren(cell(`bud:${s}`, d.buds[s], 'buds'), el('i.plus', {}, '+'), cell('baggies', d.baggies, 'baggies'), el('i.plus', {}, '='), cell(`bag:${s}:crisp`, d.bags[s].crisp, 'crisp'), cell(`bag:${s}:plain`, d.bags[s].plain, 'plain'));
    this.tabs.replaceChildren(...STRAIN_IDS.filter((x) => d.buds[x] || x === s).map((x) => el('button.tab', { onclick: () => { if (!this.job) { this.close(); this.open(x); } }, ariaPressed: String(x === s) }, STRAINS[x].name, el('em', {}, String(d.buds[x])))));
    this.per.textContent = `${state.packing.name}: ${state.perFill} bag${state.perFill > 1 ? 's' : ''} per round${state.shelfHelps ? ', 1 thanks to the shelf' : ''}`;
  }

  start() {
    // Still hammering keys from the round that just ended? That isn't asking for another one
    const now = performance.now();
    const mashing = now - (this.endedAt ?? -999) < 350 || now - (this.asked ?? -999) < 200;
    this.asked = now;
    if (this.job || mashing) return;
    if (!this.can) { this.game.sound.play('deny'); return; }
    const { state, settings, sound } = this.game;
    this.job = new LabelJob({ zone: state.packing.zone, easy: settings.easy, avoid: this.before });
    this.before = this.job.rules;
    this.t = 0;
    this.over = 0;
    this.go.hidden = true;
    this.combo.textContent = '';
    this.say.textContent = settings.easy ? 'Follow the pointer. No hurry.' : 'A wrong stamp costs you a little. Running out of time costs more.';
    this.play.className = `press on${settings.easy ? ' easy' : ''}`;
    this.deal();
    sound.play('rustle');
  }

  /** Put the current label on the mat. */
  deal() {
    const { job } = this;
    const { label } = job;
    this.count.textContent = `Label ${job.at + 1} of ${job.labels.length}`;
    this.rule.textContent = RULES[label.rule];
    this.rule.dataset.rule = label.rule;
    this.row.className = `symbols ${label.rule}`;
    this.row.setAttribute('role', 'img');
    this.row.setAttribute('aria-label', `${label.symbols.map((s, i) => SYMBOLS[s] + (i === label.mark ? (label.rule === 'skip' ? ' (crossed out)' : ' (twice)') : '')).join(', ')}. ${RULES[label.rule]}.`);
    this.cells = label.symbols.map((s, i) => { const n = el(`i.symbol${i === label.mark ? '.marked' : ''}`, { style: `--c:${COLOURS[s]}` }); n.innerHTML = art(s); return n; });
    this.row.replaceChildren(...this.cells);
    replay(this.ticket, 'deal');
    this.point();
  }

  /** What's stamped, and (with no timing) what's next. */
  point() {
    const { label } = this.job;
    if (!label) return;
    const done = label.order.slice(0, label.step);
    this.cells.forEach((n, i) => {
      n.classList.toggle('inked', done.includes(i) && !label.order.slice(label.step).includes(i));
      n.classList.toggle('half', done.includes(i) && label.order.slice(label.step).includes(i));
      n.classList.toggle('next', this.job.easy && i === this.job.place);
    });
  }

  press(symbol, e) {
    const { job, game } = this;
    replay(this.pads[symbol], 'hit');
    this.strike = { x: (symbol - 1.5) * 0.13, z: 0.22, t: 0 };
    if (!job || job.done) return;
    // When the key went down, not when the picture caught up: slow machines lose nothing
    const late = e?.timeStamp ? Math.max(0, Math.min(0.1, (e.timeStamp - this.drawn) / 1000)) : 0;
    const r = job.press(symbol, this.t + late);
    if (!r) return;
    if (!r.ok) {
      game.sound.play('miss');
      this.combo.textContent = '';
      this.shout('Wrong one', 'miss');
      replay(this.ticket, 'shake');
      return;
    }
    game.sound.pluck(r.combo - 1);
    if (r.combo > 2) { this.combo.textContent = `${r.combo} in a row`; replay(this.combo, 'bump'); }
    replay(this.cells[r.place], 'thump');
    if (r.sealed) this.seal(r.label); else this.point();
  }

  shout(text, tone) { this.pop.textContent = text; this.pop.className = 'pop'; void this.pop.offsetWidth; this.pop.className = `pop ${tone}`; }

  /** A label is finished: it flies onto the bag, and the next one is there at once, so fast fingers never hit nothing. */
  seal(label) {
    const { game, job } = this;
    const { result } = label;
    this.shout(WORD[result], result === 'late' ? 'miss' : result);
    const gone = this.ticket.cloneNode(true);
    gone.className = 'ticket gone';
    this.ticket.after(gone);
    setTimeout(() => gone.remove(), 320);
    this.hop = 1;
    this.strike = { x: 0, z: -0.1, t: 0 };
    const flat = result === 'late', clean = result === 'perfect';
    game.sound.play(flat ? 'miss' : clean ? 'perfect' : 'tap');
    if (!flat) game.jobs.burst(this.bag.getWorldPosition(v).clone().add(new THREE.Vector3(0, 0.1, 0)), result === 'perfect' ? [COLOURS[job.at % 4], '#ffffff', '#ffc145'] : ['#dcecf0'], result === 'perfect' ? 10 : 4, 0.8);
    if (!job.done) this.deal(); else { this.ticket.classList.remove('deal'); this.play.classList.add('over'); }
  }

  finish() {
    const { job, game } = this;
    const { grade, best, score } = job;
    this.job = null;
    this.endedAt = performance.now();
    const r = game.state.pack(this.strain, grade); // the only place anything changes hands, and before the show, so leaving early loses nothing
    if (!r.ok) { this.stop(); this.say.textContent = r.reason; game.sound.play('deny'); this.refresh(); this.idle(); return; }
    const crisp = grade === 'crisp';
    game.sound.play(crisp ? 'perfect' : 'good');
    const pct = Math.round(score * 100);
    this.results.replaceChildren(
      el('div.sheet', {}, job.labels.map((l, i) => el(`div.score.${l.result}`, { style: `animation-delay:${i * 0.12}s` }, el('i', { ariaHidden: 'true' }, l.result === 'late' ? '✕' : '✓'), el('b', {}, WORD[l.result]), el('span', {}, l.wrong ? `${l.wrong} wrong stamp${l.wrong > 1 ? 's' : ''}` : NOTE[l.result])))),
      el(`div.verdict${crisp ? '.crisp' : ''}`, {}, el('b', {}, crisp ? 'Crisp' : 'Plain'), el('span', {}, `${pct}%${best > 2 ? `, best streak ${best}` : ''}`)));
    this.play.className = 'press results-on';
    this.say.textContent = `+${r.count} ${crisp ? 'Crisp' : 'Plain'}. ${crisp ? `Sells for ${Math.round((CRISP_BONUS - 1) * 100)}% more.` : '70% makes it Crisp.'}`;
    this.hop = 1.6;
    game.jobs.burst(this.bag.getWorldPosition(v).clone().add(new THREE.Vector3(0, 0.15, 0)), crisp ? ['#ffc145', '#ffffff', STRAINS[this.strain].bud] : ['#dcecf0'], crisp ? 18 : 8, 1.1);
    this.sealed = true;
    this.refresh();
    this.idle();
  }

  frame(dt) {
    const { job } = this;
    this.drawn = performance.now();
    if (this.width !== innerWidth + innerHeight) this.aim();
    if (job) {
      this.t += dt;
      const late = job.update(this.t, Math.min(0.25, dt)); // a slow picture earns some forgiveness
      if (late) this.seal(late);
      const left = job.left(this.t);
      this.clock.style.transform = `scaleX(${left.toFixed(3)})`;
      this.ticket.classList.toggle('hurry', left < 0.3 && !job.easy && !job.done);
      if (job.done && (this.over += dt) > 0.3) this.finish();
    }
    // Hand: waits near you, thumps down on the pad you pressed
    const st = this.strike;
    st.t += dt;
    const down = Math.max(0, 1 - st.t / 0.17);
    this.hand.position.x += ((down ? st.x : 0.4) - this.hand.position.x) * (down ? 1 : Math.min(1, dt * 9)); // out of the way between hits
    this.hand.position.y = 0.21 - down * 0.075;
    this.hand.position.z = st.z + 0.09 - down * 0.055;
    this.hop = Math.max(0, this.hop - dt * 4);
    this.bag.scale.setScalar(1.25 + Math.sin(Math.min(1, this.hop) * Math.PI) * 0.16);
  }
}
