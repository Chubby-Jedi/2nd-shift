// The packing station: drag a bud into a bag, and the bag closes. That's all of it.
// The rule for where it lands is in core/jobs.js. The page draws everything you touch, so it follows the mouse at full speed on any preset.
import * as THREE from 'three';
import { el } from './dom.js';
import { landing, mouthSize, MOUTH } from '../core/jobs.js';
import { STRAINS, STRAIN_IDS, CRISP_BONUS } from '../config.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const HALF = 0.32; // half the width of the bag in its picture, as a part of the whole
const MID = 0.52; // and how far down its middle is

export class Packing {
  constructor(game) {
    this.game = game;
    this.drag = null; // { id, x, y }: the pointer holding a bud, and where it took hold
    addEventListener('blur', () => this.letGo());
    addEventListener('pointermove', (e) => this.move(e));
    addEventListener('pointerup', (e) => this.release(e));
    addEventListener('pointercancel', (e) => { if (e.pointerId === this.drag?.id) this.letGo(); });
  }

  /** How many bags the next one makes. */
  get count() { const { state } = this.game; const d = state.data; return Math.min(state.perFill, d.buds[this.strain], d.baggies); }
  get steady() { return !!this.game.settings.steady; }

  open(strain) {
    const { state, panels } = this.game;
    const d = state.data;
    if (!strain || !d.buds[strain]) strain = [...STRAIN_IDS].sort((a, b) => d.buds[b] - d.buds[a])[0];
    this.strain = strain;
    const big = (key, cls) => el(`img.${cls}`, { src: this.game.icons[`big:${key}`], alt: '', draggable: false });

    this.per = el('p.sub');
    this.tabs = el('div.tabs');
    this.stock = el('div.stock');
    this.say = el('p.line', { role: 'status' });
    this.quick = el('button', { onclick: () => this.toss() });
    this.card = el('section.card.packing', { role: 'dialog', ariaLabel: 'Packing station' },
      el('header', {}, el('div', {}, el('h2', {}, 'Packing'), this.per), panels.closeButton()), this.tabs, this.stock, this.say, this.quick);

    this.bud = el('button.pack-bud', { tabIndex: -1, ariaLabel: `${STRAINS[strain].name}: drag into the bag`, onpointerdown: (e) => this.grab(e) });
    this.bag = el('div.pack-bag', {}, el('i.pack-hole'), big(`bag:${strain}:plain`, 'body'), this.top = big(`bag:${strain}:plain`, 'top'), this.mouth = el('i.pack-mouth'));
    this.trayNote = el('span.pack-note');
    this.note = el('span.pack-note');
    this.pop = el('b.pop');
    const size = mouthSize(state.packing.zone) * HALF * 100;
    Object.assign(this.mouth.style, { left: `${50 - size}%`, width: `${size * 2}%`, top: `${(MID + MOUTH * HALF) * 100 - size}%`, height: `${size * 2}%` });
    this.play = el('div.pack-play', {}, el('div.pack-mat.pack-tray', {}, el('div.pack-slot', {}, this.bud), this.trayNote), el('div.pack-mat.pack-goal', {}, this.bag, this.note, this.pop));

    const toss = (e) => { e?.preventDefault?.(); if (!e?.repeat) this.toss(); };
    panels.show('pack', el('div.pack-view', {}, this.play, this.card), { KeyE: toss, Space: toss });
    panels.frame = () => { if (this.width !== innerWidth + innerHeight) this.aim(); };
    panels.gone = () => this.close();
    this.aim();
    this.refresh();
    this.idle();
  }

  /** Whatever was in your fingers goes back on the tray. Bags that closed were yours the moment you let go. */
  close() { this.letGo(); clearTimeout(this.shutting); this.game.jobs.shot = null; }

  /** Lean over the bench, with the middle of it in the part of the window the card leaves free. */
  aim() {
    const { bench } = this.game.greenhouse;
    bench.updateWorldMatrix(true, false);
    const free = this.card.getBoundingClientRect().left / innerWidth;
    this.play.style.width = `${free * 100}vw`;
    const { camera } = this.game;
    const wide = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    const back = free > 0.35 ? Math.max(0.92, 0.42 / (wide * free)) : 1.3;
    const off = free > 0.35 ? (1 - free) * wide * back : 0;
    this.game.jobs.shot = { eye: bench.localToWorld(new THREE.Vector3(off, back * 0.8, back * 0.6 + 0.02)), look: bench.localToWorld(new THREE.Vector3(off, 0, 0)) };
    this.width = innerWidth + innerHeight;
  }

  idle() {
    const d = this.game.state.data;
    this.say.textContent = this.count ? (this.steady ? 'Drag the bud onto the bag.' : 'Drag the bud into the open end of the bag for a Crisp one. Anywhere else on the bag makes it Plain.')
      : d.baggies ? 'Nothing to pack. Harvest something first.' : 'Out of baggies. Pilar sells them at Mostly Open.';
  }

  refresh(got = '') {
    const g = this.game;
    const { state } = g;
    const d = state.data;
    const s = this.strain;
    const cell = (icon, n, label) => el(`div${n ? '' : '.none'}${label === got ? '.got' : ''}`, {}, g.panels.icon(icon), el('b', {}, String(n)), el('span', {}, label));
    this.stock.replaceChildren(cell(`bud:${s}`, d.buds[s], 'buds'), el('i.plus', {}, '+'), cell('baggies', d.baggies, 'baggies'), el('i.plus', {}, '='), cell(`bag:${s}:crisp`, d.bags[s].crisp, 'crisp'), cell(`bag:${s}:plain`, d.bags[s].plain, 'plain'));
    this.tabs.replaceChildren(...STRAIN_IDS.filter((x) => d.buds[x] || x === s).map((x) => el('button.tab', { onclick: () => { if (!this.drag) this.open(x); }, ariaPressed: String(x === s) }, STRAINS[x].name, el('em', {}, String(d.buds[x])))));
    this.per.textContent = `${state.packing.name}: ${state.perFill} bag${state.perFill > 1 ? 's' : ''} at a time${state.shelfHelps ? ', 1 thanks to the shelf' : ''}`;
    const n = this.count;
    this.bud.hidden = !n;
    this.bud.replaceChildren(...Array.from({ length: n }, () => el('img', { src: g.icons[`big:bud:${s}`], alt: '', draggable: false })));
    this.trayNote.textContent = n ? (n > 1 ? `${n} buds, ${n} bags` : 'Drag me') : d.baggies ? 'No buds' : 'No baggies';
    this.quick.disabled = !n;
    this.quick.replaceChildren(this.steady ? 'Pack without dragging ' : 'Just stuff it in (Plain) ', el('kbd', {}, 'E'));
  }

  // ---- Dragging ----
  /** Where the bud would land right now: 'crisp', 'plain' or null. */
  over(e) {
    const r = this.bag.getBoundingClientRect();
    const half = r.width * HALF;
    return landing((e.clientX - r.left - r.width / 2) / half, (e.clientY - r.top - r.height * MID) / half, this.game.state.packing.zone, this.steady);
  }

  grab(e) {
    if (this.drag || e.button > 0 || !this.count) return;
    e.preventDefault();
    this.bud.getAnimations().forEach((a) => a.cancel());
    const r = this.bud.getBoundingClientRect();
    this.drag = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2 };
    this.bud.classList.add('held');
    this.game.sound.play('rustle');
    this.move(e);
  }

  move(e) {
    const { drag } = this;
    if (e.pointerId !== drag?.id) return;
    if (e.type === 'pointermove' && e.pointerType === 'mouse' && !(e.buttons & 1)) { this.letGo(); return; } // let go of outside the window, where nobody told us
    this.bud.style.transform = `translate(${e.clientX - drag.x}px, ${e.clientY - drag.y}px)`; // held by its middle, so what you point at is where it goes
    const spot = this.over(e);
    if (spot === drag.spot) return;
    if (spot && !drag.spot) this.game.sound.play('pick');
    drag.spot = spot;
    this.play.className = `pack-play aiming ${spot ?? ''}`;
    this.note.textContent = spot === 'crisp' ? 'Drop it: Crisp' : spot === 'plain' ? 'Drop it: Plain' : 'Into the bag';
  }

  release(e) {
    if (e.pointerId !== this.drag?.id) return;
    this.move(e);
    const { spot } = this.drag;
    if (spot) this.pack(spot); else { this.game.sound.play('tap'); this.letGo(); }
  }

  /** Back to the tray it goes, and nothing happened. */
  letGo() {
    if (!this.drag) return;
    this.drag = null;
    this.rest(true);
  }

  rest(glide) {
    const from = this.bud.style.transform;
    this.bud.style.transform = '';
    this.bud.classList.remove('held');
    this.play.classList.remove('aiming', 'crisp', 'plain');
    this.note.textContent = '';
    if (glide && from && !calm.matches) this.bud.animate([{ transform: from }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
  }

  /** The quick way, and the way without a mouse. */
  toss() {
    const now = performance.now();
    if (this.drag || now - (this.tossed ?? -999) < 220) return; // hammering it doesn't use up the lot by accident
    this.tossed = now;
    if (!this.count) { this.game.sound.play('deny'); return; }
    this.pack(this.steady ? 'crisp' : 'plain');
  }

  /** The only place anything changes hands: once per bud let go of, and before the show, so leaving early loses nothing. */
  pack(grade) {
    const { state, sound } = this.game;
    this.drag = null;
    const r = state.pack(this.strain, grade);
    this.rest(false);
    if (!r.ok) { sound.play('deny'); this.refresh(); this.say.textContent = r.reason; return; }
    const crisp = grade === 'crisp';
    this.top.src = this.game.icons[`big:bag:${this.strain}:${grade}`];
    // Close it, and have the next one open before you're back with another bud
    this.play.classList.remove('closing');
    void this.play.offsetWidth;
    this.play.classList.add('closing');
    clearTimeout(this.shutting);
    this.shutting = setTimeout(() => this.play.classList.remove('closing'), 620);
    this.pop.textContent = `+${r.count} ${crisp ? 'Crisp' : 'Plain'}`;
    this.pop.className = 'pop'; void this.pop.offsetWidth; this.pop.className = `pop ${grade}`;
    sound.play('zip');
    sound.play(crisp ? 'perfect' : 'good');
    this.refresh(grade);
    if (!calm.matches) this.bud.animate([{ opacity: 0, transform: 'translateY(-18%) scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' });
    if (this.count) this.say.textContent = crisp ? `Crisp sells for ${Math.round((CRISP_BONUS - 1) * 100)}% more.` : 'Plain. Aim for the open end next time.';
    else this.idle();
  }
}
