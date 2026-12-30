// The block: x runs west to east, z north to south, the main street sits on z = 0.
// What you see is modelled in blender/ and loaded by model.js. This file owns what you bump into, plus signs and lights.
import * as THREE from 'three';
import { makeSign, textSign } from './kit.js';
import { buildApartment } from './apartment.js';
import { buildStore } from './store.js';
import { Pigeons } from './pigeons.js';
import { Colliders } from './collision.js';
import layout from './layout.json';

const Y = 0.15;

/** Roads are at 0, everything else is up on the curb. */
export function groundHeight(x, z) {
  return (Math.abs(z) < 4 && Math.abs(x) < 50) || (x > 22 && x < 30) ? 0 : Y;
}

export function buildCity(scene, model) {
  const cols = new Colliders();
  scene.add(model.city);
  const apartment = buildApartment(cols, scene, model.parts.door);
  const store = buildStore(cols, scene);
  solids(cols);
  court(cols, scene);

  const sign = textSign('PARK\n(IT TRIES)', 1.7, 0.8, { bg: '#2f6b4f', fg: '#fff4d6', size: 0.72, border: '#fff4d6' });
  sign.position.set(-20.9, 1.35, 8.05);
  sign.rotation.y = Math.PI;
  scene.add(sign);

  const closed = [[45.15, 1.55, 0, -Math.PI / 2], [-45.15, 1.55, 0, Math.PI / 2], [26, 1.55, 30.15, Math.PI], [26, 1.55, -29.15, 0]];
  for (const [x, y, z, ry] of closed) {
    const s = textSign('ROAD CLOSED\nFOREVER, PROBABLY', 3, 0.85, { bg: '#f07f3c', fg: '#22304a', size: 0.62, border: '#22304a' });
    s.position.set(x, y, z);
    s.rotation.y = ry;
    scene.add(s);
  }

  // Mural on the store's alley wall
  const mural = makeSign(7, 3, (c, W, H) => {
    c.fillStyle = '#22304a'; c.fillRect(0, 0, W, H);
    ['#8a5a9e', '#e2574c', '#f07f3c', '#ffc145'].forEach((col, i) => { c.fillStyle = col; c.beginPath(); c.arc(W * 0.3, H, H * (0.9 - i * 0.18), Math.PI, 0); c.fill(); });
    c.fillStyle = '#fff4d6'; c.font = `${H * 0.2}px Bungee, sans-serif`; c.textAlign = 'center';
    c.fillText('SOMEBODY', W * 0.7, H * 0.36); c.fillText('HAS TO', W * 0.7, H * 0.6); c.fillText('WORK LATE', W * 0.7, H * 0.84);
  }, { px: 96 });
  mural.position.set(-8.04, 2, -12.8);
  mural.rotation.y = -Math.PI / 2;
  scene.add(mural);

  const lamps = layout.props.filter((p) => p.type === 'streetlight').map((p) => new THREE.Vector3(p.x, 4.4, p.z + p.dir * 1.15));
  // Real lights under the lamps, plus a cheap pool of light on the pavement
  const poolMat = new THREE.MeshBasicMaterial({ map: radial(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffbf6b', opacity: 0 });
  const lampLights = lamps.map((p, i) => {
    const l = new THREE.PointLight('#ffc27a', 0, 17, 1.3);
    l.position.copy(p);
    l.userData.lamp = i;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(4.2, 24), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(p.x, 0.19, p.z);
    pool.userData.unseen = true;
    scene.add(l, pool);
    return l;
  });

  const pigeons = new Pigeons(scene, model.parts.pigeon);
  return { colliders: cols, apartment, store, lampLights, poolMat, pigeons };
}

/** Everything with a footprint in layout.json. */
function solids(cols) {
  for (const p of layout.props) {
    const size = layout.sizes[p.type];
    if (size === undefined) throw new Error(`No footprint for "${p.type}" in layout.json`);
    if (!size) continue; // walk-through, like bushes
    const [w, d] = (p.turn ?? 0) % 2 ? [size[1], size[0]] : size;
    cols.addAt(p.x, p.z, w * (p.s ?? 1), d * (p.s ?? 1));
  }
  for (const f of layout.fences) {
    if (f.z0 !== undefined) cols.add(f.x - 0.12, f.x + 0.12, f.z0, f.z1);
    else cols.add(f.x0, f.x1, f.z - 0.12, f.z + 0.12);
  }
  for (const b of layout.barriers) cols.addAt(b.x, b.z, b.vertical ? 0.5 : 8, b.vertical ? 8 : 0.5);
  // The Dunmore's ground floor is walkable, so apartment.js handles it.
  for (const b of layout.buildings) if (!b.from) cols.add(b.x0, b.x1, b.z0, b.z1);
  // Belt and braces: solid world edge behind the visible one
  cols.add(-60, 60, -40, -31); cols.add(-60, 60, 31.5, 40); cols.add(-60, -46, -40, 40); cols.add(46, 60, -40, 40);
}

function court(cols, scene) {
  for (const s of [-1, 1]) cols.addAt(3 + s * 10.75, 19, 0.36, 0.36);
  // Chain-link on three sides, open toward the street
  const net = chainLink();
  const link = (x, z, w, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3), net(w));
    m.position.set(x, Y + 1.5, z);
    m.rotation.y = ry;
    scene.add(m);
  };
  link(3, 28, 22, 0); link(-8, 20.5, 15, Math.PI / 2); link(14, 20.5, 15, Math.PI / 2);
  cols.add(-8, 14, 27.9, 28.1); cols.add(-8.1, -7.9, 13, 28); cols.add(13.9, 14.1, 13, 28);
}

function radial() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  // Fades out smoothly, so there's no visible edge to the circle
  for (let i = 0; i <= 10; i++) { const v = Math.round(255 * (1 - (i / 10) ** 2) ** 2.5); r.addColorStop(i / 10, `rgb(${v} ${v} ${v})`); }
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function chainLink() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.strokeStyle = '#9fb0bc'; g.lineWidth = 6;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke();
  return (w) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(w * 3, 9);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ roughness: 0.6, map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  };
}
