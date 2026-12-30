// "Mostly Open", the convenience store. Walk-in interior, x -8..6, z -18..-8. Modelled in blender/interiors.py.
import * as THREE from 'three';
import { textSign } from './kit.js';

const Y = 0.15;
const TOP = 3.9;

export function buildStore(cols, scene) {
  // Walls, with the doorway at x -1.9..-0.1
  cols.add(-8, -7.75, -18, -8);
  cols.add(5.75, 6, -18, -8);
  cols.add(-8, 6, -18, -17.75);
  cols.add(-8, -1.85, -8.22, -7.92);
  cols.add(-0.15, 6, -8.22, -7.92);
  // Shelves, fridges, counter, back shelving
  for (const x of [-5.9, -3.4]) cols.add(x - 0.48, x + 0.48, -15.25, -10.55, false);
  cols.add(-7.8, -0.4, -17.8, -16.9, false);
  cols.add(2.1, 3.1, -14.6, -10.5, false);
  cols.add(5.2, 5.8, -15.5, -9.9, false);

  const sign = textSign('MOSTLY OPEN', 8, 0.95, { fg: '#fff4d6', size: 0.86, glow: 0.35 });
  sign.position.set(-1, TOP + 0.65, -7.83);
  const stock = textSign(`SEEDS + SUPPLIES\nNO REFUNDS\nNO QUESTIONS`, 1.3, 0.9, { bg: '#ffc145', fg: '#22304a', size: 0.7 });
  stock.position.set(5.78, Y + 2.85, -12.4);
  stock.rotation.y = -Math.PI / 2;
  const hours = textSign('OPEN\n(MOSTLY)', 0.8, 0.5, { bg: '#c4483c', size: 0.7, glow: 0.4 });
  hours.position.set(1.4, Y + 1.9, -7.98);
  scene.add(sign, stock, hours);
  for (const [x, text, bg] of [[-5.9, 'FOOD\n(LEGALLY)', '#c4483c'], [-3.4, 'THINGS', '#35607a']]) {
    const s = textSign(text, 0.72, 0.5, { bg, size: 0.7 });
    s.position.set(x, Y + 1.25, -10.565);
    scene.add(s);
  }

  const light = new THREE.PointLight('#fff0d0', 22, 15, 1.4);
  light.position.set(-0.5, 3.3, -13);
  scene.add(light);
  return { light, signs: [sign, hours] };
}
