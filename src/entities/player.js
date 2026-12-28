// First-person body: movement, collision, camera.
import { groundHeight } from '../world/city.js';

const RADIUS = 0.32;
const EYE = 1.62;
const WALK = 3.6;
const SPRINT = 6.4;
const STEP = 1 / 60;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Player {
  constructor(camera, input, colliders) {
    Object.assign(this, { camera, input, colliders, x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, y: 0.15, bob: 0, onStep: null });
    camera.rotation.order = 'YXZ';
  }

  place({ x, z, yaw, pitch }) {
    Object.assign(this, { x, z, yaw, pitch, vx: 0, vz: 0, y: groundHeight(x, z) });
    this.colliders.resolve(this, RADIUS); // in case the map changed since the save
  }

  look(dx, dy, sensitivity) {
    this.yaw -= dx * 0.0022 * sensitivity;
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - dy * 0.0022 * sensitivity));
  }

  update(dt, active) {
    const { input } = this;
    let f = 0;
    let s = 0;
    if (active) {
      f = (input.held('KeyW') || input.held('ArrowUp')) - (input.held('KeyS') || input.held('ArrowDown'));
      s = (input.held('KeyD') || input.held('ArrowRight')) - (input.held('KeyA') || input.held('ArrowLeft'));
    }
    const len = Math.hypot(f, s) || 1;
    this.sprinting = active && f > 0 && (input.held('ShiftLeft') || input.held('ShiftRight'));
    const speed = this.sprinting ? SPRINT : WALK;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const tx = ((-sin * f + cos * s) / len) * speed;
    const tz = ((-cos * f - sin * s) / len) * speed;

    // Small fixed-size steps so low frame rates can't tunnel through a wall.
    for (let left = dt; left > 1e-6; left -= STEP) {
      const h = Math.min(STEP, left);
      const k = 1 - Math.exp(-14 * h);
      this.vx += (tx - this.vx) * k;
      this.vz += (tz - this.vz) * k;
      const px = this.x;
      const pz = this.z;
      this.x += this.vx * h;
      this.z += this.vz * h;
      this.colliders.resolve(this, RADIUS);
      const moved = Math.hypot(this.x - px, this.z - pz);
      const before = Math.floor(this.bob);
      this.bob += moved * 0.62;
      if (Math.floor(this.bob) !== before) this.onStep?.();
    }
    this.y += (groundHeight(this.x, this.z) - this.y) * Math.min(1, dt * 14);

    const swing = calm.matches ? 0 : Math.min(1, Math.hypot(this.vx, this.vz) / WALK);
    this.camera.position.set(this.x, this.y + EYE + Math.sin(this.bob * Math.PI * 2) * 0.032 * swing, this.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    const fov = this.sprinting && !calm.matches ? 76 : 70;
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }
  }

  snapshot() { return { x: this.x, z: this.z, yaw: this.yaw, pitch: this.pitch }; }
}
export { RADIUS };
