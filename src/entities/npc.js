// The neighbours. Modelled, textured, rigged and animated in Blender (see blender/people.py).
import * as THREE from 'three';
import { dress } from '../render/surfaces.js';
import { plainOf } from '../render/simple.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

export const PEOPLE = {
  dez: { name: 'Dez', x: 0.2, z: 13.2, face: Math.PI, y: 0.18 },
  pilar: { name: 'Pilar', x: 4.1, z: -12.6, face: -Math.PI / 2, y: 0.16 },
  vern: { name: 'Vern', x: -18.05, z: 22.3, face: Math.PI, y: 0.15, sits: true },
};

/** Soft patch of shade that pins someone to the floor, whatever the shadow setting. */
let blob;
function contactShade(size) {
  if (!blob) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, 'rgb(0 0 0 / .62)'); r.addColorStop(0.45, 'rgb(0 0 0 / .3)'); r.addColorStop(1, 'rgb(0 0 0 / 0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    blob = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), blob);
  m.position.y = 0.012;
  m.userData.unseen = true;
  return m;
}

function rigged(gltf) {
  const root = clone(gltf.scene);
  const bones = {};
  const bodies = [];
  root.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    const { map } = o.material;
    const looks = { rich: dress(o.material.clone(), { skin: true }), simple: plainOf(new THREE.MeshLambertMaterial({ map })) };
    o.material = looks.rich;
    bodies.push({ mesh: o, looks, full: o.geometry, light: o.geometry.light, tiny: o.geometry.tiny });
  });
  const mixer = new THREE.AnimationMixer(root);
  const clips = Object.fromEntries(gltf.animations.map((a) => [a.name, mixer.clipAction(a).play()]));
  return { root, bones, mixer, clips, bodies };
}

const HOME_RANGE = 10; // Dez only wanders while the player is further than this
const STRIDE = 1.35; // metres a second the walk clip was made for

export class NPC {
  constructor(id, scene, cols, gltf) {
    const def = PEOPLE[id];
    Object.assign(this, { id, def, name: def.name, time: def.x, wave: 0, turn: 0, look: 0, blink: 1 + Math.random() * 3, said: 0, talk: 0, mood: Math.random() * 9, x: def.x, z: def.z, face: def.face, cols });
    this.model = rigged(gltf);
    this.model.root.position.set(def.x, def.y, def.z);
    this.model.root.rotation.y = def.face;
    this.model.root.add(contactShade(1.15));
    scene.add(this.model.root);
    const sit = def.sits;
    this.focus = new THREE.Vector3(def.x, def.y + (sit ? 1.35 : 1.45), def.z);
    if (!sit) this.collider = cols.addAt(def.x, def.z, 0.6, 0.6);
    if (id === 'dez') {
      this.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 3), new THREE.MeshStandardMaterial({ color: '#d8692c', roughness: 0.75 }));
      this.ball.castShadow = true;
      scene.add(this.ball);
      this.gait = 0;
      this.rest = 4;
      this.goal = { x: def.x, z: def.z };
    }
  }

  greet() { this.wave = 1.6; }

  /** They have something to say: mouth and hands go for about as long as it takes to read. */
  say(text) { this.said = THREE.MathUtils.clamp(String(text).length * 0.045, 1, 5); }

  /** Fewer triangles past `near` metres, and plainer paint on the lightest preset. */
  dressFor(camera, simple, near) {
    const gap = Math.hypot(camera.x - this.x, camera.z - this.z);
    const light = gap > near;
    for (const b of this.model.bodies) { b.mesh.geometry = simple && gap > 9 ? b.tiny : light ? b.light : b.full; b.mesh.material = simple ? b.looks.simple : b.looks.rich; }
  }

  update(dt, player) {
    this.time += dt;
    this.wave = Math.max(0, this.wave - dt);
    this.said = Math.max(0, this.said - dt);
    this.talk += ((this.said > 0 ? 1 : 0) - this.talk) * Math.min(1, dt * 6);
    if (this.id === 'dez') this.stroll(dt, player);
    else this.idle(dt, player);
  }

  /** How far to turn the head to see the player, or a lazy look around. */
  attention(dt, player) {
    const dx = player.x - this.x;
    const dz = player.z - this.z;
    let rel = Math.atan2(dx, dz) - this.face;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const near = Math.hypot(dx, dz) < 6 && Math.abs(rel) < 2;
    if ((this.mood -= dt) < 0) { this.mood = 2.5 + Math.random() * 5; this.idly = (Math.random() - 0.5) * 1.3; } // something down the street, then something else
    const goal = near ? THREE.MathUtils.clamp(rel, -1.15, 1.15) : this.idly ?? 0;
    // Eases in as well as out, so a head never snaps round
    this.pace = (this.pace ?? 0) + ((goal - this.turn) * 26 - (this.pace ?? 0) * 9.5) * Math.min(dt, 0.05);
    this.turn += this.pace * Math.min(dt, 0.05);
    this.near = near;
  }

  /** Dez dribbles at his spot, and paces the court when nobody's close. */
  stroll(dt, player) {
    const { def } = this;
    const gap = Math.hypot(player.x - this.x, player.z - this.z);
    if (gap < HOME_RANGE) this.goal = { x: def.x, z: def.z };
    else if ((this.rest -= dt) < 0) {
      this.rest = 4 + Math.random() * 5;
      const a = Math.random() * Math.PI * 2;
      const r = 0.8 + Math.random() * 1.3;
      this.goal = { x: def.x + Math.cos(a) * r, z: def.z + 0.9 + Math.sin(a) * r * 0.6 };
    }
    const dx = this.goal.x - this.x;
    const dz = this.goal.z - this.z;
    const left = Math.hypot(dx, dz);
    const step = left > 0.05 && gap > 1.6; // never walks into the player
    this.gait += ((step ? 1 : 0) - this.gait) * Math.min(1, dt * 7);
    const facing = step ? Math.atan2(dx, dz) : gap < 5 ? Math.atan2(player.x - this.x, player.z - this.z) : def.face;
    const off = Math.atan2(Math.sin(facing - this.face), Math.cos(facing - this.face));
    this.face += THREE.MathUtils.clamp(off, -dt * 5, dt * 5);
    if (step) {
      const go = Math.min(left, dt * STRIDE * this.gait * Math.max(0, Math.cos(off)));
      this.x += (dx / left) * go;
      this.z += (dz / left) * go;
      this.cols.move(this.collider, this.x, this.z);
      this.focus.x = this.x;
      this.focus.z = this.z;
    }
    const { root, bones } = this.model;
    root.position.set(this.x, def.y, this.z);
    root.rotation.y = this.face;
    this.attention(dt, player);

    this.play(dt, this.gait);
    bones.chest.rotateY(this.turn * 0.15 * (1 - this.gait));

    // The ball and the hand that keeps it going. The other hand does the waving.
    const bounce = Math.abs(Math.cos(this.time * 3.4));
    const s = Math.sin(this.face);
    const c = Math.cos(this.face);
    this.ball.position.set(this.x + c * 0.40 + s * 0.30, def.y + 0.14 + bounce * 0.66, this.z - s * 0.40 + c * 0.30);
    this.ball.rotation.x = this.time * 2;
    bones.upperarmL.rotation.set(-0.35 + (1 - bounce) * 0.14, 0, 0.12);
    bones.forearmL.rotation.set(-1.0 + (1 - bounce) * 0.42, 0, 0);
    bones.handL.rotation.set(0.2 - bounce * 0.35, 0, 0);
  }

  /** Pilar at her counter, Vern on his bench. */
  idle(dt, player) {
    this.attention(dt, player);
    this.play(dt, 0);
    this.model.bones.chest.rotateY(this.turn * (this.def.sits ? 0.08 : 0.2));
  }

  /** Blend idle, walk and wave, then turn the head on top. */
  play(dt, gait) {
    const { bones, mixer, clips } = this.model;
    this.hello = (this.hello ?? 0) + ((this.wave > 0.2 ? 1 : 0) - (this.hello ?? 0)) * Math.min(1, dt * 9);
    clips.wave.setEffectiveWeight(this.hello);
    clips.walk?.setEffectiveWeight(gait * (1 - this.hello));
    clips.idle.setEffectiveWeight((1 - gait) * (1 - this.hello));
    // The mixer skips bones that didn't change, so undo last frame's head turn or it piles up
    const aimed = [bones.chest, bones.neck, bones.head, bones.upperarmR, bones.forearmR, bones.handR, bones.upperarmL, bones.forearmL];
    aimed.forEach((b, i) => this.posed && b.quaternion.copy(this.posed[i]));
    mixer.update(dt);
    this.posed = aimed.map((b) => b.quaternion.clone());
    bones.neck.rotateY(this.turn * 0.3);
    bones.head.rotateY(this.turn * 0.45);
    this.express(dt, gait);
  }

  /** Blinks, brows, mouth and talking hands, laid over whatever the body is doing. */
  express(dt, gait) {
    const { bones } = this.model;
    const { talk, time } = this;
    // A blink takes a sixth of a second. Now and then it's a double.
    if ((this.blink -= dt) < -0.17) this.blink = Math.random() < 0.18 ? 0.12 : 1.8 + Math.random() * 3.4;
    const shut = this.blink < 0 ? Math.sin(Math.min(1, -this.blink / 0.17) * Math.PI) : 0;
    const wide = this.hello; // pleased to see you
    if (!bones.lids) return;
    this.browAt ??= bones.brows.position.y;
    bones.lids.rotation.set(THREE.MathUtils.lerp(-0.14 * wide, 0.9, shut), 0, 0);
    bones.brows.position.y = this.browAt + 0.009 * wide + 0.006 * talk * Math.max(0, Math.sin(time * 2.3));
    const word = Math.abs(Math.sin(time * 9.5) * Math.sin(time * 4.1 + 1)); // uneven, like syllables
    bones.mouth.scale.set(1 - 0.12 * talk * word, 1 + 2.4 * talk * word, 1);
    bones.head.rotateX(talk * Math.sin(time * 4.2) * 0.05);
    bones.head.rotateZ(talk * Math.sin(time * 1.9) * 0.06);
    // One open hand, turned up and out. Not while waving, and Dez keeps the other on the ball
    const k = talk * (1 - this.hello) * (1 - gait);
    if (k < 0.01) return;
    const beat = Math.sin(time * 3.6);
    const sit = this.def.sits ? 0.45 : 1;
    bones.upperarmR.rotateX(-0.3 * k * sit); bones.upperarmR.rotateZ((-0.16 - 0.07 * beat) * k);
    bones.forearmR.rotateX((-0.95 - 0.22 * beat) * k * sit); bones.handR.rotateY(-0.7 * k); bones.handR.rotateX(0.18 * beat * k);
    if (this.id === 'pilar') { bones.upperarmL.rotateX(-0.12 * k); bones.forearmL.rotateX((-0.5 + 0.2 * beat) * k); }
  }
}
