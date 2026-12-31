// Works out what can't possibly be seen, so it never gets drawn: the street while you're indoors (except through a window or
// an open door), rooms you're not looking into, and anything past the fog. Also swaps city blocks for their light version further off.
import * as THREE from 'three';

const FRONT = -8.02; // both rooms have their front wall here, facing south
const EDGE = 0.2; // how much bigger openings count than they are, for sills and frames
export const HOLES = {
  home: { room: new THREE.Box3(new THREE.Vector3(-28, 0, -15.6), new THREE.Vector3(-18, 3.3, FRONT)), openings: [[-26.3, -23.7, 0.95, 2.65], [-21.05, -19.95, 0, 2.6, 'door']] },
  shop: { room: new THREE.Box3(new THREE.Vector3(-8, 0, -18), new THREE.Vector3(6, 4, FRONT)), openings: [[-7.45, -2.35, 0.7, 3], [-1.95, -0.05, 0, 3], [0.35, 5.45, 0.7, 3]] },
};

const corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

/** The four planes running from your eye through the edges of an opening. Reuses `out`. */
export function funnel(eye, [x0, x1, y0, y1], out) {
  corner[0].set(x0 - EDGE, y0 - EDGE, FRONT); corner[1].set(x1 + EDGE, y0 - EDGE, FRONT);
  corner[2].set(x1 + EDGE, y1 + EDGE, FRONT); corner[3].set(x0 - EDGE, y1 + EDGE, FRONT);
  const inside = eye.z < FRONT;
  for (let i = 0; i < 4; i++) {
    const [a, b] = [corner[i], corner[(i + 1) % 4]];
    out[i].setFromCoplanarPoints(eye, a, b);
    if (!inside) out[i].negate();
  }
  return out;
}

const far = new THREE.Vector3();
/** Does any of the box lie on the inner side of every plane? */
export function through(planes, box) {
  for (const p of planes) {
    far.set(p.normal.x > 0 ? box.max.x : box.min.x, p.normal.y > 0 ? box.max.y : box.min.y, p.normal.z > 0 ? box.max.z : box.min.z);
    if (p.distanceToPoint(far) < 0) return false;
  }
  return true;
}

export class Sight {
  /** doorShut: is the front door at home closed right now? */
  constructor(scene, doorShut) {
    Object.assign(this, { scene, doorShut, list: [], planes: {}, frustum: new THREE.Frustum(), vp: new THREE.Matrix4() });
    // Three.js decides what to draw first and draws shadows second. This stand-in goes last in the scene, and turns everything
    // back on in between, so what you can't see still casts its shadow. Except the spare version of a block: one of the two is enough.
    const gate = new THREE.Object3D();
    Object.assign(gate, { isLOD: true, autoUpdate: true, update: () => { if (this.shadows) this.restore(false); } });
    this.gate = gate;
  }

  /** where: 'home', 'shop' or 'out'. box: a Box3, or a function for things that move (three.js doesn't cull those itself, so say `moves`).
   *  lite: true for a far-off version, false for the full one, 'room' for the one in between that slow machines get up close indoors. ground: swaps all at once, since the tiles of the two don't line up. fine: small stuff the lightest preset does without. */
  add(object, where, { box, lite = null, ground = false, fine = false, moves = false }) {
    this.list.push({ object, where, box, lite, ground, fine, moves, off: false });
  }

  drop(object) { this.list = this.list.filter((i) => i.object !== object); }

  restore(spares = true) { for (const i of this.list) if (i.off && (spares || !i.spare)) { i.object.visible = true; i.off = false; } }

  /** Which room a point is in, or 'out'. */
  static place(p) {
    for (const [name, { room }] of Object.entries(HOLES)) if (p.x > room.min.x && p.x < room.max.x && p.z > room.min.z && p.z < FRONT) return name;
    return 'out';
  }

  update(camera, gfx, everything = false) {
    const lightGround = gfx.detail < 20;
    const simple = gfx.look === 'simple';
    this.restore();
    if (this.gate.parent !== this.scene || this.scene.children.at(-1) !== this.gate) this.scene.add(this.gate);
    this.shadows = gfx.shadows > 0;
    const eye = camera.position;
    const here = everything ? 'above' : Sight.place(eye);
    const views = {};
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const [name, { openings }] of Object.entries(HOLES)) {
      const near = Math.abs(eye.z - FRONT) < 0.35; // in the doorway you can see both ways
      views[name] = near || everything ? null : openings.filter((o) => !(o[4] === 'door' && this.doorShut())).map((o, i) => funnel(eye, o, (this.planes[`${name}${i}`] ??= [0, 1, 2, 3].map(() => new THREE.Plane()))));
    }
    const seen = (name, box) => !views[name] || views[name].some((p) => through(p, box));
    for (const i of this.list) {
      if (!i.object.visible) continue;
      const { where } = i;
      const box = typeof i.box === 'function' ? i.box() : i.box;
      let show = true;
      const away = box.distanceToPoint(eye);
      if (i.lite !== null) {
        const want = i.ground ? lightGround : i.where === 'out' ? away >= gfx.detail : simple ? away >= 9 || 'room' : away >= Math.max(12, gfx.detail);
        show = i.lite === want;
      }
      i.spare = !show;
      if (i.fine && simple) show = false;
      if (show && away > gfx.far) show = false;
      if (show && i.moves && !this.frustum.intersectsBox(box)) show = false;
      if (show && where !== here && here !== 'above') {
        // Looking out of the room you're in, and into the room it's in
        if (here !== 'out' && !seen(here, box)) show = false;
        if (show && where !== 'out' && !seen(where, box)) show = false;
      }
      if (!show) { i.object.visible = false; i.off = true; }
    }
  }
}
