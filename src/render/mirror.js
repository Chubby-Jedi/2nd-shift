// Flat mirrors: draws the scene again from below the street (or behind the glass).
import * as THREE from 'three';

export const SEEN = 3; // layer for things worth reflecting
export const FLOOR = 4; // and for the ground, which only upright glass reflects

export class Mirror {
  /** Plane through `point` facing `normal`. */
  constructor(point, normal, blurry = false) {
    this.point = point; this.normal = normal;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0, generateMipmaps: blurry, minFilter: blurry ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter });
    this.camera = new THREE.PerspectiveCamera();
    this.camera.matrixAutoUpdate = false;
    this.camera.layers.set(SEEN);
    if (normal.y < 0.5) this.camera.layers.enable(FLOOR);
    this.camera.matrixWorldAutoUpdate = false;
    const { x, y, z } = normal;
    const d = -point.dot(normal);
    this.flip = new THREE.Matrix4().set(1 - 2 * x * x, -2 * x * y, -2 * x * z, -2 * x * d, -2 * x * y, 1 - 2 * y * y, -2 * y * z, -2 * y * d, -2 * x * z, -2 * y * z, 1 - 2 * z * z, -2 * z * d, 0, 0, 0, 1);
    this.handed = new THREE.Matrix4().makeScale(-1, 1, 1);
    this.plane = new THREE.Plane();
    this.clip = new THREE.Vector4();
    this.q = new THREE.Vector4();
  }

  setSize(w, h) { this.target.setSize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))); }

  inFront(p) { return p.clone().sub(this.point).dot(this.normal) > 0.02; }

  render(renderer, scene, eye) {
    const cam = this.camera;
    cam.matrixWorld.multiplyMatrices(this.flip, eye.matrixWorld).multiply(this.handed);
    cam.matrixWorld.decompose(cam.position, cam.quaternion, cam.scale);
    cam.matrix.copy(cam.matrixWorld);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    cam.projectionMatrix.copy(eye.projectionMatrix);
    // Bend the near plane onto the mirror so nothing behind it shows up
    this.plane.setFromNormalAndCoplanarPoint(this.normal, this.point).applyMatrix4(cam.matrixWorldInverse);
    const c = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const p = cam.projectionMatrix.elements;
    const q = this.q.set((Math.sign(c.x) + p[8]) / p[0], (Math.sign(c.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    c.multiplyScalar(2 / c.dot(q));
    p[2] = c.x; p[6] = c.y; p[10] = c.z + 1 - 0.003; p[14] = c.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
  }
}
