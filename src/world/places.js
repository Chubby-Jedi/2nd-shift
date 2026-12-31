// Ordinary places you can ask the phone to point you to. People move about, so theirs is read when it's needed.
import { CUSTOMERS } from '../config.js';
import { APARTMENT } from './apartment.js';
import { doorOf } from './doors.js';
import layout from './layout.json';

const houses = layout.buildings.filter((b) => b.id !== 'Dunmore').sort((a, b) => a.x0 - b.x0 || a.z0 - b.z0);
export const HOUSES = houses.map((b) => b.id);

/** { id: { name, at() } }. near: how close counts as being there. */
export function places(npcs) {
  const still = (x, z) => () => ({ x, z });
  const list = {
    home: { name: 'Home', at: still(APARTMENT.door.x, APARTMENT.door.z + 0.8), near: 2.2 },
    shop: { name: 'Shop', at: still(-1, -7), near: 2.6 },
  };
  for (const id of ['dez', 'vern']) list[id] = { name: CUSTOMERS[id].name, at: () => ({ x: npcs[id].x, z: npcs[id].z }), near: 3 };
  for (const id of HOUSES) { const d = doorOf(id); list[id] = { name: `The ${id}`, at: still(d.x, d.z + d.out * 1.4), near: 2.4 }; }
  return list;
}
