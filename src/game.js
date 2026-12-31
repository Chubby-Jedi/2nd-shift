// Wires everything together and runs the loop.
import * as THREE from 'three';
import { GameState, formatClock } from './core/state.js';
import { loadGame, saveGame, loadSettings, saveSettings } from './core/save.js';
import { Input } from './core/input.js';
import { Sound } from './core/audio.js';
import { buildCity } from './world/city.js';
import { APARTMENT, SINK } from './world/apartment.js';
import { furnitureShapes } from './world/model.js';
import { ITEMS, realSize } from './core/grid.js';
import { Builder } from './systems/builder.js';
import { BuildBar } from './ui/buildbar.js';
import { Greenhouse } from './world/greenhouse.js';
import { renderIcons, POT_TOP, model as build, lightParts, potParts } from './world/growmodels.js';
import { Sky } from './world/sky.js';
import { NPC, OFFICERS } from './entities/npc.js';
import { Player, RADIUS } from './entities/player.js';
import { Interactions } from './systems/interaction.js';
import { Placement } from './systems/placement.js';
import { Actions } from './systems/actions.js';
import { Hands } from './systems/hands.js';
import { Jobs } from './systems/jobs.js';
import { JobHud } from './ui/jobhud.js';
import { Hotbar } from './ui/hotbar.js';
import { Packing } from './ui/packing.js';
import { Stash } from './ui/stash.js';
import { Compass } from './ui/compass.js';
import { places } from './world/places.js';
import { STEPS } from './core/journal.js';
import { Highlight } from './render/highlight.js';
import { Clocks, powerLines } from './world/details.js';
import { selected, pick, scroll, reach, loose, describe, isPlaceable } from './core/hotbar.js';
import { Conversations } from './systems/conversations.js';
import { Hud } from './ui/hud.js';
import { Panels } from './ui/panels.js';
import { el } from './ui/dom.js';
import { STRAINS, GEAR, CLIENTS, RANKS, PLANT, SHIFT, NIGHT_WATCH } from './config.js';
import { Doors } from './world/doors.js';
import { Phone } from './ui/phone.js';
import { Zones } from './world/zones.js';
import { resolve, settled, below, rescue, trimmed, noCard, TRIMS, Governor, measured, NAMES, SHADOWS } from './render/quality.js';
import { loadSurfaces, wear, shared } from './render/surfaces.js';
import { Pipeline } from './render/pipeline.js';
import { Effects } from './render/effects.js';
import { Meter } from './render/meter.js';
import { Sight } from './render/sight.js';
import { Weather } from './render/weather.js';

const AUTOSAVE = 20;
const CASTERS = 2; // streetlights that throw shadows at any one time
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** One drawing context for the whole visit. Smoothing is only worth paying for on Low: the higher presets do their own, and without a graphics card it's too slow. */
function openWebGL(canvas, settings) {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) throw new Error('No WebGL 2');
  let gpu = gpuName(probe);
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  // Some browsers hide or change the name, so also ask outright whether this is going to be slow
  if (!noCard(gpu)) {
    const fast = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (fast) fast.getExtension('WEBGL_lose_context')?.loseContext(); else gpu = `Software drawing (${gpu})`;
  }
  const name = settled(settings, gpu).eased ?? resolve(settings, gpu).name;
  const gl = canvas.getContext('webgl2', { alpha: true, // the item pictures are drawn on this canvas too, and need a see-through background
     depth: true, stencil: false, antialias: name === 'low', powerPreference: 'high-performance' });
  if (!gl) throw new Error('No WebGL 2');
  return { gl, gpu };
}
function gpuName(gl) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
}

export class Game {
  constructor(canvas, ui, model) {
    this.settings = loadSettings();
    const saved = loadGame();
    this.state = new GameState(saved ?? undefined);

    const { gl, gpu } = openWebGL(canvas, this.settings);
    this.gpu = gpu;
    Object.assign(this, settled(this.settings, gpu)); // eased: the preset used instead of the one you picked. trim: steps of resolution given up on the lowest one
    this.governor = new Governor();
    this.renderer = new THREE.WebGLRenderer({ canvas, context: gl });
    this.meter = new Meter(gl);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.08, 260);

    this.input = new Input(canvas);
    this.sound = new Sound(this.settings.volume, noCard(this.gpu));
    this.city = buildCity(this.scene, model);
    this.sky = new Sky(this.scene, this.city, this.renderer);
    this.scene.add(this.camera); // so held tools can hang off it
    const furniture = furnitureShapes(model.parts);
    this.hands = new Hands(this.camera, model.parts, furniture, (o) => wear(o, this.gfx?.look ?? 'normal'));
    this.icons = renderIcons(this.renderer, furniture, this.hands.pictures());
    this.clocks = new Clocks(this.scene);
    this.lines = powerLines(this.scene);
    this.highlight = new Highlight(this.scene);
    this.npcs = Object.fromEntries(['dez', 'pilar', 'vern', ...OFFICERS].map((id) => [id, new NPC(id, this.scene, this.city.colliders, model.people[id] ?? model.people.officer)]));
    this.player = new Player(this.camera, this.input, this.city.colliders);
    this.player.onStep = () => this.sound.play('step');
    this.player.onLand = () => this.sound.play('land');

    this.greenhouse = new Greenhouse(this.scene, this.city.colliders, this.state, furniture);
    this.placement = new Placement(this.scene, this.camera, this.state, this.player, { ...furniture, light: () => build(lightParts), pot: () => build(potParts) });
    this.actions = new Actions(this.scene, this.camera, this.sound, (o) => wear(o, this.gfx?.look ?? 'normal'));

    this.fade = el('div.fade');
    ui.append(this.fade);
    this.hud = new Hud(ui);
    this.compass = new Compass(this.hud.root);
    this.places = places(this.npcs);
    this.waypoint = null; // a key of this.places
    this.zones = new Zones(this.scene, this.state);
    this.builder = new Builder(this, canvas);
    this.bar = new BuildBar(ui, this);
    this.panels = new Panels(ui, this);
    this.jobs = new Jobs(this, new JobHud(ui));
    this.packing = new Packing(this);
    this.hotbar = new Hotbar(ui, this);
    this.stash = new Stash(this);
    this.seen = new Set(loose(this.state.data).map((x) => x.id));
    this.talks = new Conversations(this);
    this.phone = new Phone(this);
    this.doors = new Doors(this.scene);
    this.marker = this.makeMarker();
    this.weather = new Weather();
    this.effects = new Effects(this.scene, this.city);
    this.pipeline = new Pipeline(this.renderer, this.scene, this.camera);
    this.pipeline.prepass(model.city);
    Pipeline.tagReflected(this.scene);
    this.marker.layers.set(0);
    this.setupSight(model.city);
    this.setupInteractions();
    this.setupInput(canvas);
    this.bindState();

    this.mode = 'title'; // title | play | pause
    this.sinceSave = 0;
    this.player.place(this.state.data.player ?? APARTMENT.spawn);
    this.applyQuality();
    this.ready = this.dressed;
    addEventListener('resize', () => this.resize());
    canvas.addEventListener('webglcontextlost', () => this.lostGraphics());
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    addEventListener('visibilitychange', () => { this.stale = true; this.governor.hush(1500); this.sound.rest(document.hidden); if (document.hidden) { if (this.mode === 'play') this.save(); this.pause(); } });
    addEventListener('pagehide', () => { if (this.mode !== 'title') this.save(); });

    if (this.atHome) this.builder.free(); // furniture may have shifted since that save
    if (this.state.data.moved) {
      delete this.state.data.moved;
      this.welcome = "Some of your things didn't fit any more. They're back with your other things.";
    }
    if (this.state.data.migrated) {
      delete this.state.data.migrated;
      this.welcome = `Someone bought out your Hum business. $${this.state.data.money} and a box of gardening gear.`;
    }
    this.toTitle(!!saved);
    this.last = performance.now();
    this.renderer.setAnimationLoop((now) => this.frame(now));
  }

  bindState() {
    this.state.addEventListener('ripe', () => { this.hud.toast('A plant is ready to harvest', 'gain'); this.sound.play('ready'); });
    this.state.addEventListener('text', () => { const { who } = this.state.news; if (this.panels.kind !== 'phone') this.hud.toast(`${CLIENTS[who].name} texted you. Press Tab.`); this.sound.play('text'); });
    this.state.addEventListener('step', () => {
      const { step } = this.state;
      if (step < 0) this.hud.toast('First shift done. The city is yours.', 'gain', 5000);
      else if (step > 0) this.hud.toast(`✓ ${STEPS[step - 1][0]}`, 'gain');
      if (step !== 0) this.sound.play('good');
    });
    this.state.addEventListener('missed', () => { const { who } = this.state.news; this.hud.toast(`You left ${CLIENTS[who].name} waiting too long. Word gets around.`, '', 5000); this.sound.play('miss'); });
    this.state.addEventListener('watch', () => { this.hud.banner('Night Watch', `Officers are out until ${formatClock(SHIFT.end)}. Bags sell for ${Math.round((NIGHT_WATCH.sell - 1) * 100)}% more.`); this.sound.play('text'); });
    this.state.addEventListener('over', () => { this.hud.banner('End of Shift', `It's ${formatClock(SHIFT.end)}. Go home and sleep in your bed. The next shift starts at ${formatClock(SHIFT.start)}.`); this.sound.play('ready'); });
    this.state.addEventListener('rank', () => { this.promoted = true; });
    this.state.addEventListener('layout', () => { this.greenhouse.sync(); this.syncInteractions(); });
    // Something new that no slot had room for: say where it went, once
    this.state.addEventListener('change', () => {
      const now = loose(this.state.data).map((x) => x.id);
      const fresh = now.find((id) => !this.seen.has(id));
      this.seen = new Set(now);
      if (fresh && this.mode === 'play') this.hud.toast(`Hotbar full. You still have the ${describe(this.state.data, fresh).name.toLowerCase()}: Tab, then Character, to give it a slot.`, '', 5000);
    });
    this.state.addEventListener('change', () => { if (this.mode === 'play') this.save(); });
  }

  setupInteractions() {
    const { colliders, apartment } = this.city;
    const it = (this.interactions = new Interactions(this.camera, colliders));
    const { door } = apartment;
    const size = (x, y, z) => new THREE.Vector3(x, y, z);
    it.add({
      id: 'sink', pos: new THREE.Vector3(SINK.x, SINK.y + 0.02, SINK.z), size: size(0.66, 0.42, 0.5), reach: 3.5, // still reachable over a grow light
      label: () => this.fillLabel(), no: () => 'The can is full', act: () => this.fillCan(),
    });
    it.add({
      id: 'door', pos: new THREE.Vector3(APARTMENT.door.x, 1.25, APARTMENT.door.z), size: size(1.1, 2.2, 0.16), collider: door.collider, reach: 2.4,
      label: () => (door.open ? 'Close door' : 'Open door'),
      act: () => {
        if (door.open && colliders.overlaps(this.player.x, this.player.z, RADIUS + 0.05, door.collider)) { this.hud.toast("You're standing in the doorway"); return; }
        door.open = !door.open;
        door.collider.enabled = !door.open;
        this.sound.play('door');
      },
    });
    for (const npc of Object.values(this.npcs)) {
      const body = new THREE.Box3();
      it.add({
        ...(npc.def.beat && { boxes: () => (npc.off ? [] : [body.setFromCenterAndSize(npc.focus, size(0.6, 1.5, 0.6))]) }),
        id: npc.id, pos: npc.focus, size: size(0.6, 1.5, 0.6), slack: 0.2, reach: npc.id === 'pilar' ? 4 : 3, plain: true, // she's behind a counter
        label: () => `Talk to ${npc.name}`,
        act: () => { npc.greet(); this.openPanel(() => (npc.def.beat ? this.talks.officer(npc) : this.talks.talk(npc.id))); },
      });
    }
    for (const [id, door] of Object.entries(this.doors.list)) {
      it.add({ id: `door:${id}`, pos: door.pos, size: size(1.5, 2, 0.3), reach: 2.6, slack: 0.2, plain: true, label: () => this.talks.doorLabel(id), act: () => { this.sound.play('buzz'); this.openPanel(() => this.talks.door(id)); } });
    }
    const focus = (id) => this.npcs[id].focus;
    this.targets = { ...Object.fromEntries(Object.entries(this.doors.list).map(([id, d]) => [`door:${id}`, d.pos])), sink: new THREE.Vector3(SINK.x, SINK.y, SINK.z), room: new THREE.Vector3(-22.4, 1, -12), dez: focus('dez'), vern: focus('vern'), pilar: focus('pilar') };
    this.syncInteractions();
  }

  /** One interaction per thing standing in the room. */
  syncInteractions() {
    const it = this.interactions;
    it.items = it.items.filter((i) => !i.itemId);
    const { floor } = this.state.plan;
    const block = (x, z, w, d, y0, y1) => new THREE.Box3(new THREE.Vector3(x - w / 2, y0, z - d / 2), new THREE.Vector3(x + w / 2, y1, z + d / 2));
    for (const item of this.state.placed) {
      const { name, height } = ITEMS[item.type];
      const [w, d] = realSize(item.type, item.rot);
      const pos = new THREE.Vector3(item.x, height, item.z);
      if (item.type === 'light') {
        // The hood and the tray, but not the air between them: that's where the pots are
        const boxes = [block(item.x, item.z, Math.min(w, item.rot % 2 ? 0.44 : 1.7), Math.min(d, item.rot % 2 ? 1.7 : 0.44), floor + 1.43, floor + 1.57), block(item.x, item.z, w, d, floor, floor + 0.09)];
        it.add({ itemId: item.id, id: `item:${item.id}`, pos, boxes: () => boxes, slack: 0.03, label: () => '', altLabel: () => 'Move grow light' });
        continue;
      }
      if (item.type !== 'pot') {
        const does = { barrel: [() => this.fillLabel(), () => this.fillCan(item), () => 'The can is full'], bench: [() => 'Pack buds', () => this.openPanel(() => this.packing.open())], cabinet: [() => 'Open cabinet', () => { this.sound.play('open'); this.openPanel(() => this.stash.open()); }], bed: [() => 'Sleep', () => this.openPanel(() => this.talks.bed())] }[item.type];
        const boxes = [block(item.x, item.z, w, d, floor, Math.max(floor + 0.05, item.type === 'bench' ? 1.25 : height + 0.1))];
        it.add({ itemId: item.id, id: GEAR[item.type] ? `item:${item.id}` : item.type, pos, boxes: () => boxes, under: !!ITEMS[item.type].flat, slack: ITEMS[item.type].flat ? 0 : does ? 0.25 : 0.05, // glancing at the board over the bench is close enough
          label: does?.[0] ?? (() => ''), no: does?.[2], altLabel: () => `Move ${name.toLowerCase()}`, act: does?.[1] });
        continue;
      }
      const info = () => this.state.plantInfo(item);
      const lit = !!this.state.lightFor(item);
      const y = floor + (lit ? 0.085 : 0);
      const box = block(item.x, item.z, 0.46, 0.46, y, y + 0.5);
      it.add({
        itemId: item.id, id: `item:${item.id}`, pos, info,
        boxes: () => { const i = info(); box.max.y = y + POT_TOP + (i.empty ? 0.1 : [0.18, 0.28, 0.48, 0.7, 0.8, 0.88][i.stage]); return [box]; },
        label: () => {
          const i = info();
          if (i.empty) return i.lit && this.state.seedTotal ? 'Plant a seed' : '';
          if (i.mature) return 'Harvest';
          return this.state.canWater(item.id).ok ? 'Water' : '';
        },
        no: () => {
          const i = info();
          if (i.empty) return i.lit ? 'You have no seeds' : '';
          return i.need === 'water' && !this.state.data.can.charges ? 'The can is empty' : '';
        },
        altLabel: () => 'Move pot',
        act: () => this.usePot(item),
      });
    }
  }

  fillLabel() { const { can, data } = this.state; return data.can.charges < can.charges ? `Fill the can (${data.can.charges}/${can.charges})` : ''; }

  /** Point the way to somewhere, or with null go back to following the next job. */
  guide(id) {
    this.waypoint = Object.hasOwn(this.places, id ?? '') ? id : null;
    this.sound.play('pick');
  }

  target(name) {
    if (!name) return null; // on your phone, not on the street
    // Something in a room you're not in: go to that room's door, not to the wall nearest to it
    const indoors = name === 'pilar' ? 'shop' : ['dez', 'vern'].includes(name) || name.startsWith('door:') ? null : 'home';
    if (indoors && Sight.place(this.player) !== indoors) { const { x, z } = this.places[indoors].at(); return new THREE.Vector3(x, 1.25, z); }
    const m = /^item:(\d+)$/.exec(name);
    const item = m ? this.state.item(Number(m[1])) : ['bench', 'bed', 'cabinet'].includes(name) && this.state.placed.find((p) => p.type === name);
    return item ? new THREE.Vector3(item.x, item.type === 'light' ? 1.3 : 0.9, item.z) : this.targets[name] ?? this.targets.room;
  }

  setupInput(canvas) {
    // The browser eats Esc while the mouse is captured. During a job it means "stop this", not "pause"
    this.input.onLockLost = () => { if (this.jobs.busy) { this.jobs.cancel(); this.input.lock(); } else this.pause(); };
    this.input.onWheel = (dy) => { if (this.canPick) { scroll(this.state.data, dy); this.picked(); } };
    this.input.onKey = (code, e) => {
      this.sound.wake();
      if (this.mode === 'title') return;
      if (code === 'Escape') {
        // Some browsers release the mouse and also send the key. Don't let one press pause and unpause.
        if (performance.now() - this.input.lostAt < 300) return;
        if (this.mode === 'pause') this.play();
        else if (this.panels.open) this.closePanel();
        else if (this.jobs.busy) this.jobs.cancel();
        else if (this.builder.on) { if (this.placement.active) this.placement.stop(); else this.stopBuilding(); }
        else this.pause();
        return;
      }
      if (this.mode !== 'play') return;
      if (this.builder.on) { this.buildingKey(code, e); return; }
      if (code === 'Tab') {
        if (this.panels.kind === 'phone') this.closePanel();
        else if (!this.panels.open && !this.actions.busy && !this.asleep) {
          this.jobs.cancel();
          this.placement.stop();
          this.sound.play('open');
          this.openPanel(() => this.phone.open());
        }
        return;
      }
      if (this.panels.open) { this.panels.key(code, e); return; }
      if (this.jobs.busy) { if (code === 'KeyQ') this.jobs.cancel(); return; }
      const digit = /^(?:Digit|Numpad)(\d)$/.exec(code);
      if (digit && this.canPick) { pick(this.state.data, (Number(digit[1]) + 9) % 10); this.picked(); return; }
      if (this.actions.busy || this.asleep) return;
      if (code === 'Space') { this.player.jump(); return; }
      if (this.placement.active) { this.placingKey(code); return; }
      if (code === 'KeyB') { this.startBuilding(); return; }
      const hit = this.interactions.current;
      if (code === 'KeyE') {
        if (performance.now() - this.jobs.endedAt < 350) return; // still mashing E from the job that just ended
        if (hit?.label()) hit.act();
        else if (this.holdable) this.startPlacing(this.holdable);
        else if (hit?.no?.()) this.refuse({ reason: `${hit.no()}.` });
      }
      if (code === 'KeyF' && hit?.itemId) this.startPlacing(this.state.item(hit.itemId).type, hit.itemId);
    };
    this.input.onKeyUp = (code) => { if (this.panels.open) this.panels.keyUp(code); };
    canvas.addEventListener('click', () => { this.sound.wake(); if (this.mode !== 'play' || this.panels.open || this.builder.on || this.actions.busy || this.asleep) return; if (this.input.locked && this.placement.active) this.putDown(); this.input.lock(); });
    addEventListener('pointerdown', () => this.sound.wake());
  }

  /** Whether number keys and the wheel belong to the hotbar right now. */
  get canPick() { return this.mode === 'play' && !this.panels.open && !this.jobs.busy && !this.actions.busy && !this.asleep && !this.builder.on; }

  picked() { this.placement.stop(); this.hotbar.say(); this.sound.play('pick'); }

  /** What you're holding, if it's something that can be put down here. */
  get holdable() { const id = selected(this.state.data); return id && isPlaceable(id) && this.state.stock(id) > 0 && this.atHome ? id : null; }

  // ---- Modes ----
  play() {
    this.mode = 'play';
    this.governor.hush(400);
    this.panels.clear();
    this.input.settle();
    this.input.lock();
    document.body.classList.add('playing');
    if (this.welcome) { this.hud.toast(this.welcome, 'gain', 9000); this.welcome = null; }
  }

  pause() {
    if (this.mode !== 'play' || this.asleep) return;
    this.panels.clear();
    this.stopHands();
    this.mode = 'pause';
    this.input.unlock();
    this.stale = true;
    this.panels.pause();
  }

  toTitle(hasSave) {
    if (this.mode !== 'title') { this.save(); hasSave = true; }
    this.mode = 'title';
    this.hasSave = hasSave;
    document.body.classList.remove('playing');
    this.showScenery();
    this.panels.title(hasSave);
    this.warmUp();
  }

  newGame() {
    this.stopHands();
    this.state.data = new GameState().data;
    this.state.history.clear();
    this.state.changed('layout');
    this.hud.reset();
    this.hotbar.reset();
    this.phone.app = null;
    this.seen = new Set(loose(this.state.data).map((x) => x.id));
    Object.assign(this, { promoted: false, welcome: null, bought: null, waypoint: null });
    const { door } = this.city.apartment;
    door.open = false;
    door.collider.enabled = true;
    this.player.place(APARTMENT.spawn);
    this.play();
    this.save();
  }

  /** Drop whatever is being carried or animated. Nothing in the save has changed yet, so nothing is lost. */
  stopHands() { this.actions.clear(); this.jobs.end(); this.placement.stop(); this.builder.dispose(); }

  // ---- Building view ----
  get atHome() { const [c, r] = this.state.plan.cellAt(this.player.x, this.player.z); return this.state.plan.inside(c, r); }

  startBuilding() {
    if (this.builder.on || this.asleep || this.actions.busy || this.jobs.busy) return;
    if (!this.atHome) { this.refuse({ reason: 'You can only rearrange a place while you are in it' }); return; }
    this.placement.stop();
    this.input.settle();
    this.input.unlock();
    this.builder.enter();
    this.sound.play('click');
  }

  stopBuilding() {
    this.placement.stop();
    this.builder.dispose();
    this.input.settle();
    this.input.lock();
    this.save();
  }

  buildingKey(code, e = {}) {
    const { active } = this.placement;
    if (e.ctrlKey || e.metaKey) {
      if (code === 'KeyZ' || code === 'KeyY') e.preventDefault?.();
      if (code === 'KeyZ') this.stepBack(e.shiftKey ? 'redo' : 'undo');
      if (code === 'KeyY') this.stepBack('redo');
      return;
    }
    if (code === 'KeyC') this.builder.recentre();
    if (code === 'KeyB') { this.stopBuilding(); return; }
    if (code === 'KeyR' && active) { this.placement.turn(e.shiftKey ? -1 : 1); this.sound.play('click'); }
    const id = active?.id ?? this.builder.hover;
    if (code === 'KeyX' && id) this.putAway(id);
    else if (code === 'KeyX' && active) this.placement.stop();
  }

  /** Undo or redo a change to the layout. If you're holding something, undo just lets go of it. */
  stepBack(way) {
    if (this.placement.active) { this.placement.stop(); if (way === 'undo') return; }
    const r = this.state[way]();
    if (r.ok) this.sound.play('place'); else this.refuse(r);
  }

  putAway(id) {
    this.placement.stop();
    const r = this.state.stow(id);
    if (r.ok) this.sound.play('collect'); else this.refuse(r);
  }

  openPanel(show) { this.input.settle(); this.input.unlock(); show(); }

  closePanel() {
    this.panels.clear();
    this.input.settle();
    this.input.lock();
  }

  // ---- Actions the UI triggers ----
  refuse(result) { this.sound.play('deny'); this.hud.toast(result.reason); }

  buy(item, count) {
    // Buying an upgrade puts the next, dearer one under the mouse. The second half of a double-click shouldn't buy that too.
    // On everything else a bouncing mouse button counts once too, but you can still click quickly on purpose.
    const { bought } = this;
    if (bought?.id === item.id && (item.left === 1 || bought.count === count) && performance.now() - bought.at < (item.left === 1 ? 500 : 160)) return;
    const r = this.state.buy(item.id, count);
    if (!r.ok) { this.refuse(r); return; }
    this.bought = { id: item.id, count, at: performance.now() };
    this.panels.spent = r.cost;
    const gear = item.id.startsWith('gear:');
    const big = gear || ['can', 'packing', 'light'].includes(item.id);
    this.sound.play(big ? 'upgrade' : 'cash');
    this.hud.toast(`Bought ${count > 1 ? `${count} × ` : ''}${r.name}`, 'gain');
    this.panels.shop(gear ? 'It works better in some spots than others. Like most of us.' : big ? 'Delivered before you get home. Do not ask how.' : 'Pleasure. Allegedly.');
  }

  startPlacing(type, id = null) {
    if (this.panels.open) this.closePanel();
    this.placement.start(type, id);
    this.sound.play('click');
  }

  placingKey(code) {
    const { active } = this.placement;
    if (code === 'KeyE') this.putDown();
    if (code === 'KeyR') { this.placement.turn(); this.sound.play('click'); }
    if (code === 'KeyF' && active.id) this.placement.stop();
    if (code === 'KeyQ') {
      if (active.id) this.putAway(active.id); else this.placement.stop();
    }
  }

  putDown() {
    const { type, id, why } = this.placement.active;
    const r = this.placement.confirm();
    if (!r?.ok) { this.refuse({ reason: r?.reason ?? why }); return; }
    this.sound.play('place');
    // Keep placing pots while there's a slot for them: saves picking them again.
    if (type === 'pot' && !id && this.state.data.pots && this.state.lights.some((l) => this.state.freeSlots(l).length)) this.placement.start('pot');
  }

  usePot(pot) {
    const { state } = this;
    const i = state.plantInfo(pot);
    if (i.empty) {
      // A seed in your hand answers the question already
      const [kind, strain] = (selected(state.data) ?? '').split(':');
      if (kind === 'seed') this.plant(pot, strain); else this.openPanel(() => this.talks.seeds(pot));
      return;
    }
    if (i.mature) {
      reach(state.data, 'scissors');
      const { bud, accent } = STRAINS[i.strain];
      this.jobs.startHarvest(this.greenhouse.views.get(pot.id), i.strain, PLANT.cuts, i.cut, [bud, accent, '#ffffff'], (cuts) => {
        const r = state.harvest(pot.id, cuts);
        if (!r.ok) { this.refuse(r); return; }
        this.sound.play('collect');
        this.hud.toast(`+${r.count} ${STRAINS[r.strain].name}${r.left ? `, ${r.left} still on the plant` : ''}`, 'gain');
      });
      return;
    }
    const can = state.canWater(pot.id);
    if (!can.ok) { this.refuse(can); return; }
    reach(state.data, 'can');
    this.jobs.startWater(pot, () => {
      const r = state.water(pot.id);
      if (r.ok) this.sound.play('good'); else this.refuse(r);
    });
  }

  plant(pot, strain) {
    const r = this.state.plant(pot.id, strain);
    if (!r.ok) { this.refuse(r); return; }
    this.sound.play('dig');
    this.hud.toast(`Planted ${STRAINS[strain].name}. Now water it.`, 'gain');
    if (this.panels.open) this.closePanel();
  }

  /** barrel: fill it from there instead of the kitchen sink. */
  fillCan(barrel = null) {
    if (this.state.data.can.charges >= this.state.can.charges) { this.hud.toast('The can is already full.'); return; }
    reach(this.state.data, 'can');
    this.jobs.startFill(barrel, () => { this.state.fillCan(); this.sound.play('collect'); });
  }

  sell(id, cart) {
    if (this.actions.busy) return; // a second click on the same button
    const q = this.state.quote(id, cart);
    const npc = this.npcs[id];
    this.panels.clear(); // stay unlocked: the receipt opens in a moment
    this.input.hide(true); // but nothing to point at until then
    npc.greet();
    this.actions.trade(npc.focus, q.lines[0], () => {
      const r = this.state.sell(id, cart, q);
      if (!r.ok) { this.refuse(r); this.closePanel(); return; }
      this.openPanel(() => this.panels.receipt(npc.name, r)); // lets go of the mouse again, in case a click caught it meanwhile
      this.celebrate();
    });
  }

  /** Through the mail slot it goes. */
  deliver(order, more) {
    if (this.actions.busy) return; // a second click on the same button
    const { orders } = this.state;
    const bill = orders.bill(order, more);
    if (!bill.ok) { this.refuse(bill); return; }
    const { name, thanks } = CLIENTS[order.who];
    this.panels.clear();
    this.input.hide(true);
    this.actions.trade(this.doors.list[order.who].slot, bill.lines[0], () => {
      const r = orders.deliver(order.id, more, bill);
      if (!r.ok) { this.refuse(r); this.closePanel(); return; }
      this.openPanel(() => this.panels.receipt(name, r, thanks[(this.state.data.clients[order.who].done - 1) % thanks.length]));
      this.celebrate();
    });
  }

  /** A new rank, with who can text you now. */
  celebrate() {
    if (!this.promoted) return;
    this.promoted = false;
    const { orders } = this.state;
    const rank = RANKS[orders.rank];
    const met = Object.values(CLIENTS).filter((c) => c.rank === orders.rank).map((c) => c.name);
    const juggle = rank.calls > RANKS[orders.rank - 1].calls ? ` You can take ${rank.calls} orders at once.` : '';
    this.sound.play('upgrade');
    this.hud.toast(`New reputation: ${rank.name}.${met.length ? ` ${met.join(' and ')} got your number.` : ''}${juggle}`, 'gain', 7000);
  }

  sleep() {
    if (this.asleep) return; // a second click on the same button
    this.asleep = true;
    this.fade.classList.add('on');
    this.panels.clear();
    this.input.hide(true);
    setTimeout(() => {
      const night = this.state.sleep(); // pays the XP and saves, before anything is shown
      this.asleep = false;
      this.fade.classList.remove('on');
      this.openPanel(() => this.panels.summary(night));
    }, 700);
  }

  // ---- Saving and settings ----
  save() {
    this.state.data.player = this.player.snapshot();
    this.sinceSave = 0;
    const kept = saveGame(this.state.data);
    if (!kept && !this.unsaved) this.hud.toast("This browser isn't letting the game save. Progress will be lost when you close the tab.", '', 9000);
    this.unsaved = !kept;
    return kept;
  }

  setSetting(key, value) {
    this.settings[key] = value;
    saveSettings(this.settings);
    if (key === 'volume') this.sound.setVolume(value);
    if (key === 'quality') this.settings.gfx = {}; // a preset replaces hand-made changes
    if (key === 'quality') { this.settings.auto = this.settings.stable = null; this.eased = null; this.trim = 0; this.raised = false; }
    if (key === 'quality' || key === 'gfx') this.applyQuality();
    if (key === 'weather') this.weather.first = true;
    if (key === 'scenery') this.showScenery();
    if (key === 'quality') saveSettings(this.settings);
    this.stale = true;
  }

  applyQuality() {
    const gfx = (this.gfx = resolve(this.settings, this.gpu));
    if (this.eased) Object.assign(gfx, resolve({ quality: this.eased }), { picked: true });
    this.stale = true;
    this.governor.reset();
    this.dressed = gfx.post ? loadSurfaces(this.renderer).then(() => { this.stale = true; }) : Promise.resolve();
    if (this.last) this.dressed.catch(() => this.hud.toast("The detailed textures didn't load. Check your connection, or use Low."));
    this.city.lampLights.forEach((l, i) => { l.visible = i < gfx.lamps; });
    this.scene.fog.near = Math.min(45, gfx.far * 0.45);
    this.scene.fog.far = gfx.far;
    if (calm.matches) gfx.motionBlur = 0;
    const sh = SHADOWS[gfx.shadows];
    this.renderer.shadowMap.enabled = !!sh.size;
    const { key } = this.sky;
    key.castShadow = !!sh.size;
    if (sh.size && key.shadow.mapSize.x !== sh.size) { key.shadow.mapSize.set(sh.size, sh.size); key.shadow.map?.dispose(); key.shadow.map = null; }
    key.shadow.radius = sh.radius ?? 1;
    // Lamps that cast: home, the shop, and two streetlights that swap places with whichever are nearest. Drawn once and kept.
    const inside = [this.city.apartment.light, this.city.store.light];
    this.lampShadows = [...inside, ...this.city.lampLights.slice(0, CASTERS)];
    for (const l of this.lampShadows) {
      l.castShadow = !!sh.lamps;
      l.shadow.mapSize.set(512, 512);
      Object.assign(l.shadow, { radius: 2.5, bias: -0.004, normalBias: 0.04, autoUpdate: false, needsUpdate: true });
      Object.assign(l.shadow.camera, { near: inside.includes(l) ? 0.25 : 0.7, far: 18 });
    }
    this.sky.rich = gfx.post;
    this.sky.setWisps(gfx.look !== 'simple');
    this.sky.envKey = '';
    wear(this.scene, gfx.look);
    this.greenhouse.dress = (o) => wear(o, this.gfx.look);
    this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    if (this.last && this.mode !== 'title') this.hold();
    this.resize();
  }

  /** New materials mean new shaders, and compiling those can take a second. Leave the last picture up until they're ready. */
  hold() {
    const turn = (this.held = (this.held ?? 0) + 1);
    this.pipeline.configure(this.gfx);
    const { minutes } = this.state.data.clock;
    const ready = this.dressed.catch(() => {}).then(() => { this.sky.capture(minutes); return this.pipeline.compile(); }).catch(() => {});
    this.holding = Promise.race([ready, new Promise((r) => setTimeout(r, 4000))]).then(() => {
      if (turn !== this.held) return;
      this.holding = null;
      this.stale = true;
      this.governor.reset();
    });
  }

  /** Changing the size of the canvas wipes it, so that waits until there's a new picture to put on it. */
  resize() {
    this.sized = false;
    this.stale = true;
    if (!this.last || (this.mode === 'title' && !this.settings.scenery)) this.fitCanvas();
    if (this.mode === 'title') this.warmUp();
  }

  fitCanvas() {
    this.sized = true;
    const dpr = Math.min(devicePixelRatio, this.gfx.cap);
    this.renderer.setPixelRatio(Math.min(dpr * (Number.isFinite(this.settings.gfx?.resolution) ? this.gfx.resolution : trimmed(this.gfx, innerWidth, innerHeight, this.trim, this.gpu)), 2));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.pipeline.configure(this.gfx);
    this.effects.configure(this.gfx, this.renderer.domElement.height);
  }

  makeMarker() {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), new THREE.MeshBasicMaterial({ color: '#ffc145', fog: false, depthTest: false, transparent: true, opacity: 0.9 }));
    m.scale.y = 1.5;
    m.renderOrder = 10;
    m.userData.roams = true;
    this.scene.add(m);
    return m;
  }

  // ---- Loop ----
  frame(now) {
    // Nothing moves behind the menus, so nothing needs drawing: the last picture stays up until something changes it
    const still = (this.mode === 'title' && !this.settings.scenery) || (this.mode === 'pause' && !this.stale);
    if (still || this.holding) { this.last = now; this.meter.skip(); return; }
    if (this.settings.limit && now - this.last < 1000 / this.settings.limit - 3) return;
    this.stale = false;
    this.meter.begin(now);
    // Time passes at the same speed however slow the drawing is. Only animations take smaller bites.
    const real = Math.min(0.5, (now - this.last) / 1000);
    const dt = Math.min(0.1, real);
    this.last = now;
    if (this.mode === 'play') this.step(real, dt);
    else if (this.mode === 'title') this.titleCamera(now / 1000);
    const title = this.mode === 'title';
    const minutes = title ? 18.35 * 60 : this.state.data.clock.minutes;
    if (title !== this.wasTitle || this.asleep) { this.weather.first = true; this.pipeline.cut = true; }
    this.wasTitle = title;
    this.weather.update(title ? 'clear' : this.settings.weather, this.state.data.clock.day, minutes, this.mode === 'pause' ? 0 : dt);
    this.sky.update(minutes, this.camera.position, dt, this.weather);
    const watch = this.mode === 'play' && this.state.isNight;
    for (const id of OFFICERS) this.npcs[id].duty(watch);
    if (this.mode !== 'pause') for (const n of Object.values(this.npcs)) if (!n.off) n.update(dt, this.mode === 'play' ? this.player : { x: 99, z: 99 });
    if (this.mode === 'play') this.actions.update(dt);
    this.doors.update(this.state.orders, now / 1000);
    this.zones.update(this.mode === 'pause' ? 0 : dt, this.placement.active, this.builder.on);
    this.city.apartment.door.update(dt);
    this.greenhouse.close = this.mode !== 'play' || Math.hypot(this.player.x + 23, this.player.z + 11.7) < 16;
    this.greenhouse.update(this.mode === 'pause' ? 0 : dt, this.placement.active?.id ?? null, this.jobs.job?.pot ?? null);
    this.clocks.update(this.state.data.clock.minutes);
    const near = Math.min(9, ...this.state.lights.map((l) => Math.hypot(this.player.x - l.x, this.player.z - l.z)));
    this.sound.setHum(this.mode === 'play' ? 1 - near / 9 : 0);
    this.city.pigeons.update(this.mode === 'pause' ? 0 : dt, this.mode === 'play' ? this.player : { x: 99, z: 99 }, () => this.sound.play('flap'));
    // Shadows move slowly enough that redrawing them every other frame can't be seen, and it halves their cost.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = (this.tickTock = !this.tickTock);
    const rest = this.mode === 'play' ? this.restful() : 0;
    if (!rest || now - this.drawn > rest) { this.drawn = now; if (!this.sized) this.fitCanvas(); this.meter.startDraw(); this.draw(minutes, dt); this.meter.endDraw(); }
    this.watchSpeed(now, rest > 0);
  }

  /** Milliseconds between pictures of the street while something in front of it has your attention. The panel itself always runs at full speed. */
  restful() {
    const { kind } = this.panels;
    const slow = this.gfx.look === 'simple';
    if (kind === 'shop') return slow ? 250 : 120;
    if (kind === 'stash' || kind === 'summary') return slow ? 250 : 120;
    if (kind === 'phone') return slow ? 250 : 45;
    if (kind === 'receipt' || kind === 'dialog' || kind === 'sell' || kind === 'pack') return slow ? 60 : 0;
    return 0;
  }

  /** Shadows for every streetlight would be slow, so the two casters move to the lamps closest to you. */
  passShadows({ x, z }, casters) {
    const lights = this.city.lampLights;
    const far = (l) => Math.hypot(l.position.x - x, l.position.z - z);
    const [cast, plain] = [lights.slice(0, casters), lights.slice(casters)];
    const from = cast.reduce((a, b) => (far(b) > far(a) ? b : a));
    const to = plain.reduce((a, b) => (far(b) < far(a) ? b : a));
    if (far(to) + 3 > far(from)) return; // some slack, so they don't trade back and forth
    const spot = from.position.clone();
    from.position.copy(to.position);
    to.position.copy(spot);
    [from.userData.lamp, to.userData.lamp] = [to.userData.lamp, from.userData.lamp];
    from.shadow.needsUpdate = true;
  }

  draw(minutes, dt) {
    const near = this.gfx.shadows > 1 ? CASTERS : this.gfx.lamps;
    if (near < this.city.lampLights.length) this.passShadows(this.camera.position, near);
    this.sky.capture(minutes);
    const { x, z } = this.camera.position;
    const above = this.builder.on;
    const home = above || (x > -28 && x < -18 && z > -15.6 && z < -8);
    // The lamp at home is redrawn now and then, for doors and furniture
    if (this.gfx.shadows > 1 && home && (this.lampTick = (this.lampTick ?? 0) + 1) % 20 === 0) this.city.apartment.light.shadow.needsUpdate = true;
    this.effects.update(dt, this.camera, this.sky, this.weather, home && !above ? 1 : 0);
    this.sound.setRain(this.mode === 'play' ? this.weather.rain * (home || (x > -8 && x < 6 && z < -8 && z > -18) ? 0.3 : 1) : 0);
    for (const n of Object.values(this.npcs)) if (!n.off) n.dressFor(this.camera.position, this.gfx.look === 'simple', { simple: 0, normal: 5 }[this.gfx.look] ?? 16);
    this.sight.update(this.camera, this.gfx, above);
    this.pipeline.render(this.sky, this.weather, dt);
    this.sight.restore();
  }

  /** Tell the culling where everything is. Things that move are asked for their box every frame. */
  setupSight(city) {
    const sight = (this.sight = new Sight(this.scene, () => this.city.apartment.door.angle < 0.02));
    // Both versions of a block share one box, so exactly one of them shows
    const boxes = {};
    for (const m of city.children) (boxes[m.name] ??= new THREE.Box3()).union(m.userData.box);
    for (const m of city.children) {
      const zone = m.name.split('|')[0];
      const at = { apt: 'home', shop: 'shop' }[zone] ?? 'out';
      const fine = /^(sky\|.*glass|ground\d\d\|.*foliage)/.test(m.name); // lost in the fog, or too small to miss
      for (const o of [m, m.userData.depth]) if (o) sight.add(o, at, { box: boxes[m.name], lite: m.userData.lite, ground: /^(ground|seams)/.test(zone), fine });
    }
    for (const n of Object.values(this.npcs)) {
      const box = new THREE.Box3();
      const { position: p } = n.model.root;
      sight.add(n.model.root, n.id === 'pilar' ? 'shop' : 'out', { box: () => box.set(box.min.set(p.x - 0.8, p.y, p.z - 0.8), box.max.set(p.x + 0.8, p.y + 2.1, p.z + 0.8)), moves: true });
    }
    // The player's own things. Leaving these out meant drawing the whole room through the wall whenever you faced home
    const own = (v) => sight.add(v.group, 'home', { box: v.box });
    for (const v of this.greenhouse.views.values()) own(v);
    this.greenhouse.onAdd = own;
    this.greenhouse.onDrop = (v) => sight.drop(v.group);
    for (const c of this.sky.clouds.children) sight.add(c, 'out', { box: new THREE.Box3(new THREE.Vector3(-150, 25, -150), new THREE.Vector3(150, 70, 150)) });
    sight.add(this.city.pigeons.mesh, 'out', { box: new THREE.Box3(new THREE.Vector3(-46, 0, -12), new THREE.Vector3(10, 14, 32)), moves: true, fine: true });
    // Signs, posters and the like: each is one small thing in one place
    for (const o of this.scene.children) {
      if (!o.isMesh || o.name === 'pane' || o.isInstancedMesh || !o.frustumCulled || o.userData.roams) continue;
      o.updateMatrixWorld();
      const box = new THREE.Box3().setFromObject(o);
      const mid = box.getCenter(new THREE.Vector3());
      sight.add(o, Sight.place(mid), { box });
    }
  }

  /** Frame counter, and the safety net: a preset the game picked gets lowered if it runs badly. One you picked is only overruled when it can't be played. */
  watchSpeed(now, covered) {
    const { meter } = this;
    meter.end(now);
    this.hud.setFps(this.settings.fps ? meter.report(this, this.settings.fps === 'full') : null);
    if (this.mode !== 'play' || covered) return;
    const verdict = this.governor.feed(meter.gap);
    if (!verdict) return;
    if (verdict === 'fast') { // give back one step of resolution, once: if it turns out too much it goes again and stays gone
      this.governor.reset();
      if (this.trim && !this.raised) { this.raised = true; this.trim--; this.settle(); this.resize(); }
      return;
    }
    const next = verdict === 'dire' ? rescue(this.gfx.name, this.gpu) : below(this.gfx.name);
    if (this.gfx.picked && verdict !== 'dire' && next) { // on the lowest one there's nothing to pick instead, so it goes on to shed pixels
      if (!this.hinted) { this.hinted = true; this.hud.toast('Running slow? Press Esc, then Graphics, and try a lower preset.'); }
      this.governor.reset();
      return;
    }
    this.governor.reset();
    // Close: give up some pixels before giving up shadows and textures
    const roomy = this.trim < TRIMS.length - 1 && !Number.isFinite(this.settings.gfx?.resolution);
    if (verdict === 'soft' && next && roomy) { this.trim++; this.settle(); this.resize(); return; }
    if (!next) {
      if (this.trim < TRIMS.length - 1 && !Number.isFinite(this.settings.gfx?.resolution)) { this.trim++; this.settle(); this.resize(); }
      else if (!this.told && noCard(this.gpu)) { this.told = true; this.hud.toast("Your browser isn't using your graphics card, so this is as fast as it gets. Press Esc to see how to turn it on.", '', 9000); }
      return;
    }
    if (this.gfx.picked) this.eased = next; // your setting stays saved, and so does what replaced it
    else { this.settings.auto = next; this.settings.autoFor = this.gpu; saveSettings(this.settings); }
    this.trim = 0;
    this.hud.toast(`Graphics lowered to ${NAMES[next]} to keep things moving. Change it under Esc, Graphics.`, '', 6000);
    this.applyQuality();
    this.settle();
  }

  /** Remember what this machine keeps up with, so the next start doesn't go through the slow part again. */
  settle() {
    this.settings.stable = { for: Object.hasOwn(NAMES, this.settings.quality) ? this.settings.quality : 'auto', name: this.gfx.name, trim: this.trim, gpu: this.gpu };
    saveSettings(this.settings);
  }

  /** The title screen shows a still picture unless the player asked for the moving one. */
  showScenery() { document.body.classList.toggle('scenery', !!this.settings.scenery); }

  /** Compile shaders while the player reads the title, so the first steps don't stutter. Never blocks the buttons for long. */
  async warmUp() {
    const turn = (this.warming = (this.warming ?? 0) + 1);
    await this.dressed.catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
    if (this.mode !== 'title' || turn !== this.warming) return;
    const { minutes, day } = this.state.data.clock;
    this.weather.first = true;
    this.weather.update(this.settings.weather, day, minutes, 0);
    this.sky.update(minutes, this.camera.position, 0, this.weather);
    this.sky.capture(minutes);
    await this.pipeline.compile();
    if (this.mode === 'title' && turn === this.warming) this.probe(minutes);
  }

  /**
   * Draw the room for real a few times and see how long it takes, so a machine whose name says nothing (or lies) doesn't start on a
   * preset it can't run. Only when the game does the picking, and only once for each graphics card.
   */
  probe(minutes) {
    if (this.gfx.picked || this.settings.probed === this.gpu || noCard(this.gpu) || this.settings.scenery) return;
    if (!this.sized) this.fitCanvas();
    const gl = this.renderer.getContext();
    const dot = new Uint8Array(4);
    const { position: at, rotation: turn } = this.camera;
    const was = [at.clone(), turn.clone()];
    at.set(-14, 1.7, -5.5); turn.set(0, 1.2, 0); // the street, looking west: about as much as there ever is to draw
    let ms = Infinity;
    for (let i = 0; i < 4; i++) {
      const t = performance.now();
      this.draw(minutes, 0);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); // waits until it's really done
      ms = Math.min(ms, performance.now() - t);
      if (i && ms > 400) break; // no need to rub it in
    }
    at.copy(was[0]); turn.copy(was[1]);
    this.measuredMs = ms;
    this.settings.probed = this.gpu;
    const name = measured(this.gfx.name, ms);
    if (name !== this.gfx.name) { this.settings.auto = name; this.settings.autoFor = this.gpu; this.applyQuality(); this.settle(); if (this.panels.kind === 'title') this.warmUp(); }
    saveSettings(this.settings);
  }

  lostGraphics() {
    if (this.mode === 'play') this.save();
    this.renderer.setAnimationLoop(null);
    this.gfx.name = this.settings.auto = below(this.gfx.name) ?? 'basic'; this.settings.autoFor = this.gpu;
    this.settle();
    this.panels.lost();
  }

  /** real: seconds gone by. dt: the same, but never more than a tenth, for things that would jump. */
  step(real, dt) {
    const free = !this.panels.open && !this.asleep && !this.actions.busy && !this.builder.on && !this.jobs.busy;
    if (!this.jobs.busy) { const [dx, dy] = this.input.takeLook(); if (free) this.player.look(dx, dy, this.settings.sensitivity); }
    if (this.panels.kind !== 'summary') this.state.tick(real); // the shift starts when you say so
    for (let left = real; left > 1e-4; left -= 0.05) this.player.update(Math.min(0.05, left), free); // short steps, so nobody walks through a wall at 5 FPS
    if (this.builder.on) this.builder.update(dt);
    this.camera.updateMatrixWorld();
    if (!this.builder.on) this.jobs.update(dt);
    this.panels.frame?.(real);

    this.placement.update();
    const carrying = this.placement.active;
    if (this.builder.on) this.bar.update();
    this.hud.setCarry(free ? carrying : null);
    const hit = free && !carrying ? this.interactions.update() : null;
    if (!hit) this.interactions.current = null;
    const inHand = free && !carrying && this.holdable;
    const does = hit?.label() ?? '';
    this.hud.setPrompt(hit || inHand ? { main: does || (inHand ? `Put down the ${ITEMS[inHand].name.toLowerCase()}` : ''), no: hit?.no?.(), alt: hit?.altLabel?.(), plant: hit?.info?.() } : {});
    this.highlight.show(hit && !hit.plain ? this.interactions.boxesOf(hit)[0] : null, !!does, dt);
    this.hud.lookHint.classList.toggle('on', free && !this.input.steering);
    this.hotbar.update();
    const pace = Math.min(1, Math.hypot(this.player.vx, this.player.vz) / 3.6);
    this.hands.update(dt, this.state, selected(this.state.data), !free || !!carrying || this.jobs.lean > 0.3, pace);

    const away = !this.atHome;
    const goal = (this.goal = this.state.objective(away));
    const pos = this.target(goal.target);
    const dist = pos ? Math.hypot(pos.x - this.player.x, pos.z - this.player.z) : null;
    this.hud.update(this.state, dist, goal);
    const way = this.waypoint && this.places[this.waypoint];
    const to = way?.at();
    if (way && Math.hypot(to.x - this.player.x, to.z - this.player.z) < way.near) { this.hud.toast(`You're here: ${way.name}`, 'gain'); this.sound.play('good'); this.waypoint = null; }
    this.compass.update(this.settings.compass && !this.builder.on && !this.jobs.busy && !this.panels.kind, this.player, pos, this.waypoint ? to : null, way?.name);
    this.marker.visible = dist > 3.2 && !this.builder.on && !this.jobs.busy && this.panels.kind !== 'pack';
    if (pos) this.marker.position.set(pos.x, pos.y + 1 + Math.sin(performance.now() / 400) * 0.08, pos.z);
    if (this.waypoint) { // where you asked to go comes first. The next job is still on the compass
      this.marker.visible = !this.builder.on && !this.jobs.busy && this.panels.kind !== 'pack';
      this.marker.position.set(to.x, 3.1 + Math.sin(performance.now() / 400) * 0.08, to.z);
    }
    this.marker.material.color.set(this.waypoint ? '#5ffff0' : '#ffc145');
    this.marker.rotation.y += dt * 1.6;
    this.marker.scale.set(1, 1.5, 1).multiplyScalar((this.waypoint ? 1.5 : 1) * (1 + this.marker.position.distanceTo(this.camera.position) * 0.035));

    this.sinceSave += dt;
    if (this.sinceSave > AUTOSAVE) this.save();
  }

  titleCamera(t) {
    this.marker.visible = this.hands.root.visible = this.highlight.mesh.visible = false;
    const a = Math.sin(t * 0.06) * 0.22;
    this.camera.position.set(18 + Math.sin(a) * 4, 5.2, 7.2);
    this.camera.rotation.set(-0.05, 1.12 + a * 0.35, 0);
  }
}
