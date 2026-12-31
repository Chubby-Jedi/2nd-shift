// Bright corner brackets round the one thing you'd use if you pressed E. Eight corners, three short bars each, one draw.
import * as THREE from 'three';

const m = new THREE.Matrix4();
const s = new THREE.Vector3();
const p = new THREE.Vector3();
const q = new THREE.Quaternion();

export class Highlight {
  constructor(scene) {
    this.mat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.mat, 24);
    Object.assign(this.mesh, { frustumCulled: false, renderOrder: 8, visible: false, name: 'effects' });
    scene.add(this.mesh);
    this.t = 0;
  }

  /** ready: whether E would do something right now. */
  show(box, ready, dt) {
    this.mesh.visible = !!box;
    if (!box) { this.t = 0; return; }
    this.t = Math.min(1, this.t + dt * 7);
    this.mat.color.set(ready ? '#ffc145' : '#fff6e3');
    this.time = (this.time ?? 0) + dt;
    this.mat.opacity = (ready ? 0.78 + 0.12 * Math.sin(this.time * 3.2) : 0.45) * this.t;
    const grow = 0.03 + (1 - this.t) * 0.08;
    const [a, b] = [box.min, box.max];
    const T = 0.009;
    let i = 0;
    for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) {
      const c = [x ? b.x + grow : a.x - grow, y ? b.y + grow : a.y - grow, z ? b.z + grow : a.z - grow];
      const size = [b.x - a.x, b.y - a.y, b.z - a.z];
      [x, y, z].forEach((side, k) => {
        const long = Math.min(0.13, size[k] * 0.3);
        p.set(...c); s.set(T, T, T);
        p.setComponent(k, c[k] + (side ? -1 : 1) * long / 2);
        s.setComponent(k, long + T);
        this.mesh.setMatrixAt(i++, m.compose(p, q, s));
      });
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
