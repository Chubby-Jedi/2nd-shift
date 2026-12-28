// Pigeons. They peck, they loiter, they leave if you get close. No gameplay effect whatsoever.
import * as THREE from 'three';

const FLOCKS = [[-14.2, 18.2, 6], [-3.5, 6.1, 4], [-1, 13, 4], [-34, -6.2, 3]];
const Y = 0.15;

export class Pigeons {
  constructor(scene, [body]) {
    const total = FLOCKS.reduce((n, f) => n + f[2], 0);
    this.mesh = new THREE.InstancedMesh(body.geometry, body.material, total);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.base = body.matrix.compose(body.position, body.quaternion, body.scale).clone();
    this.birds = FLOCKS.flatMap(([x, z, n]) => Array.from({ length: n }, () => {
      const hx = x + (Math.random() - 0.5) * 2.6;
      const hz = z + (Math.random() - 0.5) * 1.8;
      return { hx, hz, x: hx, z: hz, y: 0, yaw: Math.random() * 6, t: Math.random() * 9, away: 0, dir: 0 };
    }));
    this.tmp = new THREE.Object3D();
    this.m = new THREE.Matrix4();
    scene.add(this.mesh);
  }

  update(dt, who, onFlush) {
    let flushed = false;
    this.birds.forEach((b, i) => {
      b.t += dt;
      let pitch = 0;
      let flap = 0;
      if (b.away <= 0 && Math.hypot(who.x - b.x, who.z - b.z) < 2.6) {
        b.away = 14 + Math.random() * 10;
        b.dir = Math.atan2(b.x - who.x, b.z - who.z) + (Math.random() - 0.5);
        b.span = b.away;
        flushed = true;
      }
      if (b.away > 0) {
        b.away -= dt;
        const out = Math.min(b.span - b.away, b.away, 5); // up and out, then back again
        const back = b.away < 5;
        b.x = b.hx + Math.sin(b.dir) * out * 4;
        b.z = b.hz + Math.cos(b.dir) * out * 4;
        b.y = Math.max(0, out) * 2.6;
        b.yaw = b.dir + (back ? Math.PI : 0);
        flap = Math.sin(b.t * 38) * 0.45;
        pitch = back ? 0.2 : -0.4;
        if (b.away <= 0) b.y = 0;
      } else {
        const beat = (b.t + i * 1.7) % 5;
        if (beat < 1.4) pitch = Math.max(0, Math.sin(beat * 13)) * 0.75;
        else if (beat > 4.6) b.yaw += dt * (i % 2 ? 2.5 : -2.5);
      }
      this.tmp.position.set(b.x, Y + b.y, b.z);
      this.tmp.rotation.set(pitch, b.yaw, flap, 'YXZ');
      this.tmp.scale.set(1 + Math.abs(flap) * 1.6, 1, 1);
      this.tmp.updateMatrix();
      this.mesh.setMatrixAt(i, this.m.multiplyMatrices(this.tmp.matrix, this.base));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (flushed) onFlush?.();
  }
}
