// The player's ground-floor unit: a real room under the Dunmore building. Modelled in blender/interiors.py.
import * as THREE from 'three';
import { textSign, makeSign } from './kit.js';

const Y = 0.15; // floor height

export const APARTMENT = { spawn: { x: -22.4, z: -11.4, yaw: -Math.PI / 2 - 0.25, pitch: -0.12 }, door: { x: -20.5, z: -8 } };

/** Where furniture may go: the open floor, minus the landing inside the front door. */
export const ROOM = { minX: -27.72, maxX: -18.12, minZ: -15.35, maxZ: -8.3, floor: Y, keepOut: { minX: -21.3, maxX: -19.7, minZ: -10, maxZ: -8 } };
export const SINK = { x: -22.9, y: Y + 1.05, z: -15.0 };

export function buildApartment(cols, scene, doorMeshes) {
  // The unit is x -28..-18, z -15.5..-8. The rest of the ground floor is solid mass.
  cols.add(-18.1, -14, -18, -8);
  cols.add(-28, -18, -18, -15.5);
  // Outside wall with a window and a doorway at x -21.05..-19.95
  const at = -8.08;
  cols.add(-28.03, -27.73, -15.6, -7.9);
  for (const [a, b] of [[-28, -26.3], [-26.3, -23.7], [-23.7, -21.05], [-19.95, -17.95]]) cols.add(a, b, at - 0.15, at + 0.15);
  // Furniture
  cols.add(-27.6, -25.5, -15.4, -12.2, false); // bed
  cols.add(-25.3, -24.6, -15.4, -14.6, false); // nightstand
  cols.add(-23.65, -19.45, -15.4, -14.55, false); // kitchen
  cols.add(-26.35, -23.65, -9.6, -8.4, false); // couch
  cols.addAt(-25, -10.75, 1.15, 0.65); // coffee table
  cols.addAt(-27.15, -11.35, 0.85, 0.8); // moving boxes
  cols.addAt(-27.3, -9, 0.3, 0.3); // lamp
  cols.add(-19.25, -18.1, -14.05, -10.75, false); // workbench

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
  name.position.set(-17.2, Y + 3.62, -7.84);
  scene.add(poster, print, number, name);

  // Swinging door
  const hinge = new THREE.Group();
  hinge.position.set(-21.03, Y, -8.06);
  hinge.add(...doorMeshes);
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
  return { door, light, benchPos: new THREE.Vector3(-18.66, Y + 0.9, -12.4) };
}
