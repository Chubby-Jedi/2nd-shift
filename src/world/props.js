// Reusable street furniture. Each takes the batch, colliders and a position.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const CURB = 0.15;

const PAINT = { red: '#e2574c', blue: '#4a86d8', yellow: '#f2b632', mint: '#6cc4a1', cream: '#efe3cb', plum: '#8a5a9e' };

export function car(b, cols, x, z, ry, paint, kind = 'sedan') {
  const color = PAINT[paint];
  const van = kind === 'van';
  const len = van ? 4.4 : kind === 'hatch' ? 3.5 : 4.2;
  b.at(x, 0, z, ry, () => {
    b.rbox(0, 0.32, 0, len, van ? 0.85 : 0.62, 1.8, 0.2, color);
    if (van) {
      b.rbox(-0.35, 1.0, 0, len - 1.0, 1.05, 1.68, 0.22, color);
      b.box(1.5, 1.25, 0, 0.12, 0.5, 1.35, '#2c3e52', 'glassDark', { rz: 0.25 });
      b.box(0.75, 1.3, 0, 0.9, 0.42, 1.72, '#2c3e52', 'glassDark');
      b.box(-0.9, 1.12, 0, 1.9, 0.14, 1.71, '#fff6e3');
    } else {
      const cx = kind === 'hatch' ? -0.35 : -0.15;
      const cl = kind === 'hatch' ? 2.2 : 2.1;
      b.rbox(cx, 0.8, 0, cl, 0.62, 1.52, 0.2, color);
      b.box(cx, 0.95, 0, cl - 0.55, 0.32, 1.56, '#2c3e52', 'glassDark');
      b.box(cx, 0.95, 0, cl + 0.03, 0.32, 1.15, '#2c3e52', 'glassDark');
      b.box(cx, 0.93, 0, 0.1, 0.36, 1.58, color);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        b.cyl(sx * len * 0.31, 0.2, sz * 0.8, 0.36, 0.36, 0.26, '#26262e', 'solid', { rx: Math.PI / 2 }, 14);
        b.cyl(sx * len * 0.31, 0.2, sz * 0.84, 0.19, 0.19, 0.24, '#d8d8d8', 'solid', { rx: Math.PI / 2 }, 10);
      }
      b.box(sx * len * 0.495, 0.36, 0, 0.12, 0.16, 1.5, '#4a4a55');
    }
    for (const sz of [-0.62, 0.62]) {
      b.box(len / 2, 0.62, sz, 0.04, 0.17, 0.3, '#fff3cf');
      b.box(-len / 2, 0.62, sz, 0.04, 0.15, 0.3, '#b3262e');
    }
  });
  const along = Math.abs(Math.cos(ry)) > 0.5;
  cols.addAt(x, z, along ? len : 1.85, along ? 1.85 : len);
}

export function streetlight(b, cols, x, z, dir) {
  b.cyl(x, CURB, z, 0.13, 0.17, 0.35, '#2f4858');
  b.cyl(x, CURB, z, 0.055, 0.075, 4.7, '#2f4858', 'solid', {}, 8);
  b.box(x, 4.75, z + dir * 0.6, 0.08, 0.08, 1.3, '#2f4858');
  b.rbox(x, 4.62, z + dir * 1.15, 0.34, 0.16, 0.7, 0.07, '#2f4858');
  b.box(x, 4.57, z + dir * 1.15, 0.24, 0.06, 0.56, '#fff2d2', 'lamp');
  cols.addAt(x, z, 0.3, 0.3);
  return new THREE.Vector3(x, 4.4, z + dir * 1.15);
}

export function tree(b, cols, x, z, s = 1, y = CURB, hue = 0) {
  const greens = [['#5fa84f', '#74bd5b', '#4e9146'], ['#e39a3b', '#f0b24e', '#cf7f2f'], ['#4f9c78', '#63b48c', '#3f8566']][hue];
  b.cyl(x, y, z, 0.13 * s, 0.2 * s, 1.9 * s, '#7a5138', 'solid', {}, 7);
  b.ball(x, y + 2.7 * s, z, 1.15 * s, greens[0]);
  b.ball(x + 0.65 * s, y + 2.35 * s, z + 0.3 * s, 0.75 * s, greens[2]);
  b.ball(x - 0.55 * s, y + 2.45 * s, z - 0.4 * s, 0.8 * s, greens[2]);
  b.ball(x - 0.1 * s, y + 3.4 * s, z + 0.15 * s, 0.75 * s, greens[1]);
  cols.addAt(x, z, 0.45 * s, 0.45 * s);
}

export function bush(b, x, z, s = 1) {
  b.ball(x, 0.4 * s, z, 0.5 * s, '#4e9146');
  b.ball(x + 0.4 * s, 0.32 * s, z + 0.1, 0.38 * s, '#5fa84f');
}

export function bench(b, cols, x, z, ry, y = CURB) {
  b.at(x, y, z, ry, () => {
    for (const dz of [-0.2, 0, 0.2]) b.box(0, 0.44, dz, 1.8, 0.06, 0.17, '#c98849');
    for (const dy of [0.62, 0.84]) b.box(0, dy, -0.33, 1.8, 0.16, 0.06, '#c98849');
    for (const dx of [-0.75, 0.75]) {
      b.box(dx, 0, 0, 0.09, 0.45, 0.5, '#3b4a57');
      b.box(dx, 0.4, -0.29, 0.09, 0.62, 0.07, '#3b4a57');
    }
  });
  const along = Math.abs(Math.cos(ry)) > 0.5;
  cols.addAt(x, z, along ? 1.85 : 0.75, along ? 0.75 : 1.85);
}

export function trashCan(b, cols, x, z, color = '#3f7d6b') {
  b.cyl(x, CURB, z, 0.3, 0.25, 0.8, color);
  b.cyl(x, CURB + 0.8, z, 0.33, 0.33, 0.09, '#2f3b45');
  b.ball(x, CURB + 0.86, z, 0.2, '#2f3b45');
  cols.addAt(x, z, 0.55, 0.55);
}

export function hydrant(b, cols, x, z) {
  b.cyl(x, CURB, z, 0.13, 0.16, 0.55, '#e8503f');
  b.ball(x, CURB + 0.58, z, 0.15, '#e8503f');
  b.cyl(x, CURB + 0.28, z, 0.07, 0.07, 0.44, '#f2c14b', 'solid', { rz: Math.PI / 2 }, 8);
  cols.addAt(x, z, 0.35, 0.35);
}

export function mailbox(b, cols, x, z) {
  b.rbox(x, CURB + 0.2, z, 0.55, 0.95, 0.5, 0.16, '#3f6fb5');
  b.box(x, CURB + 0.88, z + 0.25, 0.36, 0.05, 0.03, '#1f3a63');
  for (const dx of [-0.2, 0.2]) b.box(x + dx, CURB, z, 0.07, 0.25, 0.4, '#1f3a63');
  cols.addAt(x, z, 0.6, 0.55);
}

export function dumpster(b, cols, x, z) {
  b.box(x, CURB + 0.12, z, 1.9, 1.05, 1.1, '#3f7d6b');
  b.box(x, CURB + 1.17, z, 2, 0.1, 1.2, '#2b5a4d', 'solid', { rx: -0.06 });
  for (const dx of [-0.6, 0, 0.6]) b.box(x + dx, CURB + 0.2, z + 0.57, 0.1, 0.85, 0.06, '#2b5a4d');
  cols.addAt(x, z, 2, 1.2, false);
}

/** Wooden fence along x (or z when vertical). */
export function fence(b, cols, a0, a1, at, vertical = false, y = CURB, color = '#b98a5e') {
  const n = Math.max(1, Math.round((a1 - a0) / 0.5));
  const step = (a1 - a0) / n;
  for (let i = 0; i < n; i++) {
    const p = a0 + step * (i + 0.5);
    const h = 1.9 + (i % 3) * 0.05;
    if (vertical) b.box(at, y, p, 0.07, h, step * 0.93, color);
    else b.box(p, y, at, step * 0.93, h, 0.07, color);
  }
  const mid = (a0 + a1) / 2;
  if (vertical) { b.box(at, y + 1.4, mid, 0.14, 0.1, a1 - a0, '#8f6642'); cols.add(at - 0.12, at + 0.12, a0, a1); }
  else { b.box(mid, y + 1.4, at, a1 - a0, 0.1, 0.14, '#8f6642'); cols.add(a0, a1, at - 0.12, at + 0.12); }
}

export function roadBarrier(b, cols, x, z, w, vertical = false) {
  b.at(x, 0, z, vertical ? Math.PI / 2 : 0, () => {
    const n = Math.round(w / 0.6);
    for (const y of [0.55, 0.95]) {
      for (let i = 0; i < n; i++) b.box(-w / 2 + (w / n) * (i + 0.5), y, 0, w / n, 0.28, 0.08, i % 2 ? '#fff4e6' : '#f07f3c');
    }
    for (let p = -w / 2 + 0.3; p < w / 2; p += (w - 0.6) / Math.max(1, Math.round(w / 3))) {
      b.box(p, 0, 0, 0.1, 1.3, 0.1, '#58616b');
      b.box(p, 0, 0, 0.12, 0.08, 0.8, '#58616b');
    }
  });
  cols.addAt(x, z, vertical ? 0.5 : w, vertical ? w : 0.5);
}

export function cone(b, cols, x, z, y = 0) {
  b.box(x, y, z, 0.42, 0.05, 0.42, '#f07f3c');
  b.cyl(x, y + 0.05, z, 0.04, 0.16, 0.55, '#f07f3c');
  b.cyl(x, y + 0.25, z, 0.09, 0.12, 0.14, '#fff4e6');
  cols.addAt(x, z, 0.3, 0.3);
}

export const rounded = (w, h, d, r = 0.05) => new RoundedBoxGeometry(w, h, d, 2, r);
