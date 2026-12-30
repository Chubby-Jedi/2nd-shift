// Wires everything together and runs the loop.
import * as THREE from 'three';
import { GameState } from './core/state.js';
import { loadGame, saveGame, loadSettings, saveSettings } from './core/save.js';
import { Input } from './core/input.js';
import { Sound } from './core/audio.js';
import { buildCity } from './world/city.js';
import { APARTMENT, SINK } from './world/apartment.js';
import { furnitureShapes } from './world/model.js';
import { ITEMS } from './core/grid.js';
import { Builder } from './systems/builder.js';
import { BuildBar } from './ui/buildbar.js';
import { Greenhouse } from './world/greenhouse.js';
import { renderIcons, POT_TOP, model as build, lightParts, potParts } from './world/growmodels.js';
import { Sky } from './world/sky.js';
import { NPC } from './entities/npc.js';
import { Player, RADIUS } from './entities/player.js';
import { Interactions } from './systems/interaction.js';
import { Placement } from './systems/placement.js';
import { Actions } from './systems/actions.js';
import { Conversations } from './systems/conversations.js';
import { Hud } from './ui/hud.js';
import { Panels } from './ui/panels.js';
import { el } from './ui/dom.js';
import { STRAINS, GEAR, CLIENTS, RANKS } from './config.js';
import { Doors } from './world/doors.js';
import { Phone } from './ui/phone.js';
import { Zones } from './world/zones.js';
import { resolve, below, Governor, NAMES, SHADOWS } from './render/quality.js';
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
  const { name } = resolve(settings, gpuName(probe));
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  const gl = canvas.getContext('webgl2', { alpha: true, // the item pictures are drawn on this canvas too, and need a see-through background
     depth: true, stencil: false, antialias: name === 'low', powerPreference: 'high-performance' });
  if (!gl) throw new Error('No WebGL 2');
  return gl;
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

    const gl = openWebGL(canvas, this.settings);
    this.gpu = gpuName(gl);
    this.governor = new Governor();
    this.renderer = new THREE.WebGLRenderer({ canvas, context: gl });
    this.meter = new Meter(gl);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.08, 260);

    this.input = new Input(canvas);
    this.sound = new Sound(this.settings.volume);
    this.city = buildCity(this.scene, model);
    this.sky = new Sky(this.scene, this.city, this.renderer);
    this.scene.add(this.camera); // so held tools can hang off it
    const furniture = furnitureShapes(model.parts);
    this.icons = renderIcons(this.renderer, furniture);
    this.npcs = Object.fromEntries(['dez', 'pilar', 'vern'].map((id) => [id, new NPC(id, this.scene, this.city.colliders, model.people[id])]));
    this.player = new Player(this.camera, this.input, this.city.colliders);
    this.player.onStep = () => this.sound.play('step');

    this.greenhouse = new Greenhouse(this.scene, this.city.colliders, this.state, furniture);
    this.placement = new Placement(this.scene, this.camera, this.state, this.player, { ...furniture, light: () => build(lightParts), pot: () => build(potParts) });
    this.actions = new Actions(this.scene, this.camera, this.sound);

    this.fade = el('div.fade');
    ui.append(this.fade);
    this.hud = new Hud(ui);
    this.zones = new Zones(this.scene, this.state);
    this.builder = new Builder(this, canvas);
    this.bar = new BuildBar(ui, this);
    this.panels = new Panels(ui, this);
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
    addEventListener('visibilitychange', () => { this.stale = true; this.governor.reset(); if (document.hidden) { if (this.mode === 'play') this.save(); this.pause(); } });
    addEventListener('pagehide', () => { if (this.mode !== 'title') this.save(); });

    if (this.atHome) this.builder.free(); // furniture may have shifted since that save
    if (this.state.data.moved) {
      delete this.state.data.moved;
      this.welcome = "Some of your things didn't fit any more. They're in your inventory (Tab).";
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
    this.state.addEventListener('text', () => { const { who } = this.state.news; this.hud.toast(`${CLIENTS[who].name} texted you. Press P.`); this.sound.play('text'); });
    this.state.addEventListener('missed', () => { const { who } = this.state.news; this.hud.toast(`You left ${CLIENTS[who].name} waiting too long. Word gets around.`, '', 5000); this.sound.play('miss'); });
    this.state.addEventListener('rank', () => { this.promoted = true; });
    this.state.addEventListener('layout', () => { this.greenhouse.sync(); this.syncInteractions(); });
    this.state.addEventListener('change', () => { if (this.mode === 'play') this.save(); });
  }

  setupInteractions() {
    const { colliders, apartment } = this.city;
    const it = (this.interactions = new Interactions(this.camera, colliders));
    const { door } = apartment;
    it.add({
      id: 'sink', pos: new THREE.Vector3(SINK.x, SINK.y, SINK.z), cone: 0.86, reach: 3.5, // still reachable over a grow light
      label: () => `Fill the can (${this.state.data.can.charges}/${this.state.can.charges})`, act: () => this.fillCan(),
    });
    it.add({
      id: 'door', pos: new THREE.Vector3(APARTMENT.door.x, 1.35, APARTMENT.door.z), collider: door.collider, cone: 0.8, reach: 2.4,
      label: () => (door.open ? 'Close door' : 'Open door'),
      act: () => {
        if (door.open && colliders.overlaps(this.player.x, this.player.z, RADIUS + 0.05, door.collider)) { this.hud.toast("You're standing in the doorway"); return; }
        door.open = !door.open;
        door.collider.enabled = !door.open;
        this.sound.play('door');
      },
    });
    for (const npc of Object.values(this.npcs)) {
      it.add({
        id: npc.id, pos: npc.focus, reach: npc.id === 'pilar' ? 4 : 3, // she's behind a counter
        cone: 0.88, label: () => `Talk to ${npc.name}`,
        act: () => { npc.greet(); this.openPanel(() => this.talks.talk(npc.id)); },
      });
    }
    for (const [id, door] of Object.entries(this.doors.list)) {
      it.add({ id: `door:${id}`, pos: door.pos, reach: 2.6, cone: 0.86, label: () => this.talks.doorLabel(id), act: () => { this.sound.play('buzz'); this.openPanel(() => this.talks.door(id)); } });
    }
    const focus = (id) => this.npcs[id].focus;
    this.targets = { ...Object.fromEntries(Object.entries(this.doors.list).map(([id, d]) => [`door:${id}`, d.pos])), sink: new THREE.Vector3(SINK.x, SINK.y, SINK.z), room: new THREE.Vector3(-22.4, 1, -12), dez: focus('dez'), vern: focus('vern'), pilar: focus('pilar') };
    this.syncInteractions();
  }

  /** One interaction per thing standing in the room. */
  syncInteractions() {
    const it = this.interactions;
    it.items = it.items.filter((i) => !i.itemId);
    for (const item of this.state.placed) {
      const { name, height, use } = ITEMS[item.type];
      if (!['light', 'pot'].includes(item.type)) {
        const does = { barrel: [() => `Fill the can (${this.state.data.can.charges}/${this.state.can.charges})`, () => this.fillCan(new THREE.Vector3(item.x, 0.95, item.z))], bench: ['Pack buds', () => this.openPanel(() => this.panels.pack())], bed: ['Sleep', () => this.openPanel(() => this.talks.bed())] }[item.type];
        it.add({ itemId: item.id, id: GEAR[item.type] ? `item:${item.id}` : item.type, pos: new THREE.Vector3(item.x, height, item.z), cone: use ? 0.82 : 0.95, reach: use ? 3.2 : 2.6, label: () => (typeof does?.[0] === 'function' ? does[0]() : does?.[0] ?? ''), altLabel: () => `Move ${name.toLowerCase()}`, act: does?.[1] });
        continue;
      }
      if (item.type === 'light') {
        it.add({ itemId: item.id, id: `item:${item.id}`, pos: new THREE.Vector3(item.x, 1.62, item.z), cone: 0.9, label: () => '', altLabel: () => 'Move grow light' });
        continue;
      }
      const info = () => this.state.plantInfo(item);
      it.add({
        itemId: item.id, id: `item:${item.id}`, pos: new THREE.Vector3(item.x, 0.62, item.z), cone: 0.9, info,
        label: () => {
          const i = info();
          if (i.empty) return i.lit ? 'Plant a seed' : '';
          if (i.mature) return 'Harvest';
          return this.state.canWater(item.id).ok || i.need === 'water' ? `Water (${this.state.data.can.charges} left)` : '';
        },
        altLabel: () => 'Move pot',
        act: () => this.usePot(item),
      });
    }
  }

  target(name) {
    const m = /^item:(\d+)$/.exec(name);
    const item = m ? this.state.item(Number(m[1])) : name === 'bench' && this.state.placed.find((p) => p.type === 'bench');
    return item ? new THREE.Vector3(item.x, item.type === 'light' ? 1.3 : 0.9, item.z) : this.targets[name] ?? this.targets.room;
  }

  setupInput(canvas) {
    this.input.onLockLost = () => this.pause(); // the browser eats Esc while the mouse is captured
    this.input.onKey = (code, e) => {
      this.sound.wake();
      if (this.mode === 'title') return;
      if (code === 'Escape') {
        // Some browsers release the mouse and also send the key. Don't let one press pause and unpause.
        if (performance.now() - this.input.lostAt < 300) return;
        if (this.mode === 'pause') this.play();
        else if (this.panels.open) this.closePanel();
        else if (this.builder.on) { if (this.placement.active) this.placement.stop(); else this.stopBuilding(); }
        else this.pause();
        return;
      }
      if (this.mode !== 'play') return;
      if (this.builder.on) { this.buildingKey(code, e); return; }
      if (code === 'Tab') {
        if (this.panels.kind === 'inventory') this.closePanel();
        else if (!this.panels.open) this.openPanel(() => this.panels.inventory());
        return;
      }
      if (this.panels.open) { this.panels.key(code); return; }
      if (code === 'KeyP' && !this.actions.busy && !this.asleep) {
        this.placement.stop();
        this.sound.play('click');
        this.openPanel(() => this.phone.open(this.state.orders.offers.length ? 'orders' : this.phone.tab));
        return;
      }
      if (this.actions.busy || this.asleep) return;
      if (this.placement.active) { this.placingKey(code); return; }
      if (code === 'KeyB') { this.startBuilding(); return; }
      const hit = this.interactions.current;
      if (code === 'KeyE' && hit?.label()) hit.act();
      if (code === 'KeyF' && hit?.itemId) this.startPlacing(this.state.item(hit.itemId).type, hit.itemId);
    };
    this.input.onKeyUp = (code) => { if (this.panels.open) this.panels.keyUp(code); };
    canvas.addEventListener('click', () => { this.sound.wake(); if (this.mode !== 'play' || this.panels.open || this.builder.on) return; if (this.input.locked && this.placement.active) this.putDown(); this.input.lock(); });
    addEventListener('pointerdown', () => this.sound.wake());
  }

  // ---- Modes ----
  play() {
    this.mode = 'play';
    this.governor.reset();
    this.panels.clear();
    this.input.clear();
    this.input.lock();
    document.body.classList.add('playing');
    if (this.welcome) { this.hud.toast(this.welcome, 'gain', 9000); this.welcome = null; }
  }

  pause() {
    if (this.mode !== 'play') return;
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
    this.hud.resetMoney();
    const { door } = this.city.apartment;
    door.open = false;
    door.collider.enabled = true;
    this.player.place(APARTMENT.spawn);
    this.play();
    this.save();
  }

  /** Drop whatever is being carried or animated. Nothing in the save has changed yet, so nothing is lost. */
  stopHands() { this.actions.clear(); this.placement.stop(); this.builder.dispose(); }

  // ---- Building view ----
  get atHome() { const [c, r] = this.state.plan.cellAt(this.player.x, this.player.z); return this.state.plan.inside(c, r); }

  startBuilding() {
    if (this.builder.on || this.asleep || this.actions.busy) return;
    if (!this.atHome) { this.refuse({ reason: 'You can only rearrange a place while you are in it' }); return; }
    this.placement.stop();
    this.input.clear();
    this.input.unlock();
    this.builder.enter();
    this.sound.play('click');
  }

  stopBuilding() {
    this.placement.stop();
    this.builder.dispose();
    this.input.clear();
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

  openPanel(show) { this.input.clear(); this.input.unlock(); show(); }

  closePanel() {
    this.panels.clear();
    this.input.clear();
    this.input.lock();
  }

  // ---- Actions the UI triggers ----
  refuse(result) { this.sound.play('deny'); this.hud.toast(result.reason); }

  buy(item, count) {
    // Buying an upgrade puts the next, dearer one under the mouse. The second half of a double-click shouldn't buy that too.
    const oneOff = item.left === 1;
    if (oneOff && this.bought?.id === item.id && performance.now() - this.bought.at < 500) return;
    const r = this.state.buy(item.id, count);
    if (!r.ok) { this.refuse(r); return; }
    this.bought = { id: item.id, at: performance.now() };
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
    // Keep placing pots while there's a slot for them: saves a trip back to the inventory.
    if (type === 'pot' && !id && this.state.data.pots && this.state.lights.some((l) => this.state.freeSlots(l).length)) this.placement.start('pot');
  }

  usePot(pot) {
    const i = this.state.plantInfo(pot);
    if (i.empty) { this.openPanel(() => this.talks.seeds(pot)); return; }
    const top = new THREE.Vector3(pot.x, 0.15 + POT_TOP + 0.1, pot.z);
    if (i.mature) {
      const count = STRAINS[i.strain].yield + (i.perfect ? 1 : 0);
      this.actions.harvest(pot.id, top, i.strain, count, () => {
        const r = this.state.harvest(pot.id);
        if (!r.ok) { this.refuse(r); return; }
        this.sound.play('collect');
        this.hud.toast(`+${r.count} ${STRAINS[r.strain].name} buds${r.bonus ? ' (1 bonus for good care)' : ''}`, 'gain');
      });
      return;
    }
    const can = this.state.canWater(pot.id);
    if (!can.ok) { this.refuse(can); return; }
    this.actions.water(top, this.state.data.can.level, () => this.state.water(pot.id)); // may ripen mid-pour, which is fine
  }

  plant(pot, strain) {
    const r = this.state.plant(pot.id, strain);
    if (!r.ok) { this.refuse(r); return; }
    this.sound.play('dig');
    this.hud.toast(`Planted ${STRAINS[strain].name}. Now water it.`, 'gain');
    this.closePanel();
  }

  fillCan(from = this.targets.sink) {
    if (this.state.data.can.charges >= this.state.can.charges) { this.hud.toast('The can is already full.'); return; }
    this.actions.fill(from, this.state.data.can.level, () => { this.state.fillCan(); this.sound.play('collect'); });
  }

  sell(id, cart) {
    if (this.actions.busy) return; // a second click on the same button
    const q = this.state.quote(id, cart);
    const npc = this.npcs[id];
    this.panels.clear(); // stay unlocked: the receipt opens in a moment
    npc.greet();
    this.actions.trade(npc.focus, q.lines[0], () => {
      const r = this.state.sell(id, cart, q);
      if (!r.ok) { this.refuse(r); this.closePanel(); return; }
      this.panels.receipt(npc.name, r);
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
    this.actions.trade(this.doors.list[order.who].slot, bill.lines[0], () => {
      const r = orders.deliver(order.id, more, bill);
      if (!r.ok) { this.refuse(r); this.closePanel(); return; }
      this.panels.receipt(name, r, thanks[(this.state.data.clients[order.who].done - 1) % thanks.length]);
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
    this.fade.classList.add('on');
    this.closePanel();
    this.asleep = true;
    setTimeout(() => {
      this.state.sleep();
      this.asleep = false;
      this.fade.classList.remove('on');
      this.hud.toast(`Day ${this.state.data.clock.day}. Shift starts.`);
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
    if (key === 'quality') { this.settings.auto = null; this.eased = null; }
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
    this.greenhouse.onSync = () => wear(this.scene, this.gfx.look);
    this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    this.resize();
  }

  resize() {
    const dpr = Math.min(devicePixelRatio, this.gfx.cap);
    this.renderer.setPixelRatio(Math.min(dpr * this.gfx.resolution, 2));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.pipeline.configure(this.gfx);
    this.effects.configure(this.gfx, this.renderer.domElement.height);
    this.stale = true;
    if (this.mode === 'title') this.warmUp();
  }

  makeMarker() {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), new THREE.MeshBasicMaterial({ color: '#ffc145', fog: false, depthTest: false, transparent: true, opacity: 0.9 }));
    m.scale.y = 1.5;
    m.renderOrder = 10;
    this.scene.add(m);
    return m;
  }

  // ---- Loop ----
  frame(now) {
    // Nothing moves behind the menus, so nothing needs drawing: the last picture stays up until something changes it
    const still = (this.mode === 'title' && !this.settings.scenery) || (this.mode === 'pause' && !this.stale);
    if (still) { this.last = now; this.meter.skip(); return; }
    if (this.settings.limit && now - this.last < 1000 / this.settings.limit - 3) return;
    this.stale = false;
    this.meter.begin(now);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.mode === 'play') this.step(dt);
    else if (this.mode === 'title') this.titleCamera(now / 1000);
    const title = this.mode === 'title';
    const minutes = title ? 18.35 * 60 : this.state.data.clock.minutes;
    if (title !== this.wasTitle || this.asleep) { this.weather.first = true; this.pipeline.cut = true; }
    this.wasTitle = title;
    this.weather.update(title ? 'clear' : this.settings.weather, this.state.data.clock.day, minutes, this.mode === 'pause' ? 0 : dt);
    this.sky.update(minutes, this.camera.position, dt, this.weather);
    if (this.mode !== 'pause') for (const n of Object.values(this.npcs)) n.update(dt, this.mode === 'play' ? this.player : { x: 99, z: 99 });
    if (this.mode === 'play') this.actions.update(dt);
    this.doors.update(this.state.orders, now / 1000);
    this.zones.update(this.mode === 'pause' ? 0 : dt, this.placement.active, this.builder.on);
    this.city.apartment.door.update(dt);
    this.greenhouse.update(this.mode === 'pause' ? 0 : dt, this.placement.active?.id ?? null, this.actions.current?.shake ?? null);
    const near = Math.min(9, ...this.state.lights.map((l) => Math.hypot(this.player.x - l.x, this.player.z - l.z)));
    this.sound.setHum(this.mode === 'play' ? 1 - near / 9 : 0);
    this.city.pigeons.update(this.mode === 'pause' ? 0 : dt, this.mode === 'play' ? this.player : { x: 99, z: 99 }, () => this.sound.play('flap'));
    // Shadows move slowly enough that redrawing them every other frame can't be seen, and it halves their cost.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = (this.tickTock = !this.tickTock);
    // The shop and inventory cover the view, so the street behind them can tick over slowly
    const covered = this.mode === 'play' && (this.panels.kind === 'shop' || this.panels.kind === 'inventory');
    if (!covered || now - this.drawn > 120) { this.drawn = now; this.meter.startDraw(); this.draw(minutes, dt); this.meter.endDraw(); }
    this.watchSpeed(now, covered);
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
    for (const n of Object.values(this.npcs)) n.dressFor(this.camera.position, this.gfx.look === 'simple', { simple: 0, normal: 5 }[this.gfx.look] ?? 16);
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
      for (const o of [m, m.userData.depth]) if (o) sight.add(o, at, { box: boxes[m.name], lite: m.userData.lite, ground: zone.startsWith('ground'), fine });
    }
    for (const n of Object.values(this.npcs)) {
      const box = new THREE.Box3();
      const { position: p } = n.model.root;
      sight.add(n.model.root, n.id === 'pilar' ? 'shop' : 'out', { box: () => box.set(box.min.set(p.x - 0.8, p.y, p.z - 0.8), box.max.set(p.x + 0.8, p.y + 2.1, p.z + 0.8)), moves: true });
    }
    for (const c of this.sky.clouds.children) sight.add(c, 'out', { box: new THREE.Box3(new THREE.Vector3(-150, 25, -150), new THREE.Vector3(150, 70, 150)) });
    sight.add(this.city.pigeons.mesh, 'out', { box: new THREE.Box3(new THREE.Vector3(-46, 0, -12), new THREE.Vector3(10, 14, 32)), moves: true, fine: true });
    // Signs, posters and the like: each is one small thing in one place
    for (const o of this.scene.children) {
      if (!o.isMesh || o.name === 'pane' || o.isInstancedMesh || !o.frustumCulled || o === this.marker) continue;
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
    const next = below(this.gfx.name);
    if (this.gfx.picked && verdict === 'slow') {
      if (!this.hinted && next) { this.hinted = true; this.hud.toast('Running slow? Press Esc, then Graphics, and try a lower preset.'); }
      this.governor.reset();
      return;
    }
    this.governor.reset();
    if (!next) return;
    if (this.gfx.picked) this.eased = next; // for this visit only: your setting stays saved
    else { this.settings.auto = next; saveSettings(this.settings); }
    this.hud.toast(`Graphics lowered to ${NAMES[next]} to keep things moving. Change it under Esc, Graphics.`, '', 6000);
    this.applyQuality();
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
  }

  lostGraphics() {
    if (this.mode === 'play') this.save();
    this.renderer.setAnimationLoop(null);
    this.settings.auto = below(this.gfx.name) ?? 'basic';
    saveSettings(this.settings);
    this.panels.lost();
  }

  step(dt) {
    const free = !this.panels.open && !this.asleep && !this.actions.busy && !this.builder.on;
    const [dx, dy] = this.input.takeLook();
    if (free) this.player.look(dx, dy, this.settings.sensitivity);
    this.state.tick(dt);
    this.player.update(dt, free);
    if (this.builder.on) this.builder.update(dt);
    this.camera.updateMatrixWorld();
    this.panels.frame?.(dt);

    this.placement.update();
    const carrying = this.placement.active;
    if (this.builder.on) this.bar.update();
    this.hud.setCarry(free ? carrying : null);
    const hit = free && !carrying ? this.interactions.update() : null;
    if (!hit) this.interactions.current = null;
    this.hud.setPrompt(hit ? { main: hit.label(), alt: hit.altLabel?.(), plant: hit.info?.() } : {});
    this.hud.lookHint.classList.toggle('on', free && !this.input.locked);

    const away = this.player.z > -8 || this.player.x > -18;
    const goal = this.state.objective(away);
    const pos = this.target(goal.target);
    const dist = Math.hypot(pos.x - this.player.x, pos.z - this.player.z);
    this.hud.update(this.state, dist, goal);
    this.marker.visible = dist > 3.2 && !this.builder.on;
    this.marker.position.set(pos.x, pos.y + 1 + Math.sin(performance.now() / 400) * 0.08, pos.z);
    this.marker.rotation.y += dt * 1.6;
    this.marker.scale.set(1, 1.5, 1).multiplyScalar(1 + dist * 0.035);

    this.sinceSave += dt;
    if (this.sinceSave > AUTOSAVE) this.save();
  }

  titleCamera(t) {
    this.marker.visible = false;
    const a = Math.sin(t * 0.06) * 0.22;
    this.camera.position.set(18 + Math.sin(a) * 4, 5.2, 7.2);
    this.camera.rotation.set(-0.05, 1.12 + a * 0.35, 0);
  }
}
