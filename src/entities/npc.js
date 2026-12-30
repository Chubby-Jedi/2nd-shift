// Rounded cartoon people. One builder, different options per person.
import * as THREE from 'three';
import { Batch } from '../world/kit.js';
import { dress } from '../render/surfaces.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

const SKIN = { tan: '#d99a6c', brown: '#9a6243', pale: '#f0c3a0' };

function part(fn) {
  const b = new Batch();
  fn(b);
  return b.build();
}

export function makeCharacter(o) {
  const skin = SKIN[o.skin];
  const root = new THREE.Group();
  const sit = o.pose === 'sit';
  const hip = sit ? 0.55 : 0.62;

  const legs = part((b) => {
    for (const s of [-1, 1]) {
      if (sit) {
        b.add(new THREE.CapsuleGeometry(0.115, 0.3, 4, 10), o.pants, { x: s * 0.14, y: hip, z: 0.22, rx: Math.PI / 2 });
        b.add(new THREE.CapsuleGeometry(0.1, 0.28, 4, 10), o.pants, { x: s * 0.14, y: 0.32, z: 0.44 });
        b.rbox(s * 0.14, 0, 0.52, 0.19, 0.15, 0.34, 0.06, o.shoes);
      } else {
        b.add(new THREE.CapsuleGeometry(0.115, 0.4, 4, 10), o.pants, { x: s * 0.14, y: 0.4, z: 0 });
        b.rbox(s * 0.14, 0, 0.06, 0.2, 0.15, 0.36, 0.06, o.shoes);
      }
    }
  });

  const torso = new THREE.Group();
  torso.position.y = hip;
  torso.add(part((b) => {
    b.add(new THREE.SphereGeometry(0.262 * (o.wide ?? 1), 14, 10), o.pants, { y: 0.1, sy: 0.72, sz: 0.84 }); // hips
    b.add(new THREE.CapsuleGeometry(0.25 * (o.wide ?? 1), 0.26, 5, 14), o.shirt, { y: 0.3, sz: 0.82 });
    if (o.apron) {
      b.rbox(0, 0.02, 0.19, 0.4, 0.48, 0.06, 0.02, o.apron);
      b.box(0, 0.4, 0.2, 0.12, 0.08, 0.03, '#fff4e2');
    }
    if (o.stripe) b.add(new THREE.CylinderGeometry(0.256, 0.256, 0.035, 14), o.stripe, { y: 0.42, sz: 0.82 });
    if (o.vest) for (const s of [-1, 1]) b.rbox(s * 0.145, 0.05, 0.13, 0.17, 0.5, 0.16, 0.05, o.vest);
    b.cyl(0, 0.62, 0, 0.09, 0.1, 0.12, skin);
  }));

  const arm = (s) => {
    const g = new THREE.Group();
    g.position.set(s * 0.29 * (o.wide ?? 1), 0.5, 0);
    g.add(part((b) => {
      b.add(new THREE.CapsuleGeometry(0.078, 0.2, 4, 9), o.sleeve ?? o.shirt, { y: -0.12 });
      b.add(new THREE.CapsuleGeometry(0.064, 0.16, 4, 9), skin, { y: -0.34 });
      b.ball(0, -0.5, 0, 0.09, skin);
    }));
    g.rotation.z = s * 0.14;
    torso.add(g);
    return g;
  };
  const armL = arm(-1);
  const armR = arm(1);

  const head = new THREE.Group();
  head.position.y = 0.96;
  head.add(part((b) => {
    b.add(new THREE.SphereGeometry(0.28, 18, 14), skin, { sy: 1.05, sz: 0.94 });
    for (const s of [-1, 1]) {
      b.ball(s * 0.275, -0.01, 0, 0.06, skin);
      b.add(new THREE.SphereGeometry(0.068, 12, 10), '#ffffff', { x: s * 0.1, y: 0.03, z: 0.225, sy: 1.25, sz: 0.55 });
      b.add(new THREE.SphereGeometry(0.034, 10, 8), '#26222b', { x: s * 0.095, y: 0.025, z: 0.258, sy: 1.25, sz: 0.5 });
      b.box(s * 0.105, 0.135, 0.25, 0.115, 0.028, 0.03, o.hair, 'solid', { rz: s * (o.brow ?? -0.12), rx: -0.25 });
    }
    b.ball(0, -0.05, 0.275, 0.045, skin, 'solid', { sy: 0.85 });
    b.box(0.015, -0.15, 0.232, 0.11, 0.022, 0.03, '#7a3a34', 'solid', { rz: 0.08, rx: 0.35 });
    o.headwear(b);
  }));
  torso.add(head);

  root.add(legs, torso);
  return { root, torso, head, armL, armR };
}

const hairCap = (b, c) => b.add(new THREE.SphereGeometry(0.3, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.48), c, { y: 0.035, z: -0.03, rx: -0.3, sz: 0.98 });

export const PEOPLE = {
  dez: {
    name: 'Dez', x: 0.2, z: 13.2, face: Math.PI, y: 0.18, // modelled in Blender
  },
  pilar: {
    name: 'Pilar', x: 4.1, z: -12.6, face: -Math.PI / 2, y: 0.16,
    look: {
      skin: 'tan', shirt: '#f2c14b', apron: '#3f8f8b', pants: '#5b4a6b', shoes: '#3b2f3f', hair: '#5a3226', brow: 0.16,
      headwear: (b) => {
        hairCap(b, '#5a3226');
        b.ball(0, 0.34, -0.14, 0.15, '#5a3226');
        for (const s of [-1, 1]) {
          b.ball(s * 0.25, 0.02, -0.08, 0.11, '#5a3226', 'solid', { sy: 1.5 });
          b.add(new THREE.TorusGeometry(0.082, 0.014, 6, 16), '#c4483c', { x: s * 0.1, y: 0.03, z: 0.277 });
        }
        b.box(0, 0.03, 0.29, 0.04, 0.014, 0.014, '#c4483c');
      },
    },
  },
  vern: {
    name: 'Vern', x: -18.05, z: 22.3, face: Math.PI, y: 0.15,
    look: {
      skin: 'pale', shirt: '#cfd6dc', sleeve: '#cfd6dc', vest: '#6b7f52', pants: '#8a6b4c', shoes: '#4a3527', hair: '#e8e4dc', brow: -0.2, pose: 'sit', wide: 1.12,
      headwear: (b) => {
        for (const s of [-1, 1]) {
          b.ball(s * 0.23, 0.02, -0.1, 0.1, '#e8e4dc');
          b.ball(s * 0.06, -0.105, 0.27, 0.06, '#e8e4dc', 'solid', { sx: 1.4, sy: 0.7 });
        }
        b.cyl(0, 0.17, 0, 0.27, 0.3, 0.13, '#5b4a3d', 'solid', {}, 18);
        b.ball(0, 0.29, -0.01, 0.262, '#6d5949', 'solid', { sy: 0.45 }, 2);
        b.rbox(0, 0.17, 0.27, 0.36, 0.04, 0.2, 0.018, '#5b4a3d', 'solid', { rx: 0.15 });
      },
    },
  },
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

/** Someone modelled, rigged and animated in Blender (see blender/dez.py). */
function rigged(gltf) {
  const root = clone(gltf.scene);
  const bones = {};
  root.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    o.material = dress(o.material.clone(), { skin: true });
  });
  const mixer = new THREE.AnimationMixer(root);
  const clips = Object.fromEntries(gltf.animations.map((a) => [a.name, mixer.clipAction(a).play()]));
  return { root, bones, mixer, clips };
}

const HOME_RANGE = 10; // Dez only wanders while the player is further than this
const STRIDE = 1.35; // metres a second the walk clip was made for

export class NPC {
  constructor(id, scene, cols, dez) {
    const def = PEOPLE[id];
    Object.assign(this, { id, def, name: def.name, time: def.x, wave: 0, turn: 0, nod: 0, x: def.x, z: def.z, face: def.face, cols });
    this.model = id === 'dez' ? rigged(dez) : makeCharacter(def.look);
    this.model.root.position.set(def.x, def.y, def.z);
    this.model.root.rotation.y = def.face;
    this.model.root.add(contactShade(1.15));
    scene.add(this.model.root);
    const sit = def.look?.pose === 'sit';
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

  update(dt, player) {
    this.time += dt;
    this.wave = Math.max(0, this.wave - dt);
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
    const goal = near ? THREE.MathUtils.clamp(rel, -1.15, 1.15) : Math.sin(this.time * 0.5) * 0.35;
    this.turn += (goal - this.turn) * Math.min(1, dt * 5);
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
    const { root, bones, mixer, clips } = this.model;
    root.position.set(this.x, def.y, this.z);
    root.rotation.y = this.face;
    this.attention(dt, player);

    this.hello = (this.hello ?? 0) + ((this.wave > 0.2 ? 1 : 0) - (this.hello ?? 0)) * Math.min(1, dt * 9);
    clips.wave.setEffectiveWeight(this.hello);
    clips.walk.setEffectiveWeight(this.gait * (1 - this.hello));
    clips.idle.setEffectiveWeight((1 - this.gait) * (1 - this.hello));
    mixer.update(dt);
    bones.neck.rotateY(this.turn * 0.3);
    bones.head.rotateY(this.turn * 0.45);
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

  idle(dt, player) {
    const { torso, head, armL, armR } = this.model;
    const t = this.time;
    const sit = this.def.look.pose === 'sit';
    torso.scale.y = 1 + Math.sin(t * 2.2) * 0.012;
    this.attention(dt, player);
    head.rotation.y = this.turn * 0.75;
    torso.rotation.y = sit ? 0 : this.turn * 0.25;
    head.rotation.z = Math.sin(t * 1.1) * 0.03;
    const w = Math.min(1, this.wave * 3);
    armL.rotation.x = Math.sin(t * 2.2) * 0.04 - (sit ? 0.7 : 0);
    armR.rotation.x = sit ? -0.7 * (1 - w) : 0;
    armR.rotation.z = 0.14 + w * (2.5 + Math.sin(t * 12) * 0.25);
  }
}
