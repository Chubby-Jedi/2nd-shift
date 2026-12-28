// "Mostly Open", the convenience store. Walk-in interior, x -8..6, z -18..-8.
import * as THREE from 'three';
import { textSign } from './kit.js';
import { potParts } from './growmodels.js';

const Y = 0.15;
const TOP = 3.9;
const WALL = '#3f8f8b';
const INNER = '#f6ecd4';

export function buildStore(b, cols, scene) {
  // Floor tiles
  b.span(-8, 6, 0.02, Y, -18, -7.9, '#d9cfb8');
  for (let i = 0; i < 14; i++) for (let j = 0; j < 10; j++) if ((i + j) % 2) b.span(-8 + i, -7 + i, Y - 0.02, Y + 0.012, -18 + j, -17 + j, '#efe6d0');
  // Side and back walls
  for (const [x0, x1, z0, z1] of [[-8, -7.88, -18, -8], [5.88, 6, -18, -8], [-8, 6, -18, -17.88]]) b.span(x0, x1, Y, TOP, z0, z1, WALL);
  b.span(-7.88, -7.8, Y, TOP, -17.88, -8.1, INNER);
  b.span(5.8, 5.88, Y, TOP, -17.88, -8.1, INNER);
  b.span(-7.88, 5.88, Y, TOP, -17.88, -17.8, INNER);
  cols.add(-8, -7.75, -18, -8);
  cols.add(5.75, 6, -18, -8);
  cols.add(-8, 6, -18, -17.75);
  // Front: piers, low wall, open doorway at x -1.9..-0.1
  const front = (x0, x1, y0, y1) => { b.span(x0, x1, Y + y0, Y + y1, -8.1, -7.96, WALL); b.span(x0, x1, Y + y0, Y + y1, -8.2, -8.1, INNER); };
  for (const [x0, x1] of [[-8, -7.4], [-2.4, -1.9], [-0.1, 0.4], [5.4, 6]]) front(x0, x1, 0, 3.75);
  front(-7.4, -2.4, 0, 0.7); front(0.4, 5.4, 0, 0.7); front(-7.4, 5.4, 2.7, 3.75);
  const frame = '#fff4e2';
  for (const [x0, x1] of [[-7.4, -2.4], [0.4, 5.4]]) {
    for (let i = 0; i <= 3; i++) b.box(x0 + ((x1 - x0) / 3) * i, Y + 0.7, -8.03, 0.08, 2, 0.14, frame);
    b.span(x0, x1, Y + 0.66, Y + 0.76, -8.2, -7.85, frame);
  }
  for (const x of [-1.9, -0.1]) b.box(x, Y, -8.03, 0.12, 2.75, 0.22, frame);
  b.box(-1, Y + 2.68, -8.03, 1.9, 0.12, 0.22, frame);
  cols.add(-8, -1.85, -8.22, -7.92);
  cols.add(-0.15, 6, -8.22, -7.92);
  // Ceiling, roof, sign band
  b.span(-8, 6, TOP, TOP + 0.25, -18, -8, INNER);
  b.span(-8.15, 6.15, TOP + 0.1, TOP + 1.25, -18.15, -7.85, WALL);
  b.span(-8.3, 6.3, TOP + 1.15, TOP + 1.35, -18.3, -7.7, frame);
  b.box(3, TOP + 1.3, -14, 1.7, 0.95, 1.4, '#b7bcc0');
  b.cyl(-5, TOP + 1.3, -13, 0.3, 0.3, 0.8, '#9ba2a8');
  // Striped awning
  for (let i = 0; i < 28; i++) b.box(-7.75 + i * 0.5, 3.0, -7.35, 0.5, 0.07, 1.35, i % 2 ? '#fff4e2' : '#f07f3c', 'solid', { rx: 0.32 });
  // Lit ceiling panels
  for (const x of [-4.5, 0, 4]) b.box(x, TOP - 0.06, -13, 1.6, 0.06, 0.6, '#fffaf0', 'glow');

  // Shelves with colorful nonsense
  const goods = ['#e2574c', '#f2b632', '#4a86d8', '#6cc4a1', '#f27a9a', '#8a5a9e', '#f07f3c'];
  let k = 0;
  for (const x of [-5.9, -3.4]) {
    b.span(x - 0.12, x + 0.12, Y, Y + 1.6, -15.2, -10.6, '#c9bfa8');
    for (const y of [0.1, 0.6, 1.1]) {
      b.span(x - 0.45, x + 0.45, Y + y, Y + y + 0.06, -15.2, -10.6, '#fff4e2');
      for (let z = -15; z < -10.8; z += 0.34) {
        for (const s of [-1, 1]) {
          const c = goods[k++ % goods.length];
          const h = 0.2 + ((k * 7) % 5) * 0.035;
          if (k % 3) b.box(x + s * 0.28, Y + y + 0.06, z, 0.2, h, 0.24, c);
          else b.cyl(x + s * 0.28, Y + y + 0.06, z, 0.09, 0.09, h, c, 'solid', {}, 8);
        }
      }
    }
    cols.add(x - 0.48, x + 0.48, -15.25, -10.55, false);
  }
  // Drinks fridges along the back
  for (let i = 0; i < 4; i++) {
    const x = -6.6 + i * 1.75;
    b.span(x - 0.85, x + 0.85, Y, Y + 2.35, -17.8, -17.1, '#35607a');
    b.span(x - 0.75, x + 0.75, Y + 0.2, Y + 2.1, -17.12, -17.07, '#dff3f5', 'glow');
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) b.cyl(x - 0.6 + c * 0.24, Y + 0.28 + r * 0.46, -17.02, 0.075, 0.075, 0.28, goods[(r * 2 + c + i) % 7], 'solid', {}, 8);
    b.box(x + 0.7, Y + 0.9, -16.98, 0.05, 0.6, 0.06, '#eee');
  }
  cols.add(-7.8, -0.4, -17.8, -16.9, false);
  // Counter, register
  b.span(2.2, 3.0, Y, Y + 0.95, -14.5, -10.6, '#a8693f');
  b.span(2.1, 3.1, Y + 0.95, Y + 1.03, -14.6, -10.5, '#fff4e2');
  for (let i = 0; i < 7; i++) b.box(2.18, Y + 0.1, -14.2 + i * 0.55, 0.03, 0.72, 0.42, '#c08150');
  cols.add(2.1, 3.1, -14.6, -10.5, false);
  b.rbox(2.65, Y + 1.03, -13.6, 0.5, 0.28, 0.5, 0.05, '#3b4a57');
  b.box(2.42, Y + 1.3, -13.6, 0.06, 0.24, 0.36, '#59e08c', 'glow', { rz: 0.2 });
  // Counter display: seed packets in a rack, a sample pot, a sample can
  b.box(2.45, Y + 1.03, -11.5, 0.3, 0.12, 0.7, '#8a5a3c');
  for (let i = 0; i < 6; i++) b.box(2.42 + (i % 2) * 0.1, Y + 1.08, -11.75 + Math.floor(i / 2) * 0.24, 0.02, 0.26, 0.18, ['#a5d64f', '#b48ae0', '#5f8fe6'][Math.floor(i / 2)], 'solid', { rz: 0.15 });
  b.within(new THREE.Matrix4().makeTranslation(2.7, Y + 1.03, -10.9), () => potParts(b));
  // Back-of-counter shelving
  b.span(5.35, 5.8, Y, Y + 2.2, -15.4, -10, '#b98a5e');
  for (const y of [0.9, 1.5]) for (let z = -15.1; z < -10.2; z += 0.4) b.box(5.32, Y + y, z, 0.25, 0.34, 0.28, goods[k++ % 7]);
  cols.add(5.2, 5.8, -15.5, -9.9, false);
  // Crates outside
  b.box(-6.6, Y, -7.45, 0.9, 0.5, 0.6, '#b98a5e');
  for (let i = 0; i < 8; i++) b.ball(-6.9 + (i % 4) * 0.2, Y + 0.54, -7.58 + Math.floor(i / 4) * 0.24, 0.12, i % 3 ? '#f07f3c' : '#e2574c');
  cols.addAt(-6.6, -7.45, 0.95, 0.65);

  const sign = textSign('MOSTLY OPEN', 8, 0.95, { fg: '#fff4d6', size: 0.86, glow: 0.35 });
  sign.position.set(-1, TOP + 0.65, -7.83);
  const stock = textSign(`SEEDS + SUPPLIES\nNO REFUNDS\nNO QUESTIONS`, 1.3, 0.9, { bg: '#ffc145', fg: '#22304a', size: 0.7 });
  stock.position.set(5.78, Y + 2.85, -12.4);
  stock.rotation.y = -Math.PI / 2;
  const hours = textSign('OPEN\n(MOSTLY)', 0.8, 0.5, { bg: '#c4483c', size: 0.7, glow: 0.4 });
  hours.position.set(1.4, Y + 1.9, -7.98);
  scene.add(sign, stock, hours);

  const light = new THREE.PointLight('#fff0d0', 22, 15, 1.4);
  light.position.set(-0.5, 3.3, -13);
  scene.add(light);
  return { signs: [sign, hours] };
}
