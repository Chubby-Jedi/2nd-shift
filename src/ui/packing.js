// The packing station: stamps coming down three lanes on your own workbench. Rules in core/jobs.js.
// The tokens are 3D; the buttons, score and words are drawn by the page so they stay sharp on any preset.
import * as THREE from 'three';
import { el } from './dom.js';
import { Batch } from '../world/kit.js';
import { model, bagParts } from '../world/growmodels.js';
import { PackJob, LANES } from '../core/jobs.js';
import { STRAINS, STRAIN_IDS, CRISP_BONUS } from '../config.js';

const LANE = 0.19;
const LINE = 0.15; // where the stamps are, towards you
const TOP = 0.034;
const SPEED = 0.36; // metres a second down the lane
const COLOURS = ['#f2b632', '#3fa79f', '#e2574c'];
const SHAPES = ['Circle', 'Triangle', 'Square'];
const ICONS = ['<circle cx="12" cy="12" r="8"/>', '<path d="M12 3 21.5 20h-19z"/>', '<rect x="4" y="4" width="16" height="16" rx="2"/>'];
const KEYS = [['1', 'Digit1', 'KeyA', 'ArrowLeft'], ['2', 'Digit2', 'KeyS', 'ArrowDown'], ['3', 'Digit3', 'KeyD', 'ArrowRight']];
const WORD = { perfect: 'Perfect', good: 'Good', miss: 'Miss' };
const v = new THREE.Vector3();

const shape = (b, lane, y, r, h, colour, mat) => {
  if (lane === 0) b.cyl(0, y, 0, r, r, h, colour, mat, {}, 20);
  if (lane === 1) b.cyl(0, y, 0, r * 1.25, r * 1.25, h, colour, mat, { ry: Math.PI }, 3);
  if (lane === 2) b.box(0, y, 0, r * 1.75, h, r * 1.75, colour, mat);
};

export class Packing {
  constructor(game) { this.game = game; }

  build() {
    const b = new Batch();
    b.rbox(0, 0, 0, 0.68, 0.03, 0.66, 0.012, '#2c3a52');
    for (let i = 0; i < LANES; i++) b.box((i - 1) * LANE, 0.028, -0.02, 0.15, 0.004, 0.58, '#3d4d6b');
    b.box(0, 0.031, LINE, 0.6, 0.003, 0.012, '#fff6e3');
    for (let i = 0; i < LANES; i++) b.at((i - 1) * LANE, 0, LINE, 0, () => { shape(b, i, 0.031, 0.052, 0.004, '#fff6e3'); shape(b, i, 0.0325, 0.043, 0.004, COLOURS[i]); });
    this.stage = new THREE.Group();
    this.stage.add(b.build());
    this.tokens = Array.from({ length: 5 }, () => {
      const kinds = COLOURS.map((c, lane) => { const t = new Batch(); t.cyl(0, 0, 0, 0.047, 0.05, 0.014, '#fff6e3', 'solid', {}, 24); shape(t, lane, 0.012, 0.027, 0.01, c); const g = t.build(); g.visible = false; return g; });
      const g = new THREE.Group(); g.add(...kinds); g.userData.kinds = kinds; this.stage.add(g); return g;
    });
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
    this.bag.position.set(-0.47, 0.02, 0.05);
    this.bag.rotation.set(-0.3, 0.25, 0);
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
    this.dots = el('div.beats', { ariaHidden: 'true' });
    this.combo = el('b.combo');
    this.lanes = KEYS.map(([name], i) => { const n = el('button.lane', { ariaLabel: `${SHAPES[i]}, key ${name}`, style: `--c:${COLOURS[i]}` }); n.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[i]}</svg><kbd>${name}</kbd>`; n.onpointerdown = (e) => { e.preventDefault(); this.press(i, e); }; return n; });
    this.pops = KEYS.map(() => el('b.pop'));
    const easy = el('input', { type: 'checkbox', checked: !!settings.easy, onchange: (e) => { g.setSetting('easy', e.target.checked); e.target.blur(); this.job = null; this.idle(); } });
    this.card = el('section.card.packing', { role: 'dialog', ariaLabel: 'Packing station' },
      el('header', {}, el('div', {}, el('h2', {}, 'Packing'), this.per), panels.closeButton()),
      this.tabs, this.stock, el('div.score', {}, this.dots, this.combo), this.say, this.go,
      el('label.check', {}, easy, 'No timing: just match the shapes'));
    const keys = { KeyE: () => this.start(), Space: () => this.start() };
    KEYS.forEach(([, ...codes], i) => codes.forEach((c) => { keys[c] = (e) => this.press(i, e); }));
    panels.show('pack', el('div.pack-view', {}, this.card, this.lanes, this.pops), keys);
    panels.frame = (dt) => this.frame(dt);
    panels.gone = () => this.close();
    this.aim();
    this.strike = { lane: 1, t: 9 };
    this.hop = 0;
    this.refresh();
    this.idle();
  }

  /** Put the bench back the way it was. A round that wasn't finished never happened. */
  close() {
    this.job = null;
    this.stage.removeFromParent();
    this.game.greenhouse.bench.visible = true;
    this.game.jobs.shot = null;
    this.bag.traverse((o) => o.geometry?.dispose());
  }

  /** Lean over the bench, with the lanes in the part of the window the card leaves free. */
  aim() {
    const { stage, game } = this;
    stage.updateWorldMatrix(true, false);
    const free = this.card.getBoundingClientRect().left / innerWidth;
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
    if (!this.sealed) this.say.textContent = this.can ? 'Stamp each token with its shape as it crosses the line.' : d.baggies ? 'Nothing to pack. Harvest something first.' : 'Pilar sells baggies at Mostly Open.';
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
    if (this.job) return;
    if (!this.can) { this.game.sound.play('deny'); return; }
    const { state, settings, sound } = this.game;
    this.job = new PackJob({ zone: state.packing.zone, easy: settings.easy });
    this.t = 0;
    this.over = 0;
    this.go.hidden = true;
    this.combo.textContent = '';
    this.dots.replaceChildren(...this.job.tokens.map(() => el('i')));
    this.say.textContent = settings.easy ? 'Match the shape. No hurry.' : 'Wait for the line...';
    sound.play('rustle');
  }

  press(lane, e) {
    const { job } = this;
    this.strike = { lane, t: 0 };
    if (!job || job.done) return;
    // When the key went down, not when the picture caught up: slow machines lose nothing
    const late = e?.timeStamp ? Math.max(0, Math.min(0.1, (e.timeStamp - this.drawn) / 1000)) : 0;
    const r = job.press(lane, this.t + late, this.slack);
    if (r) this.rated(r, lane); else this.game.sound.play('click');
  }

  rated({ token, rating, combo }, lane = token.lane) {
    const { job, game } = this;
    const i = job.tokens.indexOf(token);
    this.dots.children[i].className = rating;
    this.combo.textContent = combo > 1 ? `${combo} in a row` : '';
    const pop = this.pops[lane];
    pop.textContent = WORD[rating];
    pop.className = 'pop';
    void pop.offsetWidth;
    pop.className = `pop ${rating}`;
    token.hitAt = this.t;
    if (rating === 'miss') { game.sound.play('miss'); return; }
    this.hop = 1;
    if (rating === 'perfect') game.sound.pluck(combo + 1); else game.sound.play('tap');
    const at = this.stage.localToWorld(v.set((lane - 1) * LANE, TOP + 0.03, LINE)).clone();
    game.jobs.burst(at, rating === 'perfect' ? [COLOURS[lane], '#ffffff', '#ffc145'] : [COLOURS[lane]], rating === 'perfect' ? 9 : 4, 0.7);
  }

  finish() {
    const { job, game } = this;
    const { grade, best, score } = job;
    this.job = null;
    const r = game.state.pack(this.strain, grade); // the only place anything changes hands
    if (!r.ok) { this.say.textContent = r.reason; game.sound.play('deny'); this.refresh(); this.idle(); return; }
    const crisp = grade === 'crisp';
    game.sound.play(crisp ? 'perfect' : 'good');
    this.say.textContent = `+${r.count} ${crisp ? 'Crisp' : 'Plain'}. ${Math.round(score * 100)}% accurate${best > 1 ? `, ${best} in a row` : ''}.${crisp ? ` Sells for ${Math.round((CRISP_BONUS - 1) * 100)}% more.` : ' 70% makes it Crisp.'}`;
    this.hop = 1.6;
    game.jobs.burst(this.bag.getWorldPosition(v).clone().add(new THREE.Vector3(0, 0.15, 0)), crisp ? ['#ffc145', '#ffffff', STRAINS[this.strain].bud] : ['#dcecf0'], crisp ? 18 : 8, 1.1);
    this.sealed = true;
    this.refresh();
    this.idle();
  }

  frame(dt) {
    const { job, game } = this;
    this.drawn = performance.now();
    this.slack = Math.min(0.09, dt * 0.6); // a slow picture earns some forgiveness
    if (this.width !== innerWidth + innerHeight) this.aim();
    if (job) {
      this.t += dt;
      job.update(this.t, this.slack).forEach((r) => this.rated(r));
      if (job.done && (this.over += dt) > 0.35) this.finish();
    }
    this.tokens.forEach((g, i) => {
      const k = this.job?.tokens[i];
      g.visible = false;
      if (!k) return;
      const gone = k.rating ? (this.t - k.hitAt) / 0.22 : 0;
      if (gone >= 1) return;
      const ahead = this.job.easy ? this.job.tokens.slice(0, i).filter((x) => !x.rating).length : 0;
      const z = this.job.easy ? LINE - ahead * 0.105 : LINE - (k.at - this.t) * SPEED;
      if (z < -0.31 || z > 0.32) return;
      g.visible = true;
      g.userData.kinds.forEach((o, n) => { o.visible = n === k.lane; });
      if (this.job.easy) g.position.set((k.lane - 1) * LANE, TOP, g.userData.z === undefined || !k.seen ? z : g.position.z + (z - g.position.z) * Math.min(1, dt * 14));
      else g.position.set((k.lane - 1) * LANE, TOP, z);
      k.seen = true;
      g.userData.z = z;
      const s = Math.min(1, (z + 0.31) / 0.05);
      g.scale.set(s, s, s);
      if (k.rating === 'miss') { g.scale.multiplyScalar(1 - gone); g.position.y -= 0.01 * gone; } else if (k.rating) { g.scale.set(1 + gone * 0.5, 1 - gone * 0.9, 1 + gone * 0.5); }
    });
    // Hand: waits near you, thumps down on the lane you pressed
    const st = this.strike;
    st.t += dt;
    const down = Math.max(0, 1 - st.t / 0.17);
    const want = down ? (st.lane - 1) * LANE : 0.4; // out of the way between hits
    this.hand.position.x += (want - this.hand.position.x) * (down ? 1 : Math.min(1, dt * 9));
    this.hand.position.y = 0.21 - down * 0.075;
    this.hand.position.z = LINE + 0.09 - down * 0.055;
    this.hop = Math.max(0, this.hop - dt * 4);
    this.bag.scale.setScalar(1 + Math.sin(Math.min(1, this.hop) * Math.PI) * 0.12);
    // Page parts that sit on the bench
    const put = (node, x, y, z) => { this.stage.localToWorld(v.set(x, y, z)).project(game.camera); node.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight}px) translate(-50%, 0)`; };
    this.lanes.forEach((n, i) => put(n, (i - 1) * LANE, 0, 0.27));
    this.pops.forEach((n, i) => { put(n, (i - 1) * LANE, 0.2, LINE); });
  }
}
