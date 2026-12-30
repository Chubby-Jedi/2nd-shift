// The front doors people order to. Buildings are modelled in blender/buildings.py; this works out where each door and intercom ended up.
import * as THREE from 'three';
import { CLIENTS } from '../config.js';
import { textSign } from './kit.js';
import layout from './layout.json';

/** Same sums as building() and wall_face() in blender/buildings.py: the entrance takes the middle column of windows. */
export function doorOf(id) {
  const b = layout.buildings.find((x) => x.id === id);
  const w = b.x1 - b.x0;
  const cols = Math.max(2, Math.floor(w / 2.6));
  const gap = w / cols;
  const along = gap * (Math.floor(cols / 2) + 0.5);
  const half = Math.min(1.15, gap * 0.5) / 2;
  const out = b.front;
  return { x: out > 0 ? b.x0 + along : b.x1 - along, z: out > 0 ? b.z1 : b.z0, out, buzzer: out * (half + 0.1) };
}

export class Doors {
  constructor(scene) {
    const lamp = new THREE.SphereGeometry(0.035, 10, 8);
    this.list = Object.fromEntries(Object.entries(CLIENTS).map(([id, c]) => {
      const d = doorOf(c.building);
      const face = d.out > 0 ? 0 : Math.PI;
      const sign = textSign(c.building.toUpperCase(), 2.7, 0.56, { bg: '#fff4d6', fg: '#22304a', size: 0.74, border: '#22304a', glow: 0.22 }); // lit from the door lamps below
      sign.position.set(d.x, 3.36, d.z + d.out * 0.13);
      sign.rotation.y = face;
      scene.add(sign);
      // A light on the intercom while they're expecting you
      const light = new THREE.Mesh(lamp, new THREE.MeshBasicMaterial({ color: '#59e08c' }));
      light.position.set(d.x + d.buzzer, 1.73, d.z + d.out * 0.16);
      light.visible = false;
      scene.add(light);
      return [id, { ...d, light, pos: new THREE.Vector3(d.x + d.buzzer * 0.5, 1.45, d.z + d.out * 0.2), slot: new THREE.Vector3(d.x - d.out * 0.04, 1.45, d.z + d.out * 0.05) }];
    }));
  }

  update(orders, t) {
    for (const [id, d] of Object.entries(this.list)) {
      const o = orders.active.find((x) => x.who === id);
      d.light.visible = !!o && (o.left > 45 || Math.sin(t * 8) > 0); // blinks when time is nearly up
      d.light.material.color.set(o && o.left <= 45 ? '#ffb03a' : '#59e08c');
    }
  }
}
