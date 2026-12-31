// Handing over bags and taking the cash. The game state only changes when one finishes, so
// quitting halfway through never loses or duplicates anything.
import * as THREE from 'three';
import { model, bagParts, cashParts } from '../world/growmodels.js';

const ease = (t) => t * t * (3 - 2 * t);
const hump = (t) => Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
const v = new THREE.Vector3();

export class Actions {
  constructor(scene, camera, sound, dressUp) {
    Object.assign(this, { scene, camera, sound, dressUp, current: null, props: new Map() });
    this.prop('cash'); this.prop('porch:plain'); // here from the start, so their shaders are compiled along with everything else
  }

  get busy() { return !!this.current; }

  /** Bags and cash are made once and kept, out of sight, for the next deal. */
  prop(key) {
    if (!this.props.has(key)) {
      const [strain, grade] = key.split(':');
      const o = grade ? model(bagParts, strain, grade === 'crisp') : model(cashParts);
      o.scale.setScalar(grade ? 1.3 : 1.4);
      o.visible = false;
      o.traverse((m) => { m.frustumCulled = false; });
      this.scene.add(o);
      this.props.set(key, o);
    }
    const o = this.props.get(key);
    this.dressUp(o);
    return o;
  }

  run(seconds, frame, done, props = []) {
    this.clear(); // never leave an earlier one's props hanging in the air
    this.current = { t: 0, seconds, frame, done, props, cues: new Set() };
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
    for (const p of c?.props ?? []) p.visible = false;
  }

  update(dt) {
    const c = this.current;
    if (!c) return;
    c.t = Math.min(1, c.t + dt / c.seconds);
    c.frame(c.t, dt);
    if (c.t >= 1) { this.clear(); c.done(); }
  }

  /** Bags go one way, cash comes back. */
  trade(focus, { strain, grade }, done) {
    const bag = this.prop(`${strain}:${grade}`);
    const cash = this.prop('cash');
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
    }, done, [bag, cash]);
  }
}
