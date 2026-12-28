// Finds what the player is looking at, within arm's reach, not through walls.
import * as THREE from 'three';

const REACH = 2.7;
const to = new THREE.Vector3();
const dir = new THREE.Vector3();

export class Interactions {
  constructor(camera, colliders) { this.camera = camera; this.colliders = colliders; this.items = []; this.current = null; }

  /** item: { id, pos: Vector3, label: () => string, act: () => void, cone?, collider?, reach? } */
  add(item) { this.items.push(item); return item; }

  update() {
    this.camera.getWorldDirection(dir);
    let best = null;
    let bestScore = 0;
    for (const it of this.items) {
      to.copy(it.pos).sub(this.camera.position);
      const flat = Math.hypot(to.x, to.z);
      if (flat > (it.reach ?? REACH)) continue;
      const dot = to.normalize().dot(dir);
      if (dot < (it.cone ?? 0.86) || dot <= bestScore) continue;
      if (this.colliders.blocked(this.camera.position.x, this.camera.position.z, it.pos.x, it.pos.z, it.collider)) continue;
      best = it;
      bestScore = dot;
    }
    this.current = best;
    return best;
  }
}
