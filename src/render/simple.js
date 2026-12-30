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

function simple({ sway = false, glass = false, glow = null } = {}) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, THREE.UniformsLib.lights, { glow: { value: new THREE.Color(0) } }]);
  const mat = new THREE.ShaderMaterial({
    uniforms, lights: true, fog: true, clipping: true, vertexColors: true,
    vertexShader: `
      #include <common>
      #include <color_pars_vertex>
      #include <fog_pars_vertex>
      #include <clipping_planes_pars_vertex>
      ${LIGHTS}
      varying vec3 vLit;
      ${sway ? 'uniform float wind;' : ''}
      void main() {
        #include <color_vertex>
        #include <beginnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <project_vertex>
        ${sway ? `vec3 vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;${foliageSway}` : ''}
        #include <clipping_planes_vertex>
        #include <fog_vertex>
        vec3 n = normalize(transformedNormal), sum = ambientLightColor;
        #if NUM_HEMI_LIGHTS > 0
          for (int i = 0; i < NUM_HEMI_LIGHTS; i++) sum += mix(hemisphereLights[i].groundColor, hemisphereLights[i].skyColor, 0.5 + 0.5 * dot(n, hemisphereLights[i].direction));
        #endif
        #if NUM_DIR_LIGHTS > 0
          for (int i = 0; i < NUM_DIR_LIGHTS; i++) sum += directionalLights[i].color * max(0.0, dot(n, directionalLights[i].direction));
        #endif
        #if NUM_POINT_LIGHTS > 0
          for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
            vec3 to = pointLights[i].position - mvPosition.xyz; float d = length(to);
            sum += pointLights[i].color * max(0.0, dot(n, to / d)) * falloff(d, pointLights[i].distance, pointLights[i].decay);
          }
        #endif
        vLit = sum * RECIPROCAL_PI;
      }`,
    fragmentShader: `
      #include <common>
      #include <color_pars_fragment>
      #include <fog_pars_fragment>
      #include <clipping_planes_pars_fragment>
      uniform vec3 glow; ${glass ? 'uniform vec3 skyTint;' : ''} varying vec3 vLit;
      void main() {
        #include <clipping_planes_fragment>
        gl_FragColor = vec4(vColor.rgb * vLit + glow, 1.0);
        ${glass ? 'gl_FragColor.rgb = mix(gl_FragColor.rgb, skyTint, 0.2);' : ''}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  if (sway) mat.uniforms.wind = wind;
  if (glass) mat.uniforms.skyTint = skyTint;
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
