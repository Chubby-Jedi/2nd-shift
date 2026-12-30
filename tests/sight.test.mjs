// What gets drawn, and what gets to cast a shadow.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Sight } from '../src/render/sight.js';

test('shadows come from everything hidden behind walls, but from only one version of each block', () => {
  const scene = new THREE.Scene();
  const sight = new Sight(scene, () => true);
  const mesh = () => { const m = new THREE.Object3D(); scene.add(m); return m; };
  const box = new THREE.Box3(new THREE.Vector3(30, 0, -6), new THREE.Vector3(40, 9, 6));
  const [full, lite, shop] = [mesh(), mesh(), mesh()];
  sight.add(full, 'out', { box, lite: false });
  sight.add(lite, 'out', { box, lite: true });
  sight.add(shop, 'shop', { box: new THREE.Box3(new THREE.Vector3(-7, 0, -17), new THREE.Vector3(-6, 1, -16)) });
  const cam = new THREE.PerspectiveCamera(70, 1.8, 0.1, 200);
  const gfx = { detail: 25, far: 200, shadows: 1024, look: 'normal' };
  const drawn = () => [full, lite, shop].map((o) => o.visible);
  const look = (x) => { cam.position.set(x, 1.7, 0); sight.update(cam, gfx); };
  look(20); assert.deepEqual(drawn(), [true, false, false], 'close by: the full one');
  sight.gate.update(); assert.deepEqual(drawn(), [true, false, true], 'shadows: the shop too, the spare still not');
  look(-20); assert.deepEqual(drawn().slice(0, 2), [false, true], 'far off: the light one');
  sight.gate.update(); assert.deepEqual(drawn().slice(0, 2), [false, true]);
  sight.restore(); assert.deepEqual(drawn(), [true, true, true], 'and everything is back afterwards');
});
