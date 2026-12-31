// The lightest look, for machines without a graphics card: light is worked out at the corners of each face and blended across,
// instead of at every pixel. Same lamps, same sun, same colours, a fraction of the work.
import * as THREE from 'three';
import { materials } from '../world/kit.js';
import { wind, skyTint, foliageSway } from '../world/model.js';

// Only the lamp lists and the fall-off sum. The rest of three.js's lighting code can't run at corners.
const LIGHTS = `
      uniform vec3 ambientLightColor;
      #if NUM_HEMI_LIGHTS > 0
        struct HemisphereLight { vec3 direction; vec3 skyColor; vec3 groundColor; };
        uniform HemisphereLight hemisphereLights[NUM_HEMI_LIGHTS];
      #endif
      #if NUM_DIR_LIGHTS > 0
        struct DirectionalLight { vec3 direction; vec3 color; };
        uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
      #endif
      #if NUM_POINT_LIGHTS > 0
        struct PointLight { vec3 position; vec3 color; float distance; float decay; };
        uniform PointLight pointLights[NUM_POINT_LIGHTS];
      #endif
      float falloff(float d, float reach, float decay) { float k = 1.0 / max(pow(d, decay), 0.01); return reach > 0.0 ? k * pow2(saturate(1.0 - pow4(d / reach))) : k; }`;


// What a graphics card does for every pixel, done here for every corner: exposure, screen colours and fog
const FINISH = `
      uniform vec3 fogColor; uniform float fogNear, fogFar;
      vec3 neutral(vec3 c) { // three.js's NeutralToneMapping
        float x = min(c.r, min(c.g, c.b)), o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o;
        float p = max(c.r, max(c.g, c.b)); if (p < 0.76) return c;
        float n = 1.0 - 0.0576 / (p + 0.24 - 0.76); c *= n / p;
        return mix(c, vec3(n), 1.0 - 1.0 / (0.15 * (p - n) + 1.0));
      }
      vec3 screen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }`;

/** like: a three.js material to stand in for. Its colour, picture, glow and see-through parts carry over, and keep following it. */
function simple({ sway = false, glass = false, glow = null, like = null } = {}) {
  const map = like?.map ?? null;
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, THREE.UniformsLib.lights, { glow: { value: new THREE.Color(0) }, tint: { value: new THREE.Color(1, 1, 1) }, opacity: { value: 1 }, cut: { value: 0 }, art: { value: null }, artAt: { value: new THREE.Matrix3() } }]);
  const mat = new THREE.ShaderMaterial({
    uniforms, lights: true, fog: true, clipping: true, vertexColors: like ? like.vertexColors : true,
    defines: map ? { ART: 1 } : {},
    vertexShader: `
      #include <common>
      #include <color_pars_vertex>
      #include <skinning_pars_vertex>
      #include <clipping_planes_pars_vertex>
      ${LIGHTS}
      ${FINISH}
      uniform vec3 glow, tint;
      ${glass ? 'uniform vec3 skyTint;' : ''}
      ${sway ? 'uniform float wind;' : ''}
      varying vec3 vLit;
      #ifdef ART
        uniform mat3 artAt; varying vec2 vArt; varying float vFog;
      #endif
      void main() {
        #include <color_vertex>
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        ${sway ? `vec3 vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;${foliageSway}` : ''}
        #include <clipping_planes_vertex>
        vec3 n = normalize(transformedNormal), sum = ambientLightColor;
        #if NUM_HEMI_LIGHTS > 0
          for (int i = 0; i < NUM_HEMI_LIGHTS; i++) sum += mix(hemisphereLights[i].groundColor, hemisphereLights[i].skyColor, 0.5 + 0.5 * dot(n, hemisphereLights[i].direction));
        #endif
        #if NUM_DIR_LIGHTS > 0
          for (int i = 0; i < NUM_DIR_LIGHTS; i++) sum += directionalLights[i].color * max(0.0, dot(n, directionalLights[i].direction));
        #endif
        #if NUM_POINT_LIGHTS > 0
          for (int i = 0; i < NUM_POINT_LIGHTS; i++) if (pointLights[i].color.r > 0.0) { // the streetlights are off all day
            vec3 to = pointLights[i].position - mvPosition.xyz; float d = length(to);
            if (d < pointLights[i].distance) sum += pointLights[i].color * max(0.0, dot(n, to / d)) * falloff(d, pointLights[i].distance, pointLights[i].decay);
          }
        #endif
        vec3 lit = sum * RECIPROCAL_PI * tint;
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA) || defined(USE_INSTANCING_COLOR)
          lit *= vColor.rgb;
        #endif
        float haze = smoothstep(fogNear, fogFar, -mvPosition.z);
        #ifdef ART
          vArt = (artAt * vec3(uv, 1.0)).xy; vLit = lit; vFog = haze;
        #else
          lit += glow;
          ${glass ? 'lit = mix(lit, skyTint, 0.2);' : ''}
          vLit = mix(screen(neutral(lit)), fogColor, haze);
        #endif
      }`,
    fragmentShader: `
      #include <common>
      #include <clipping_planes_pars_fragment>
      varying vec3 vLit; uniform float opacity;
      #ifdef ART
        uniform sampler2D art; uniform vec3 glow; uniform float cut; varying vec2 vArt; varying float vFog;
        ${FINISH}
      #endif
      void main() {
        #include <clipping_planes_fragment>
        #ifdef ART
          vec4 t = texture2D(art, vArt); if (t.a < cut) discard;
          gl_FragColor = vec4(mix(screen(neutral(t.rgb * (vLit + glow))), fogColor, vFog), t.a * opacity);
        #else
          gl_FragColor = vec4(vLit, opacity);
        #endif
      }`,
  });
  if (sway) mat.uniforms.wind = wind;
  if (glass) mat.uniforms.skyTint = skyTint;
  if (like) {
    for (const k of ['transparent', 'side', 'depthWrite', 'depthTest', 'blending', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits']) mat[k] = like[k];
    const u = mat.uniforms;
    u.art.value = map; u.cut.value = like.alphaTest;
    if (map) { if (map.matrixAutoUpdate) map.updateMatrix(); u.artAt.value.copy(map.matrix); }
    mat.onBeforeRender = () => { u.tint.value.copy(like.color); u.opacity.value = like.opacity; if (like.emissive) u.glow.value.copy(like.emissive).multiplyScalar(like.emissiveIntensity); mat.uniformsNeedUpdate = true; };
  }
  if (glow) mat.onBeforeRender = () => mat.uniforms.glow.value.copy(glow.emissive).multiplyScalar(glow.emissiveIntensity);
  return mat;
}

export const plain = {
  solid: simple(),
  foliage: simple({ sway: true }),
  glassLit: simple({ glass: true, glow: materials.glassLit }),
  glassDark: simple({ glass: true, glow: materials.glassDark }),
  lamp: simple({ glow: materials.lamp }),
};

const stands = new WeakMap();
/** The light version of any other lit material: signs, people, plants. Things that aren't lit are light already. */
export function plainOf(mat) {
  if (!mat?.isMeshStandardMaterial && !mat?.isMeshLambertMaterial) return mat;
  if (!stands.has(mat)) stands.set(mat, simple({ like: mat }));
  return stands.get(mat);
}
