// Shows what barrels and fans reach: shapes on the floor while arranging, and drifting air in normal play.
import * as THREE from 'three';
import { GEAR } from '../config.js';
import { ITEMS, CELL, OUTSIDE } from '../core/grid.js';
import { boosts, breeze, plantSpots, toWorld } from '../core/layout.js';

const PUFFS = 7; // streaks of air per fan
const flat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide });
const over = (color, opacity) => { const m = flat(color, opacity); m.depthTest = false; return m; }; // seen through furniture

export class Zones {
  constructor(scene, state) {
    this.state = state;
    this.floor = new THREE.Group();
    this.floor.name = 'effects';
    this.mats = { barrel: flat('#2f9dff', 0.22), barrelEdge: flat('#8fd2ff', 0.85), fan: flat('#5ff0d0', 0.2), fanEdge: flat('#a4ffe9', 0.85), wet: over('#5cc4ff', 1), dry: over('#ffffff', 0.5), rim: over('#8fd2ff', 1) };
    // One dot per square of the floor plan: nothing is painted where there is no floor
    this.mask = { map: { value: null }, at: { value: new THREE.Vector4() } };
    for (const m of Object.values(this.mats)) this.trim(m);
    this.disc = new THREE.CircleGeometry(GEAR.barrel.reach, 48).rotateX(-Math.PI / 2);
    this.mark = new THREE.RingGeometry(0.25, 0.32, 32).rotateX(-Math.PI / 2);
    this.dot = new THREE.CircleGeometry(0.25, 32).rotateX(-Math.PI / 2);
    this.ring = new THREE.RingGeometry(GEAR.barrel.reach - 0.05, GEAR.barrel.reach, 48).rotateX(-Math.PI / 2);
    this.square = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5); // grows along +z
    const arrow = new THREE.Shape([[-0.28, 0], [0, 0.22], [0.28, 0], [0.28, 0.09], [0, 0.31], [-0.28, 0.09]].map(([x, y]) => new THREE.Vector2(x, y)));
    this.arrow = new THREE.ShapeGeometry(arrow).rotateX(Math.PI / 2);
    this.air = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.007, 1).rotateX(Math.PI / 2).rotateZ(0.8), flat('#ffffff', 0.32), PUFFS * GEAR.fan.max);
    this.air.name = 'effects';
    this.air.frustumCulled = false;
    this.air.count = 0;
    scene.add(this.floor, this.air);
    this.time = 0;
    this.key = '';
  }

  trim(mat) {
    mat.onBeforeCompile = (s) => {
      s.uniforms.planMap = this.mask.map; s.uniforms.planAt = this.mask.at;
      s.vertexShader = `varying vec2 onPlan; uniform vec4 planAt;\n${s.vertexShader}`.replace('#include <project_vertex>', '#include <project_vertex>\nonPlan = ((modelMatrix * vec4(transformed, 1.0)).xz - planAt.xy) / planAt.zw;');
      s.fragmentShader = `varying vec2 onPlan; uniform sampler2D planMap;\n${s.fragmentShader}`.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (any(lessThan(onPlan, vec2(0.0))) || any(greaterThan(onPlan, vec2(1.0))) || texture2D(planMap, onPlan).r < 0.5) discard;');
    };
  }

  /** Learn the shape of a floor. */
  fit(plan) {
    if (this.fitted === plan) return;
    this.fitted = plan;
    const dots = new Uint8Array(plan.cols * plan.rows * 4);
    for (let r = 0; r < plan.rows; r++) for (let c = 0; c < plan.cols; c++) dots.fill(plan.at(c, r) === OUTSIDE ? 0 : 255, (r * plan.cols + c) * 4, (r * plan.cols + c + 1) * 4);
    this.mask.map.value?.dispose();
    this.mask.map.value = new THREE.DataTexture(dots, plan.cols, plan.rows);
    this.mask.map.value.needsUpdate = true;
    this.mask.at.value.set(plan.x, plan.z, plan.cols * CELL, plan.rows * CELL);
  }

  mesh(geo, mat, order) { const m = new THREE.Mesh(geo, mat); m.renderOrder = order; return m; }

  /** active: what is being carried. arranging: the building view is open. */
  update(dt, active, arranging) {
    this.time += dt;
    const { state } = this;
    const show = arranging || !!active;
    const placed = active ? [...state.placed.filter((p) => p.id !== active.id), { type: active.type, x: active.x, z: active.z, rot: active.rot }] : state.placed;
    const key = JSON.stringify([show, state.data.home, active?.type, placed.map((p) => [p.type, p.x, p.z, p.rot])]);
    if (key !== this.key) { this.key = key; this.rebuild(placed, show, active?.type === 'barrel'); }
    this.blow();
  }

  /** holding: a barrel is in your hands, so its circle is the thing to look at. */
  rebuild(placed, show, holding) {
    const { plan } = this.state;
    this.fit(plan);
    this.floor.clear();
    this.fans = placed.filter((p) => p.type === 'fan').map((fan) => ({ fan, far: breeze(plan, placed, fan) }));
    this.air.count = this.fans.length * PUFFS;
    if (!show) return;
    const y = plan.floor + 0.055;
    const barrels = placed.filter((p) => p.type === 'barrel');
    this.mats.barrel.opacity = holding ? 0.44 : 0.22;
    for (const b of barrels) {
      for (const m of [this.mesh(this.disc, this.mats.barrel, 5), this.mesh(this.ring, holding ? this.mats.rim : this.mats.barrelEdge, 6)]) { m.position.set(b.x, y, b.z); this.floor.add(m); }
    }
    // Every pot, and every place under a light where one could go: blue if a barrel reaches it, pale if not
    if (barrels.length) {
      const spots = [...placed.filter((p) => p.type === 'pot'), ...plantSpots(placed)];
      spots.forEach((s, i) => {
        if (spots.findIndex((o) => Math.hypot(o.x - s.x, o.z - s.z) < 0.1) !== i) return;
        const wet = boosts(plan, barrels, s).barrel;
        for (const geo of wet ? [this.mark, this.dot] : [this.mark]) {
          const m = this.mesh(geo, geo === this.dot ? this.mats.barrel : wet ? this.mats.wet : this.mats.dry, 8);
          m.position.set(s.x, y + 0.06, s.z);
          this.floor.add(m);
        }
      });
    }
    const from = ITEMS.fan.size[1] / 2;
    for (const { fan, far } of this.fans) {
      const g = new THREE.Group();
      g.position.set(fan.x, y + 0.004, fan.z);
      g.rotation.y = (fan.rot * Math.PI) / 2;
      const long = Math.max(0.02, far - from);
      const w = GEAR.fan.width;
      const strip = (x, z, sx, sz, mat, order) => { const m = this.mesh(this.square, mat, order); m.position.set(x, 0, z); m.scale.set(sx, 1, sz); g.add(m); };
      strip(0, from, w, long, this.mats.fan, 5);
      for (const s of [-1, 1]) strip(s * w / 2, from, 0.035, long, this.mats.fanEdge, 6);
      strip(0, far - 0.035, w, 0.035, this.mats.fanEdge, 6);
      for (let z = from + 0.2; z < far - 0.4; z += 0.75) { const a = this.mesh(this.arrow, this.mats.fanEdge, 6); a.position.z = z; g.add(a); }
      this.floor.add(g);
    }
  }

  blow() {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    for (const { fan, far } of this.fans) for (let i = 0; i < PUFFS; i++) {
      const t = (this.time * (0.42 + (i % 3) * 0.07) + i * 0.37) % 1;
      const p = toWorld(fan, ((i * 0.618) % 1 - 0.5) * GEAR.fan.width * (0.4 + t * 0.5), 0.2 + t * Math.max(0, far - 0.35));
      const size = Math.sin(t * Math.PI);
      m.compose(new THREE.Vector3(p.x, this.state.plan.floor + 0.32 + ((i * 0.41) % 1) * 0.5 + Math.sin(t * 7 + i) * 0.025, p.z), q.setFromAxisAngle(up, (fan.rot * Math.PI) / 2), new THREE.Vector3(size, 1, 0.42 * size + 0.001));
      this.air.setMatrixAt(n++, m);
    }
    if (n) this.air.instanceMatrix.needsUpdate = true;
  }
}
