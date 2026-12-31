// Loads the city modelled in Blender (see blender/) and dresses it in the game's materials.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { bedsideFace } from './details.js';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import cityUrl from '../assets/city.glb?url';
import liteUrl from '../assets/city-lite.glb?url';
import roomsUrl from '../assets/rooms-lite.glb?url'; // the light version of the two rooms you can walk into
import seamsUrl from '../assets/city-seams.glb?url'; // lines between paving slabs, for the light version
import dezUrl from '../assets/dez.glb?url';
import pilarUrl from '../assets/pilar.glb?url';
import vernUrl from '../assets/vern.glb?url';
import officerUrl from '../assets/officer.glb?url';
import { materials } from './kit.js';
import surfaces from './surfaces.json';
import { FURNITURE } from '../core/grid.js';

const TALL = 1.8; // foliage below this barely moves

export const wind = { value: 0 };
/** Bends vWP, the vertex's world position. Shared with src/render/surfaces.js. */
export const foliageSway = `
    float sway = 0.012 + 0.035 * smoothstep(0.3, ${TALL.toFixed(1)}, vWP.y);
    vWP.x += sin(wind * 1.3 + vWP.x * 0.7 + vWP.z * 0.5) * sway + sin(wind * 4.1 + vWP.x * 3.0 + vWP.y * 2.0) * sway * 0.35;
    vWP.z += cos(wind * 1.1 + vWP.x * 0.4 + vWP.z * 0.8) * sway;
    mvPosition = viewMatrix * vec4(vWP, 1.0);
    gl_Position = projectionMatrix * mvPosition;`;
const foliage = materials.foliage;
foliage.onBeforeCompile = (s) => {
  s.uniforms.wind = wind;
  s.vertexShader = `uniform float wind;\n${s.vertexShader}`.replace('#include <project_vertex>', `
    #include <project_vertex>
    vec3 vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;${foliageSway}`);
};

/** Window glass picks up the sky at shallow angles. */
export const skyTint = { value: new THREE.Color('#cbe8f2') };
for (const m of [materials.glassLit, materials.glassDark]) {
  m.onBeforeCompile = (s) => {
    s.uniforms.skyTint = skyTint;
    s.fragmentShader = `uniform vec3 skyTint;\n${s.fragmentShader}`.replace('#include <opaque_fragment>', `
      float rim = pow(max(0.0, 1.0 - abs(dot(normalize(vViewPosition), normal))), 2.0);
      outgoingLight = mix(outgoingLight, skyTint, 0.12 + 0.5 * rim);
      #include <opaque_fragment>`);
  };
}

const looks = materials;

const read = (url, onProgress) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url, onProgress);
const meshesIn = ({ scene }) => {
  scene.updateMatrixWorld(true);
  const out = [];
  scene.traverse((o) => { if (o.isMesh) out.push(o); });
  return out;
};
// Named "zone|cast|material" by blender/build.py. The packer may put the name on the parent.
const nameOf = (o) => o.userData.name ?? (o.name.includes('|') ? o.name : o.parent.userData.name ?? o.parent.name);

const SWAP = { woodX: 'woodZ', woodZ: 'woodX' };
/** The grain is painted in world space, so a quarter turn needs the boards' direction swapped to keep running along them. */
function crossGrain(geo) {
  const id = (name) => surfaces.list.findIndex((s) => s.name === name);
  const pairs = new Map(Object.entries(SWAP).map(([a, b]) => [id(a), id(b)]));
  const c = geo.getAttribute('color');
  const out = new Float32Array(c.count * 4);
  for (let i = 0; i < c.count; i++) {
    const s = Math.floor((c.getW(i) * 255) / 8);
    out.set([c.getX(i), c.getY(i), c.getZ(i), pairs.has(s) ? (pairs.get(s) * 8 + 4) / 255 : c.getW(i)], i * 4);
  }
  const g = geo.clone();
  g.setAttribute('color', new THREE.BufferAttribute(out, 4));
  if (geo.light) { g.light = g.clone(); g.light.setIndex(geo.light.index); }
  return g;
}

/** Makers for movable furniture: shapes.couch(turned) gives a fresh group standing on y = 0. */
export function furnitureShapes(parts) {
  const crossed = new Map();
  return Object.fromEntries(FURNITURE.map((type) => [type, (turned = false) => {
    const g = new THREE.Group();
    if (!parts[type]) throw new Error(`The city model has no ${type}`);
    for (const m of parts[type]) {
      const o = m.clone();
      if (turned && m.geometry.hasAttribute('color')) {
        if (!crossed.has(m)) crossed.set(m, crossGrain(m.geometry));
        o.geometry = crossed.get(m);
      }
      g.add(o);
    }
    if (type === 'nightstand') g.add(bedsideFace());
    if (type === 'fan') {
      const blades = new THREE.Group();
      blades.name = 'blades';
      blades.position.y = 0.52;
      for (const m of parts.fanblades) blades.add(m.clone());
      g.add(blades);
    }
    return g;
  }]));
}

/** The same model with fewer triangles, for people further away and for slow machines. Shares everything but the list of corners. */
function lighter(geo, keep = 0.25, slip = 0.02) {
  const { position } = geo.attributes;
  const flat = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) flat.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
  const [index] = MeshoptSimplifier.simplify(new Uint32Array(geo.index.array), flat, 3, Math.floor((geo.index.count * keep) / 3) * 3, slip);
  const g = new THREE.BufferGeometry();
  Object.assign(g.attributes, geo.attributes);
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export async function loadCity(onProgress) {
  const [gltf, small, rooms, seams, dez, pilar, vern, officer] = await Promise.all([read(cityUrl, (e) => e.total && onProgress?.(e.loaded / e.total)), read(liteUrl), read(roomsUrl), read(seamsUrl), read(dezUrl), read(pilarUrl), read(vernUrl), read(officerUrl)]);
  const city = new THREE.Group();
  city.userData.blocks = true;
  const parts = {};
  const levels = [[gltf, false], [small, true], [seams, true], [rooms, 'room']];
  for (const [o, lite] of levels.flatMap(([g, level]) => meshesIn(g).map((o) => [o, level]))) {
    const name = nameOf(o);
    const [zone, cast, look] = name.split('|');
    const bright = look === 'lamp' || look === 'glow' || zone.startsWith('signs'); // small and easy to spot: always the full version
    if (lite && bright) continue;
    if (!looks[look]) throw new Error(`Unexpected mesh in the city model: ${o.name}`);
    const mesh = new THREE.Mesh(o.geometry, looks[look]);
    o.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.name = name;
    mesh.castShadow = cast === 'cast' && (look === 'solid' || look === 'foliage');
    mesh.receiveShadow = look === 'solid' || look === 'foliage';
    if (zone.startsWith('part_')) { (parts[zone.slice(5)] ??= []).push(mesh); continue; }
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.geometry.computeBoundingBox();
    mesh.userData.lite = bright ? null : lite;
    mesh.userData.box = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrix);
    city.add(mesh);
  }
  await MeshoptSimplifier.ready;
  for (const [name, list] of Object.entries(parts)) if (name !== 'pigeon') for (const m of list) if (m.geometry.index.count > 900) m.geometry.light = lighter(m.geometry, 0.4, 0.012);
  for (const { scene } of [dez, pilar, vern, officer]) scene.traverse((o) => { if (o.isMesh) { o.geometry.light = lighter(o.geometry); o.geometry.tiny = lighter(o.geometry, 0.08, 0.05); } });
  return { city, parts, people: { dez, pilar, vern, officer } };
}
