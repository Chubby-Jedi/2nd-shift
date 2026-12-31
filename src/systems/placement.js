// Carrying something: a see-through copy follows your aim and snaps to the grid, green where it fits, red where it doesn't.
import * as THREE from 'three';
import { ITEMS, squares, snap, centre, problem, clashes, footprint, CELL } from '../core/grid.js';

const dir = new THREE.Vector3();
export const GOOD = new THREE.Color('#6fe39a');
export const BAD = new THREE.Color('#ff6b57');
const SPOTS = 40;

/** An arrow on the floor in front of whatever you carry, with FRONT over it. The word always faces you; the arrow turns with the furniture. */
function frontArrow() {
  const g = new THREE.Group();
  const shape = (grow) => new THREE.ShapeGeometry(new THREE.Shape([[-0.09, 0], [0.09, 0], [0.09, 0.2], [0.23, 0.2], [0, 0.46], [-0.23, 0.2], [-0.09, 0.2]].map(([x, y]) => new THREE.Vector2(x * grow, (y - 0.2) * grow + 0.2)))).rotateX(Math.PI / 2);
  const paint = (color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const c = document.createElement('canvas');
  c.width = 256; c.height = 80;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const write = () => {
    const p = c.getContext('2d');
    p.clearRect(0, 0, 256, 80);
    p.font = '56px Bungee, sans-serif'; p.textAlign = 'center'; p.textBaseline = 'middle'; p.lineJoin = 'round';
    p.lineWidth = 14; p.strokeStyle = '#1f2a40'; p.strokeText('FRONT', 128, 42);
    p.fillStyle = '#ffc145'; p.fillText('FRONT', 128, 42);
    t.needsUpdate = true;
  };
  write();
  document.fonts?.load('56px Bungee').then(write, () => {});
  const word = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true }));
  word.scale.set(0.64, 0.2, 1);
  word.position.y = 0.2;
  for (const [o, gap, order] of [[new THREE.Mesh(shape(1.28), paint('#1f2a40')), 0.09, 10], [new THREE.Mesh(shape(1), paint('#ffc145')), 0.09, 11], [word, 0.72, 12]]) { o.renderOrder = order; o.userData.gap = gap; o.userData.size = o.scale.clone(); g.add(o); }
  g.traverse((o) => { o.userData.unseen = true; });
  g.name = 'effects';
  g.visible = false;
  return g;
}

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
    // Squares in trouble get a cross as well, for anyone who can't tell the red from the green
    const bars = [1, -1].flatMap((s) => { const g = new THREE.PlaneGeometry(CELL * 0.72, 0.055).rotateX(-Math.PI / 2).rotateY((s * Math.PI) / 4).toNonIndexed(); return [...g.attributes.position.array]; });
    this.crosses = new THREE.InstancedMesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(bars, 3)), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false, depthTest: false, toneMapped: false, fog: false }), SPOTS);
    Object.assign(this.crosses, { frustumCulled: false, renderOrder: 9, count: 0 });
    this.crosses.userData.unseen = true;
    scene.add(this.crosses);
    // An outline round the footprint, so its size reads at a glance
    this.edge = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ depthWrite: false, depthTest: false, toneMapped: false, transparent: true, fog: false }), 4);
    Object.assign(this.edge, { frustumCulled: false, renderOrder: 8, count: 0 });
    this.edge.userData.unseen = true;
    scene.add(this.edge);
    this.front = frontArrow();
    scene.add(this.front);
  }

  /** Four thin strips round a block of squares. */
  outline(col, row, w, d) {
    const { plan } = this.state;
    const [x0, z0, x1, z1] = [plan.x + col * CELL, plan.z + row * CELL, plan.x + (col + w) * CELL, plan.z + (row + d) * CELL];
    const T = 0.05;
    const m = new THREE.Matrix4();
    [[(x0 + x1) / 2, z0, x1 - x0 + T, T], [(x0 + x1) / 2, z1, x1 - x0 + T, T], [x0, (z0 + z1) / 2, T, z1 - z0], [x1, (z0 + z1) / 2, T, z1 - z0]]
      .forEach(([x, z, sx, sz], i) => this.edge.setMatrixAt(i, m.makeScale(sx, 1, sz).setPosition(x, plan.floor + 0.055, z)));
    this.edge.count = 4;
    this.edge.instanceMatrix.needsUpdate = true;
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
    this.spots.count = this.edge.count = this.crosses.count = 0;
    this.front.visible = false;
  }

  turn(by = 1) { if (this.active) { this.active.rot = (this.active.rot + by + 4) % 4; this.update(); } }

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
    if (key !== a.key) { a.key = key; a.why = a.slot ? '' : this.problem(a, you); a.ok = !a.why; a.tip = a.ok ? this.state.advice(a) : ''; a.bad = a.slot ? new Set() : clashes(plan, this.state.onGrid(a.id), a); }

    const g = this.ghost(a.type);
    g.position.set(a.x, plan.floor + (a.slot ? 0.085 : 0.01), a.z);
    g.rotation.y = (a.rot * Math.PI) / 2;
    const colour = a.ok ? GOOD : BAD;
    this.mat.uniforms.color.value.copy(colour);
    const { front } = ITEMS[a.type];
    this.front.visible = front !== undefined;
    if (this.front.visible) {
      const way = (a.rot + front) % 4;
      const out = footprint(a.type, a.rot)[way % 2 ? 0 : 1] * CELL / 2;
      this.front.position.set(a.x, plan.floor + 0.075, a.z);
      this.front.rotation.y = (way * Math.PI) / 2;
      // From high up it would shrink to a speck
      const k = Math.max(1, this.camera.position.distanceTo(this.front.position) * 0.13);
      for (const part of this.front.children) { part.scale.copy(part.userData.size).multiplyScalar(k); part.position.z = out + part.userData.gap * k; }
    }
    this.edge.material.color.copy(colour);
    this.spots.count = this.edge.count = this.crosses.count = 0;
    if (!a.slot) {
      const m = new THREE.Matrix4();
      for (const [c, r] of squares(a)) {
        const q = plan.middle(c, r);
        // Only the squares in trouble go red. If the squares are fine but the spot isn't (it blocks a path, say), they all do.
        const good = a.ok || (a.bad.size && !a.bad.has(`${c},${r}`));
        this.spots.setColorAt(this.spots.count, good ? GOOD : BAD);
        if (!good) this.crosses.setMatrixAt(this.crosses.count++, m.makeTranslation(q.x, plan.floor + 0.06, q.z));
        this.spots.setMatrixAt(this.spots.count++, m.makeTranslation(q.x, plan.floor + 0.05, q.z));
      }
      this.crosses.instanceMatrix.needsUpdate = this.spots.instanceMatrix.needsUpdate = this.spots.instanceColor.needsUpdate = true;
      this.outline(a.col, a.row, ...footprint(a.type, a.rot));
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
