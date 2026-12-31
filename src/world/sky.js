// Day/night: sun, moon, sky dome, fog, and everything that lights up after dark.
import { paintOf } from '../render/surfaces.js';
import * as THREE from 'three';
import { materials, Batch } from './kit.js';
import { wind, skyTint } from './model.js';
import { rich, shared } from '../render/surfaces.js';

// hour, sky top, horizon, key light, key intensity, ambient sky, ambient intensity
const KEYS = [
  [0, '#111a3d', '#2c3566', '#8fa8ff', 0.55, '#6272b8', 1.15],
  [5, '#1c2750', '#58518a', '#8fa8ff', 0.5, '#6c78b5', 1.15],
  [6.5, '#6f9bd6', '#ffbf94', '#ffb27a', 1.5, '#d8c0cc', 1.5],
  [9, '#4fa3e0', '#cbe8f2', '#fff0d2', 2.7, '#dcebf5', 1.8],
  [15, '#4b9fe0', '#d3e9ee', '#fff0d2', 2.8, '#dcebf5', 1.8],
  [17.5, '#5e93cf', '#ffd9a3', '#ffca85', 2.6, '#efd8c8', 1.65],
  [19.2, '#5a5a9e', '#ff9b72', '#ff9560', 1.6, '#c9a0b0', 1.45],
  [20.5, '#262f68', '#7a5590', '#93a0ec', 0.55, '#7678b8', 1.2],
  [24, '#111a3d', '#2c3566', '#8fa8ff', 0.55, '#6272b8', 1.15],
].map(([h, top, horizon, key, ki, amb, ai]) => ({ h, top: new THREE.Color(top), horizon: new THREE.Color(horizon), key: new THREE.Color(key), ki, amb: new THREE.Color(amb), ai }));

const CLEAR = { cloud: 0.22, rain: 0, wet: 0 };
const GREY = new THREE.Color();

const LOOSE = 3; // index of the lamp that flickers
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

export class Sky {
  constructor(scene, city, renderer) {
    this.scene = scene;
    this.city = city;
    this.night = 0;
    scene.fog = new THREE.Fog('#d3e9ee', 45, 130);

    this.uniforms = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sun: { value: new THREE.Vector3() }, moon: { value: new THREE.Vector3() }, night: { value: 0 }, cloud: { value: 0 }, disc: { value: 1 }, time: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(200, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, defines: { WISPS: 1 }, depthWrite: false, fog: false, toneMapped: false, uniforms: this.uniforms,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec3 d; uniform vec3 top, horizon, sun, moon; uniform float night, cloud, disc, time;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.5); }
        float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p){ return vn(p) * 0.5 + vn(p * 2.1 + 3.0) * 0.27 + vn(p * 4.3 + 9.0) * 0.15 + vn(p * 8.7) * 0.08; }
        void main(){
          vec3 n = normalize(d);
          vec3 c = mix(horizon, top, pow(clamp(n.y, 0.0, 1.0), 0.6));
          float s = dot(n, sun);
          c += vec3(1.0, 0.75, 0.45) * pow(max(s, 0.0), 24.0) * 0.3 * (1.0 - night);
          c = mix(c, vec3(1.0, 0.9, 0.7) * disc, smoothstep(0.9975, 0.9982, s) * step(0.01, disc) * (1.0 - night));
          c = mix(c, vec3(0.93, 0.95, 1.0), smoothstep(0.9982, 0.9987, dot(n, moon)) * night);
          vec3 cell = floor(n * 90.0);
          vec3 f = fract(n * 90.0) - 0.5;
          c += step(0.993, hash(cell)) * smoothstep(0.35, 0.05, length(f)) * night * smoothstep(0.05, 0.4, n.y);
          #ifdef WISPS
          // High cloud: wisps on a clear day, a lid on a bad one
          vec2 q = n.xz / (max(n.y, 0.0) + 0.22);
          float f1 = fbm(q * 1.3 + time * 0.012), f2 = fbm(q * 1.3 + sun.xz * 0.12 + time * 0.012);
          float cover = smoothstep(mix(0.62, 0.05, cloud), mix(0.95, 0.42, cloud), f1) * smoothstep(-0.02, 0.18, n.y) * mix(0.6, 0.97, cloud);
          vec3 grey = mix(horizon, top, 0.25); grey = mix(vec3(dot(grey, vec3(0.3, 0.5, 0.2))), grey, 0.45);
          float edge = clamp(0.5 + (f1 - f2) * 2.5, 0.0, 1.0);
          vec3 puff = mix(grey * mix(1.25, 0.75, cloud), mix(horizon * 1.25, grey * 1.1, cloud), edge);
          c = mix(c, puff, cover);
          #else
          c = mix(c, mix(horizon, vec3(dot(horizon, vec3(0.3, 0.5, 0.2))), 0.5), cloud * 0.8 * step(0.3, cloud));
          #endif
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.dome.renderOrder = 4; // after everything solid, so it's only worked out where you can actually see sky
    this.dome.frustumCulled = false;

    // What shiny things reflect and what fills the shade: the same sky over a plain street, captured into a light probe
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.probe = new THREE.Scene();
    this.probe.add(new THREE.Mesh(this.dome.geometry, this.dome.material));
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(190, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }));
    this.floor.position.y = -4;
    this.probe.add(this.floor);
    this.env = null;
    this.envKey = '';
    this.rich = false;
    this.air = new THREE.Color();
    this.gold = 0;
    this.flicker = city.lampLights.map(() => 1);
    scene.add(this.dome);

    this.hemi = new THREE.HemisphereLight('#fff', '#b3a08c', 1.5);
    this.key = new THREE.DirectionalLight('#fff', 2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    Object.assign(this.key.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 130 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.05;
    scene.add(this.hemi, this.key, this.key.target);

    // Puffy clouds
    const cb = new Batch();
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = 80 + ((i * 31) % 45);
      const [x, z, y] = [Math.cos(a) * r, Math.sin(a) * r, 38 + ((i * 17) % 18)];
      for (let k = 0; k < 4; k++) cb.ball(x + (k - 1.5) * 5, y + (k % 2) * 1.6, z, 4 + ((i + k) % 3), '#ffffff', 'glow', { sy: 0.55 });
    }
    this.clouds = cb.build();
    this.cloudMat = new THREE.MeshBasicMaterial({ fog: false, transparent: true, opacity: 0.85 });
    this.clouds.children[0].material = this.cloudMat;
    scene.add(this.clouds);

    this.c = { top: new THREE.Color(), horizon: new THREE.Color(), key: new THREE.Color(), amb: new THREE.Color() };
  }

  /** The lightest preset goes without the high clouds. */
  setWisps(on) { const { defines } = this.dome.material; if (on) defines.WISPS = 1; else delete defines.WISPS; this.dome.material.needsUpdate = true; }

  update(minutes, focus, dt, weather = CLEAR) {
    const h = minutes / 60;
    let i = 1;
    while (KEYS[i].h < h) i++;
    const a = KEYS[i - 1];
    const b = KEYS[i];
    const t = (h - a.h) / (b.h - a.h);
    const mix = (k) => this.c[k].copy(a[k]).lerp(b[k], t);
    mix('top'); mix('horizon');
    // Cloud flattens the colours and hides the sun
    const murk = Math.max(0, (weather.cloud - 0.22) / 0.78);
    for (const k of ['top', 'horizon']) {
      const c = this.c[k];
      const l = c.r * 0.25 + c.g * 0.55 + c.b * 0.2;
      c.lerp(GREY.setRGB(l * 0.86, l * 0.92, l), murk * 0.72).multiplyScalar(1 - murk * 0.18);
    }
    this.uniforms.top.value.copy(this.c.top);
    this.uniforms.horizon.value.copy(this.c.horizon);
    this.uniforms.cloud.value = murk;
    this.uniforms.time.value += dt;
    this.air.copy(this.c.horizon);
    this.scene.fog.color.copy(this.c.horizon);
    this.hemi.color.copy(mix('amb'));
    this.hemi.intensity = THREE.MathUtils.lerp(a.ai, b.ai, t) * 1.4 * (1 - murk * 0.12) * (this.rich ? 0.42 : 1);
    this.key.color.copy(mix('key'));

    // Sun is up 6..20; the moon takes the same arc overnight.
    const day = h >= 6 && h <= 20;
    const p = day ? (h - 6) / 14 : ((h - 20 + 24) % 24) / 10;
    const arc = Math.PI * THREE.MathUtils.clamp(p, 0.04, 0.96);
    const dir = this.dir ??= new THREE.Vector3();
    dir.set(Math.cos(arc), Math.max(0.3, Math.sin(arc)), 0.6).normalize();
    const edge = Math.min(p, 1 - p); // fade the light out where sun and moon swap
    this.key.intensity = THREE.MathUtils.lerp(a.ki, b.ki, t) * smooth(0, 0.04, edge) * (1 - murk * 0.86) * (this.rich ? 1.2 : 1);
    this.uniforms.sun.value.copy(day ? dir : dir.clone().negate());
    this.uniforms.moon.value.copy(day ? dir.clone().negate() : dir);

    // Snap the shadow box so edges don't shimmer while walking.
    const fx = Math.round(focus.x / 4) * 4;
    const fz = Math.round(focus.z / 4) * 4;
    this.key.target.position.set(fx, 0, fz);
    this.key.position.set(fx, 0, fz).addScaledVector(dir, 60);

    const n = (this.night = h > 12 ? smooth(18, 19.8, h) : 1 - smooth(5.2, 6.6, h));
    this.hemi.intensity *= 1 + n * (this.rich ? 0.7 : 0.3); // moonlight, so you can still see who you're selling to
    this.uniforms.night.value = n;
    this.gold = Math.max(smooth(16.8, 18.2, h) * (1 - smooth(19.5, 20.5, h)), smooth(5.6, 6.4, h) * (1 - smooth(7, 8.8, h)));
    materials.glassLit.emissiveIntensity = n * 0.95;
    materials.lamp.emissiveIntensity = n * 1.6;
    rich.glassLit.emissiveIntensity = n * 1.5;
    rich.lamp.emissiveIntensity = n * 4.5;
    // One lamp has had a loose wire for years
    const w = this.uniforms.time.value;
    this.flicker[LOOSE] = Math.sin(w * 0.61) > 0.86 ? (Math.sin(w * 47) * Math.sin(w * 31 + 1) > -0.1 ? 1 : 0.15) : 1;
    for (const l of this.city.lampLights) l.intensity = n * (this.rich ? 46 : 26) * this.flicker[l.userData.lamp];
    this.city.poolMat.opacity = n * (this.rich ? 0.14 : 0.32);
    shared.sunDir.value.copy(dir);
    shared.sunCol.value.copy(this.key.color).multiplyScalar(this.key.intensity * (1 - n * 0.7));
    shared.wet.value = weather.wet;
    shared.rain.value = weather.rain;
    shared.time.value = w % 3600;
    this.uniforms.disc.value = this.rich ? 9 * (1 - murk) : 1;
    for (const s of this.city.store.signs) paintOf(s).emissiveIntensity = (0.25 + n * 0.75) * (this.rich ? 1.25 : 1);

    wind.value += dt;
    skyTint.value.copy(this.c.horizon).lerp(this.c.top, 0.4);

    this.dome.position.set(focus.x, 0, focus.z);
    this.clouds.rotation.y += dt * 0.003;
    this.cloudMat.color.set('#ffffff').lerp(this.c.horizon, 0.35 + n * 0.45 + murk * 0.15);
    this.cloudMat.opacity = 0.85 * (1 - murk * 0.9);
  }

  /** Recapture the light probe when the sky has moved on. Call outside of drawing the frame. */
  capture(minutes) {
    if (!this.rich) { this.scene.environment = null; this.steps?.return(); this.steps = null; return; }
    const key = `${Math.floor(minutes / 12)}:${Math.round(this.uniforms.cloud.value * 8)}`;
    if (key === this.envKey) { if (this.steps) this.refine(); return; }
    if (!this.envKey) { this.steps?.return(); this.steps = null; this.env?.dispose(); this.env = null; }
    if (this.steps) { this.refine(); return; } // finish this one first, or a slow machine would never get to the end
    this.envKey = key;
    // The first one, or after a change of preset, can't wait. After that the light only drifts, so the work is spread over the next few frames.
    this.steps = this.recapture();
    if (!this.env) while (this.steps) this.refine();
  }

  /** One small piece of the new probe. */
  refine() { if (this.steps?.next().done) this.steps = null; }

  *recapture() {
    const { pmrem } = this;
    const { disc } = this.uniforms;
    const was = disc.value;
    disc.value = 0; // the sun is already a light; twice would be too much
    this.floor.material.color.set('#6f6a66').multiply(this.c.horizon).multiplyScalar(0.75);
    // three.js photographs the sky and blurs it for every roughness in one go, which is a visible hitch. Take the photograph
    // now, but write the blurring down and do one level at a time.
    const passes = [];
    const { _cubeMapGenerator: painter } = pmrem;
    const { render } = painter;
    painter.render = (target, level, material) => passes.push([target, level, material, Object.fromEntries(Object.entries(material.uniforms).map(([k, u]) => [k, u.value]))]);
    let next;
    try { next = pmrem.fromScene(this.probe, 0, 0.1, 260, { size: 128 }); } finally { painter.render = render; disc.value = was; }
    let whole = false;
    let only = 0;
    const { renderer } = this;
    // The painter always goes round all six faces. Let it, but only draw the one whose turn it is.
    const paint = (...args) => {
      const real = renderer.render;
      let face = 0;
      renderer.render = (scene, camera) => { if (only < 0 || face++ === only) real.call(renderer, scene, camera); };
      try { render.apply(painter, args); } finally { renderer.render = real; }
    };
    try {
      for (const [target, level, material, values] of passes) {
        const big = level > 0 && target.width >> level >= 32; // the slow ones, a face at a time
        for (let face = 0; face < (big ? 6 : 1); face++) {
          yield;
          for (const [k, value] of Object.entries(values)) material.uniforms[k].value = value;
          only = big ? face : -1;
          paint(target, level, material);
        }
      }
      whole = true;
    } finally { if (!whole) next.dispose(); } // overtaken by a newer one
    this.env?.dispose();
    this.env = next;
    this.scene.environment = next.texture;
    this.scene.environmentIntensity = 1.0;
  }
}
