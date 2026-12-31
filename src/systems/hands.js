// Your hands on screen: whatever hotbar slot is picked, held properly. Models come from blender/hands.py, made around the grip.
import * as THREE from 'three';
import { model, seedParts, bagParts, baggieParts, budCluster, potParts, lightParts } from '../world/growmodels.js';
import { describe } from '../core/hotbar.js';

// Drawn a third of the size and a third of the distance, which looks identical but can't poke through a wall you walk up to
const NEAR = 0.34;
const REST = new THREE.Vector3(0.27, -0.25, -0.56);
const LOW = new THREE.Vector3(0.3, -0.62, -0.5);
const ease = (t) => t * t * (3 - 2 * t);

/** Draw something in front of the room without shrinking it: its own depth still sorts itself out, but nothing in the room can cut through it. */
const nearer = (renderer) => renderer.getContext().depthRange(0, 0.12);
const asBefore = (renderer) => renderer.getContext().depthRange(0, 1);
export function upFront(o) { o.traverse((m) => { if (m.isMesh) Object.assign(m, { onBeforeRender: nearer, onAfterRender: asBefore }); }); return o; }

export class Hands {
  /** parts: from the city model. dressUp: puts new models on the current graphics preset's materials. */
  constructor(camera, parts, furniture, dressUp) {
    Object.assign(this, { parts, furniture, dressUp, key: null, wanted: null, up: 0, t: 0, sway: 0 });
    this.root = new THREE.Group();
    this.root.name = 'effects'; // not in reflections
    this.root.scale.setScalar(NEAR);
    this.right = new THREE.Group();
    this.root.add(this.right);
    camera.add(this.root);
  }

  part(name) {
    const g = new THREE.Group();
    for (const m of this.parts[name]) { const o = m.clone(); o.castShadow = o.receiveShadow = false; g.add(o); }
    return g;
  }

  /** kind: 'grip' (a fist round a handle) or 'palm' (flat). Made as a right hand; mirrored for the left. */
  hand(kind, left = false) {
    const g = new THREE.Group();
    const h = this.part(kind);
    h.scale.x = left ? -1 : 1;
    g.add(h);
    g.name = 'effects';
    this.dressUp(g);
    return g;
  }

  canSize(level) { return [1, 1.18, 1.24][level]; }
  /** Where water leaves the can, measured from the handle. Same sums as can() in blender/hands.py. */
  rose(level) { const s = this.canSize(level); return new THREE.Vector3(0, 0.1 * s + 0.02, -0.372 * s - 0.022); }

  can(level) { const g = this.hand('grip'); const c = this.part(`can${level}`); g.add(c); this.dressUp(c); return g; }

  scissors() {
    const g = this.hand('grip');
    const tool = new THREE.Group();
    const [a, b] = [this.part('bladea'), this.part('bladeb')];
    tool.add(a, b);
    tool.position.set(0, 0.002, -0.062);
    g.add(tool);
    g.open = (k) => { a.rotation.x = k * 0.32; b.rotation.x = -k * 0.32; };
    g.open(0.4);
    this.dressUp(tool);
    return g;
  }

  /** The tools on their own, for the hotbar's pictures. */
  pictures() {
    const scissors = new THREE.Group();
    const [a, b] = [this.part('bladea'), this.part('bladeb')];
    a.rotation.x = 0.3; b.rotation.x = -0.3;
    scissors.add(a, b);
    scissors.rotation.set(0, -1.07, 0.42);
    return { scissors, ...Object.fromEntries([0, 1, 2].map((l) => { const g = this.part(`can${l}`); g.rotation.y = 2.2; return [`can:${l}`, g]; })) };
  }

  /** Something resting on an open palm, scaled to be holdable. */
  onPalm(thing, size, tilt = 0, own = true) {
    const g = this.hand('palm');
    if (own) { g.userData.own = []; thing.traverse((o) => { if (o.geometry) g.userData.own.push(o.geometry); }); }
    const box = new THREE.Box3().setFromObject(thing);
    const s = size / Math.max(...box.getSize(new THREE.Vector3()).toArray());
    thing.scale.multiplyScalar(s);
    thing.position.set(0, -0.018 - box.min.y * s, 0);
    thing.rotation.set(tilt, 0.35, 0);
    thing.traverse((o) => { o.castShadow = o.receiveShadow = false; });
    g.add(thing);
    this.dressUp(thing);
    return g;
  }

  build(id, state) {
    const [kind, strain, grade] = id.split(':');
    if (kind === 'can') return this.can(state.data.can.level);
    if (kind === 'scissors') return this.scissors();
    if (kind === 'seed') return this.onPalm(model(seedParts, strain), 0.17, -0.25);
    if (kind === 'bag') return this.onPalm(model(bagParts, strain, grade === 'crisp'), 0.17, -0.2);
    if (kind === 'baggies') return this.onPalm(model(baggieParts), 0.16, -0.25);
    if (kind === 'bud') return this.onPalm(model((b) => { budCluster(b, -0.05, 0, 0, 0.07, strain); budCluster(b, 0.06, 0, 0.03, 0.06, strain); }), 0.17);
    if (kind === 'pot') return this.onPalm(model(potParts), 0.17);
    if (kind === 'light') return this.onPalm(model(lightParts), 0.24);
    return this.onPalm(this.furniture[kind](), 0.2, 0, false);
  }

  /** id: what the hotbar says you hold, or null for empty hands. away: put everything down for now. moving: 0 to 1. */
  update(dt, state, id, away, moving) {
    this.t += dt * (1 + moving * 1.6);
    this.sway += (moving - this.sway) * Math.min(1, dt * 8);
    const want = away || !id ? null : describe(state.data, id).icon;
    if (want !== this.key) {
      this.up = Math.max(0, this.up - dt * 7);
      if (this.up === 0) {
        this.right.children[0]?.userData.own?.forEach((geo) => geo.dispose());
        this.right.clear();
        this.key = want;
        if (want) this.right.add(this.build(id, state));
      }
    } else if (want) this.up = Math.min(1, this.up + dt * 5);
    this.root.visible = !!this.key;
    if (!this.key) return;
    const s = this.sway;
    this.right.position.lerpVectors(LOW, REST, ease(this.up));
    this.right.position.x += Math.cos(this.t * 4.4) * 0.012 * s;
    this.right.position.y += Math.abs(Math.sin(this.t * 4.4)) * -0.018 * s + Math.sin(this.t * 1.5) * 0.004;
    this.right.rotation.set(-0.08, 0.16, 0.05 * Math.sin(this.t * 4.4) * s);
  }
}
