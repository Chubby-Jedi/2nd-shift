// Lays out the block: x runs west to east, z north to south, the main street sits on z = 0.
import * as THREE from 'three';
import { Batch, makeSign, textSign } from './kit.js';
import { building, fireEscape } from './buildings.js';
import { buildApartment } from './apartment.js';
import { buildStore } from './store.js';
import { Colliders } from './collision.js';
import * as P from './props.js';

const Y = 0.15;

/** Roads are at 0, everything else is up on the curb. */
export function groundHeight(x, z) {
  return (Math.abs(z) < 4 && Math.abs(x) < 50) || (x > 22 && x < 30) ? 0 : Y;
}

export function buildCity(scene) {
  const cols = new Colliders();
  const ground = new Batch();
  const b = new Batch();

  streets(ground);
  const apartment = buildApartment(b, cols, scene);
  const store = buildStore(b, cols, scene);

  // The player's building, upstairs
  building(b, cols, { x0: -28, x1: -14, z0: -18, z1: -8, floors: 4, from: 1, color: '#d9705a', front: 1, solid: false });
  b.span(-28.1, -13.9, 3.45, 3.62, -18.1, -7.85, '#fff4e2');
  fireEscape(b, -25.4, -8, 1, 4);
  // Neighbors
  building(b, cols, { x0: -44, x1: -32, z0: -19, z1: -8, floors: 3, color: '#e9b44c', front: 1, door: '#35607a', roof: 'vents' });
  building(b, cols, { x0: 10, x1: 19, z0: -19, z1: -8, floors: 3, color: '#7d9ed1', front: 1, door: '#c4483c', roof: 'hut' });
  building(b, cols, { x0: 33, x1: 45, z0: -19, z1: -8, floors: 5, color: '#c98aa8', front: 1, door: '#3f8f8b' });
  building(b, cols, { x0: -44, x1: -32, z0: 8, z1: 19, floors: 4, color: '#79b093', front: -1, door: '#8a5a9e' });
  building(b, cols, { x0: 33, x1: 45, z0: 8, z1: 19, floors: 3, color: '#e58f61', front: -1, door: '#35607a', roof: 'vents' });
  skyline(b);

  // Seal the gaps so the block has edges
  P.fence(b, cols, -32, -28, -9);
  P.fence(b, cols, 6, 10, -9);
  P.fence(b, cols, -14, -8, -17.5);
  P.fence(b, cols, -32, -29, 8.5);
  P.fence(b, cols, 8.5, 31, -29, true, Y, '#8fa06a');
  P.fence(b, cols, -29, 19.3, 31, false, Y, '#8fa06a');
  P.fence(b, cols, -30, -19, 19, true);
  P.fence(b, cols, -30, -19, 33, true);
  P.fence(b, cols, 19, 31, 33, true);
  for (const x of [-45.5, 45.5]) {
    P.roadBarrier(b, cols, x, 0, 8, true);
    for (const z of [-6, 6]) P.fence(b, cols, z - 2.2, z + 2.2, x, true);
  }
  for (const z of [-8.2, 8.2]) { P.fence(b, cols, -45.6, -44, z); P.fence(b, cols, 45, 45.6, z); }
  for (const z of [-29.5, 30.5]) {
    P.roadBarrier(b, cols, 26, z, 8);
    for (const x of [20.5, 31.5]) P.fence(b, cols, x - 1.6, x + 1.6, z);
  }
  // Belt and braces: solid world edge behind the visible one
  cols.add(-60, 60, -40, -31); cols.add(-60, 60, 31.5, 40); cols.add(-60, -46, -40, 40); cols.add(46, 60, -40, 40);

  const hoops = park(b, ground, cols, scene);

  // Streetlights
  const lamps = [[-31, -4.6, 1], [-11, -4.6, 1], [13, -4.6, 1], [-18, 4.6, -1], [4, 4.6, -1], [31, 6, -1]]
    .map(([x, z, d]) => P.streetlight(b, cols, x, z, d));

  // Vehicles
  P.car(b, cols, -36, -2.9, 0, 'yellow');
  P.car(b, cols, -26, -2.9, 0, 'mint', 'hatch');
  P.car(b, cols, -5, -2.9, 0, 'red');
  P.car(b, cols, 16, -2.9, 0, 'blue', 'van');
  P.car(b, cols, -22, 2.9, Math.PI, 'plum');
  P.car(b, cols, -12.5, 2.9, Math.PI, 'cream', 'van');
  P.car(b, cols, 12, 2.9, Math.PI, 'yellow', 'hatch');
  P.car(b, cols, 38, 2.9, Math.PI, 'red', 'hatch');
  P.car(b, cols, 23.1, -15, Math.PI / 2, 'mint');
  P.car(b, cols, 28.9, 17, -Math.PI / 2, 'blue');

  // Sidewalk clutter
  P.hydrant(b, cols, -16.5, -4.9);
  P.mailbox(b, cols, 7.6, -7.9);
  P.trashCan(b, cols, -8.9, -7.4);
  P.trashCan(b, cols, 1.5, 6.4, '#4a6fa5');
  P.trashCan(b, cols, 20, -7);
  P.dumpster(b, cols, -11, -15.4);
  P.bench(b, cols, 12.2, -7.2, 0);
  for (const [x, z] of [[-37, -5], [-24, -5], [8, -5], [20, -14], [-37, 5], [-26, 5], [37, -5], [40, 5], [20.2, 14], [32, -15]]) {
    b.box(x, Y - 0.01, z, 1.1, 0.03, 1.1, '#7a5a42');
    P.tree(b, cols, x, z, 0.95, Y, Math.abs(Math.round(x)) % 3);
  }
  for (const [x, z] of [[19.5, -27], [27, 27.5], [24.5, -26.5], [43, -1], [-43, 1.5]]) P.cone(b, cols, x, z, groundHeight(x, z));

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
  mural.position.set(-8.03, 2, -12.8);
  mural.rotation.y = -Math.PI / 2;
  scene.add(mural);

  scene.add(ground.build({ cast: false }), b.build());

  // Real lights under the lamps, plus a cheap pool of light on the pavement
  const poolMat = new THREE.MeshBasicMaterial({ map: radial(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffbf6b', opacity: 0 });
  const lampLights = lamps.map((p) => {
    const l = new THREE.PointLight('#ffc27a', 0, 17, 1.3);
    l.position.copy(p);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(4.2, 24), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(p.x, 0.19, p.z);
    scene.add(l, pool);
    return l;
  });

  return { colliders: cols, apartment, store, lampLights, poolMat, hoops };
}

function radial() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, '#fff'); r.addColorStop(0.5, '#666'); r.addColorStop(1, '#000');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function streets(g) {
  const ROAD = '#5b5f6b';
  const WALK = '#c9c2b4';
  const LINE = '#f4e9c8';
  g.span(-70, 70, -0.1, 0, -4, 4, ROAD);
  g.span(22, 30, -0.1, 0, -70, -4, ROAD);
  g.span(22, 30, -0.1, 0, 4, 70, ROAD);
  // Pavement slabs either side of both roads. Interiors lay their own floor on top.
  for (const [x0, x1] of [[-70, 22], [30, 70]]) {
    for (const s of [-1, 1]) {
      const z0 = s < 0 ? -8 : 4;
      g.span(x0, x1, -0.1, Y, z0, z0 + 4, WALK);
      const curb = s * 4.1;
      g.span(x0, x1, 0, Y + 0.012, curb - 0.12, curb + 0.12, '#e4ddcf');
      for (let x = Math.ceil(x0 / 2) * 2; x < x1; x += 2) g.box(x, Y - 0.03, s * 6.1, 0.05, 0.036, 3.7, '#aaa395');
    }
  }
  // Lots
  g.span(-70, 22, -0.1, 0.02, -70, -8, '#9c9486');
  g.span(30, 70, -0.1, Y, -70, -8, '#9c9486');
  g.span(-14, -8, 0, Y, -18, -8, '#8d8a86'); // alley
  g.span(-32, -28, 0, Y, -20, -8, '#8d8a86');
  g.span(6, 22, 0, Y, -40, -8, '#9c9486');
  g.span(-70, 22, -0.1, Y, 8, 70, '#7fb560');
  g.span(30, 70, -0.1, Y, 8, 70, '#9c9486');
  for (const [x0, x1] of [[19, 22], [30, 33]]) {
    for (const [z0, z1] of [[-40, -8], [8, 40]]) {
      g.span(x0, x1, Y - 0.02, Y + 0.015, z0, z1, WALK);
      const c = x0 === 19 ? 21.9 : 30.1;
      g.span(c - 0.12, c + 0.12, 0, Y + 0.025, z0, z1, '#e4ddcf');
    }
  }
  // Markings
  for (let x = -44; x < 46; x += 4) if (x < 17 || x > 32) g.box(x, -0.08, 0, 1.9, 0.1, 0.14, LINE);
  for (let z = -40; z < 40; z += 4) if (Math.abs(z) > 7) g.box(26, -0.08, z, 0.14, 0.1, 1.9, LINE);
  for (const x of [20.6, 31.4]) for (let i = 0; i < 7; i++) g.box(x, -0.08, -3.3 + i * 1.1, 2, 0.1, 0.55, LINE);
  for (const z of [-5.6, 5.6]) for (let i = 0; i < 7; i++) g.box(22.7 + i * 1.1, -0.08, z, 0.55, 0.1, 2, LINE);
  for (const x of [-9]) for (let i = 0; i < 7; i++) g.box(x, -0.08, -3.3 + i * 1.1, 2.2, 0.1, 0.55, LINE);
  g.cyl(-2, -0.08, 0.9, 0.45, 0.45, 0.095, '#474b55', 'solid', {}, 16);
}

function park(b, g, cols, scene) {
  // Court: x -7..13, z 11..27
  g.span(-8, 14, 0.05, Y + 0.02, 10, 28, '#c9674f');
  g.span(-7, 13, 0.05, Y + 0.035, 11, 27, '#3f7fae');
  const L = '#fff4e2';
  const line = (x0, x1, z0, z1) => g.span(x0, x1, 0.05, Y + 0.05, z0, z1, L);
  line(-7, 13, 11, 11.12); line(-7, 13, 26.88, 27); line(-7, -6.88, 11, 27); line(12.88, 13, 11, 27); line(2.94, 3.06, 11, 27);
  g.add(new THREE.RingGeometry(1.7, 1.82, 32), L, { x: 3, y: Y + 0.052, z: 19, rx: -Math.PI / 2 });
  for (const s of [-1, 1]) {
    const base = 3 + s * 10;
    const tip = 3 + s * 5.5;
    const lo = Math.min(base, tip);
    const hi = Math.max(base, tip);
    g.span(lo, hi, 0.05, Y + 0.042, 17.2, 20.8, '#c9674f');
    line(lo, hi, 17.14, 17.26); line(lo, hi, 20.74, 20.86); line(tip - 0.06, tip + 0.06, 17.2, 20.8);
    // Hoop
    b.cyl(base + s * 0.6, Y, 19, 0.1, 0.13, 3.4, '#3b4a57');
    b.box(base + s * 0.25, Y + 3.2, 19, 0.9, 0.1, 0.1, '#3b4a57');
    b.rbox(base - s * 0.2, Y + 2.8, 19, 0.08, 1.1, 1.7, 0.03, '#fff8ea');
    b.box(base - s * 0.245, Y + 2.95, 19, 0.02, 0.5, 0.65, '#e2574c');
    b.box(base - s * 0.26, Y + 3.0, 19, 0.02, 0.4, 0.55, '#fff8ea');
    b.add(new THREE.TorusGeometry(0.27, 0.025, 6, 18), '#f07f3c', { x: base - s * 0.55, y: Y + 3.0, z: 19, rx: Math.PI / 2 });
    b.add(new THREE.CylinderGeometry(0.26, 0.16, 0.42, 10, 1, true), '#ffffff', { x: base - s * 0.55, y: Y + 2.78, z: 19 });
    cols.addAt(base + s * 0.6, 19, 0.35, 0.35);
  }
  // Chain-link on three sides, open toward the street
  const net = chainLink();
  const link = (x, z, w, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3), net(w));
    m.position.set(x, Y + 1.5, z);
    m.rotation.y = ry;
    scene.add(m);
  };
  link(3, 28, 22, 0); link(-8, 20.5, 15, Math.PI / 2); link(14, 20.5, 15, Math.PI / 2);
  for (let x = -8; x <= 14; x += 22 / 6) b.cyl(x, Y, 28, 0.045, 0.045, 3.05, '#6d7a86', 'solid', {}, 6);
  for (const x of [-8, 14]) for (let z = 13; z < 28; z += 3.75) b.cyl(x, Y, z, 0.045, 0.045, 3.05, '#6d7a86', 'solid', {}, 6);
  b.box(3, Y + 3, 28, 22, 0.06, 0.06, '#6d7a86');
  for (const x of [-8, 14]) b.box(x, Y + 3, 20.5, 0.06, 0.06, 15, '#6d7a86');
  cols.add(-8, 14, 27.9, 28.1); cols.add(-8.1, -7.9, 13, 28); cols.add(13.9, 14.1, 13, 28);

  // Green side: path, benches, trees, flowers
  g.span(-28.8, -8, 0.05, Y + 0.02, 14.5, 16.3, '#e0cfa4');
  g.span(-19.4, -17.6, 0.05, Y + 0.021, 8, 14.6, '#e0cfa4');
  g.span(-8.2, 14, 0.05, Y + 0.012, 8, 10.1, '#e0cfa4');
  g.cyl(-18.5, 0.05, 20.5, 3, 3, Y - 0.028, '#e0cfa4', 'solid', {}, 24);
  g.span(-19.4, -17.6, 0.05, Y + 0.019, 16, 18.5, '#e0cfa4');
  P.bench(b, cols, -18.5, 22.4, Math.PI);
  P.bench(b, cols, -13, 13.4, 0);
  P.bench(b, cols, -24, 17.4, Math.PI);
  P.bench(b, cols, -3, 9, 0);
  for (const [x, z, s, h] of [[-26, 11, 1.25, 0], [-22.5, 12, 1, 2], [-14.5, 10, 1.15, 0], [-10.6, 19.5, 1.2, 1], [-26, 21, 1.3, 2], [-12, 26, 1.35, 0], [-23, 27.5, 1.2, 1], [-17, 28, 1.1, 0], [16.6, 13, 1.1, 2], [16.8, 22, 1.25, 0], [16.4, 28.5, 1, 1]]) P.tree(b, cols, x, z, s, Y, h);
  for (const [x, z] of [[-28, 14], [-27.8, 24.5], [-20.3, 9], [-16.7, 9], [15.4, 9.5], [-9.4, 23.4], [18, 17.5], [-14.8, 23.5]]) P.bush(b, x, z, 1.1);
  const petals = ['#f27a9a', '#ffd166', '#fff4e2', '#b48ad6'];
  for (let i = 0; i < 70; i++) {
    const x = -28.5 + ((i * 7.31) % 19.5);
    const z = 9 + ((i * 11.7) % 21);
    if ((z > 14 && z < 17) || Math.hypot(x + 18.5, z - 20.5) < 3.4 || (x > -19.8 && x < -17.2 && z < 18)) continue;
    b.box(x, Y, z, 0.03, 0.22, 0.03, '#4e9146');
    b.ball(x, Y + 0.25, z, 0.075, petals[i % 4], 'solid', {}, 0);
  }
  const sign = textSign('PARK\n(IT TRIES)', 1.7, 0.8, { bg: '#2f6b4f', fg: '#fff4d6', size: 0.72, border: '#fff4d6' });
  sign.position.set(-20.9, 1.35, 8.05);
  sign.rotation.y = Math.PI;
  scene.add(sign);
  b.box(-20.9, 0.9, 8.12, 1.8, 0.9, 0.08, '#24543e');
  for (const dx of [-0.7, 0.7]) b.box(-20.9 + dx, Y, 8.15, 0.09, 0.9, 0.09, '#7a5138');
  cols.addAt(-20.9, 8.12, 1.8, 0.2);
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
    return new THREE.MeshLambertMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  };
}

/** Simple far-off towers, never reachable. */
function skyline(b) {
  const tones = ['#8f9cc0', '#a893b8', '#c39aa5', '#8aa9b5', '#b7a58f'];
  let i = 0;
  const tower = (x, z, w, d) => {
    const h = 9 + ((i * 53) % 17);
    b.box(x, 0, z, w, h, d, tones[i % 5]);
    b.box(x, h, z, w * 0.5, 1.4, d * 0.5, tones[(i + 2) % 5]);
    const inZ = Math.abs(z) > Math.abs(x) * 0.6;
    for (let y = 2.5; y < h - 1.5; y += 2.4) {
      for (let k = -1; k <= 1; k++) {
        const lit = (i * 7 + k * 5 + Math.round(y * 3)) % 3 === 0;
        const m = lit ? 'glassLit' : 'glassDark';
        if (inZ) b.box(x + k * w * 0.28, y, z - Math.sign(z) * d * 0.5, w * 0.16, 1.2, 0.1, '#7f9fb5', m);
        else b.box(x - Math.sign(x) * w * 0.5, y, z + k * d * 0.28, 0.1, 1.2, d * 0.16, '#7f9fb5', m);
      }
    }
    i++;
  };
  for (let x = -56; x <= 56; x += 9.4) {
    if (Math.abs(x - 26) > 7) { tower(x, -33, 8, 7); tower(x, 41, 8, 8); }
    else { tower(x, -58, 9, 6); tower(x, 62, 9, 6); }
  }
  for (const s of [-1, 1]) {
    for (const z of [-22, -12, 12, 22]) tower(s * 53, z, 8, 8.5);
    tower(s * 74, 0, 8, 12);
  }
}
