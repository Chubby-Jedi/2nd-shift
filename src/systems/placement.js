// Carrying a pot or grow light: a see-through copy follows your aim, green where it fits.
import * as THREE from 'three';
import { ROOM } from '../world/apartment.js';
import { model, lightParts, potParts } from '../world/growmodels.js';
import { LIGHT, POT } from '../config.js';

const dir = new THREE.Vector3();
const GOOD = new THREE.Color('#6fe39a');
const BAD = new THREE.Color('#ff6b57');

export class Placement {
  constructor(scene, camera, colliders, state, player) {
    Object.assign(this, { scene, camera, colliders, state, player, active: null });
    this.mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
    this.ghosts = { light: model(lightParts), pot: model(potParts) };
    for (const g of Object.values(this.ghosts)) {
      g.traverse((o) => { if (o.isMesh) { o.material = this.mat; o.castShadow = false; } });
      g.visible = false;
      scene.add(g);
    }
  }

  /** id: an item already standing in the room, or null to place one from your pockets. */
  start(type, id = null) {
    this.stop();
    const item = id ? this.state.item(id) : null;
    this.active = { type, id, rot: item?.rot ?? (type === 'light' ? 1 : 0), x: 0, z: 0, ok: false, why: '' };
    this.ghosts[type].visible = true;
    this.update();
  }

  stop() {
    if (this.active) this.ghosts[this.active.type].visible = false;
    this.active = null;
  }

  turn() { if (this.active) { this.active.rot = (this.active.rot + 1) % 4; this.update(); } }

  aim() {
    this.camera.getWorldDirection(dir);
    const eye = this.camera.position;
    const flat = Math.hypot(dir.x, dir.z) || 1e-6;
    const drop = eye.y - ROOM.floor;
    const reach = dir.y < -0.01 ? Math.min(3.4, (drop / -dir.y) * flat) : 3.4;
    return { x: eye.x + (dir.x / flat) * reach, z: eye.z + (dir.z / flat) * reach };
  }

  update() {
    const a = this.active;
    if (!a) return;
    const p = this.aim();
    let snapped = false;
    if (a.type === 'pot') {
      let best = 0.55;
      for (const l of this.state.lights) {
        for (const s of this.state.freeSlots(l, a.id)) {
          const d = Math.hypot(s.x - p.x, s.z - p.z);
          if (d < best) { best = d; Object.assign(a, s); snapped = true; }
        }
      }
    }
    if (!snapped) { a.x = Math.round(p.x * 10) / 10; a.z = Math.round(p.z * 10) / 10; }
    a.why = snapped ? '' : this.problem(a);
    a.ok = !a.why;
    const g = this.ghosts[a.type];
    g.position.set(a.x, ROOM.floor + (snapped ? 0.085 : 0.01), a.z);
    g.rotation.y = (a.rot * Math.PI) / 2;
    this.mat.color.copy(a.ok ? GOOD : BAD);
  }

  problem({ type, id, x, z, rot }) {
    let w = POT.size;
    let d = POT.size;
    if (type === 'light') [w, d] = rot % 2 ? [LIGHT.depth, LIGHT.width] : [LIGHT.width, LIGHT.depth];
    const r = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 };
    if (r.minX < ROOM.minX || r.maxX > ROOM.maxX || r.minZ < ROOM.minZ || r.maxZ > ROOM.maxZ) return 'It has to go on your apartment floor';
    const hits = (b) => r.minX < b.maxX && r.maxX > b.minX && r.minZ < b.maxZ && r.maxZ > b.minZ;
    if (hits(ROOM.keepOut)) return 'That would block the front door';
    if (this.colliders.boxes.some((b) => b.itemId !== id || id === null ? hits(b) : false)) return 'Something is in the way';
    if (this.colliders.overlaps(this.player.x, this.player.z, 0.34, r)) return "You're standing there";
    return '';
  }

  /** Returns the state's result, or null if it doesn't fit here. */
  confirm() {
    const a = this.active;
    if (!a?.ok) return null;
    const r = a.id ? this.state.move(a.id, a.x, a.z, a.rot) : this.state.place(a.type, a.x, a.z, a.rot);
    this.stop();
    return r;
  }
}
