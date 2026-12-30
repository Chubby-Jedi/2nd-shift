// The building view: the roof comes off, the camera goes overhead, and the mouse arranges the room on a grid.
import * as THREE from 'three';
import { CELL, OUTSIDE, LANDING, FIXED, squares, snap, reachable } from '../core/grid.js';

const CUT = 2.0; // how much of the walls to keep, above the floor
const FOV = 42;
const clamp = THREE.MathUtils.clamp;
const HOME = 1.36; // steep enough to see over the front wall to the first row

export class Builder {
  constructor(game, canvas) {
    this.game = game;
    this.canvas = canvas;
    this.on = false;
    this.hover = null;
    this.mouse = new THREE.Vector2();
    this.ray = new THREE.Raycaster();
    this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.clip = [new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)];
    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.name = 'effects'; // keeps it out of reflections
    game.scene.add(this.group);
    this.hoverSpots = new THREE.InstancedMesh(new THREE.PlaneGeometry(CELL * 0.94, CELL * 0.94).rotateX(-Math.PI / 2), this.paint('#ffffff', 0.4), 40);
    this.hoverSpots.frustumCulled = false;
    this.hoverSpots.renderOrder = 6;

    canvas.addEventListener('pointermove', (e) => {
      if (!this.on) return;
      this.point(e);
      if (this.orbiting) { this.goal.yaw -= e.movementX * 0.006; this.goal.tilt = clamp(this.goal.tilt + e.movementY * 0.005, 0.7, 1.5); }
      if (this.dragging) { const k = (2 * Math.tan((FOV * Math.PI) / 360) * this.far) / innerHeight; this.pan(-e.movementX * k, -e.movementY * k); }
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.on) return;
      this.point(e);
      if (e.button === 2) { this.orbiting = true; canvas.setPointerCapture(e.pointerId); }
      if (e.button === 1) { this.dragging = true; e.preventDefault(); canvas.setPointerCapture(e.pointerId); }
      if (e.button === 0) { this.aim(); if (this.game.placement.active || this.hover) this.click(); else { this.dragging = true; canvas.setPointerCapture(e.pointerId); } }
    });
    addEventListener('pointerup', () => { this.orbiting = this.dragging = false; });
    addEventListener('resize', () => { if (this.on) this.recentre(); });
    canvas.addEventListener('contextmenu', (e) => { if (this.on) e.preventDefault(); });
    canvas.addEventListener('wheel', (e) => { if (this.on) { e.preventDefault(); this.point(e); this.zoom(Math.exp(clamp(e.deltaY, -240, 240) * 0.0012), true); } }, { passive: false });
  }

  paint(color, opacity, extra = {}) { return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, fog: false, ...extra }); }

  point(e) { const r = this.canvas.getBoundingClientRect(); this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2); }

  pan(right, down) {
    const { plan } = this.game.state;
    const { goal } = this;
    goal.x = clamp(goal.x + right * Math.cos(goal.yaw) + down * Math.sin(goal.yaw), plan.x, plan.x + plan.cols * CELL);
    goal.z = clamp(goal.z + down * Math.cos(goal.yaw) - right * Math.sin(goal.yaw), plan.z, plan.z + plan.rows * CELL);
  }

  /** Closer (below 1) or further. Toward the mouse when it's the wheel, so what you point at stays put. */
  zoom(by, toMouse = false) {
    const { goal } = this;
    const was = goal.far;
    goal.far = clamp(was * by, 4, this.farthest);
    const p = this.game.placement.point;
    if (toMouse && p && goal.far < was) { const k = 1 - goal.far / was; const { plan } = this.game.state; goal.x = clamp(goal.x + (p.x - goal.x) * k, plan.x, plan.x + plan.cols * CELL); goal.z = clamp(goal.z + (p.z - goal.z) * k, plan.z, plan.z + plan.rows * CELL); }
  }

  /** Quarter turns that line the room up with the screen again. */
  swing(way) { this.goal.yaw = (Math.round(this.goal.yaw / (Math.PI / 2)) + way) * (Math.PI / 2); }

  /** Whole room, square on. */
  recentre() {
    const { plan } = this.game.state;
    this.cover = this.covered();
    Object.assign(this.goal, { x: plan.x + (plan.cols * CELL) / 2, z: plan.z + (plan.rows * CELL) / 2, yaw: Math.round(this.goal.yaw / (Math.PI * 2)) * Math.PI * 2, tilt: HOME, far: this.fit() });
  }

  /** The camera glides to where it was asked to go. */
  glide(dt) {
    const { goal } = this;
    const k = dt === Infinity ? 1 : 1 - Math.exp(-dt * 14);
    this.target.x += (goal.x - this.target.x) * k; this.target.z += (goal.z - this.target.z) * k;
    this.yaw += (goal.yaw - this.yaw) * k; this.tilt += (goal.tilt - this.tilt) * k; this.far += (goal.far - this.far) * k;
  }

  enter() {
    const { game } = this;
    const { plan } = game.state;
    this.on = true;
    this.orbiting = this.dragging = false;
    this.mouse.set(0, 0);
    this.hover = null;
    this.target = new THREE.Vector3(plan.x + (plan.cols * CELL) / 2, plan.floor, plan.z + (plan.rows * CELL) / 2);
    this.yaw = this.tilt = this.far = 0;
    this.goal = { yaw: 0 };
    this.farthest = Math.max(plan.cols, plan.rows) * CELL * 2.6;
    document.body.classList.add('building');
    this.game.bar.update();
    this.recentre();
    this.glide(Infinity);
    this.draw(plan);
    this.group.visible = true;
    game.effects.group.visible = false;
    this.ground.constant = -plan.floor;
    this.clip[0].constant = plan.floor + CUT;
    game.renderer.clippingPlanes = this.clip;
    game.pipeline.dollhouse = true;
    game.pipeline.cut = true;
    this.aim();
  }

  exit() {
    if (!this.on) return;
    const { game } = this;
    this.on = false;
    this.group.visible = false;
    game.effects.group.visible = true;
    game.placement.point = null;
    game.renderer.clippingPlanes = [];
    game.pipeline.dollhouse = false;
    game.pipeline.cut = true;
    game.camera.fov = 70;
    game.camera.clearViewOffset();
    game.camera.updateProjectionMatrix();
    document.body.classList.remove('building');
    this.free();
  }

  /** Far enough back to see the whole floor, whatever the window's shape. */
  fit() {
    const { plan } = this.game.state;
    const half = Math.tan((FOV * Math.PI) / 360);
    const clear = 1 - this.cover / innerHeight; // the bar hides the bottom of the window
    return Math.min(this.farthest, Math.max((plan.rows * CELL * 0.68) / (half * clear), (plan.cols * CELL * 0.62) / (half * this.game.camera.aspect)));
  }

  /** How much of the window the bar covers, in pixels. Measured once per visit, so a busier bar can't nudge the camera under your mouse. */
  covered() { return innerHeight - this.game.bar.node.getBoundingClientRect().top; }

  /** You may have put a couch where you were standing. Step out of it, somewhere that isn't walled in. */
  free() {
    const { player, state, city } = this.game;
    const { plan } = state;
    const taken = new Set(state.onGrid().filter((i) => i.type !== 'rug').flatMap((i) => [...squares(i)].map(([c, r]) => r * plan.cols + c)));
    const walk = reachable(plan, (c, r) => taken.has(r * plan.cols + c));
    const [c, r] = plan.cellAt(player.x, player.z);
    if (!plan.inside(c, r)) return;
    if (walk.has(r * plan.cols + c) && !city.colliders.boxes.some((b) => b.enabled && city.colliders.overlaps(player.x, player.z, 0.31, b))) return;
    let best = [Infinity, null];
    for (const k of walk) {
      const m = plan.middle(k % plan.cols, Math.floor(k / plan.cols));
      if (city.colliders.boxes.some((b) => b.enabled && city.colliders.overlaps(m.x, m.z, 0.31, b))) continue;
      const far = Math.hypot(m.x - player.x, m.z - player.z);
      if (far < best[0]) best = [far, m];
    }
    if (best[1]) player.place({ ...best[1], yaw: player.yaw, pitch: player.pitch });
  }

  /** Floor squares, grid lines, and a lid over everything that isn't this property. */
  draw(plan) {
    for (const o of [...this.group.children]) { this.group.remove(o); if (o !== this.hoverSpots) { o.geometry.dispose(); o.material.dispose(); } }
    const y = plan.floor + 0.045;
    const quads = (list, height) => {
      const p = [];
      for (const [x0, z0, x1, z1] of list) p.push(x0, height, z0, x0, height, z1, x1, height, z1, x0, height, z0, x1, height, z1, x1, height, z0);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      return g;
    };
    const cell = (c, r) => [plan.x + c * CELL, plan.z + r * CELL, plan.x + (c + 1) * CELL, plan.z + (r + 1) * CELL];
    const kinds = { lid: [], door: [], fixed: [], check: [] };
    const thin = [];
    const thick = [];
    const inside = (c, r) => plan.at(c, r) !== OUTSIDE;
    for (let r = 0; r < plan.rows; r++) for (let c = 0; c < plan.cols; c++) {
      const k = plan.at(c, r);
      if (k === OUTSIDE) { kinds.lid.push(cell(c, r)); continue; }
      if (k === LANDING) kinds.door.push(cell(c, r));
      if (k === FIXED) kinds.fixed.push(cell(c, r));
      if (((c >> 1) + (r >> 1)) % 2) kinds.check.push(cell(c, r));
    }
    for (let r = 0; r <= plan.rows; r++) for (let c = 0; c <= plan.cols; c++) {
      const [x, z] = [plan.x + c * CELL, plan.z + r * CELL];
      if (inside(c, r) || inside(c, r - 1)) (r % 2 && inside(c, r) && inside(c, r - 1) ? thin : thick).push(x, y, z, x + CELL, y, z);
      if (inside(c, r) || inside(c - 1, r)) (c % 2 && inside(c, r) && inside(c - 1, r) ? thin : thick).push(x, y, z, x, y, z + CELL);
    }
    const [X0, Z0, X1, Z1] = [plan.x, plan.z, plan.x + plan.cols * CELL, plan.z + plan.rows * CELL];
    kinds.lid.push([X0 - 90, Z0 - 90, X1 + 90, Z0], [X0 - 90, Z1, X1 + 90, Z1 + 90], [X0 - 90, Z0, X0, Z1], [X1, Z0, X1 + 90, Z1]);
    const add = (geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = order; m.frustumCulled = false; this.group.add(m); };
    add(quads(kinds.lid, plan.floor + CUT - 0.002), new THREE.MeshBasicMaterial({ color: '#1a2438', side: THREE.DoubleSide, transparent: true, depthFunc: THREE.AlwaysDepth, toneMapped: false, fog: false }), 2);
    add(quads(kinds.check, y - 0.003), this.paint('#ffffff', 0.07), 3);
    if (kinds.door.length) add(quads(kinds.door, y), this.paint('#ffc145', 0.42), 4);
    if (kinds.fixed.length) add(quads(kinds.fixed, y), this.paint('#1f2a40', 0.35), 4);
    for (const [pts, opacity] of [[thin, 0.28], [thick, 0.7]]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#fff6e3', transparent: true, opacity, depthWrite: false, toneMapped: false, fog: false }));
      l.renderOrder = 5;
      l.frustumCulled = false;
      this.group.add(l);
    }
    this.hoverSpots.count = 0;
    this.group.add(this.hoverSpots);
  }

  /** What the mouse is over: a spot on the floor, and the thing standing there. */
  aim() {
    const { game } = this;
    this.look();
    this.ray.setFromCamera(this.mouse, game.camera);
    const hit = this.ray.ray.intersectPlane(this.ground, new THREE.Vector3());
    if (hit) game.placement.point = { x: hit.x, z: hit.z };
    this.hover = null;
    if (!game.placement.active) {
      let best = Infinity;
      for (const [id, v] of game.greenhouse.views) {
        const h = this.ray.intersectObject(v.solid ?? v.group, true).find((i) => i.point.y < this.clip[0].constant);
        // A rug is only picked when nothing stands on that spot
        const far = h ? h.distance + (v.it.type === 'rug' ? 50 : 0) : Infinity;
        if (far < best) { best = far; this.hover = id; }
      }
    }
    const item = this.hover && game.state.item(this.hover);
    this.hoverSpots.count = 0;
    if (item) {
      const { plan } = game.state;
      const m = new THREE.Matrix4();
      const at = item.type === 'pot' && game.state.lightFor(item) ? [plan.cellAt(item.x, item.z)] : squares({ type: item.type, rot: item.rot, ...snap(plan, item.type, item.x, item.z, item.rot) });
      for (const [c, r] of at) { const q = plan.middle(c, r); this.hoverSpots.setMatrixAt(this.hoverSpots.count++, m.makeTranslation(q.x, plan.floor + 0.05, q.z)); }
      this.hoverSpots.instanceMatrix.needsUpdate = true;
    }
    this.canvas.style.cursor = game.placement.active || this.dragging ? 'grabbing' : item ? 'grab' : 'default';
  }

  click() {
    const { game } = this;
    if (game.placement.active) { game.placement.update(); game.putDown(); return; }
    const item = this.hover && game.state.item(this.hover);
    if (item) game.startPlacing(item.type, item.id);
  }

  look() {
    const { camera } = this.game;
    const flat = Math.cos(this.tilt) * this.far;
    camera.position.set(this.target.x + Math.sin(this.yaw) * flat, this.target.y + Math.sin(this.tilt) * this.far, this.target.z + Math.cos(this.yaw) * flat);
    camera.rotation.set(-this.tilt, this.yaw, 0);
    camera.fov = FOV;
    camera.setViewOffset(innerWidth, innerHeight, 0, this.cover / 2, innerWidth, innerHeight); // middle of the part you can see
    camera.updateMatrixWorld();
  }

  update(dt) {
    const { input } = this.game;
    const h = input.held.bind(input);
    const right = h('KeyD') + h('ArrowRight') - h('KeyA') - h('ArrowLeft');
    const down = h('KeyS') + h('ArrowDown') - h('KeyW') - h('ArrowUp');
    const step = this.far * 0.7 * dt;
    if (right || down) this.pan(right * step, down * step);
    this.goal.yaw += (h('KeyE') - h('KeyQ')) * dt * 1.8;
    const closer = h('Equal') + h('NumpadAdd') - h('Minus') - h('NumpadSubtract');
    if (closer) this.zoom(Math.exp(-closer * dt * 1.4));
    this.glide(dt);
    this.aim();
  }

  dispose() { this.exit(); this.canvas.style.cursor = ''; }
}
