// Day/night: sun, moon, sky dome, fog, and everything that lights up after dark.
import * as THREE from 'three';
import { materials, Batch } from './kit.js';
import { wind, skyTint } from './model.js';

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

const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

export class Sky {
  constructor(scene, city) {
    this.scene = scene;
    this.city = city;
    this.night = 0;
    scene.fog = new THREE.Fog('#d3e9ee', 45, 130);

    this.uniforms = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sun: { value: new THREE.Vector3() }, moon: { value: new THREE.Vector3() }, night: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(200, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: this.uniforms,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec3 d; uniform vec3 top, horizon, sun, moon; uniform float night;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.5); }
        void main(){
          vec3 n = normalize(d);
          vec3 c = mix(horizon, top, pow(clamp(n.y, 0.0, 1.0), 0.6));
          float s = dot(n, sun);
          c += vec3(1.0, 0.75, 0.45) * pow(max(s, 0.0), 24.0) * 0.3 * (1.0 - night);
          c = mix(c, vec3(1.0, 0.95, 0.8), smoothstep(0.9975, 0.9982, s));
          c = mix(c, vec3(0.93, 0.95, 1.0), smoothstep(0.9982, 0.9987, dot(n, moon)) * night);
          vec3 cell = floor(n * 90.0);
          vec3 f = fract(n * 90.0) - 0.5;
          c += step(0.993, hash(cell)) * smoothstep(0.35, 0.05, length(f)) * night * smoothstep(0.05, 0.4, n.y);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.dome.renderOrder = -1;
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

  update(minutes, focus, dt) {
    const h = minutes / 60;
    let i = 1;
    while (KEYS[i].h < h) i++;
    const a = KEYS[i - 1];
    const b = KEYS[i];
    const t = (h - a.h) / (b.h - a.h);
    const mix = (k) => this.c[k].copy(a[k]).lerp(b[k], t);
    this.uniforms.top.value.copy(mix('top'));
    this.uniforms.horizon.value.copy(mix('horizon'));
    this.scene.fog.color.copy(this.c.horizon);
    this.hemi.color.copy(mix('amb'));
    this.hemi.intensity = THREE.MathUtils.lerp(a.ai, b.ai, t) * 1.4;
    this.key.color.copy(mix('key'));

    // Sun is up 6..20; the moon takes the same arc overnight.
    const day = h >= 6 && h <= 20;
    const p = day ? (h - 6) / 14 : ((h - 20 + 24) % 24) / 10;
    const arc = Math.PI * THREE.MathUtils.clamp(p, 0.04, 0.96);
    const dir = this.dir ??= new THREE.Vector3();
    dir.set(Math.cos(arc), Math.max(0.3, Math.sin(arc)), 0.6).normalize();
    const edge = Math.min(p, 1 - p); // fade the light out where sun and moon swap
    this.key.intensity = THREE.MathUtils.lerp(a.ki, b.ki, t) * smooth(0, 0.04, edge);
    this.uniforms.sun.value.copy(day ? dir : dir.clone().negate());
    this.uniforms.moon.value.copy(day ? dir.clone().negate() : dir);

    // Snap the shadow box so edges don't shimmer while walking.
    const fx = Math.round(focus.x / 4) * 4;
    const fz = Math.round(focus.z / 4) * 4;
    this.key.target.position.set(fx, 0, fz);
    this.key.position.set(fx, 0, fz).addScaledVector(dir, 60);

    const n = (this.night = h > 12 ? smooth(18, 19.8, h) : 1 - smooth(5.2, 6.6, h));
    this.uniforms.night.value = n;
    materials.glassLit.emissiveIntensity = n * 0.95;
    materials.lamp.emissiveIntensity = n * 1.6;
    for (const l of this.city.lampLights) l.intensity = n * 26;
    this.city.poolMat.opacity = n * 0.32;
    for (const s of this.city.store.signs) s.material.emissiveIntensity = 0.25 + n * 0.75;

    wind.value += dt;
    skyTint.value.copy(this.c.horizon).lerp(this.c.top, 0.4);

    this.dome.position.set(focus.x, 0, focus.z);
    this.clouds.rotation.y += dt * 0.003;
    this.cloudMat.color.set('#ffffff').lerp(this.c.horizon, 0.35 + n * 0.45);
  }
}
