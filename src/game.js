// Wires everything together and runs the loop.
import * as THREE from 'three';
import { GameState } from './core/state.js';
import { loadGame, saveGame, loadSettings, saveSettings } from './core/save.js';
import { Input } from './core/input.js';
import { Sound } from './core/audio.js';
import { buildCity } from './world/city.js';
import { APARTMENT, CondenserModel } from './world/apartment.js';
import { Sky } from './world/sky.js';
import { NPC } from './entities/npc.js';
import { Player, RADIUS } from './entities/player.js';
import { Interactions } from './systems/interaction.js';
import { Conversations } from './systems/conversations.js';
import { Hud } from './ui/hud.js';
import { Panels } from './ui/panels.js';
import { el } from './ui/dom.js';
import { QUALITY } from './config.js';

const AUTOSAVE = 20;

export class Game {
  constructor(canvas, ui) {
    this.settings = loadSettings();
    const saved = loadGame();
    this.state = new GameState(saved ?? undefined);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.08, 260);

    this.input = new Input(canvas);
    this.sound = new Sound(this.settings.volume);
    this.city = buildCity(this.scene);
    this.sky = new Sky(this.scene, this.city);
    this.condenser = new CondenserModel(this.city.apartment.stationPos);
    this.scene.add(this.condenser.group);
    this.npcs = Object.fromEntries(['dez', 'pilar', 'vern'].map((id) => [id, new NPC(id, this.scene, this.city.colliders)]));
    this.player = new Player(this.camera, this.input, this.city.colliders);
    this.player.onStep = () => this.sound.play('step');

    this.fade = el('div.fade');
    ui.append(this.fade);
    this.hud = new Hud(ui);
    this.panels = new Panels(ui, this);
    this.talks = new Conversations(this);
    this.marker = this.makeMarker();
    this.setupInteractions();
    this.setupInput(canvas);
    this.bindState();

    this.mode = 'title'; // title | play | pause
    this.sinceSave = 0;
    this.player.place(this.state.data.player ?? APARTMENT.spawn);
    this.applyQuality();
    this.resize();
    addEventListener('resize', () => this.resize());
    addEventListener('visibilitychange', () => { if (document.hidden) { if (this.mode === 'play') this.save(); this.pause(); } });
    addEventListener('pagehide', () => { if (this.mode !== 'title') this.save(); });

    this.toTitle(!!saved);
    this.last = performance.now();
    this.renderer.setAnimationLoop((now) => this.frame(now));
  }

  bindState() {
    this.state.addEventListener('batch-ready', () => {
      if (this.panels.kind !== 'station') this.hud.toast('The condenser is done', 'gain');
      this.sound.play('ready');
    });
    this.state.addEventListener('change', () => { if (this.mode === 'play') this.save(); });
  }

  setupInteractions() {
    const { colliders, apartment } = this.city;
    const it = (this.interactions = new Interactions(this.camera, colliders));
    const { door, stationPos } = apartment;
    it.add({
      id: 'station', pos: stationPos.clone().add(new THREE.Vector3(0, 0.45, 0)), cone: 0.8,
      label: () => ({ idle: 'Use condenser', tuning: 'Use condenser', running: 'Check condenser', ready: 'Collect jars' })[this.state.data.station.status],
      act: () => (this.state.data.station.status === 'ready' ? this.collect(false) : this.openPanel(() => this.panels.station())),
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
    it.add({ id: 'bed', pos: new THREE.Vector3(-26.3, 0.85, -13.4), cone: 0.84, label: () => 'Sleep', act: () => this.openPanel(() => this.talks.bed()) });
    for (const npc of Object.values(this.npcs)) {
      it.add({
        id: npc.id, pos: npc.focus, reach: npc.id === 'pilar' ? 4 : 3, // she's behind a counter
        cone: 0.88, label: () => `Talk to ${npc.name}`,
        act: () => { npc.greet(); this.openPanel(() => this.talks.talk(npc.id)); },
      });
    }
    this.targets = { station: stationPos, dez: this.npcs.dez.focus, pilar: this.npcs.pilar.focus };
  }

  setupInput(canvas) {
    this.input.onLockLost = () => this.pause(); // the browser eats Esc while the mouse is captured
    this.input.onKey = (code) => {
      this.sound.wake();
      if (this.mode === 'title') return;
      if (code === 'Escape') {
        // Some browsers release the mouse and also send the key. Don't let one press pause and unpause.
        if (performance.now() - this.input.lostAt < 300) return;
        if (this.mode === 'pause') this.play();
        else if (this.panels.open) this.closePanel();
        else this.pause();
        return;
      }
      if (this.mode !== 'play') return;
      if (code === 'Tab') {
        if (this.panels.kind === 'inventory') this.closePanel();
        else if (!this.panels.open) this.openPanel(() => this.panels.inventory());
        return;
      }
      if (this.panels.open) { this.panels.key(code); return; }
      if (code === 'KeyE') this.interactions.current?.act();
    };
    canvas.addEventListener('click', () => { this.sound.wake(); if (this.mode === 'play' && !this.panels.open) this.input.lock(); });
    addEventListener('pointerdown', () => this.sound.wake());
  }

  // ---- Modes ----
  play() {
    this.mode = 'play';
    this.panels.clear();
    this.input.clear();
    this.input.lock();
    document.body.classList.add('playing');
  }

  pause() {
    if (this.mode !== 'play') return;
    this.panels.clear(); // leaving a tune half-done counts as walking away
    this.mode = 'pause';
    this.input.unlock();
    this.panels.pause();
  }

  toTitle(hasSave) {
    if (this.mode !== 'title') { this.save(); hasSave = true; }
    this.mode = 'title';
    document.body.classList.remove('playing');
    this.panels.title(hasSave);
  }

  newGame() {
    this.state.data = new GameState().data;
    this.hud.resetMoney();
    const { door } = this.city.apartment;
    door.open = false;
    door.collider.enabled = true;
    this.player.place(APARTMENT.spawn);
    this.play();
    this.save();
  }

  openPanel(show) { this.input.clear(); this.input.unlock(); show(); }

  closePanel() {
    this.panels.clear();
    this.input.clear();
    this.input.lock();
  }

  // ---- Actions the UI triggers ----
  startBatch() {
    if (!this.state.startBatch().ok) { this.sound.play('deny'); return; }
    this.sound.play('click');
    this.panels.tuning();
  }

  collect(refresh = true) {
    const r = this.state.collect();
    if (!r.ok) return;
    this.sound.play('collect');
    this.hud.toast(`+${r.batch} ${QUALITY[r.quality].name}`, 'gain');
    if (refresh) this.panels.station();
  }

  upgrade() {
    const r = this.state.upgradeStation();
    if (!r.ok) { this.sound.play('deny'); return; }
    this.sound.play('upgrade');
    this.hud.toast(`Installed: ${r.name}`, 'gain');
    this.panels.station();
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
    return saveGame(this.state.data);
  }

  setSetting(key, value) {
    this.settings[key] = value;
    saveSettings(this.settings);
    if (key === 'volume') this.sound.setVolume(value);
    if (key === 'quality') { this.applyQuality(); this.resize(); }
  }

  applyQuality() {
    const high = this.settings.quality === 'high';
    this.renderer.shadowMap.enabled = high;
    this.sky.key.castShadow = high;
    this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }

  resize() {
    this.renderer.setPixelRatio(this.settings.quality === 'high' ? Math.min(devicePixelRatio, 2) : Math.min(devicePixelRatio, 1) * 0.75);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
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
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.mode === 'play') this.step(dt);
    else if (this.mode === 'title') this.titleCamera(now / 1000);
    this.sky.update(this.mode === 'title' ? 18.35 * 60 : this.state.data.clock.minutes, this.camera.position, dt);
    if (this.mode !== 'pause') for (const n of Object.values(this.npcs)) n.update(dt, this.mode === 'play' ? this.player : { x: 99, z: 99 });
    this.city.apartment.door.update(dt);
    const st = this.state.data.station;
    this.condenser.setLevel(st.level);
    this.condenser.update(this.mode === 'pause' ? 0 : dt, st, QUALITY[st.quality]?.color);
    const near = Math.hypot(this.player.x - this.targets.station.x, this.player.z - this.targets.station.z);
    this.sound.setHum(this.mode === 'play' && st.status === 'running' ? Math.max(0, 1 - near / 9) : 0);
    this.renderer.render(this.scene, this.camera);
  }

  step(dt) {
    const free = !this.panels.open && !this.asleep;
    const [dx, dy] = this.input.takeLook();
    if (free) this.player.look(dx, dy, this.settings.sensitivity);
    this.state.tick(dt);
    this.player.update(dt, free);
    this.camera.updateMatrixWorld();
    this.panels.frame?.(dt);

    const hit = free ? this.interactions.update() : null;
    if (!free) this.interactions.current = null;
    this.hud.setPrompt(hit?.label());
    this.hud.lookHint.classList.toggle('on', free && !this.input.locked);

    const pos = this.targets[this.state.objective().target];
    const dist = Math.hypot(pos.x - this.player.x, pos.z - this.player.z);
    this.hud.update(this.state, dist);
    this.marker.visible = dist > 2.5;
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
