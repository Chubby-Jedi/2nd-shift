// The hands-on jobs you do up close: watering, filling the can, harvesting. The camera leans in, your hands follow the mouse.
// The rules are in core/jobs.js. Nothing you own changes until a job is finished, so walking away loses nothing.
import * as THREE from 'three';
import { WaterJob, HarvestJob } from '../core/jobs.js';
import { model, budCluster, budSpot, POT_TOP } from '../world/growmodels.js';
import { upFront } from './hands.js';
import { SINK } from '../world/apartment.js';

const LEAN = 0.32; // seconds for the camera to move in, and a bit less to move out
const DROPS = 26;
const BITS = 36;
const ease = (t) => t * t * (3 - 2 * t);
const v = new THREE.Vector3();
const q = new THREE.Quaternion();
const m = new THREE.Matrix4();
const tint = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

export class Jobs {
  constructor(game, hud) {
    Object.assign(this, { game, hud, job: null, shot: null, lean: 0, endedAt: -1e9, cursor: { x: 0, y: 0 }, eye: new THREE.Vector3(), aim: new THREE.Quaternion(), bits: [] });
    const { scene } = game;
    const bead = new THREE.IcosahedronGeometry(1, 0);
    this.water = new THREE.InstancedMesh(bead, new THREE.MeshBasicMaterial({ color: '#8fd4ff', transparent: true, opacity: 0.85 }), DROPS * 2);
    this.confetti = new THREE.InstancedMesh(bead, new THREE.MeshBasicMaterial({ toneMapped: false }), BITS);
    for (const o of [this.water, this.confetti]) { o.frustumCulled = false; o.name = 'effects'; o.count = 0; scene.add(o); }
    // Always on top, so leaves can't hide where to aim
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(0.86, 40).rotateX(-Math.PI / 2), this.ring.material.clone());
    this.ring.add(this.disc);
    this.disc.material.opacity = 0.22;
    this.ring.renderOrder = this.disc.renderOrder = 11;
    this.ring.name = 'effects';
    this.ring.visible = false;
    this.ring.userData.roams = true; // not a fixture: Sight mustn't file it under the place it was made
    scene.add(this.ring);
    // One of these round every bud still to pick
    this.marks = new THREE.InstancedMesh(new THREE.RingGeometry(0.8, 1, 24), this.ring.material.clone(), 12);
    Object.assign(this.marks, { frustumCulled: false, name: 'effects', renderOrder: 10, count: 0 });
    scene.add(this.marks);
  }

  get busy() { return !!this.job; }

  begin(job) {
    this.end();
    this.job = { t: 0, over: 0, props: [], ...job };
    for (const p of this.job.props) this.game.scene.add(p);
    this.cursor.x = this.cursor.y = 0;
    this.game.input.takeLook();
    this.game.input.takePresses();
    this.hud.open(this.job);
  }

  /** Let go of everything. `lean` runs back down by itself, so the camera doesn't jump. */
  end() {
    const { job } = this;
    this.job = null;
    this.last = job;
    this.ring.visible = false;
    this.water.count = this.marks.count = 0;
    if (!job) return;
    this.endedAt = performance.now();
    for (const p of job.props) { p.removeFromParent(); p.userData.own?.forEach((geo) => geo.dispose()); }
    job.tidy?.();
    this.hud.close();
  }

  cancel() { if (!this.job) return; this.job.bail?.(); this.end(); this.game.sound.play('click'); }

  /** The one place a job is allowed to change what you own. Runs once, then a short flourish. */
  finish() {
    const { job } = this;
    if (!job || job.finished) return;
    job.finished = true;
    job.done();
    this.hud.finish(job);
  }

  // ---- Every frame ----
  update(dt) {
    const { job, game } = this;
    const { input, camera } = game;
    // The camera first: aiming is worked out from where it ends up, not from where your head is.
    // It leans from there to where the job wants it, and back
    this.lean = Math.max(0, Math.min(1, this.lean + (this.job || this.shot ? dt / LEAN : -dt / (LEAN * 0.8))));
    if (this.lean > 0) {
      const to = this.job ?? this.shot; // shot: somewhere a panel wants the camera
      if (to) { this.eye.copy(to.eye); m.lookAt(to.eye, to.look, UP); this.aim.setFromRotationMatrix(m); }
      const k = ease(this.lean);
      camera.position.lerp(this.eye, k);
      camera.quaternion.slerp(this.aim, k);
      camera.updateMatrixWorld();
    }
    if (job) {
      const k = 1.7 / Math.max(360, innerHeight) * game.settings.sensitivity;
      const was = (job.was ??= { x: 0, y: 0 });
      was.x = this.cursor.x; was.y = this.cursor.y;
      // Where the cursor was at the moment of each click, not where it has got to by the time the picture catches up
      job.clicks = input.takePresses().map((p) => (p.locked
        ? { x: was.x + p.dx * k / camera.aspect * 1.2, y: was.y - p.dy * k } : p.mouse ? { x: (p.px / innerWidth) * 2 - 1, y: 1 - (p.py / innerHeight) * 2 } : { x: was.x, y: was.y }));
      this.point();
      const [dx, dy] = input.takeLook();
      const keys = dt * 1.5;
      if (input.steering) { this.cursor.x += dx * k / camera.aspect * 1.2; this.cursor.y -= dy * k; }
      this.cursor.x += ((input.held('KeyD') || input.held('ArrowRight')) - (input.held('KeyA') || input.held('ArrowLeft'))) * keys;
      this.cursor.y += ((input.held('KeyW') || input.held('ArrowUp')) - (input.held('KeyS') || input.held('ArrowDown'))) * keys;
      this.cursor.x = Math.max(-0.95, Math.min(0.95, this.cursor.x));
      this.cursor.y = Math.max(-0.9, Math.min(0.9, this.cursor.y));
      job.t += dt;
      job.step(dt);
      if (this.job !== job) return;
      this.hud.update(job, this.cursor);
      if (job.finished && (job.over += dt) > (job.outro ?? 0.4)) this.end();
    }
    this.fly(dt);
  }

  /** Without a captured mouse, the job follows the real pointer. */
  point() {
    const { input } = this.game;
    if (input.steering || !input.moved) return;
    input.moved = false;
    this.cursor.x = (input.px / innerWidth) * 2 - 1;
    this.cursor.y = 1 - (input.py / innerHeight) * 2;
  }

  get holding() { const { input } = this.game; return !!(input.held('KeyE') || input.held('Space') || input.dragging); }

  /** A spot in the world as cursor coordinates. */
  onScreen(p) { v.copy(p).project(this.game.camera); return { x: v.x, y: v.y }; }

  /** Where the cursor points on a level plane. */
  onPlane(y) {
    const { camera } = this.game;
    v.set(this.cursor.x, this.cursor.y, 0.5).unproject(camera).sub(camera.position);
    const k = v.y < -1e-4 ? (y - camera.position.y) / v.y : 4;
    return new THREE.Vector3().copy(camera.position).addScaledVector(v, Math.min(k, 40));
  }

  burst(at, colours, n = 8, speed = 1) {
    for (let i = 0; i < n; i++) {
      if (this.bits.length >= BITS) this.bits.shift();
      const a = Math.random() * Math.PI * 2;
      this.bits.push({ p: at.clone(), v: new THREE.Vector3(Math.cos(a) * 0.5, 0.7 + Math.random() * 0.7, Math.sin(a) * 0.5).multiplyScalar(speed), life: 0.5 + Math.random() * 0.25, age: 0, size: 0.008 + Math.random() * 0.008, colour: colours[i % colours.length] });
    }
  }

  fly(dt) {
    this.bits = this.bits.filter((b) => (b.age += dt) < b.life);
    const c = new THREE.Color();
    this.bits.forEach((b, i) => {
      b.v.y -= dt * 3.2;
      b.p.addScaledVector(b.v, dt);
      this.confetti.setMatrixAt(i, m.compose(b.p, q.identity(), v.setScalar(b.size * (1 - b.age / b.life))));
      this.confetti.setColorAt(i, c.set(b.colour));
    });
    this.confetti.count = this.bits.length;
    if (!this.bits.length) return;
    this.confetti.instanceMatrix.needsUpdate = true;
    this.confetti.instanceColor.needsUpdate = true;
  }

  /** A stream from one point to another, plus a little splash. arch: how far it bows up on the way. */
  pour(from, to, t, { arch = 0.05, width = 0.011, spread = 0, on = true } = {}) {
    if (!on) { this.water.count = 0; return; }
    for (let i = 0; i < DROPS; i++) {
      const k = (t * 2.6 + i / DROPS) % 1;
      v.lerpVectors(from, to, k);
      v.y += Math.sin(k * Math.PI) * arch;
      v.x += Math.sin(i * 7) * spread * k; v.z += Math.cos(i * 5) * spread * k;
      this.water.setMatrixAt(i, m.compose(v, q.identity(), new THREE.Vector3(width, width * 2.1, width)));
    }
    for (let i = 0; i < DROPS; i++) {
      const k = (t * 3.4 + i * 0.37) % 1;
      const a = i * 2.4;
      const r = (0.02 + (i % 4) * 0.014) * k + spread * 0.6;
      this.water.setMatrixAt(DROPS + i, m.makeScale(0.005 * (1 - k), 0.005 * (1 - k), 0.005 * (1 - k)).setPosition(to.x + Math.cos(a) * r, to.y + Math.sin(k * Math.PI) * 0.035, to.z + Math.sin(a) * r));
    }
    this.water.count = DROPS * 2;
    this.water.instanceMatrix.needsUpdate = true;
  }

  /** Which way you're facing the thing from, level, and how far back the camera can sit without backing into a wall. light: work from its open side. */
  approach(x, z, far, light = null) {
    const { player, state: { plan } } = this.game;
    const d = new THREE.Vector3(player.x - x, 0, player.z - z);
    if (light) {
      const a = (light.rot * Math.PI) / 2;
      const front = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      const yours = front.dot(d) < 0 ? -1 : 1;
      const room = [yours, -yours].find((s) => plan.at(...plan.cellAt(x + front.x * s * far, z + front.z * s * far)));
      if (room) return { dir: front.multiplyScalar(room), far };
    }
    const long = d.length() || 1;
    return { dir: d.multiplyScalar(1 / long), far: Math.max(0.62, Math.min(far, long + 0.15)) };
  }

  // ---- Watering ----
  startWater(pot, done) {
    const { game } = this;
    const { state, settings, sound } = game;
    const { level } = state.data.can;
    const rules = new WaterJob({ wide: !!state.can.wide, steady: settings.steady });
    const y = state.plan.floor + POT_TOP + (state.lightFor(pot) ? 0.085 : 0) + 0.03;
    const soil = new THREE.Vector3(pot.x, y, pot.z);
    const { dir, far } = this.approach(pot.x, pot.z, 1.0, state.lightFor(pot));
    const side = new THREE.Vector3(dir.z, 0, -dir.x); // your right
    const can = upFront(game.hands.can(level));
    const rose = game.hands.rose(level);
    const REACH = 0.3; // metres per unit of aim
    const hit = soil.clone();
    const out = new THREE.Vector3();
    let tilt = 0;
    let loud = 0;
    this.begin({
      kind: 'water', pot: pot.id, title: 'Water', hint: settings.steady ? 'Hold the mouse button or E over the ring' : 'Hold the mouse button or E, and follow the ring round the pot', props: [can],
      eye: soil.clone().addScaledVector(dir, far).add(v.set(0, 0.78, 0)), look: soil.clone().add(v.set(0, 0.12, 0)),
      progress: () => rules.fill, rules,
      done: () => { done(rules.verdict); this.burst(soil, ['#8fd4ff', '#ffffff', '#7fe0a4'], 14); },
      step: (dt) => {
        const { job } = this;
        const p = this.onPlane(y).sub(soil);
        rules.aim.x = p.dot(side) / REACH;
        rules.aim.y = -p.dot(dir) / REACH;
        const far1 = Math.hypot(rules.aim.x, rules.aim.y);
        if (far1 > 1.5) { rules.aim.x *= 1.5 / far1; rules.aim.y *= 1.5 / far1; }
        rules.pouring = !job.finished && this.holding && job.t > LEAN * 0.8;
        rules.update(dt);
        const t = rules.target;
        const on = rules.onTarget;
        this.ring.visible = !job.finished;
        this.ring.position.copy(soil).addScaledVector(side, t.x * REACH).addScaledVector(dir, -t.y * REACH);
        this.ring.scale.setScalar(rules.radius * REACH);
        for (const o of [this.ring, this.disc]) o.material.color.set(on ? '#7fe0a4' : '#ffc145');
        hit.copy(soil).addScaledVector(side, rules.aim.x * REACH).addScaledVector(dir, -rules.aim.y * REACH);
        if (far1 > 0.8) hit.y -= 0.12; // over the rim and onto the tray
        // The can hangs in front and to the right, its rose just short of where the water lands
        const lift = ease(Math.min(1, job.t / LEAN));
        tilt += ((rules.pouring ? 0.62 : 0.12) - tilt) * Math.min(1, dt * 12);
        can.rotation.set(-tilt, Math.atan2(dir.x, dir.z) + 0.62, 0, 'YXZ');
        out.copy(hit).setY(y).addScaledVector(dir, 0.17).addScaledVector(side, 0.12).add(v.set(0, 0.2, 0));
        can.position.copy(out).sub(v.copy(rose).applyEuler(can.rotation)).y -= (1 - lift) * 0.5;
        this.pour(out, hit, job.t, { on: rules.pouring, spread: rules.radius > 0.4 ? 0.055 : 0.02 });
        if (rules.pouring && job.t > loud) { loud = job.t + 0.45; sound.play('pour'); }
        if (rules.done) this.finish();
      },
    });
  }

  // ---- Filling the can ----
  /** barrel: a dunk instead of the tap. */
  startFill(barrel, done) {
    const { game } = this;
    const { level } = game.state.data.can;
    const can = upFront(game.hands.can(level));
    const s = game.hands.canSize(level);
    const at = barrel ? new THREE.Vector3(barrel.x, game.state.plan.floor + 0.98, barrel.z) : new THREE.Vector3(SINK.spout.x, SINK.spout.y - 0.27, SINK.spout.z);
    const { dir, far } = barrel ? this.approach(barrel.x, barrel.z, 0.95) : { dir: new THREE.Vector3(0.1, 0, 1).normalize(), far: 0.9 };
    const yaw = Math.atan2(dir.x, dir.z) + 0.25;
    const mouth = new THREE.Vector3(0, 0.02 * s, -0.15 * s); // middle of the can, seen from the handle
    const top = new THREE.Vector3();
    let level01 = 0;
    this.begin({
      kind: 'fill', title: barrel ? 'Dunk the can' : 'Fill the can', hint: '', props: [can], outro: 0.3,
      eye: at.clone().addScaledVector(dir, far).add(v.set(0, 0.62, 0)), look: at.clone().add(v.set(0, 0.06, 0)),
      progress: () => level01,
      done,
      step: (dt) => {
        const { job } = this;
        const lift = ease(Math.min(1, job.t / LEAN));
        level01 = Math.max(0, Math.min(1, (job.t - LEAN) / 0.85));
        const dip = barrel ? Math.sin(level01 * Math.PI) : 0;
        can.rotation.set(-dip * 0.55, yaw, 0, 'YXZ');
        // Tap: the open half of the can sits right under the spout
        can.position.copy(at).add(v.set(0, 0.105 * s - dip * 0.15 - (1 - lift) * 0.35, 0)).sub(top.copy(mouth).setY(0).applyEuler(can.rotation));
        if (barrel) this.pour(v.copy(at).setY(at.y + 0.02).clone(), at, job.t, { on: dip > 0.4, spread: 0.12, width: 0.007 });
        else { top.set(at.x, at.y + 0.16 * s, at.z); this.pour(SINK.spout, top, job.t, { on: level01 > 0 && level01 < 1, arch: 0 }); }
        if (level01 > 0 && !job.loud) { job.loud = true; game.sound.play('pour'); }
        if (level01 >= 1) this.finish();
      },
    });
  }

  // ---- Harvesting ----
  /** view: the greenhouse's record of this pot, for the plant's exact pose. */
  startHarvest(view, strain, count, taken, colours, done) {
    const { game } = this;
    const { sound, settings } = game;
    const rules = new HarvestJob(count, taken);
    const pot = view.it;
    const { dir, far } = this.approach(pot.x, pot.z, 0.98, game.state.lightFor(pot));
    const side = new THREE.Vector3(dir.z, 0, -dir.x);
    const base = new THREE.Vector3(pot.x, game.state.plan.floor + POT_TOP + (game.state.lightFor(pot) ? 0.085 : 0), pot.z);
    const right = upFront(game.hands.scissors());
    const left = upFront(game.hands.hand('palm', true));
    const buds = Array.from({ length: count }, (_, i) => {
      const spot = budSpot(i);
      const obj = model((b) => budCluster(b, 0, -0.35, 0, 1, strain));
      game.hands.dressUp(obj);
      const g = new THREE.Group();
      g.add(obj);
      g.userData.own = obj.children.map((o) => o.geometry);
      return { g, spot, home: new THREE.Vector3(), cut: -1, from: new THREE.Vector3() };
    });
    const palm = new THREE.Vector3();
    const goal = new THREE.Vector3();
    let near = -1;
    let snap = 0;
    let waiting = []; // clicks that haven't found a bud yet: they get a moment, since the cursor may still be arriving
    const wide = settings.steady ? 0.42 : 0.2;
    const aspect = () => game.camera.aspect;
    /** The bud closest to the line a-b on screen, within reach. */
    const closest = (a, b, reach) => {
      let best = reach, found = -1;
      const [lx, ly] = [(b.x - a.x) * aspect(), b.y - a.y];
      const long = lx * lx + ly * ly;
      for (const i of rules.left) {
        const p = buds[i].at;
        const [px, py] = [(p.x - a.x) * aspect(), p.y - a.y];
        const k = long ? Math.max(0, Math.min(1, (px * lx + py * ly) / long)) : 0;
        const d = Math.hypot(px - lx * k, py - ly * k);
        if (d < best) { best = d; found = i; }
      }
      return found;
    };
    const cut = (i) => {
      const { job } = this;
      const streak = rules.snip(i, job.t);
      if (!streak) return;
      const b = buds[i];
      b.cut = job.t; b.from.copy(b.home);
      upFront(b.g);
      snap = 1;
      this.burst(b.home, colours, 7, 0.8);
      sound.play('snip');
      sound.pluck(rules.count - rules.left.size + Math.min(3, streak - 1));
    };
    for (const [i, b] of buds.entries()) if (!rules.left.has(i)) b.g.visible = false; // cut on an earlier visit
    game.greenhouse.bare = pot.id;
    this.begin({
      kind: 'harvest', pot: pot.id, title: 'Harvest', hint: 'Click each bud, or hold and sweep across them', props: [right, left, ...buds.map((b) => b.g)], outro: 0.45,
      eye: base.clone().addScaledVector(dir, far).add(v.set(0, 0.72, 0)), look: base.clone().add(v.set(0, 0.42, 0)),
      progress: () => rules.progress, rules, buds,
      // Stopping early keeps what you cut: the rest waits on the plant
      tidy: () => { game.greenhouse.bare = null; if (!this.last.finished && rules.cut.length) done(rules.cut); },
      done: () => { done(rules.cut); this.burst(palm.clone().add(v.set(0, 0.08, 0)), colours, 16, 1.2); },
      step: (dt) => {
        const { job } = this;
        const lift = ease(Math.min(1, job.t / LEAN));
        const pose = view.plant;
        pose?.updateWorldMatrix(true, false);
        const ready = job.t > LEAN * 0.8 && !job.finished;
        for (const i of rules.left) {
          const b = buds[i];
          if (pose) b.home.set(b.spot.x, b.spot.y, b.spot.z).applyMatrix4(pose.matrixWorld);
          b.at = this.onScreen(b.home);
        }
        const lit = near; // the one that was highlighted in the picture you were looking at when you clicked
        waiting.push(...job.clicks.map((c) => ({ ...c, lit, t: job.t })));
        if (ready) {
          waiting = waiting.filter((c) => {
            let i = closest(c, c, wide);
            // Clicked while that one was glowing, near enough: it's the one you meant
            if (rules.left.has(c.lit) && Math.hypot((buds[c.lit].at.x - c.x) * aspect(), buds[c.lit].at.y - c.y) < wide * 1.35) i = c.lit;
            if (i < 0) i = closest(this.cursor, this.cursor, wide);
            if (i >= 0) { cut(i); job.lastCut = job.t; return false; }
            return job.t - c.t < 0.2;
          });
          // Holding and sweeping: everything the cursor passed on its way here, however far it got in one frame
          if (this.holding && job.t - (job.lastCut ?? -1) > 0.13) {
            for (let n = Math.max(1, Math.floor(dt / 0.13)); n > 0; n--) {
              const i = closest(job.was, this.cursor, wide);
              if (i < 0) break;
              cut(i);
              job.lastCut = job.t;
            }
          }
        }
        near = closest(this.cursor, this.cursor, wide);
        palm.copy(base).addScaledVector(dir, 0.3).addScaledVector(side, -0.3).add(v.set(0, 0.2 - (1 - lift) * 0.4, 0));
        left.position.copy(palm);
        left.rotation.set(0.12, Math.atan2(dir.x, dir.z) - 0.35, 0, 'YXZ');
        snap = Math.max(0, snap - dt * 7);
        const pulse = 1 + Math.sin(job.t * 7) * 0.05;
        buds.forEach((b, i) => {
          const k = b.cut < 0 ? 0 : Math.min(1, (job.t - b.cut) / 0.38);
          if (!k) { b.g.position.copy(b.home); b.g.scale.setScalar(b.spot.s * (i === near ? 1.28 : pulse)); return; }
          v.set(Math.cos(i * 2.1) * 0.028, 0.022 + Math.floor(i / 3) * 0.03, Math.sin(i * 2.1) * 0.028).add(palm);
          b.g.position.lerpVectors(b.from, v, ease(k)).y += Math.sin(k * Math.PI) * 0.14;
          b.g.rotation.set(k * 5, k * 6 + i, 0);
          b.g.scale.setScalar(b.spot.s * (1 - k * 0.42));
        });
        // Scissors chase the cursor, blades to the bud
        if (near >= 0) goal.copy(buds[near].home); else { v.set(this.cursor.x, this.cursor.y, 0.5).unproject(game.camera).sub(game.camera.position).normalize(); goal.copy(game.camera.position).addScaledVector(v, 0.9); }
        right.rotation.set(0.16, Math.atan2(dir.x, dir.z) + 0.55, 0, 'YXZ');
        goal.sub(v.set(0, 0, -0.17).applyEuler(right.rotation));
        goal.y -= (1 - lift) * 0.4;
        right.position.lerp(goal, job.t < dt * 1.5 ? 1 : Math.min(1, dt * 18));
        right.open(snap > 0 ? 1 - snap : near >= 0 ? 1 : 0.55);
        let n = 0;
        if (!job.finished) for (const i of rules.left) {
          this.marks.setMatrixAt(n, m.compose(buds[i].home, game.camera.quaternion, v.setScalar((i === near ? 0.078 : 0.062 * pulse) * lift)));
          this.marks.setColorAt(n++, tint.set(i === near ? '#ffc145' : '#ffffff'));
        }
        this.marks.count = n;
        this.marks.instanceMatrix.needsUpdate = true;
        if (n) this.marks.instanceColor.needsUpdate = true;
        if (rules.done) this.finish();
      },
    });
  }
}
