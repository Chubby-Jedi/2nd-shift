// Small things the game draws itself because they have to change: the clocks, and the lines between the poles.
import * as THREE from 'three';
import layout from './layout.json';

// ---- Clocks ----
const face = document.createElement('canvas');
face.width = 192; face.height = 72;
const faceMap = new THREE.CanvasTexture(face);
faceMap.colorSpace = THREE.SRGBColorSpace;
const faceMat = new THREE.MeshBasicMaterial({ map: faceMap, toneMapped: false });
const faceGeo = new THREE.PlaneGeometry(0.24, 0.09);
let shown = null;

/** The bedside clock's display. Its spot matches the nightstand in blender/interiors.py. */
export function bedsideFace() {
  const m = new THREE.Mesh(faceGeo, faceMat);
  m.position.set(-0.03, 0.685, 0.183);
  return m;
}

function digits(minutes) {
  const at = Math.floor(minutes / 5) * 5; // the same fives as the clock on screen
  if (at === shown) return;
  shown = at;
  const c = face.getContext('2d');
  c.fillStyle = '#1b2230'; c.fillRect(0, 0, 192, 72);
  c.fillStyle = '#ff7a5c';
  c.font = '700 60px "Barlow Semi Condensed", sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(`${Math.floor(at / 60) % 12 || 12}:${String(at % 60).padStart(2, '0')}`, 96, 39);
  faceMap.needsUpdate = true;
}

export class Clocks {
  constructor(scene) {
    this.wall = new THREE.Group();
    this.wall.position.set(-18.19, 2.5, -9.6);
    const dark = new THREE.MeshBasicMaterial({ color: '#22304a' });
    const hand = (w, long) => { const g = new THREE.BoxGeometry(0.006, long, w).translate(0, long / 2 - 0.015, 0); const o = new THREE.Mesh(g, dark); this.wall.add(o); return o; };
    this.hour = hand(0.02, 0.095);
    this.minute = hand(0.013, 0.145);
    for (let i = 0; i < 12; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.004, i % 3 ? 0.012 : 0.024, 0.008).translate(0, 0.138, 0), dark); t.rotation.x = (i / 12) * Math.PI * 2; this.wall.add(t); }
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.022, 0.022), new THREE.MeshBasicMaterial({ color: '#d94f43' }));
    this.wall.add(pin);
    scene.add(this.wall);
  }

  update(minutes) {
    this.hour.rotation.x = (minutes / 720) * Math.PI * 2;
    this.minute.rotation.x = (minutes / 60) * Math.PI * 2;
    digits(minutes);
  }
}

// ---- Power lines ----
/** Never drawn thinner than a pixel: past that they fade instead, so they don't break up into crawling dots. */
export function powerLines(scene) {
  const poles = layout.props.filter((p) => p.type === 'pole').sort((a, b) => a.x - b.x);
  const pos = [];
  const way = [];
  const side = [];
  const index = [];
  const STEPS = 14;
  for (let n = 0; n < poles.length - 1; n++) for (const dz of [-0.85, -0.45, 0.45, 0.85]) {
    const [a, b] = [poles[n], poles[n + 1]];
    const at = (t) => new THREE.Vector3(a.x + (b.x - a.x) * t, 7.66 - Math.sin(Math.PI * t) * (b.x - a.x) * 0.035, a.z + (b.z - a.z) * t + dz);
    for (let i = 0; i <= STEPS; i++) {
      const p = at(i / STEPS);
      const d = at((i + 0.5) / STEPS).sub(at((i - 0.5) / STEPS)).normalize();
      const k = pos.length / 3;
      for (const s of [-1, 1]) { pos.push(p.x, p.y, p.z); way.push(d.x, d.y, d.z); side.push(s); }
      if (i < STEPS) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('way', new THREE.Float32BufferAttribute(way, 3));
  g.setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
  g.setIndex(index);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), color: { value: new THREE.Color('#262b33') }, screen: { value: new THREE.Vector2(1, 1) } },
    vertexShader: `attribute vec3 way; attribute float side; uniform vec2 screen; varying float across, strength;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec4 a = projectionMatrix * mvPosition, b = projectionMatrix * modelViewMatrix * vec4(position + way * 0.3, 1.0);
        vec2 d = (b.xy / b.w - a.xy / a.w) * screen; d = length(d) > 1e-5 ? normalize(d) : vec2(1.0, 0.0);
        float real = 0.014 * projectionMatrix[1][1] / max(0.1, a.w) * screen.y * 0.5; // half its width, in pixels
        float half_ = max(real, 0.75) + 0.75;
        strength = clamp(real / 0.75, 0.22, 1.0); across = side * half_;
        a.xy += vec2(-d.y, d.x) * side * half_ * 2.0 / screen * a.w;
        gl_Position = a;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 color; varying float across, strength;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(color, strength * clamp(1.5 - abs(across) + 0.5, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const lines = new THREE.Mesh(g, mat);
  lines.name = 'effects';
  lines.onBeforeRender = (r) => { const t = r.getRenderTarget(); if (t) mat.uniforms.screen.value.set(t.width, t.height); else r.getDrawingBufferSize(mat.uniforms.screen.value); };
  scene.add(lines);
  return lines;
}

// ---- Grow light ----
/** Soft light hanging under the hood: how bright depends on how much of the glow you look through, so it has no edges. */
export function beamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, toneMapped: false,
    uniforms: { color: { value: new THREE.Color('#ff9fdc') }, power: { value: 1 } },
    vertexShader: 'varying vec3 at, eye; void main() { at = position; eye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 color; uniform float power; varying vec3 at, eye;
      void main() {
        vec3 d = at - eye; float a = max(1e-4, dot(d.xz, d.xz)), t = clamp(-dot(eye.xz, d.xz) / a, 0.0, 1.0);
        vec3 near = eye + d * t; // where this line of sight passes closest to the middle
        float r = length(near.xz), soft = clamp(1.0 - r * r, 0.0, 1.0);
        float h = clamp(near.y, 0.0, 1.0);
        gl_FragColor = vec4(color, power * soft * soft * smoothstep(0.0, 0.18, h) * (0.25 + 0.75 * h) * 0.17);
      }`,
  });
}

/** A round pool of light for the tray underneath. */
export function poolMaterial() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [[0, 1], [0.35, 0.72], [0.7, 0.25], [1, 0]]) fade.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: '#ff9fdc', transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
}
