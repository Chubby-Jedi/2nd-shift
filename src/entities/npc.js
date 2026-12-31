// The neighbours. Modelled, textured, rigged and animated in Blender (see blender/people.py).
import * as THREE from 'three';
import { dress } from '../render/surfaces.js';
import { plainOf } from '../render/simple.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

export const PEOPLE = {
  dez: { name: 'Dez', x: 0.2, z: 13.2, face: Math.PI, y: 0.18 },
  pilar: { name: 'Pilar', x: 4.1, z: -12.6, face: -Math.PI / 2, y: 0.16 },
  vern: { name: 'Vern', x: -18.05, z: 22.3, face: Math.PI, y: 0.15, sits: true },
  // Night Watch. beat: where they walk, up and down the pavement on their side of the street
  officer1: { name: 'Officer Pell', x: 17, z: -5.75, face: -Math.PI / 2, y: 0.15, beat: [[17, -5.75], [-42, -5.75]] },
  officer2: { name: 'Officer Budge', x: -40, z: 5.65, face: Math.PI / 2, y: 0.15, beat: [[-40, 5.65], [17, 5.65]] },
};
export const OFFICERS = Object.keys(PEOPLE).filter((id) => PEOPLE[id].beat);

/** What a torch throws on the pavement ahead. Paint, not a real light: those cost every surface in the street. */
function torchPool() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgb(255 240 200 / .8)'); r.addColorStop(0.5, 'rgb(255 232 180 / .32)'); r.addColorStop(1, 'rgb(255 225 160 / 0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  m.position.set(-0.2, 0.03, 2.1);
  m.userData.unseen = true;
  return m;
}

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

const UP = new THREE.Vector3(0, 1, 0);
const aim = new THREE.Vector3();
const FLAT = new THREE.Quaternion();

/** How long an arm is and how it hangs, read off the model before anything moves it. */
function armOf({ root, bones }, k) {
  const names = [`upperarm${k}`, `forearm${k}`, `hand${k}`];
  root.updateMatrixWorld(true);
  const body = root.getWorldQuaternion(new THREE.Quaternion()).invert();
  const at = names.map((n) => bones[n].getWorldPosition(new THREE.Vector3()));
  const rest = Object.fromEntries([0, 1].map((i) => [names[i], {
    way: at[i + 1].clone().sub(at[i]).applyQuaternion(body).normalize(), turn: body.clone().multiply(bones[names[i]].getWorldQuaternion(new THREE.Quaternion())),
  }]));
  const palm = body.clone().multiply(bones[names[2]].getWorldQuaternion(new THREE.Quaternion()));
  // Hanging, the fingers point down and the palm faces the leg. Swing the fingers up to the front, then roll the palm under.
  FLAT.setFromEuler(new THREE.Euler(-1.35, 0, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, k === 'L' ? -Math.PI / 2 : Math.PI / 2)).multiply(palm);
  return { rest, up: at[0].distanceTo(at[1]), low: at[1].distanceTo(at[2]) };
}

const BALL = 0.13; // its radius
const TOP = 0.78; // how high its middle is when the hand meets it
const GIVE = 0.1; // how much further up it carries the hand
const HELD = 0.34; // seconds in the hand, and it leaves as fast as it came
const PUSH = (GIVE * Math.PI) / HELD;
const FALL = (Math.sqrt(PUSH * PUSH + 2 * 9.8 * (TOP - BALL)) - PUSH) / 9.8;

/** Height of the ball's middle and of the palm on top of it, at any moment. In the hand they move as one; out of it the ball falls and the hand waits. */
export function dribble(time) {
  const t = time % (HELD + FALL * 2);
  if (t < HELD) { const y = TOP + GIVE * Math.sin((t / HELD) * Math.PI); return { ball: y, palm: y + BALL, held: true }; }
  const s = t - HELD;
  const f = s < FALL ? s : FALL * 2 - s; // up again is down played backwards
  return { ball: TOP - PUSH * f - 4.9 * f * f, palm: TOP + BALL - PUSH * s * (1 - s / (FALL * 2)), held: false };
}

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
    this.held = Array.from({ length: 8 }, () => new THREE.Quaternion());
    if (def.beat) {
      Object.assign(this, { off: true, gait: 0, rest: 0, leg: 0 });
      this.model.root.add(torchPool());
      this.model.root.visible = this.collider.enabled = false;
    }
    if (id === 'dez') {
      this.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 3), new THREE.MeshStandardMaterial({ color: '#d8692c', roughness: 0.75 }));
      this.ball.castShadow = true;
      scene.add(this.ball);
      this.gait = 0;
      this.arm = armOf(this.model, 'L');
      this.rest = 4;
      this.goal = { x: def.x, z: def.z };
    }
  }

  greet() { this.wave = 1.6; }

  /** On the street or off it. They start each night from the end of their beat. */
  duty(on) {
    if (on !== this.off) return;
    this.off = !on;
    const { def } = this;
    if (on) { Object.assign(this, { x: def.x, z: def.z, face: def.face, leg: 1, rest: 0, gait: 0 }); this.place(); }
    this.model.root.visible = this.collider.enabled = on;
  }

  /** Body, collision and the spot you look at, all moved together. */
  place() {
    this.cols.move(this.collider, this.x, this.z);
    this.focus.x = this.x; this.focus.z = this.z;
    this.model.root.position.set(this.x, this.def.y, this.z);
    this.model.root.rotation.y = this.face;
  }

  /** Up the street, a look around, and back down it. Stops for anyone in the way. */
  patrol(dt, player) {
    const [tx, tz] = this.def.beat[this.leg];
    const dx = tx - this.x;
    const dz = tz - this.z;
    const left = Math.hypot(dx, dz);
    const near = Math.hypot(player.x - this.x, player.z - this.z);
    if (left < 0.1 && this.rest <= 0) { this.leg = 1 - this.leg; this.rest = 3 + Math.random() * 3; }
    this.rest = Math.max(0, this.rest - dt);
    const step = this.rest <= 0 && left >= 0.1 && near > 1.7 && !(this.said > 0);
    this.gait += ((step ? 1 : 0) - this.gait) * Math.min(1, dt * 7);
    const facing = near < 2.6 ? Math.atan2(player.x - this.x, player.z - this.z) : step ? Math.atan2(dx, dz) : this.face;
    const off = Math.atan2(Math.sin(facing - this.face), Math.cos(facing - this.face));
    this.face += THREE.MathUtils.clamp(off, -dt * 4, dt * 4);
    if (step) { const go = Math.min(left, dt * STRIDE * this.gait * Math.max(0, Math.cos(off))); this.x += (dx / left) * go; this.z += (dz / left) * go; }
    this.place();
    this.attention(dt, player);
    this.play(dt, this.gait);
  }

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
    else if (this.def.beat) this.patrol(dt, player);
    else this.idle(dt, player);
  }

  /** How far to turn the head to see the player, or a lazy look around. */
  attention(dt, player) {
    const dx = player.x - this.x;
    const dz = player.z - this.z;
    let rel = Math.atan2(dx, dz) - this.face;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const near = Math.hypot(dx, dz) < 6 && Math.abs(rel) < 2;
    if ((this.mood -= dt) < 0) { this.mood = 2.5 + Math.random() * 5; this.idly = (Math.random() - 0.5) * 1.3; this.glance = Math.random() < 0.35 ? 0.2 + Math.random() * 0.12 : -0.03; } // something down the street, then something else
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
    const { ball, palm } = dribble(this.time);
    const s = Math.sin(this.face);
    const c = Math.cos(this.face);
    const at = (x, y, z) => aim.set(this.x + c * x + s * z, def.y + y, this.z - s * x + c * z);
    this.ball.position.copy(at(0.33, ball, 0.29));
    this.ball.rotation.set(this.time * 2.2, this.face, 0);
    root.updateMatrixWorld(true);
    this.reach(at(0.315, palm + 0.055, 0.16), this.face);
  }

  /** Put the left wrist at `goal`, elbow out behind, palm flat and fingers forward. */
  reach(goal, face) {
    const { bones } = this.model;
    const { up, low } = this.arm;
    const from = bones.upperarmL.getWorldPosition(new THREE.Vector3());
    const way = goal.clone().sub(from);
    const far = Math.min(way.length(), (up + low) * 0.995);
    way.normalize();
    // The elbow sits off the line from shoulder to wrist, on the side away from where he's looking
    const along = (up * up - low * low + far * far) / (2 * far);
    const off = Math.sqrt(Math.max(0, up * up - along * along));
    const out = new THREE.Vector3(Math.cos(face) * 0.45 - Math.sin(face), 0, -Math.sin(face) * 0.45 - Math.cos(face));
    out.addScaledVector(way, -out.dot(way)).normalize();
    const elbow = way.clone().multiplyScalar(along).addScaledVector(out, off);
    const body = new THREE.Quaternion().setFromAxisAngle(UP, face);
    this.point(bones.upperarmL, elbow, body);
    this.point(bones.forearmL, way.multiplyScalar(far).sub(elbow), body);
    // Fingers forward, a little down; turned so the palm faces the floor
    const hand = body.clone().multiply(FLAT);
    bones.handL.quaternion.copy(bones.forearmL.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(hand));
  }

  /** Turn a bone so it runs along `way`, keeping its natural twist. */
  point(bone, way, body) {
    const natural = this.arm.rest[bone.name];
    const turn = new THREE.Quaternion().setFromUnitVectors(natural.way.clone().applyQuaternion(body), way.clone().normalize());
    bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turn.multiply(body).multiply(natural.turn)));
    bone.updateMatrixWorld(true);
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
    const aimed = (this.aimed ??= [bones.chest, bones.neck, bones.head, bones.upperarmR, bones.forearmR, bones.handR, bones.upperarmL, bones.forearmL]);
    if (this.posed) aimed.forEach((b, i) => b.quaternion.copy(this.held[i]));
    mixer.update(dt);
    aimed.forEach((b, i) => this.held[i].copy(b.quaternion));
    this.posed = true;
    bones.neck.rotateY(this.turn * 0.3);
    bones.head.rotateY(this.turn * 0.45);
    // Weight from one foot to the other, now and then a look down, and a nod when you walk up
    const still = 1 - gait;
    const lean = Math.sin(this.time * 0.43) * Math.sin(this.time * 0.19 + 1) * still;
    bones.chest.rotateZ(lean * (this.def.sits ? 0.03 : 0.045));
    bones.neck.rotateZ(-lean * 0.04);
    this.nod = Math.max(0, (this.nod ?? 0) - dt * 1.7);
    if (this.near && !this.met) this.nod = 1;
    this.met = this.near;
    this.down = (this.down ?? 0) + ((this.near || this.talk > 0.1 ? 0 : this.glance ?? 0) - (this.down ?? 0)) * Math.min(1, dt * 2.5);
    bones.head.rotateX(this.down + Math.sin(this.nod * Math.PI) * 0.13 + Math.sin(this.time * 0.83) * 0.012);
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
