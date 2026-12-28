// Modular building shells. `front` is +1 when the facade looks toward +z, -1 toward -z.
const FLOOR = 3;
const BASE = 0.15;

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export function windowUnit(b, x, y, z, front, w = 1.1, h = 1.5, trim = '#fff4e2') {
  const lit = rand() < 0.5;
  b.box(x, y - 0.08, z, w + 0.24, h + 0.18, 0.12, trim);
  b.box(x, y, z + front * 0.04, w, h, 0.1, lit ? '#8fb8cc' : '#5f86a3', lit ? 'glassLit' : 'glassDark');
  b.box(x, y + h * 0.5, z + front * 0.07, w, 0.06, 0.08, trim);
  b.box(x, y - 0.18, z + front * 0.1, w + 0.36, 0.1, 0.24, trim);
}

function sideWindow(b, x, y, z, side, w = 1.1, h = 1.5, trim = '#fff4e2') {
  const lit = rand() < 0.45;
  b.box(x, y - 0.08, z, 0.12, h + 0.18, w + 0.24, trim);
  b.box(x + side * 0.04, y, z, 0.1, h, w, lit ? '#8fb8cc' : '#5f86a3', lit ? 'glassLit' : 'glassDark');
  b.box(x + side * 0.07, y + h * 0.5, z, 0.08, 0.06, w, trim);
}

export function stoopDoor(b, x, z, front, color, trim = '#fff4e2') {
  b.box(x, BASE, z, 1.5, 2.55, 0.16, trim);
  b.box(x, BASE + 0.12, z + front * 0.06, 1.15, 2.2, 0.12, color);
  b.box(x, BASE + 1.45, z + front * 0.1, 0.75, 0.6, 0.08, '#8fb8cc', 'glassLit');
  b.ball(x + 0.42, BASE + 1.1, z + front * 0.16, 0.05, '#f2c14b');
  b.box(x, BASE, z + front * 0.4, 1.9, 0.12, 0.8, '#b9b2a6');
  b.box(x, BASE + 2.7, z + front * 0.45, 2, 0.12, 0.95, color);
}

/**
 * from: lowest floor to draw. The player's building starts at 1 because its
 * ground floor is a real room made elsewhere.
 */
export function building(b, cols, o) {
  const { x0, x1, z0, z1, floors, color, front, from = 0, trim = '#fff4e2', door = '#c4483c', roof = 'tank', solid = true } = o;
  const y0 = BASE + from * FLOOR + (from ? 0.3 : 0);
  const y1 = BASE + floors * FLOOR + 0.5;
  const facade = front > 0 ? z1 : z0;
  const w = x1 - x0;
  const d = z1 - z0;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  b.span(x0, x1, y0, y1, z0, z1, color);
  if (!from) b.span(x0 - 0.06, x1 + 0.06, BASE, BASE + 0.5, z0 - 0.06, z1 + 0.06, '#8d8578');
  // Cornice and parapet
  b.span(x0 - 0.22, x1 + 0.22, y1 - 0.25, y1 + 0.05, z0 - 0.22, z1 + 0.22, trim);
  b.span(x0 - 0.1, x1 + 0.1, y1 + 0.05, y1 + 0.45, z0 - 0.1, z1 + 0.1, color);
  b.span(x0 + 0.2, x1 - 0.2, y1 + 0.4, y1 + 0.47, z0 + 0.2, z1 - 0.2, '#6f6a68');

  const n = Math.max(2, Math.floor(w / 2.6));
  const gap = w / n;
  const doorCol = Math.floor(n / 2);
  for (let f = from; f < floors; f++) {
    const y = BASE + f * FLOOR + 1.05;
    for (let i = 0; i < n; i++) {
      const x = x0 + gap * (i + 0.5);
      if (f === 0 && i === doorCol) { stoopDoor(b, x, facade, front, door, trim); continue; }
      windowUnit(b, x, y, facade, front, 1.1, 1.5, trim);
      const r = rand();
      if (f > 0 && r < 0.16) { // air conditioner
        b.rbox(x, y - 0.05, facade + front * 0.25, 0.75, 0.48, 0.5, 0.06, '#d9d5cb');
        b.box(x, y + 0.03, facade + front * 0.5, 0.58, 0.32, 0.03, '#8b8f94');
      } else if (f > 0 && r < 0.4) { // window box
        b.box(x, y - 0.32, facade + front * 0.24, 1.2, 0.24, 0.3, '#a5613f');
        for (let k = -2; k <= 2; k++) b.ball(x + k * 0.22, y - 0.02, facade + front * 0.24, 0.13, ['#f27a9a', '#5fa84f', '#ffd166'][(k + 2 + i) % 3], 'solid', {}, 0);
      }
    }
    const m = Math.floor(d / 3.2);
    for (let i = 0; i < m; i++) {
      const z = z0 + (d / m) * (i + 0.5);
      sideWindow(b, x0, y, z, -1, 1.1, 1.5, trim);
      sideWindow(b, x1, y, z, 1, 1.1, 1.5, trim);
    }
    if (f > from) b.span(x0 - 0.05, x1 + 0.05, BASE + f * FLOOR, BASE + f * FLOOR + 0.14, z0 - 0.05, z1 + 0.05, trim);
  }

  if (roof === 'tank') {
    const tx = cx + w * 0.22;
    for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) b.box(tx + dx, y1, cz + dz, 0.12, 1.5, 0.12, '#5c4a3d');
    b.cyl(tx, y1 + 1.5, cz, 1.05, 1.1, 1.7, '#a5744b', 'solid', {}, 14);
    b.cyl(tx, y1 + 3.2, cz, 0.05, 1.25, 0.75, '#6d4b38', 'solid', {}, 14);
  } else if (roof === 'vents') {
    b.box(cx - w * 0.2, y1 + 0.4, cz, 1.6, 0.9, 1.3, '#b7bcc0');
    b.cyl(cx + w * 0.2, y1 + 0.4, cz, 0.25, 0.25, 1.1, '#9ba2a8');
    b.ball(cx + w * 0.2, y1 + 1.55, cz, 0.36, '#b7bcc0');
  } else if (roof === 'hut') {
    b.box(cx, y1 + 0.4, cz, 2.6, 2.1, 2.4, color);
    b.box(cx, y1 + 2.5, cz, 3, 0.18, 2.8, trim);
  }
  if (solid) cols.add(x0, x1, z0, z1);
}

export function fireEscape(b, x, z, front, floors) {
  const c = '#39424d';
  for (let f = 1; f < floors; f++) {
    const y = BASE + f * FLOOR + 0.75;
    b.box(x, y, z + front * 0.6, 2.7, 0.07, 1.1, c);
    b.box(x, y + 0.85, z + front * 1.13, 2.7, 0.05, 0.05, c);
    for (let i = -4; i <= 4; i++) b.box(x + i * 0.33, y, z + front * 1.13, 0.035, 0.87, 0.035, c);
    for (const s of [-1.33, 1.33]) b.box(x + s, y + 0.85, z + front * 0.6, 0.05, 0.05, 1.1, c);
    if (f > 1) for (const s of [-0.22, 0.22]) b.box(x + s, y - FLOOR, z + front * 0.75, 0.05, FLOOR + 0.3, 0.05, c, 'solid', { rz: 0 });
    if (f > 1) for (let k = 1; k < 10; k++) b.box(x, y - FLOOR + k * 0.3, z + front * 0.75, 0.44, 0.04, 0.04, c);
  }
}
