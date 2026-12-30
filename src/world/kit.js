// Asset kit: low-poly parts are collected into batches and merged, so a whole
// city block costs a handful of draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const m4 = new THREE.Matrix4();
const quat = new THREE.Quaternion();
const euler = new THREE.Euler();
const col = new THREE.Color();

function prepare(geo, color, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}, parent) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  m4.compose(new THREE.Vector3(x, y, z), quat.setFromEuler(euler.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  g.applyMatrix4(m4);
  if (parent) g.applyMatrix4(parent);
  col.set(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([col.r, col.g, col.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

// Vertex alpha holds the surface id (4/255 for plain), not opacity, so see-through things have to cancel it out
export const seeThrough = (opacity) => ({ transparent: true, opacity: (opacity * 255) / 4, depthWrite: false });

export const materials = {
  solid: new THREE.MeshLambertMaterial({ vertexColors: true }),
  foliage: new THREE.MeshLambertMaterial({ vertexColors: true }), // sways, see model.js
  // Window groups. Their glow is driven by the day/night cycle.
  glassLit: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#ffc873', emissiveIntensity: 0 }),
  glassDark: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#5a78b8', emissiveIntensity: 0.05 }),
  clear: new THREE.MeshLambertMaterial({ vertexColors: true, ...seeThrough(0.3) }), // bus shelter glass
  lamp: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#ffd79a', emissiveIntensity: 0 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
};

const unitBox = new THREE.BoxGeometry(1, 1, 1);

export class Batch {
  constructor() { this.parts = new Map(); this.parent = null; }

  /** Run fn with every part placed relative to x,y,z and turned by ry. */
  at(x, y, z, ry, fn) { this.within(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z), fn); }

  /** Run fn with every part transformed by a matrix. Nests. */
  within(m, fn) {
    const before = this.parent;
    this.parent = before ? before.clone().multiply(m) : m;
    fn();
    this.parent = before;
  }

  add(geo, color, t, mat = 'solid') {
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(prepare(geo, color, t, this.parent));
    return this;
  }

  /** Box by center x/z and BOTTOM y. */
  box(x, y, z, w, h, d, color, mat, rot) {
    return this.add(unitBox, color, { x, y: y + h / 2, z, sx: w, sy: h, sz: d, ...rot }, mat);
  }

  /** Box by min/max extents. */
  span(x0, x1, y0, y1, z0, z1, color, mat) {
    return this.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, color, mat);
  }

  rbox(x, y, z, w, h, d, r, color, mat, rot) {
    return this.add(new RoundedBoxGeometry(w, h, d, 2, r), color, { x, y: y + h / 2, z, ...rot }, mat);
  }

  cyl(x, y, z, rTop, rBottom, h, color, mat, rot, seg = 12) {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, seg), color, { x, y: y + h / 2, z, ...rot }, mat);
  }

  ball(x, y, z, r, color, mat, scale, detail = 1) {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, { x, y, z, ...scale }, mat);
  }

  build({ cast = true, receive = true } = {}) {
    const group = new THREE.Group();
    for (const [key, geos] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), materials[key]);
      mesh.castShadow = cast && key === 'solid';
      mesh.receiveShadow = receive && key === 'solid';
      group.add(mesh);
      geos.forEach((g) => g.dispose());
    }
    this.parts.clear();
    return group;
  }
}

/** Flat sign drawn on a canvas. */
export function makeSign(w, h, draw, { glow = 0, px = 128 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * px);
  canvas.height = Math.round(h * px);
  draw(canvas.getContext('2d'), canvas.width, canvas.height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, map, transparent: true, alphaTest: 0.05 });
  if (glow) Object.assign(mat, { emissive: new THREE.Color('#ffffff'), emissiveMap: map, emissiveIntensity: glow });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

export function textSign(text, w, h, { bg, fg = '#fff', size = 0.6, glow = 0, border } = {}) {
  const fit = border ? 0.74 : 0.88;
  return makeSign(w, h, (c, W, H) => {
    if (bg) { c.fillStyle = bg; c.fillRect(0, 0, W, H); }
    if (border) { c.strokeStyle = border; c.lineWidth = H * 0.06; c.strokeRect(H * 0.08, H * 0.08, W - H * 0.16, H - H * 0.16); }
    const lines = text.split('\n');
    let px = (H * size) / lines.length;
    c.font = `${px}px Bungee, Impact, sans-serif`;
    const widest = Math.max(...lines.map((l) => c.measureText(l).width));
    if (widest > W * fit) { px *= (W * fit) / widest; c.font = `${px}px Bungee, Impact, sans-serif`; }
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    lines.forEach((l, i) => c.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * px * 1.15));
  }, { glow });
}
