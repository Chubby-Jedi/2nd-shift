// The player's ground-floor unit: a real room under the Dunmore building.
import * as THREE from 'three';
import { textSign, makeSign } from './kit.js';
import { stoopDoor, windowUnit } from './buildings.js';

const Y = 0.15; // floor height
const H = 3.0; // ceiling, relative to floor
const BRICK = '#d9705a';
const PLASTER = '#f3e3c3';

export const APARTMENT = { spawn: { x: -22.4, z: -11.4, yaw: -Math.PI / 2 - 0.25, pitch: -0.12 }, door: { x: -20.5, z: -8 } };

/** Wall with an outside color and an inside color. axis 'x' runs along x. */
function wall(b, cols, axis, a0, a1, at, inward, y0 = 0, y1 = H + 0.3) {
  const layers = [[BRICK, at, at - inward * 0.12], [PLASTER, at + inward * 0.12, at]];
  for (const [color, p, q] of layers) {
    const lo = Math.min(p, q);
    const hi = Math.max(p, q);
    if (axis === 'x') b.span(a0, a1, Y + y0, Y + y1, lo, hi, color);
    else b.span(lo, hi, Y + y0, Y + y1, a0, a1, color);
  }
  if (!cols) return null;
  return axis === 'x' ? cols.add(a0, a1, at - 0.15, at + 0.15) : cols.add(at - 0.15, at + 0.15, a0, a1);
}

export function buildApartment(b, cols, scene) {
  // Rest of the ground floor is solid mass. The unit is x -28..-18, z -15.5..-8.
  b.span(-17.95, -14, Y, Y + 3.3, -18, -8, BRICK);
  b.span(-28, -17.95, Y, Y + 3.3, -18, -15.62, BRICK);
  cols.add(-18.1, -14, -18, -8);
  cols.add(-28, -18, -18, -15.5);
  stoopDoor(b, -15.9, -8, 1, '#35607a');

  // Shell
  wall(b, cols, 'z', -15.6, -7.9, -27.88, 1);
  wall(b, null, 'z', -15.6, -8.1, -18.0, -1);
  wall(b, null, 'x', -28, -18, -15.5, 1);
  wall(b, cols, 'x', -28, -26.3, -8.08, -1);
  wall(b, cols, 'x', -23.7, -21.05, -8.08, -1);
  wall(b, cols, 'x', -19.95, -17.95, -8.08, -1);
  wall(b, null, 'x', -21.05, -19.95, -8.08, -1, 2.3);
  wall(b, null, 'x', -26.3, -23.7, -8.08, -1, 0, 0.95);
  wall(b, null, 'x', -26.3, -23.7, -8.08, -1, 2.4);
  cols.add(-26.3, -23.7, -8.23, -7.93);

  // Floor boards, ceiling, skirting
  b.span(-27.9, -18, 0.02, Y, -15.5, -7.9, '#a8693f');
  for (let i = 0; i < 20; i++) b.span(-27.9 + i * 0.5, -27.9 + i * 0.5 + 0.47, Y - 0.02, Y + 0.012, -15.4, -7.96, i % 3 ? '#c98a55' : '#bd7d4a');
  b.span(-27.9, -18, Y + H, Y + H + 0.3, -15.5, -8, '#fff6e2');
  b.span(-27.7, -18.1, Y, Y + 0.14, -15.4, -15.34, '#fffaf0');
  b.span(-18.17, -18.11, Y, Y + 0.14, -15.4, -8.2, '#fffaf0');
  b.span(-27.78, -27.72, Y, Y + 0.14, -15.4, -8.2, '#fffaf0');

  // Window frame and curtains
  const trim = '#fff4e2';
  b.span(-26.4, -23.6, Y + 0.87, Y + 0.97, -8.35, -7.8, trim);
  b.span(-26.4, -23.6, Y + 2.38, Y + 2.48, -8.25, -7.88, trim);
  for (const x of [-26.35, -25, -23.65]) b.box(x, Y + 0.95, -8.06, 0.1, 1.45, 0.12, trim);
  for (const x of [-26.35, -23.65]) b.rbox(x, Y + 0.55, -8.4, 0.45, 2.05, 0.12, 0.05, '#4f9c9a');
  b.box(-25, Y + 2.6, -8.4, 3.4, 0.05, 0.05, '#7a5138');

  // Front door frame, outside
  b.box(-21.12, Y, -8.02, 0.14, 2.35, 0.36, trim);
  b.box(-19.88, Y, -8.02, 0.14, 2.35, 0.36, trim);
  b.box(-20.5, Y + 2.3, -8.02, 1.38, 0.14, 0.36, trim);
  b.box(-20.5, Y, -7.6, 1.5, 0.03, 0.7, '#7d8a5a'); // doormat
  b.box(-20.5, Y + 2.75, -7.5, 2.1, 0.12, 1, '#f2b632');
  windowUnit(b, -22.45, Y + 1, -7.96, 1, 0.7, 1.4, trim);

  // --- Furniture ---
  // Bed
  b.rbox(-26.5, Y, -13.75, 1.95, 0.42, 3.0, 0.06, '#8a5a3c');
  b.rbox(-26.5, Y + 0.36, -13.7, 1.8, 0.3, 2.85, 0.12, '#fff8ea');
  b.rbox(-26.5, Y + 0.45, -13.2, 1.9, 0.28, 1.95, 0.12, '#5b7fc7');
  b.rbox(-26.5, Y + 0.47, -14.1, 1.92, 0.3, 0.35, 0.1, '#fff8ea');
  b.rbox(-26.5, Y + 0.6, -14.75, 1.2, 0.24, 0.55, 0.11, '#ffffff');
  b.rbox(-26.5, Y, -15.28, 2.1, 1.3, 0.14, 0.06, '#8a5a3c');
  cols.add(-27.6, -25.5, -15.4, -12.2, false);
  // Nightstand and clock
  b.rbox(-24.95, Y, -14.95, 0.65, 0.6, 0.6, 0.05, '#a9704a');
  b.rbox(-24.95, Y + 0.6, -14.95, 0.34, 0.18, 0.16, 0.04, '#2c2f3a');
  b.box(-24.95, Y + 0.65, -14.86, 0.24, 0.08, 0.01, '#ff6b57', 'glow');
  cols.add(-25.3, -24.6, -15.4, -14.6, false);
  // Kitchenette and fridge
  b.span(-23.6, -20.6, Y, Y + 0.86, -15.38, -14.75, '#4f9c9a');
  b.span(-23.65, -20.55, Y + 0.86, Y + 0.93, -15.38, -14.7, '#f0dfc4');
  for (let i = 0; i < 4; i++) {
    b.box(-23.22 + i * 0.75, Y + 0.12, -14.74, 0.66, 0.66, 0.03, '#66b3ae');
    b.box(-23.0 + i * 0.75, Y + 0.6, -14.71, 0.05, 0.12, 0.03, '#f2c14b');
  }
  b.box(-22.9, Y + 0.915, -15.05, 0.75, 0.03, 0.42, '#9fb0b8');
  b.cyl(-22.9, Y + 0.93, -15.3, 0.025, 0.025, 0.32, '#c9d2d6');
  b.box(-22.9, Y + 1.23, -15.2, 0.05, 0.04, 0.24, '#c9d2d6');
  b.rbox(-21.2, Y + 0.93, -15.05, 0.34, 0.24, 0.3, 0.05, '#e2574c'); // toaster
  b.span(-23.5, -20.7, Y + 1.75, Y + 2.45, -15.38, -15.0, '#66b3ae');
  b.rbox(-19.95, Y, -14.98, 0.95, 1.95, 0.8, 0.09, '#f7efdf');
  b.box(-19.95, Y + 1.3, -14.57, 0.9, 0.03, 0.02, '#b8ac98');
  b.box(-20.3, Y + 0.85, -14.55, 0.05, 0.35, 0.05, '#9a9a9a');
  b.box(-20.3, Y + 1.4, -14.55, 0.05, 0.25, 0.05, '#9a9a9a');
  b.box(-19.8, Y + 1.55, -14.57, 0.16, 0.2, 0.02, '#ffd166');
  cols.add(-23.65, -19.45, -15.4, -14.55, false);
  // Couch under the window, rug, table
  b.box(-25, Y + 0.012, -10.6, 3.2, 0.015, 2.2, '#e8a23f');
  b.box(-25, Y + 0.02, -10.6, 2.8, 0.015, 1.8, '#f6d28a');
  b.rbox(-25, Y, -9.05, 2.4, 0.45, 0.95, 0.12, '#c95f6b');
  b.rbox(-25, Y + 0.3, -8.68, 2.4, 0.62, 0.28, 0.12, '#c95f6b');
  for (const x of [-26.15, -23.85]) b.rbox(x, Y, -9.0, 0.28, 0.66, 0.95, 0.11, '#b34f5c');
  for (const x of [-25.5, -24.5]) b.rbox(x, Y + 0.4, -9.12, 0.95, 0.16, 0.74, 0.07, '#dc7480');
  cols.add(-26.35, -23.65, -9.6, -8.4, false);
  b.rbox(-25, Y + 0.32, -10.75, 1.1, 0.08, 0.6, 0.03, '#8a5a3c');
  for (const [dx, dz] of [[-0.45, -0.2], [0.45, -0.2], [-0.45, 0.2], [0.45, 0.2]]) b.box(-25 + dx, Y, -10.75 + dz, 0.06, 0.34, 0.06, '#8a5a3c');
  b.rbox(-25.15, Y + 0.4, -10.75, 0.5, 0.05, 0.42, 0.02, '#e9d8b4'); // pizza box
  b.cyl(-24.7, Y + 0.4, -10.7, 0.05, 0.045, 0.13, '#fff');
  cols.addAt(-25, -10.75, 1.15, 0.65);
  // Moving boxes that nobody will ever unpack
  b.rbox(-27.15, Y, -11.35, 0.75, 0.6, 0.7, 0.03, '#cfa06a');
  b.box(-27.15, Y + 0.6, -11.35, 0.14, 0.012, 0.7, '#f0d9ae');
  b.rbox(-27.2, Y + 0.6, -11.38, 0.55, 0.42, 0.5, 0.03, '#d8ad78', 'solid', { ry: 0.25 });
  cols.addAt(-27.15, -11.35, 0.85, 0.8);
  // Floor lamp
  b.cyl(-27.3, Y, -9, 0.17, 0.2, 0.05, '#3b4a57');
  b.cyl(-27.3, Y, -9, 0.025, 0.025, 1.6, '#3b4a57');
  b.cyl(-27.3, Y + 1.45, -9, 0.17, 0.28, 0.36, '#ffe6b0', 'glow');
  cols.addAt(-27.3, -9, 0.3, 0.3);
  // Ceiling light
  b.cyl(-22.8, Y + H - 0.1, -11.6, 0.3, 0.24, 0.1, '#fff1cf', 'glow');
  // Workbench on the right-hand wall; the condenser sits on top.
  b.span(-19.2, -18.13, Y + 0.8, Y + 0.9, -14.0, -10.8, '#b97b4b');
  for (const z of [-13.85, -10.95]) for (const x of [-19.1, -18.25]) b.box(x, Y, z, 0.11, 0.8, 0.11, '#8a5a3c');
  b.span(-19.1, -18.2, Y + 0.25, Y + 0.3, -13.9, -10.9, '#9c6840');
  b.rbox(-18.65, Y + 0.3, -13.3, 0.6, 0.36, 0.7, 0.03, '#cfa06a');
  b.span(-18.17, -18.12, Y + 1.15, Y + 2.3, -14.0, -10.8, '#8fae7a'); // pegboard
  for (const [z, h, c] of [[-13.6, 0.4, '#e2574c'], [-13.3, 0.3, '#4a86d8'], [-11.3, 0.42, '#f2b632']]) b.box(-18.2, Y + 1.5, z, 0.05, h, 0.07, c);
  const benchCol = cols.add(-19.25, -18.1, -14.05, -10.75, false);

  // Posters
  const poster = textSign('NO\nLOITERING\nUNTIL\n5 PM', 0.9, 1.2, { bg: '#22304a', fg: '#ffc145', size: 0.72, border: '#ffc145' });
  poster.position.set(-27.74, Y + 1.75, -10.2);
  poster.rotation.y = Math.PI / 2;
  const print = makeSign(0.95, 0.75, (c, W, HH) => {
    c.fillStyle = '#f5b89a'; c.fillRect(0, 0, W, HH);
    c.fillStyle = '#ffe9b8'; c.beginPath(); c.arc(W * 0.66, HH * 0.4, HH * 0.22, 0, 7); c.fill();
    c.fillStyle = '#7a5a8f'; for (let i = 0; i < 9; i++) { const hh = HH * (0.25 + ((i * 37) % 5) * 0.08); c.fillRect((W / 9) * i, HH - hh, W / 9 - 3, hh); }
    c.strokeStyle = '#fff8ea'; c.lineWidth = 12; c.strokeRect(0, 0, W, HH);
  });
  print.position.set(-26.5, Y + 1.9, -15.36);
  const number = textSign('1B', 0.34, 0.24, { bg: '#22304a', fg: '#ffc145', size: 0.75 });
  number.position.set(-19.6, Y + 1.65, -7.94);
  const name = textSign('THE DUNMORE', 4.2, 0.6, { bg: '#7e3428', fg: '#fff4e2', size: 0.66 });
  name.position.set(-17.2, Y + 3.62, -7.92);
  scene.add(poster, print, number, name);

  // Swinging door
  const hinge = new THREE.Group();
  hinge.position.set(-21.03, Y, -8.06);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(1.06, 2.28, 0.08), new THREE.MeshLambertMaterial({ color: '#e0a02e' }));
  panel.position.set(0.53, 1.15, 0);
  panel.castShadow = true;
  const insetMat = new THREE.MeshLambertMaterial({ color: '#c2851d' });
  for (const y of [0.65, 1.6]) {
    const inset = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.7, 0.1), insetMat);
    inset.position.set(0.53, y, 0);
    hinge.add(inset);
  }
  const knobMat = new THREE.MeshLambertMaterial({ color: '#fff0c2' });
  for (const s of [-1, 1]) {
    const knob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 1), knobMat);
    knob.position.set(0.94, 1.1, s * 0.09);
    hinge.add(knob);
  }
  hinge.add(panel);
  scene.add(hinge);
  const doorCol = cols.add(-21.05, -19.95, -8.2, -7.92);
  const door = {
    open: false,
    angle: 0,
    collider: doorCol,
    update(dt) {
      const goal = this.open ? 1.75 : 0;
      this.angle += (goal - this.angle) * Math.min(1, dt * 9);
      hinge.rotation.y = this.angle;
    },
  };

  const light = new THREE.PointLight('#ffd9a0', 14, 13, 1.5);
  light.position.set(-22.8, Y + 2.6, -11.6);
  scene.add(light);
  return { door, benchCol, stationPos: new THREE.Vector3(-18.68, Y + 0.9, -12.2) };
}

/** The Hum condenser. Rebuilt visually when the station level changes. */
export class CondenserModel {
  constructor(pos) {
    this.group = new THREE.Group();
    this.group.position.copy(pos);
    this.group.rotation.y = -Math.PI / 2; // its front faces into the room
    this.time = 0;
    this.level = -1;
    this.jarMat = new THREE.MeshLambertMaterial({ color: '#d9f3f2', transparent: true, opacity: 0.55, emissiveIntensity: 0 });
    this.lightMat = new THREE.MeshBasicMaterial({ color: '#555' });
  }

  setLevel(level) {
    if (level === this.level) return;
    this.level = level;
    this.group.clear();
    const mat = (color) => new THREE.MeshLambertMaterial({ color });
    const body = ['#c9774a', '#4f9c9a', '#5a5f8f'][level];
    const brass = mat('#e8b04a');
    const add = (geo, m, x, y, z, parent = this.group) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = m !== this.jarMat;
      parent.add(mesh);
      return mesh;
    };
    // Boiler
    this.drum = new THREE.Group();
    this.group.add(this.drum);
    const w = 0.34 + level * 0.05;
    add(new THREE.CapsuleGeometry(w, 0.3, 4, 14), mat(body), 0, 0.52, -0.02, this.drum);
    for (const y of [0.4, 0.66]) add(new THREE.TorusGeometry(w + 0.01, 0.025, 6, 20), brass, 0, y, -0.02, this.drum).rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(w + 0.06, w + 0.1, 0.14, 16), mat('#3b4a57'), 0, 0.07, -0.02);
    // Gauge
    add(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 18), brass, 0, 0.56, w, this.drum).rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.105, 0.105, 0.065, 18), mat('#fff8e6'), 0, 0.56, w + 0.005, this.drum).rotation.x = Math.PI / 2;
    this.needle = new THREE.Group();
    this.needle.position.set(0, 0.56, w + 0.045);
    add(new THREE.BoxGeometry(0.014, 0.09, 0.01), mat('#c4322b'), 0, 0.035, 0, this.needle);
    this.drum.add(this.needle);
    add(new THREE.IcosahedronGeometry(0.035, 1), this.lightMat, 0.0, 0.33, w + 0.01, this.drum);
    // Listening horns: more of them at higher levels
    this.horns = [];
    const spots = [[-0.12, 0.2], [0.25, -0.35], [-0.32, -0.55]].slice(0, level + 1);
    spots.forEach(([x, tilt]) => {
      const horn = new THREE.Group();
      horn.position.set(x, 0.88 + level * 0.03, -0.05);
      horn.rotation.set(0.5, 0, tilt);
      add(new THREE.CylinderGeometry(0.03, 0.04, 0.3, 8), brass, 0, 0.12, 0, horn);
      const bell = add(new THREE.CylinderGeometry(0.21, 0.035, 0.26, 14, 1, true), new THREE.MeshLambertMaterial({ color: '#f2c14b', side: THREE.DoubleSide }), 0, 0.38, 0, horn);
      bell.castShadow = true;
      this.group.add(horn);
      this.horns.push(horn);
    });
    // Pipe to the jar rack, and the jars
    const pipe = add(new THREE.TorusGeometry(0.24, 0.03, 6, 12, Math.PI), brass, w + 0.18, 0.42, 0);
    pipe.scale.y = 1.2;
    add(new THREE.BoxGeometry(0.85, 0.05, 0.55), mat('#8a5a3c'), 0.95, 0.03, 0);
    this.jars = [];
    const cap = [2, 4, 8][level];
    for (let i = 0; i < cap; i++) {
      const jar = new THREE.Group();
      jar.position.set(0.68 + (i % 4) * 0.18, 0.055, i < 4 ? 0.12 : -0.12);
      add(new THREE.CylinderGeometry(0.07, 0.07, 0.17, 10), this.jarMat, 0, 0.085, 0, jar);
      add(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 10), mat('#d9d2c2'), 0, 0.185, 0, jar);
      this.group.add(jar);
      this.jars.push(jar);
    }
  }

  update(dt, station, qualityColor) {
    this.time += dt;
    const running = station.status === 'running';
    const ready = station.status === 'ready';
    const pulse = Math.sin(this.time * 14);
    const s = running ? 1 + pulse * 0.018 : 1;
    this.drum.scale.set(s, 2 - s, s);
    this.needle.rotation.z = running ? Math.sin(this.time * 5) * 0.9 : ready ? -1.2 : 1.2;
    this.horns.forEach((h, i) => { h.children[1].scale.setScalar(running ? 1 + Math.sin(this.time * 9 + i * 2) * 0.09 : 1); });
    this.lightMat.color.set(ready ? '#59e08c' : running ? (pulse > 0 ? '#ffb02e' : '#7a4d10') : '#77322d');
    this.jars.forEach((j, i) => { j.visible = i < station.batch; });
    this.jarMat.emissive.set(ready && qualityColor ? qualityColor : '#000');
    this.jarMat.emissiveIntensity = ready ? 0.75 + Math.sin(this.time * 3) * 0.2 : 0;
  }
}
