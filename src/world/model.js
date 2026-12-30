// Loads the city modelled in Blender (see blender/) and dresses it in the game's materials.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import cityUrl from '../assets/city.glb?url';
import lowUrl from '../assets/city-low.glb?url';
import dezUrl from '../assets/dez.glb?url';
import { materials } from './kit.js';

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
      float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0);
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

const files = { high: cityUrl, low: lowUrl };

export async function loadCity(detail, onProgress) {
  const [gltf, dez] = await Promise.all([read(files[detail], (e) => e.total && onProgress?.(e.loaded / e.total)), read(dezUrl)]);
  const city = new THREE.Group();
  const parts = {};
  for (const o of meshesIn(gltf)) {
    const name = nameOf(o);
    const [zone, cast, look] = name.split('|');
    if (!looks[look]) throw new Error(`Unexpected mesh in the city model: ${o.name}`);
    const mesh = new THREE.Mesh(o.geometry, looks[look]);
    o.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.name = name;
    mesh.castShadow = cast === 'cast' && (look === 'solid' || look === 'foliage');
    mesh.receiveShadow = look === 'solid' || look === 'foliage';
    if (zone.startsWith('part_')) { (parts[zone.slice(5)] ??= []).push(mesh); continue; }
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    city.add(mesh);
  }
  city.userData.detail = detail;
  return { city, parts, dez };
}

/** Trade the city's meshes for the detailed or the light version, in place. */
export async function setDetail(city, detail) {
  if (city.userData.detail === detail) return;
  city.userData.detail = detail;
  const next = new Map(meshesIn(await read(files[detail])).map((o) => [nameOf(o), o]));
  if (city.userData.detail !== detail) return; // changed again while loading
  for (const mesh of city.children) {
    const o = next.get(mesh.name);
    mesh.visible = !!o; // a few tiny things don't survive simplifying
    if (!o) continue;
    mesh.geometry.dispose();
    mesh.geometry = o.geometry;
    mesh.matrix.copy(o.matrixWorld);
    mesh.matrixWorldNeedsUpdate = true;
  }
}
