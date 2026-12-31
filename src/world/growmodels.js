// Original low-poly models for the grow loop. Everything is built from kit parts.
import * as THREE from 'three';
import { Batch } from './kit.js';
import { STRAINS } from '../config.js';

const SOIL = '#6b4630';
export const POT_TOP = 0.34;

const make = (fn) => { const b = new Batch(); fn(b); return b.build(); };

export function potParts(b, soil = SOIL) {
  b.cyl(0, 0, 0, 0.2, 0.145, 0.32, '#d9764a', 'solid', {}, 12);
  b.cyl(0, 0.27, 0, 0.225, 0.215, 0.09, '#e58a5c', 'solid', {}, 12);
  b.cyl(0, 0.0, 0, 0.19, 0.2, 0.035, '#b45c36', 'solid', {}, 12);
  if (soil) b.cyl(0, 0.33, 0, 0.19, 0.19, 0.035, soil, 'solid', {}, 12);
}

// ---- Plants ----
const m = new THREE.Matrix4();
const blade = new THREE.OctahedronGeometry(1, 0);

/** A cartoon fan leaf: a few fat blades. Lies along +z, then gets tilted and spun around the stem. */
function leaf(b, y, spin, size, tilt, color, blades = 5) {
  const place = new THREE.Matrix4().makeRotationY(spin).multiply(m.makeTranslation(0, y, 0)).multiply(new THREE.Matrix4().makeRotationX(-tilt));
  b.within(place, () => {
    b.box(0, -0.008, size * 0.2, 0.016, 0.016, size * 0.4, '#6fae4a');
    b.at(0, 0, size * 0.35, 0, () => {
      const half = (blades - 1) / 2;
      for (let i = -half; i <= half; i++) {
        const len = size * (1 - Math.abs(i) * 0.2);
        const a = i * 0.62;
        b.add(blade, color, { x: Math.sin(a) * len * 0.42, z: Math.cos(a) * len * 0.42, y: -Math.abs(i) * 0.012, ry: a, sx: size * 0.17, sy: size * 0.035, sz: len * 0.46 });
      }
    });
  });
}

export function budCluster(b, x, y, z, s, strain) {
  const { bud, accent } = STRAINS[strain];
  const dark = new THREE.Color(bud).multiplyScalar(0.72).getStyle();
  for (const [dx, dy, dz, r, c] of [[0, 0, 0, 0.6, dark], [0.32, 0.12, 0.1, 0.38, bud], [-0.3, 0.16, -0.08, 0.4, bud], [0.05, 0.5, 0, 0.5, bud], [0, 0.95, 0.02, 0.34, bud]]) {
    b.ball(x + dx * s, y + dy * s, z + dz * s, r * s, c, 'solid', { sy: 1.05 }, 1);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4;
    b.box(x + Math.cos(a) * 0.48 * s, y + (0.05 + (i % 3) * 0.33) * s, z + Math.sin(a) * 0.48 * s, 0.07 * s, 0.24 * s, 0.07 * s, accent, 'solid', { rz: Math.cos(a) * 0.9, rx: -Math.sin(a) * 0.9 });
  }
}

const GREEN = { porch: ['#5aa544', '#74bd4f'], couch: ['#4b8f52', '#6aa95c'], midnight: ['#2f8069', '#479c7a'] };

/** Where buds grow on a finished plant, measured from the soil. */
const RIPE = 0.74;
export const budSpot = (i) => (i === 0 ? { x: 0, y: RIPE + 0.03, z: 0, s: 0.131 } : { x: Math.cos((i - 1) * 1.65 + 0.5) * 0.12, y: RIPE * (0.52 + ((i - 1) % 2) * 0.24 - (i > 4 ? 0.2 : 0)), z: Math.sin((i - 1) * 1.65 + 0.5) * 0.12, s: 0.089 });

function plantParts(b, strain, stage, bare) {
  const [dark, light] = GREEN[strain];
  const stem = '#7fb052';
  if (stage === 0) {
    b.ball(0, 0, 0, 0.07, '#7d5439', 'solid', { sy: 0.5 });
    b.cyl(0, 0, 0, 0.01, 0.014, 0.08, '#b5dc7a', 'solid', {}, 6);
    for (const s of [-1, 1]) b.add(blade, '#a9d96b', { x: s * 0.035, y: 0.085, sx: 0.04, sy: 0.012, sz: 0.022, rz: s * 0.4 });
    return;
  }
  const height = [0, 0.16, 0.34, 0.56, 0.66, 0.74][stage];
  const tiers = [0, 2, 3, 5, 5, 5][stage];
  const size = [0, 0.13, 0.2, 0.28, 0.3, 0.3][stage];
  b.cyl(0, 0, 0, 0.012 + stage * 0.002, 0.016 + stage * 0.004, height, stem, 'solid', {}, 7);
  for (let t = 0; t < tiers; t++) {
    const f = tiers === 1 ? 1 : t / (tiers - 1);
    const n = stage < 2 ? 2 : stage < 3 ? 3 : 4;
    for (let k = 0; k < n; k++) {
      leaf(b, height * (0.25 + f * 0.72), (k / n) * Math.PI * 2 + t * 0.85, size * (1.1 - f * 0.45), 0.25 + f * 0.5, (t + k) % 2 ? light : dark, stage < 2 ? 3 : 5);
    }
  }
  if (stage >= 4) {
    const s = stage === 4 ? 0.055 : 0.105;
    if (!bare) budCluster(b, 0, height + s * 0.3, 0, s * 1.25, strain);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.65 + 0.5;
      const y = height * (0.52 + (i % 2) * 0.24);
      const r = 0.12;
      b.box(Math.cos(a) * r * 0.5, y - 0.02, Math.sin(a) * r * 0.5, 0.014, 0.014, r, stem, 'solid', { ry: Math.PI / 2 - a });
      if (!bare) budCluster(b, Math.cos(a) * r, y, Math.sin(a) * r, s * 0.85, strain);
    }
  }
}

const plantCache = new Map();
/** Geometry is shared per strain and stage; the material is per plant so it can wilt. */
export function plantMesh(strain, stage, material, bare = false) {
  const key = `${strain}${stage}${bare}`;
  if (!plantCache.has(key)) plantCache.set(key, make((b) => plantParts(b, strain, stage, bare)).children[0].geometry);
  const mesh = new THREE.Mesh(plantCache.get(key), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ---- Gear ----
/** half: 'base' (tray) or 'top' (frame and hood), so the building view can look through the top. */
export function lightParts(b, half = null) {
  const wood = '#8a5a3c';
  const metal = '#3b4a57';
  if (half !== 'top') {
    b.rbox(0, 0, 0, 1.8, 0.07, 0.8, 0.03, wood);
    b.box(0, 0.07, 0, 1.68, 0.015, 0.66, '#2c3a45');
    for (const x of [-0.6, 0, 0.6]) b.cyl(x, 0.085, 0, 0.25, 0.25, 0.008, '#4b6070', 'solid', {}, 16);
  }
  if (half === 'base') return;
  for (const s of [-1, 1]) {
    b.box(s * 0.865, 0, -0.33, 0.055, 1.72, 0.055, metal);
    b.box(s * 0.865, 0, 0.0, 0.055, 0.1, 0.7, metal);
    b.box(s * 0.865, 1.68, -0.17, 0.05, 0.05, 0.36, metal);
  }
  b.box(0, 1.68, 0, 1.78, 0.05, 0.05, metal);
  for (const x of [-0.55, 0.55]) b.box(x, 1.55, 0, 0.012, 0.16, 0.012, '#c9d2d6');
  b.rbox(0, 1.46, 0, 1.66, 0.1, 0.42, 0.04, '#f2c14b');
  b.box(0, 1.45, 0, 1.58, 0.012, 0.34, '#fff0dc'); // reflector, with three tubes under it
  for (const z of [-0.105, 0, 0.105]) b.box(0, 1.434, z, 1.46, 0.024, 0.036, '#ffd0ee', 'glow');
  b.rbox(0.85, 1.2, -0.28, 0.1, 0.16, 0.08, 0.02, '#e2574c');
}

export function seedParts(b, strain) {
  const { bud, accent } = STRAINS[strain];
  b.rbox(0, 0, 0, 0.2, 0.28, 0.03, 0.012, '#fff4e2');
  b.box(0, 0.02, 0.016, 0.18, 0.17, 0.004, bud);
  b.box(0, 0.215, 0.016, 0.18, 0.045, 0.004, accent);
  b.ball(0, 0.105, 0.022, 0.045, '#8a5a3c', 'solid', { sz: 0.5, sy: 1.25 });
}

export function bagParts(b, strain, crisp) {
  const { bud } = STRAINS[strain];
  b.rbox(0, 0, 0, 0.17, 0.2, 0.07, 0.03, '#dcecf0');
  b.box(0, 0.185, 0, 0.17, 0.05, 0.012, '#c3dbe2');
  b.box(0, 0.212, 0, 0.17, 0.012, 0.018, crisp ? '#ffc145' : '#e2574c');
  b.box(0, 0.05, 0.036, 0.12, 0.085, 0.004, bud);
  b.box(0, 0.08, 0.039, 0.07, 0.02, 0.003, '#fff4e2');
}

export function baggieParts(b) {
  for (let i = 0; i < 4; i++) {
    b.box(0.01 * i, 0, -0.03 + i * 0.022, 0.17, 0.2, 0.006, i % 2 ? '#dcecf0' : '#c3dbe2', 'solid', { rz: i * 0.05 - 0.07 });
    b.box(0.01 * i, 0.19, -0.03 + i * 0.022, 0.17, 0.014, 0.01, '#e2574c', 'solid', { rz: i * 0.05 - 0.07 });
  }
}

export function cashParts(b) {
  for (let i = 0; i < 3; i++) {
    b.box(i * 0.008, i * 0.006, 0, 0.17, 0.005, 0.085, i % 2 ? '#7cc08a' : '#5fae76', 'solid', { ry: i * 0.12 });
    b.cyl(i * 0.008, i * 0.006 + 0.002, 0, 0.022, 0.022, 0.005, '#dff2d8', 'solid', {}, 10);
  }
}

export function packingParts(b, level) {
  b.rbox(0, 0, 0, 1.25, 0.02, 0.66, 0.008, '#35607a'); // mat
  // Scale
  b.rbox(-0.12, 0.02, 0.06, 0.3, 0.07, 0.28, 0.02, '#fff4e2');
  b.box(-0.12, 0.09, 0.03, 0.24, 0.012, 0.19, '#b7bcc0');
  b.box(-0.12, 0.045, 0.202, 0.13, 0.03, 0.004, '#59e08c', 'glow');
  // Scoop
  b.cyl(0.14, 0.03, 0.2, 0.04, 0.04, 0.1, '#e8b04a', 'solid', { rz: Math.PI / 2 }, 10);
  b.box(0.26, 0.07, 0.2, 0.14, 0.02, 0.025, '#8a5a3c');
  if (level === 1) {
    b.rbox(-0.12, 0.02, -0.2, 0.44, 0.13, 0.14, 0.03, '#4f9c9a');
    b.box(-0.12, 0.17, -0.18, 0.44, 0.035, 0.05, '#dfe7ea', 'solid', { rx: 0.35 });
    b.box(-0.3, 0.05, -0.125, 0.04, 0.04, 0.01, '#ff6b57', 'glow');
  }
  if (level === 2) {
    b.rbox(-0.12, 0.02, -0.18, 0.56, 0.44, 0.24, 0.05, '#5a5f8f');
    b.cyl(-0.12, 0.46, -0.18, 0.2, 0.06, 0.2, '#f2c14b', 'solid', {}, 14);
    b.box(-0.12, 0.14, -0.055, 0.34, 0.11, 0.02, '#22304a');
    for (let i = 0; i < 3; i++) b.box(-0.28 + i * 0.08, 0.35, -0.055, 0.04, 0.04, 0.015, ['#59e08c', '#ffc145', '#ff6b57'][i], 'glow');
    b.cyl(0.19, 0.2, -0.18, 0.05, 0.05, 0.04, '#e2574c', 'solid', { rz: Math.PI / 2 }, 12);
  }
}

export const model = (parts, ...args) => make((b) => parts(b, ...args));

/** Pictures of the models for menus, rendered once with the game's own renderer. */
export function renderIcons(renderer, furniture = {}, tools = {}) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#c9a98a', 2.6));
  const sun = new THREE.DirectionalLight('#fff2dc', 2.6);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(24, 1, 0.05, 30);
  const shots = {
    pot: model(potParts), light: model(lightParts),  baggies: model(baggieParts), packing: model(packingParts, 1),
  };
  for (const [type, make] of Object.entries(furniture)) shots[type] = make();
  Object.assign(shots, tools);
  for (const s of Object.keys(STRAINS)) {
    shots[`seed:${s}`] = model(seedParts, s);
    shots[`bud:${s}`] = model((b) => budCluster(b, 0, 0, 0, 0.1, s));
    shots[`bag:${s}:plain`] = model(bagParts, s, false);
    shots[`bag:${s}:crisp`] = model(bagParts, s, true);
  }
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  const icons = {};
  const ratio = renderer.getPixelRatio();
  renderer.setPixelRatio(1);
  renderer.setClearColor('#000000', 0);
  const box = new THREE.Box3();
  const ball = new THREE.Sphere();
  let size = 0;
  const all = Object.entries(shots);
  // Bags and buds again, last and larger: you handle those up close when packing
  for (const [key, obj] of [...all, ...all.filter(([k]) => /^(bag|bud):/.test(k)).map(([k, o]) => [`big:${k}`, o])]) {
    const want = key.startsWith('big:') ? 320 : 144;
    if (want !== size) { size = canvas.width = canvas.height = want; renderer.setSize(size, size, false); }
    scene.add(obj);
    box.setFromObject(obj).getBoundingSphere(ball);
    const d = (ball.radius * 1.02) / Math.sin((cam.fov * Math.PI) / 360);
    const flat = /seed|bag/.test(key);
    cam.position.copy(ball.center).add(new THREE.Vector3(flat ? 0.25 : 0.55, flat ? 0.2 : 0.5, 1).normalize().multiplyScalar(d));
    cam.lookAt(ball.center);
    renderer.render(scene, cam);
    c.clearRect(0, 0, size, size);
    c.drawImage(renderer.domElement, 0, 0);
    icons[key] = canvas.toDataURL();
    scene.remove(obj);
    if (!furniture[key] && !tools[key]) obj.traverse((o) => o.geometry?.dispose());
  }
  renderer.setPixelRatio(ratio);
  return icons;
}
