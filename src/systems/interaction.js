// Finds what the player is looking at, within arm's reach, not through walls.
// Everything has a box. The crosshair picks the box it's actually on; only if it's on nothing does a near miss count.
import * as THREE from 'three';

const REACH = 2.7;
const SLACK = 0.13; // how near a miss still counts, in radians
const ray = new THREE.Ray();
const box = new THREE.Box3();
const spot = new THREE.Vector3();
const mid = new THREE.Vector3();

export class Interactions {
  constructor(camera, colliders) { this.camera = camera; this.colliders = colliders; this.items = []; this.current = null; }

  /**
   * item: { id, pos: Vector3 (its middle), size: Vector3 or () => Vector3 | boxes: () => Box3[], label: () => string, act: () => void,
   *   collider?, reach?, slack?, under?: true for things others stand on }
   */
  add(item) { this.items.push(item); return item; }

  boxesOf(it) {
    if (it.boxes) return it.boxes();
    return [box.setFromCenterAndSize(it.pos, it.size)];
  }

  update() {
    ray.origin.copy(this.camera.position);
    this.camera.getWorldDirection(ray.direction);
    let best = null;
    let bestScore = Infinity;
    for (const it of this.items) {
      for (const b of this.boxesOf(it)) {
        // The closest point of the box to where you're looking
        b.getCenter(mid);
        let far = Math.max(0, mid.sub(ray.origin).dot(ray.direction));
        const hit = ray.intersectBox(b, spot);
        if (!hit) for (let i = 0; i < 2; i++) { ray.at(far, spot); b.clampPoint(spot, spot); far = Math.max(0, mid.copy(spot).sub(ray.origin).dot(ray.direction)); }
        const dist = spot.distanceTo(ray.origin);
        if (Math.hypot(spot.x - ray.origin.x, spot.z - ray.origin.z) > (it.reach ?? REACH)) continue;
        const off = hit ? 0 : mid.copy(spot).sub(ray.origin).normalize().angleTo(ray.direction);
        if (off > (it.slack ?? SLACK)) continue;
        // On it: nearest first. Beside it: always behind anything you're really looking at.
        const score = hit ? dist + (it.under ? 20 : 0) : 100 + off * 100 + dist * 0.1;
        if (score >= bestScore) continue;
        if (this.colliders.blocked(ray.origin.x, ray.origin.z, spot.x, spot.z, it.collider)) continue;
        best = it;
        bestScore = score;
      }
    }
    this.current = best;
    return best;
  }
}
