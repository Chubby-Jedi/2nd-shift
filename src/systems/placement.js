// Carrying something: a see-through copy follows your aim and snaps to the grid, green where it fits, red where it doesn't.
import * as THREE from 'three';
import { ITEMS, squares, snap, centre, problem, CELL } from '../core/grid.js';

const dir = new THREE.Vector3();
export const GOOD = new THREE.Color('#6fe39a');
export const BAD = new THREE.Color('#ff6b57');
const SPOTS = 40;

export class Placement {
  /** shapes: { type: () => Object3D } */
  constructor(scene, camera, state, player, shapes) {
    Object.assign(this, { scene, camera, state, player, shapes, active: null, point: null });
    // Lit from above and one side, so you can still tell what you're holding
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { color: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: 'uniform vec3 color; varying vec3 w; void main() { vec3 n = normalize(cross(dFdx(w), dFdy(w)) + 1e-9); gl_FragColor = vec4(color * (0.22 + 0.7 * max(0.0, n.y) + 0.3 * abs(n.x)), 0.82); }',
    });
    this.ghosts = {};
    // The squares it would cover
    this.spots = new THREE.InstancedMesh(new THREE.PlaneGeometry(CELL * 0.94, CELL * 0.94).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false, depthTest: false, toneMapped: false }), SPOTS);
    this.spots.frustumCulled = false;
    this.spots.renderOrder = 6;
    this.spots.count = 0;
    this.spots.userData.unseen = true;
    scene.add(this.spots);
  }

  ghost(type) {
    if (this.ghosts[type]) return this.ghosts[type];
    const g = this.shapes[type]();
    g.traverse((o) => { if (o.isMesh) { o.material = this.mat; o.castShadow = o.receiveShadow = false; o.renderOrder = 7; } });
    g.visible = false;
    this.scene.add(g);
    return (this.ghosts[type] = g);
  }

  /** id: an item already standing in the room, or null to place one from storage. */
  start(type, id = null) {
    this.stop();
    const item = id ? this.state.item(id) : null;
    this.active = { type, id, rot: item?.rot ?? (type === 'light' ? 1 : 0), x: 0, z: 0, ok: false, why: '' };
    this.ghost(type).visible = true;
    this.update();
  }

  stop() {
    if (this.active) this.ghost(this.active.type).visible = false;
    this.active = null;
    this.spots.count = 0;
  }

  turn() { if (this.active) { this.active.rot = (this.active.rot + 1) % 4; this.update(); } }

  /** Where on the floor you are pointing. The building view sets `point` from the mouse. */
  aim() {
    if (this.point) return this.point;
    this.camera.getWorldDirection(dir);
    const eye = this.camera.position;
    const flat = Math.hypot(dir.x, dir.z) || 1e-6;
    const drop = eye.y - this.state.plan.floor;
    const reach = dir.y < -0.01 ? Math.min(3.4, (drop / -dir.y) * flat) : 3.4;
    return { x: eye.x + (dir.x / flat) * reach, z: eye.z + (dir.z / flat) * reach };
  }

  update() {
    const a = this.active;
    if (!a) return;
    const { plan } = this.state;
    const p = this.aim();
    a.slot = false;
    if (a.type === 'pot') {
      let best = 0.55;
      for (const l of this.state.lights) {
        for (const s of this.state.freeSlots(l, a.id)) {
          const d = Math.hypot(s.x - p.x, s.z - p.z);
          if (d < best) { best = d; Object.assign(a, s); a.slot = true; }
        }
      }
    }
    if (!a.slot) Object.assign(a, snap(plan, a.type, p.x, p.z, a.rot));
    if (!a.slot) Object.assign(a, centre(plan, a));
    // The rules walk the whole floor, so only ask again when something changed
    const you = this.point ? null : this.player;
    const key = [a.slot, a.x, a.z, a.rot, you && Math.round(you.x * 10), you && Math.round(you.z * 10)].join();
    if (key !== a.key) { a.key = key; a.why = a.slot ? '' : this.problem(a, you); a.ok = !a.why; a.tip = a.ok ? this.state.advice(a) : '' }

    const g = this.ghost(a.type);
    g.position.set(a.x, plan.floor + (a.slot ? 0.085 : 0.01), a.z);
    g.rotation.y = (a.rot * Math.PI) / 2;
    const colour = a.ok ? GOOD : BAD;
    this.mat.uniforms.color.value.copy(colour);
    this.spots.material.color.copy(colour);
    this.spots.count = 0;
    if (!a.slot) {
      const m = new THREE.Matrix4();
      for (const [c, r] of squares(a)) { const q = plan.middle(c, r); this.spots.setMatrixAt(this.spots.count++, m.makeTranslation(q.x, plan.floor + 0.05, q.z)); }
      this.spots.instanceMatrix.needsUpdate = true;
    }
  }

  problem({ type, id = null, x, z, rot = 0 }, you = this.player) {
    const { plan } = this.state;
    return problem(plan, this.state.onGrid(id), { type, rot, ...snap(plan, type, x, z, rot) }, you);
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
export const nameOf = (type) => ITEMS[type].name;
