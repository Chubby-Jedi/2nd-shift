// The packing station: drag the buds into the open bag, and it closes. Nothing to aim for, nothing to time.
// The page draws everything you touch, so it follows the mouse at full speed on any preset.
import * as THREE from 'three';
import { el } from './dom.js';
import { STRAINS, STRAIN_IDS, GEAR } from '../config.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const REACH = 26; // pixels round the bag's mat that still count as in the bag

/** A clear pouch standing open: you look into its mouth, and the zip is the strip along the top. CSS closes it (see .closing). */
const POUCH = `<svg viewBox="0 0 200 240" aria-hidden="true">
  <defs><linearGradient id="pouch" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4fbfb" stop-opacity=".62"/><stop offset=".5" stop-color="#cfe4e8" stop-opacity=".42"/><stop offset="1" stop-color="#b4d0d8" stop-opacity=".66"/></linearGradient>
  <clipPath id="pouch-in"><path d="M30 58 H170 V216 Q170 230 156 230 H44 Q30 230 30 216 Z"/></clipPath></defs>
  <ellipse class="floor" cx="100" cy="231" rx="78" ry="7" fill="#0c1222" opacity=".35"/>
  <g class="back"><path d="M28 60 Q100 6 172 60 L170 92 H30 Z" fill="#8fb0ba"/><path d="M28 60 Q100 6 172 60" fill="none" stroke="#e2574c" stroke-width="9" stroke-linecap="round"/><path d="M38 66 Q100 26 162 66 Q100 98 38 66 Z" fill="#33495a"/></g>
  <g class="inside" clip-path="url(#pouch-in)"></g>
  <g class="front"><path d="M28 60 Q100 100 172 60 V214 Q172 232 154 232 H46 Q28 232 28 214 Z" fill="url(#pouch)" stroke="#f3fafa" stroke-width="3"/>
    <path d="M42 88 V206" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".6"/><path d="M158 96 V150" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".45"/>
    <g class="label"><rect x="58" y="150" width="84" height="52" rx="7" fill="#fff6e3"/><rect class="band" x="58" y="150" width="84" height="15" rx="6"/><text x="100" y="190" text-anchor="middle"></text></g></g>
  <path class="lip" d="M28 60 Q100 100 172 60" fill="none" stroke="#e2574c" stroke-width="9" stroke-linecap="round"/>
  <g class="shut-top"><path d="M29 46 H171 V62 Q100 104 29 62 Z" fill="#8ea3ad"/><path d="M30 46 H170 V72 H30 Z" fill="#cfe1e6" stroke="#f3fafa" stroke-width="3" stroke-linejoin="round"/><path class="zip" d="M34 60 H166" stroke="#e2574c" stroke-width="9" stroke-linecap="round"/></g>
  <g class="slider"><rect x="-9" y="47" width="18" height="26" rx="5" fill="#ffc145" stroke="#1f2a40" stroke-width="3"/></g></svg>`;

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

  open(strain) {
    const { state, panels } = this.game;
    const d = state.data;
    if (!strain || !d.buds[strain]) strain = [...STRAIN_IDS].sort((a, b) => d.buds[b] - d.buds[a])[0];
    this.strain = strain;

    this.per = el('p.sub');
    this.tabs = el('div.tabs');
    this.stock = el('div.stock');
    this.say = el('p.line', { role: 'status' });
    this.quick = el('button', { onclick: () => this.toss() });
    this.card = el('section.card.packing', { role: 'dialog', ariaLabel: 'Packing station' },
      el('header', {}, el('div', {}, el('h2', {}, 'Packing'), this.per), panels.closeButton()), this.tabs, this.stock, this.say, this.quick, el('button', { onclick: () => this.game.closePanel() }, 'Done ', el('kbd', {}, 'Q')));

    this.bud = el('button.pack-bud', { tabIndex: -1, ariaLabel: `${STRAINS[strain].name}: drag into the bag`, onpointerdown: (e) => this.grab(e) });
    this.bag = el('div.pack-bag', { innerHTML: POUCH });
    this.bag.querySelector('text').textContent = STRAINS[strain].name.toUpperCase();
    this.bag.querySelector('.band').setAttribute('fill', STRAINS[strain].bud);
    this.goal = el('div.pack-mat.pack-goal');
    this.trayNote = el('span.pack-note');
    this.note = el('span.pack-note');
    this.pop = el('b.pop');
    this.play = el('div.pack-play', {}, el('div.pack-mat.pack-tray', {}, el('div.pack-slot', {}, this.bud), this.trayNote), this.goal);
    this.goal.append(this.bag, this.note, this.pop);

    const toss = (e) => { e?.preventDefault?.(); if (!e?.repeat) this.toss(); };
    panels.show('pack', el('div.pack-view', {}, this.play, this.card), { KeyE: toss, Space: toss, KeyQ: () => this.game.closePanel() });
    panels.frame = () => { if (this.width !== innerWidth + innerHeight) this.aim(); };
    panels.gone = () => this.close();
    this.aim();
    this.refresh();
    this.idle();
  }

  /** Whatever was in your fingers goes back on the tray. Bags that closed were yours the moment you let go. */
  close() { this.letGo(); clearTimeout(this.shutting); clearTimeout(this.sealed); this.game.jobs.shot = null; }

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
    this.say.textContent = this.count ? 'Drag the buds into the bag. It does the rest.'
      : d.baggies ? 'Nothing to pack. Harvest something first.' : 'Out of baggies. Pilar sells them at Mostly Open.';
  }

  refresh(got = '') {
    const g = this.game;
    const { state } = g;
    const d = state.data;
    const s = this.strain;
    const cell = (icon, n, label) => el(`div${n ? '' : '.none'}${label === got ? '.got' : ''}`, {}, g.panels.icon(icon), el('b', {}, String(n)), el('span', {}, label));
    this.stock.replaceChildren(cell(`bud:${s}`, d.buds[s], 'buds'), el('i.plus', {}, '+'), cell('baggies', d.baggies, 'baggies'), el('i.plus', {}, '='), cell(`bag:${s}`, d.bags[s], 'packed'));
    this.tabs.replaceChildren(...STRAIN_IDS.filter((x) => d.buds[x] || x === s).map((x) => el('button.tab', { onclick: () => { if (!this.drag) this.open(x); }, ariaPressed: String(x === s) }, STRAINS[x].name, el('em', {}, String(d.buds[x])))));
    this.per.textContent = `${state.packing.name}: ${state.perFill} bag${state.perFill > 1 ? 's' : ''} at a time${state.shelfHelps ? `, ${GEAR.shelf.bags} of them thanks to the shelf` : ''}`;
    const n = this.count;
    this.bud.hidden = !n;
    this.bud.replaceChildren(...Array.from({ length: Math.min(5, n) }, () => el('img', { src: g.icons[`big:bud:${s}`], alt: '', draggable: false })));
    this.trayNote.textContent = n ? (n > 1 ? `${n} buds, ${n} bags` : 'Drag me') : d.baggies ? 'No buds' : 'No baggies';
    this.quick.disabled = !n;
    this.quick.replaceChildren('Pack without dragging ', el('kbd', {}, 'E'));
  }

  // ---- Dragging ----
  /** Is it over the bag? Anywhere on the mat will do, and a bit beyond. */
  over(e) {
    const r = this.goal.getBoundingClientRect();
    return e.clientX > r.left - REACH && e.clientX < r.right + REACH && e.clientY > r.top - REACH && e.clientY < r.bottom + REACH;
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
    this.play.classList.add('aiming');
    this.play.classList.toggle('over', spot);
    this.note.textContent = spot ? 'Let go' : 'Into the bag';
  }

  release(e) {
    if (e.pointerId !== this.drag?.id) return;
    this.move(e);
    const { spot } = this.drag;
    if (spot) this.pack(); else { this.game.sound.play('tap'); this.letGo(); }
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
    this.play.classList.remove('aiming', 'over');
    this.note.textContent = '';
    if (glide && from && !calm.matches) this.bud.animate([{ transform: from }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
  }

  /** The quick way, and the way without a mouse. */
  toss() {
    const now = performance.now();
    if (this.drag || now - (this.tossed ?? -999) < 220) return; // hammering it doesn't use up the lot by accident
    this.tossed = now;
    if (!this.count) { this.game.sound.play('deny'); return; }
    this.pack();
  }

  /** The only place anything changes hands: once per handful let go of, and before the show, so leaving early loses nothing. */
  pack() {
    const { state, sound } = this.game;
    this.drag = null;
    const r = state.pack(this.strain);
    this.rest(false);
    if (!r.ok) { sound.play('deny'); this.refresh(); this.say.textContent = r.reason; return; }
    this.fill(r.count);
    this.pop.textContent = `+${r.count} ${STRAINS[this.strain].name}`;
    this.pop.className = 'pop'; void this.pop.offsetWidth; this.pop.className = 'pop got';
    sound.play('zip');
    clearTimeout(this.sealed);
    this.sealed = setTimeout(() => sound.play('good'), calm.matches ? 0 : 420);
    this.refresh('packed');
    if (!calm.matches) this.bud.animate([{ opacity: 0, transform: 'translateY(-18%) scale(.7)' }, { opacity: 0, transform: 'translateY(-18%) scale(.7)', offset: 0.6 }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'ease-out' });
    this.idle();
  }

  /** Buds drop in, the mouth closes, the zip runs across and the bag gets a pat. Then the next one stands open. */
  fill(n) {
    const inside = this.bag.querySelector('.inside');
    const src = this.game.icons[`big:bud:${this.strain}`];
    const spots = [[62, 142], [104, 150], [36, 112], [84, 104], [120, 108]];
    inside.innerHTML = spots.slice(0, Math.min(5, n)).map(([x, y], i) => `<image href="${src}" x="${x - 8}" y="${y}" width="68" height="68" style="animation-delay:${i * 0.035}s"/>`).join('');
    this.play.classList.remove('closing');
    void this.play.offsetWidth;
    this.play.classList.add('closing');
    clearTimeout(this.shutting);
    this.shutting = setTimeout(() => { this.play.classList.remove('closing'); inside.replaceChildren(); }, calm.matches ? 350 : 1000);
  }
}
