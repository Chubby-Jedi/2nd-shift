// Loads the city modelled in Blender (see blender/) and dresses it in the game's materials.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import cityUrl from '../assets/city.glb?url';
import { materials } from './kit.js';

const TALL = 1.8; // foliage below this barely moves

export const wind = { value: 0 };
const foliage = new THREE.MeshLambertMaterial({ vertexColors: true });
foliage.onBeforeCompile = (s) => {
  s.uniforms.wind = wind;
  s.vertexShader = `uniform float wind;\n${s.vertexShader}`.replace('#include <project_vertex>', `
    vec4 wp = modelMatrix * vec4(transformed, 1.0);
    float sway = 0.012 + 0.035 * smoothstep(0.3, ${TALL.toFixed(1)}, wp.y);
    wp.x += sin(wind * 1.3 + wp.x * 0.7 + wp.z * 0.5) * sway + sin(wind * 4.1 + wp.x * 3.0 + wp.y * 2.0) * sway * 0.35;
    wp.z += cos(wind * 1.1 + wp.x * 0.4 + wp.z * 0.8) * sway;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;`);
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

const looks = { ...materials, foliage };

export async function loadCity(onProgress) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.loadAsync(cityUrl, (e) => e.total && onProgress?.(e.loaded / e.total));
  scene.updateMatrixWorld(true);
  const meshes = [];
  scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const city = new THREE.Group();
  const parts = {};
  for (const o of meshes) {
    // Named "zone|cast|material" by blender/build.py. The packer may put the name on the parent.
    const [zone, cast, look] = (o.userData.name ?? (o.name.includes('|') ? o.name : o.parent.userData.name ?? o.parent.name)).split('|');
    if (!looks[look]) throw new Error(`Unexpected mesh in the city model: ${o.name}`);
    const mesh = new THREE.Mesh(o.geometry, looks[look]);
    o.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.name = o.name;
    mesh.castShadow = cast === 'cast' && (look === 'solid' || look === 'foliage');
    mesh.receiveShadow = look === 'solid' || look === 'foliage';
    if (zone.startsWith('part_')) { (parts[zone.slice(5)] ??= []).push(mesh); continue; }
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    city.add(mesh);
  }
  return { city, parts };
}
