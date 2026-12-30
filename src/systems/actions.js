// Short hands-on animations. The game state only changes when one finishes, so
// quitting halfway through never loses or duplicates anything.
import * as THREE from 'three';
import { model, canParts, scissorParts, bagParts, cashParts, budCluster } from '../world/growmodels.js';

const ease = (t) => t * t * (3 - 2 * t);
const hump = (t) => Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
const v = new THREE.Vector3();
const HAND = new THREE.Vector3(0.22, -0.24, -0.55);

export class Actions {
  constructor(scene, camera, sound) {
    Object.assign(this, { scene, camera, sound, current: null });
    this.hand = new THREE.Group();
    this.hand.position.copy(HAND);
    camera.add(this.hand);
    const dropGeo = new THREE.IcosahedronGeometry(0.014, 0);
    const dropMat = new THREE.MeshBasicMaterial({ color: '#7cc6ff' });
    this.drops = Array.from({ length: 16 }, () => { const d = new THREE.Mesh(dropGeo, dropMat); d.visible = false; scene.add(d); return d; });
  }

  get busy() { return !!this.current; }

  run(seconds, frame, done, props = [], shake = null) {
    this.clear(); // never leave an earlier one's props hanging in the air
    this.current = { t: 0, seconds, frame, done, props, shake, cues: new Set() };
    for (const p of props) (p.held ? this.hand : this.scene).add(p.obj);
    frame(0, 0);
  }

  /** Play a sound once when progress passes `at`. */
  cue(at, t, name) {
    const c = this.current;
    const key = `${name}${at}`;
    if (c && t >= at && !c.cues.has(key)) { c.cues.add(key); this.sound.play(name); }
  }

  clear() {
    const c = this.current;
    this.current = null;
    for (const p of c?.props ?? []) { p.obj.removeFromParent(); p.obj.traverse((o) => o.geometry?.dispose()); }
    for (const d of this.drops) d.visible = false;
  }

  update(dt) {
    const c = this.current;
    if (!c) return;
    c.t = Math.min(1, c.t + dt / c.seconds);
    c.frame(c.t, dt);
    if (c.t >= 1) { this.clear(); c.done(); }
  }

  water(target, level, done) {
    const can = model(canParts, level);
    this.run(1, (t) => {
      const up = ease(Math.min(1, t * 4)) * (1 - ease(Math.max(0, t * 5 - 4)));
      can.position.set(-0.08 * up, -0.2 + up * 0.24, -0.12 * up);
      can.rotation.set(-0.75 * hump(t * 1.1 - 0.05), 0.35, 0);
      const from = can.localToWorld(v.set(0, 0.22, -0.3)).clone();
      this.drops.forEach((d, i) => {
        const p = (t * 3.2 + i / 16) % 1;
        d.visible = t > 0.2 && t < 0.82;
        d.position.lerpVectors(from, target, p);
        d.position.x += Math.sin(i * 7) * 0.07 * p;
        d.position.z += Math.cos(i * 5) * 0.07 * p;
        d.position.y += hump(p) * 0.08;
      });
      this.cue(0.2, t, 'pour');
    }, done, [{ obj: can, held: true }]);
  }

  fill(sink, level, done) {
    const can = model(canParts, level);
    this.run(0.9, (t) => {
      const up = ease(Math.min(1, t * 4)) * (1 - ease(Math.max(0, t * 5 - 4)));
      can.position.set(-0.12, -0.2 + up * 0.2, -0.1);
      can.rotation.set(0, 0.5, Math.sin(t * 30) * 0.02);
      this.drops.forEach((d, i) => {
        const p = (t * 3 + i / 16) % 1;
        d.visible = t > 0.15 && t < 0.85;
        d.position.set(sink.x, sink.y + 0.18 - p * 0.24, sink.z + 0.1);
      });
      this.cue(0.15, t, 'pour');
    }, done, [{ obj: can, held: true }]);
  }

  harvest(id, from, strain, count, done) {
    const scissors = model(scissorParts);
    const buds = Array.from({ length: count }, () => ({ obj: model((b) => budCluster(b, 0, 0, 0, 0.075, strain)) }));
    const shake = { id, amount: 1 };
    const spots = buds.map((_, i) => new THREE.Vector3(Math.cos(i * 2.2) * 0.14, 0.32 + (i % 3) * 0.14, Math.sin(i * 2.2) * 0.14).add(from));
    this.run(1.5, (t) => {
      const up = ease(Math.min(1, t * 5)) * (1 - ease(Math.max(0, t * 5 - 3.4)));
      scissors.position.set(-0.14 * up, -0.16 + up * 0.22, -0.16 * up);
      scissors.rotation.set(0.35, 0.35 + Math.sin(t * 40) * 0.09, 0);
      shake.amount = 1 - t;
      const pocket = this.camera.localToWorld(v.set(0.1, -0.5, -0.35)).clone();
      buds.forEach(({ obj }, i) => {
        const p = THREE.MathUtils.clamp((t - 0.15 - (i / count) * 0.4) / 0.42, 0, 1);
        obj.visible = p > 0 && p < 1;
        obj.position.lerpVectors(spots[i], pocket, ease(p));
        obj.position.y += hump(p) * 0.35;
        obj.rotation.set(p * 5, p * 7 + i, 0);
        this.cue(0.16 + (i / count) * 0.4, t, 'snip');
      });
    }, done, [{ obj: scissors, held: true }, ...buds], shake);
  }

  /** Bags go one way, cash comes back. */
  trade(focus, { strain, grade }, done) {
    const bag = model(bagParts, strain, grade === 'crisp');
    const cash = model(cashParts);
    bag.scale.setScalar(1.3);
    cash.scale.setScalar(1.4);
    const them = new THREE.Vector3().copy(focus);
    them.y -= 0.42;
    them.lerp(this.camera.position, 0.22);
    them.y = Math.min(them.y, focus.y - 0.3);
    this.run(1.5, (t) => {
      const me = this.camera.localToWorld(v.set(0.16, -0.3, -0.5)).clone();
      const a = THREE.MathUtils.clamp(t / 0.45, 0, 1);
      const b = THREE.MathUtils.clamp((t - 0.5) / 0.42, 0, 1);
      bag.visible = a < 1;
      bag.position.lerpVectors(me, them, ease(a));
      bag.position.y += hump(a) * 0.16;
      bag.rotation.set(0, this.camera.rotation.y + a * 6.28, 0);
      cash.visible = b > 0 && b < 1;
      cash.position.lerpVectors(them, me, ease(b));
      cash.position.y += hump(b) * 0.16;
      cash.rotation.set(0.9, this.camera.rotation.y + b * 6.28, 0);
      this.cue(0.02, t, 'click');
      this.cue(0.9, t, 'cash');
    }, done, [{ obj: bag }, { obj: cash }]);
  }
}
