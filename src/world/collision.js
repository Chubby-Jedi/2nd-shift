// 2D (top-down) collision: a circle against axis-aligned boxes. Everything is upright, so that's enough.
export class Colliders {
  constructor() { this.boxes = []; }

  /** tall: also blocks reaching through it to interact with things. */
  add(minX, maxX, minZ, maxZ, tall = true) {
    const box = { minX, maxX, minZ, maxZ, tall, enabled: true };
    this.boxes.push(box);
    return box;
  }

  remove(box) { this.boxes = this.boxes.filter((b) => b !== box); }

  /** Slide a box to a new center. */
  move(b, x, z) {
    const w = (b.maxX - b.minX) / 2;
    const d = (b.maxZ - b.minZ) / 2;
    Object.assign(b, { minX: x - w, maxX: x + w, minZ: z - d, maxZ: z + d });
  }

  addAt(x, z, w, d, tall = false) { return this.add(x - w / 2, x + w / 2, z - d / 2, z + d / 2, tall); }

  /** Push a circle out of every box. Mutates and returns pos {x,z}. */
  resolve(pos, r) {
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const b of this.boxes) {
        if (!b.enabled) continue;
        const dx = pos.x - Math.max(b.minX, Math.min(pos.x, b.maxX));
        const dz = pos.z - Math.max(b.minZ, Math.min(pos.z, b.maxZ));
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        moved = true;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          pos.x += (dx / d) * (r - d);
          pos.z += (dz / d) * (r - d);
        } else {
          // Center is inside: leave by the nearest face.
          const out = [pos.x - b.minX, b.maxX - pos.x, pos.z - b.minZ, b.maxZ - pos.z];
          const i = out.indexOf(Math.min(...out));
          if (i === 0) pos.x = b.minX - r;
          else if (i === 1) pos.x = b.maxX + r;
          else if (i === 2) pos.z = b.minZ - r;
          else pos.z = b.maxZ + r;
        }
      }
      if (!moved) break;
    }
    return pos;
  }

  overlaps(x, z, r, box) {
    const dx = x - Math.max(box.minX, Math.min(x, box.maxX));
    const dz = z - Math.max(box.minZ, Math.min(z, box.maxZ));
    return dx * dx + dz * dz < r * r;
  }

  /** Does a tall box sit between two points? */
  blocked(ax, az, bx, bz, ignore) {
    const dx = bx - ax;
    const dz = bz - az;
    for (const b of this.boxes) {
      if (!b.enabled || !b.tall || b === ignore) continue;
      let t0 = 0;
      let t1 = 1;
      for (const [o, d, lo, hi] of [[ax, dx, b.minX, b.maxX], [az, dz, b.minZ, b.maxZ]]) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) t0 = 2; continue; }
        const p = (lo - o) / d;
        const q = (hi - o) / d;
        t0 = Math.max(t0, Math.min(p, q));
        t1 = Math.min(t1, Math.max(p, q));
      }
      if (t0 < t1) return true;
    }
    return false;
  }
}
