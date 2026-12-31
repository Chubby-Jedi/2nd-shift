// Turns the city's flat vertex colours into brick, asphalt, wood and so on.
// Faces carry a surface number in their colour's alpha (see blender/build.py). Texture coordinates come from world
// position, so nothing needs stretching to fit and neighbouring walls line up.
import * as THREE from 'three';
import atlasUrl from '../assets/surfaces.webp?url';
import table from '../world/surfaces.json';
import { materials, seeThrough } from '../world/kit.js';
import { wind, foliageSway } from '../world/model.js';
import { plain, plainOf } from './simple.js';

// Three.js runs the full lighting sum for every lamp on every pixel, even lamps that are off or too far away to reach it.
// Those add exactly nothing, so skipping them changes no pixel and saves a lot.
const chunk = 'lights_fragment_begin';
const sum = /(getPointLight\w*Info\([\s\S]*?)(RE_Direct\([^;]*;)/;
if (!sum.test(THREE.ShaderChunk[chunk])) console.warn('Lamp skipping needs updating for this version of three.js');
THREE.ShaderChunk[chunk] = THREE.ShaderChunk[chunk].replace(sum, '$1if ( directLight.visible ) { $2 }');

const SIZE = 512;
const COUNT = 9;

/** Rooms, for keeping sky light, rain and fog out: min x, min z, max x, max z. */
export const ROOMS = [new THREE.Vector4(-27.95, -15.6, -18, -8.05), new THREE.Vector4(-7.9, -17.95, 5.9, -8.05)];

export const shared = {
  surf: { value: null },
  params: { value: table.list.map((s) => new THREE.Vector4(s.layer, 1 / s.tile, s.rough, s.metal)) },
  extra: { value: table.list.map((s) => new THREE.Vector4(s.bump, s.tint, s.wet ?? 0, (s.axis ?? 0) + (s.thin ? 0.5 : 0) + (s.mortar ? 8 : 0))) },
  rooms: { value: ROOMS },
  roomLight: { value: new THREE.Vector2(0.95, 1.15) }, // how much sky light reaches the apartment and the shop
  wet: { value: 0 },
  rain: { value: 0 },
  time: { value: 0 },
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  sunCol: { value: new THREE.Color() },
  mirror: { value: null },
  mirrorOn: { value: 0 },
  screen: { value: new THREE.Vector2(1, 1) },
  wind,
};

let loading = null;
/** The surface textures. Only Medium and up use them, so Low never downloads them. */
export const loadSurfaces = (renderer) => (loading ??= load(renderer).catch((err) => { loading = null; throw err; }));

async function load(renderer) {
  const img = await new THREE.ImageLoader().loadAsync(atlasUrl);
  const c = document.createElement('canvas');
  c.width = SIZE * 4; c.height = SIZE * COUNT;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const src = g.getImageData(0, 0, c.width, c.height).data;
  const out = new Uint8Array(SIZE * SIZE * COUNT * 4);
  // Four grey tiles side by side become one RGBA layer: normal x, normal y, roughness, tint
  for (let y = 0, o = 0; y < SIZE * COUNT; y++) {
    for (let x = 0; x < SIZE; x++) for (let k = 0; k < 4; k++) out[o++] = src[(y * SIZE * 4 + k * SIZE + x) * 4];
  }
  const t = new THREE.DataArrayTexture(out, SIZE, SIZE, COUNT);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.needsUpdate = true;
  shared.surf.value = t;
}

const NOISE = /* glsl */`
  float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.13 + 7.1) * 0.3 + vnoise(p * 4.31 + 3.7) * 0.15; }`;

const INDOORS = /* glsl */`
  uniform vec4 rooms[2]; uniform vec2 roomLight;
  float inBox(vec4 b, vec3 p) { vec2 d = min(p.xz - b.xy, b.zw - p.xz); return smoothstep(-0.02, 0.06, min(d.x, d.y)) * step(p.y, 4.0); }`;

/** Adds the shared surface code to a standard material. */
export function dress(mat, { surfaces = false, thin = 0, sway = false, skin = false } = {}) {
  mat.onBeforeCompile = (s) => {
    for (const k of Object.keys(shared)) s.uniforms[k] = shared[k];
    s.vertexShader = `varying vec3 vWP; varying vec3 vWN;\n${sway ? 'uniform float wind;\n' : ''}${s.vertexShader}`.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec4 swp = vec4(transformed, 1.0); vec3 swn = objectNormal;
      #ifdef USE_INSTANCING
        swp = instanceMatrix * swp; swn = mat3(instanceMatrix) * swn;
      #endif
      vWP = (modelMatrix * swp).xyz; vWN = mat3(modelMatrix) * swn;
      ${sway ? foliageSway : ''}`);
    s.fragmentShader = `
      varying vec3 vWP; varying vec3 vWN;
      uniform mediump sampler2DArray surf; uniform vec4 params[${table.list.length}]; uniform vec4 extra[${table.list.length}];
      uniform float wet, rain, time, mirrorOn; uniform vec3 sunDir, sunCol; uniform sampler2D mirror; uniform vec2 screen;
      ${NOISE}${INDOORS}
      ${s.fragmentShader}`
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec3 gn = normalize(vWN);
        float room1 = inBox(rooms[0], vWP), room2 = inBox(rooms[1], vWP), inside = max(room1, room2);
        int id = 0;
        ${surfaces ? `
        #ifdef USE_COLOR_ALPHA
          id = int(vColor.a * 255.0 / 8.0);
        #endif` : ''}
        vec4 P = params[id], Q = extra[id];
        vec4 S = vec4(0.5, 0.5, 1.0, 0.5);
        vec3 T = vec3(1, 0, 0), B = vec3(0, 1, 0);
        float dullness = 0.0, pool = 0.0, damp = 0.0;
        if (id > 0) {
          vec3 an = abs(gn);
          bool mortar = Q.w > 7.5; int axis = mortar ? 0 : int(Q.w);
          if (an.y > 0.6) { T = vec3(1, 0, 0); B = vec3(0, 0, 1); }
          else if (an.x > an.z) { T = vec3(0, 0, 1); B = vec3(0, 1, 0); }
          if (axis == 2 && an.y <= 0.6) { vec3 q = T; T = B; B = q; }
          if (axis == 3 && an.y > 0.6) { vec3 q = T; T = B; B = q; }
          vec2 uv = vec2(dot(vWP, T), dot(vWP, B)) * P.y;
          if (axis > 0) uv.y += floor(vWP.x * 3.333 + 0.4) * 0.37; // each board gets its own bit of tree
          S = texture(surf, vec3(uv, P.x));
          // A second, much larger read hides the repeat
          float big = texture(surf, vec3(uv * 0.137 + 0.31, P.x)).a;
          float tint = S.a * 2.0 * mix(1.0, big * 2.0, axis > 0 ? 0.25 : 0.6);
          if (mortar) {
            float joint = 1.0 - smoothstep(0.62, 0.80, S.a * 2.0);
            diffuseColor.rgb = mix(diffuseColor.rgb * (S.a * 2.0) * mix(0.9, 1.1, big), vec3(0.50, 0.40, 0.32) * (0.35 + 0.65 * max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))), joint * 0.62);
          } else diffuseColor.rgb *= mix(1.0, tint, Q.y);
          if (inside < 0.5) {
            // Weather leaves marks: grime near the ground, streaks down walls, blotches underfoot
            if (an.y < 0.5) {
              float along = dot(vWP, an.x > an.z ? vec3(0, 0, 1) : vec3(1, 0, 0));
              float streak = smoothstep(0.52, 0.85, vnoise(vec2(along * 2.6, vWP.y * 0.22))) * vnoise(vec2(along * 9.0, vWP.y * 0.7));
              float splash = (1.0 - smoothstep(0.1, 0.95, vWP.y + vnoise(vec2(along * 3.0, 2.0)) * 0.35));
              diffuseColor.rgb *= 1.0 - (streak * 0.20 + splash * 0.22) * Q.y;
              dullness = splash * 0.1;
            } else if (Q.z > 0.0) {
              float patches = fbm(vWP.xz * 0.45);
              diffuseColor.rgb *= 0.90 + patches * 0.2;
              float hollow = fbm(vWP.xz * 0.33 + 11.0) * 0.8 + vnoise(vWP.xz * 1.7) * 0.2;
              hollow += 0.10 * smoothstep(3.2, 3.9, abs(vWP.z)) * step(abs(vWP.z), 4.0); // gutters fill first
              damp = clamp(wet * 1.4, 0.0, 1.0) * Q.z;
              pool = smoothstep(0.66 - wet * 0.20, 0.71 - wet * 0.17, hollow) * step(0.95, gn.y) * min(1.0, 0.3 + wet * 2.0) * min(1.0, Q.z + 0.1);
            }
            damp = max(damp, wet * 0.5);
            diffuseColor.rgb *= 1.0 - damp * 0.42 * min(1.0, Q.y) - pool * 0.18;
          }
        }`)
      .replace('#include <roughnessmap_fragment>', skin ? '#include <roughnessmap_fragment>' : `
        #include <roughnessmap_fragment>
        ${surfaces ? `
        roughnessFactor = id > 0 ? P.z * mix(0.85, S.b, 0.95) + dullness : 0.88;
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.42, damp * (inside < 0.5 ? 1.0 : 0.0));
        roughnessFactor = clamp(mix(roughnessFactor, 0.04, pool), 0.04, 1.0);` : ''}`)
      .replace('#include <metalnessmap_fragment>', skin ? `
        float thinness = texture2D(metalnessMap, vMetalnessMapUv).b;
        float metalnessFactor = 0.0;` : `
        #include <metalnessmap_fragment>
        ${surfaces ? 'if (id > 0) metalnessFactor = P.w * (1.0 - pool);' : ''}`)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        ${surfaces ? `
        if (id > 0) {
          vec2 bump = (S.rg * 2.0 - 1.0) * Q.x * (1.0 - pool) * (1.0 - damp * 0.35);
          if (pool > 0.01 && rain > 0.01) {
            // Raindrop rings
            for (int i = 0; i < 2; i++) {
              vec2 q = vWP.xz * (2.6 + float(i) * 1.3) + float(i) * 17.0, c = floor(q), f = fract(q) - 0.5;
              float h = hash21(c), age = fract(time * (0.9 + h * 0.5) + h * 7.0), d = length(f - (vec2(hash21(c + 3.1), hash21(c + 9.7)) - 0.5) * 0.4);
              float ring = sin((d - age * 0.5) * 60.0) * smoothstep(0.07, 0.0, abs(d - age * 0.5)) * (1.0 - age);
              bump += normalize(f + 1e-4) * ring * 0.35 * pool * rain;
            }
          }
          normal = normalize(normal + mat3(viewMatrix) * (T * bump.x + B * bump.y));
        }` : ''}`)
      .replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        float skylight = mix(1.0, room1 > room2 ? roomLight.x : roomLight.y, inside);
${surfaces ? `        // Flat upright things (signs, van sides) can catch a lamp dead on and flare
        if (abs(gn.y) < 0.5) reflectedLight.directSpecular *= min(1.0, 0.35 / max(1e-3, max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b))));` : ''}
        // A lamp caught dead centre in a puddle can come out thousands of times brighter than white. Past this it looks the same,
        // and without a ceiling the sum can overflow, which some cards show as a blown-out blob.
        reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(60.0));
        reflectedLight.indirectDiffuse *= skylight;
        reflectedLight.indirectSpecular *= min(1.0, skylight * skylight) * mix(1.0, 0.6, inside);
        // Thin things glow when the sun is behind them
        float through = ${skin ? 'thinness' : `max(${thin.toFixed(2)}, fract(Q.w) * 2.0)`};
        if (through > 0.0) {
          vec3 sv = normalize((viewMatrix * vec4(sunDir, 0.0)).xyz);
          float back = pow(clamp(dot(normalize(vViewPosition), -sv), 0.0, 1.0), 3.0) * 0.9 + clamp(-dot(normal, sv), 0.0, 1.0) * ${skin ? '0.12' : '0.45'};
          float open = ${skin || sway ? '1.0 - inside' : '1.0'};
          reflectedLight.directDiffuse += diffuseColor.rgb * sunCol * back * through * open * ${skin ? 'vec3(0.40, 0.17, 0.11)' : 'vec3(0.30, 0.34, 0.16)'};
        }`)
      .replace('#include <opaque_fragment>', `
        ${surfaces ? `
        if (id > 0 && mirrorOn > 0.0 && inside < 0.5 && gn.y > 0.9 && (pool > 0.01 || damp > 0.05)) {
          vec2 suv = gl_FragCoord.xy / screen; suv.x = 1.0 - suv.x;
          vec3 bent = normal - (viewMatrix * vec4(0, 1, 0, 0)).xyz;
          float glancing = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0);
          vec3 clear = texture2D(mirror, suv + bent.xy * 0.05).rgb;
          vec3 smear = vec3(0.0);
          // A tall blur: each read covers the gap to the next one, so lit windows smear instead of repeating
          float lod = max(0.0, log2(0.011 * float(textureSize(mirror, 0).y))), sum = 0.0;
          for (int i = -5; i <= 5; i++) { float k = exp(-float(i * i) * 0.09); smear += min(textureLod(mirror, suv + bent.xy * 0.10 + vec2(0.0, float(i) * 0.011), lod).rgb, vec3(6.0)) * k; sum += k; }
          smear /= sum;
          outgoingLight = mix(outgoingLight, clear, pool * (0.16 + 0.78 * glancing) * mirrorOn);
          outgoingLight = mix(outgoingLight, smear, (1.0 - pool) * damp * (0.03 + 0.40 * glancing) * mirrorOn);
        }` : ''}
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `dress:${surfaces}:${thin}:${sway}:${skin}`;
  return mat;
}

const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, ...o });
const glass = { roughness: 0.07, metalness: 0, envMapIntensity: 1.5 };
/** Textured counterparts of the plain materials in kit.js. */
export const rich = {
  solid: dress(std(), { surfaces: true }),
  foliage: dress(std({ roughness: 0.8 }), { thin: 0.9, sway: true }),
  glassLit: dress(std({ ...glass, emissive: '#ffc873', emissiveIntensity: 0 })),
  glassDark: dress(std({ ...glass, emissive: '#5a78b8', emissiveIntensity: 0.05 })),
  clear: dress(std({ ...glass, ...seeThrough(0.3) })),
  lamp: dress(std({ emissive: '#ffd79a', emissiveIntensity: 0 })),
};
const LOOKS = { normal: materials, rich, simple: { ...materials, ...plain } };
const keyOf = new Map(Object.values(LOOKS).flatMap((set) => Object.entries(set).map(([k, m]) => [m, k])));

const painted = new WeakMap(); // mesh on a stand-in: the material it really has
/** The material to change when something's colour or glow changes, whatever preset it's drawn on. */
export const paintOf = (mesh) => painted.get(mesh) ?? mesh.material;

/** Put every mesh in the scene on 'rich' (textured), 'normal' or 'simple' (no graphics card) materials. 'simple' also gets models with fewer triangles, where there are any. */
export function wear(scene, look) {
  const set = LOOKS[look];
  const simple = look === 'simple';
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (simple && o.geometry.light && !o.isSkinnedMesh) { const full = o.geometry; o.geometry = full.light; o.geometry.full = full; } else if (!simple && o.geometry.full) o.geometry = o.geometry.full;
    const own = painted.get(o);
    if (own && !simple) { o.material = own; painted.delete(o); }
    const k = keyOf.get(o.material);
    if (k) { if (set[k]) o.material = set[k]; return; }
    if (!simple || o.isSkinnedMesh) return; // people change clothes in entities/npc.js
    const light = plainOf(o.material);
    if (light !== o.material) { painted.set(o, o.material); o.material = light; }
  });
}
