// Things in the air: rain, dust, leaves, bugs, steam, light beams. All motion happens on the graphics card.
import * as THREE from 'three';
import { ROOMS } from './surfaces.js';

const rand = (n, f) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = f(i); return a; };
const DRY = /* glsl */`
  uniform vec4 rooms[2];
  // Under a roof or an awning
  float roofed(vec3 p) {
    if (p.x > rooms[0].x - 0.2 && p.x < -13.8 && p.z > -18.2 && p.z < -7.9) return 1.0;
    if (p.x > -8.4 && p.x < 6.4 && p.z > -18.4 && p.z < -6.6 && (p.z < -7.9 || p.y < 3.0)) return 1.0;
    return 0.0;
  }`;
const lit = { uniforms: {}, transparent: true, depthWrite: false };

export class Effects {
  constructor(scene, city) {
    this.u = { time: { value: 0 }, cam: { value: new THREE.Vector3() }, rain: { value: 0 }, night: { value: 0 }, sun: { value: new THREE.Vector3(0, 1, 0) }, sunOn: { value: 0 },
      sky: { value: new THREE.Color() }, rooms: { value: ROOMS }, amount: { value: 1 }, px: { value: 800 }, cold: { value: 0 } };
    this.group = new THREE.Group();
    this.group.name = 'effects';
    scene.add(this.group);
    this.rain(); this.dust(); this.leaves(); this.bugs(city); this.steam(); this.cones(city);
  }

  mat(o) { return new THREE.ShaderMaterial({ ...lit, ...o, uniforms: { ...this.u, ...o.uniforms } }); }

  put(obj, max) { obj.frustumCulled = false; obj.userData.max = max; this.group.add(obj); return obj; }

  rain() {
    const n = 5200;
    const g = new THREE.BufferGeometry();
    const seed = rand(n * 3, Math.random);
    const pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) for (let k = 0; k < 6; k++) pos[i * 6 + k] = seed[i * 3 + (k % 3)];
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('end', new THREE.BufferAttribute(rand(n * 2, (i) => i % 2), 1));
    this.drops = this.put(new THREE.LineSegments(g, this.mat({
      vertexShader: `attribute float end; uniform float time, rain; uniform vec3 cam; varying float a; ${DRY}
        void main() {
          vec3 box = vec3(26.0, 15.0, 26.0);
          vec3 v = vec3(1.3, -15.0 - position.x * 4.0, 0.7);
          vec3 p = mod(position * box + v * time - cam, box) - box * 0.5 + cam;
          p += v * end * 0.028;
          float far = length(p - cam);
          a = (0.16 + 0.22 * end) * rain * smoothstep(13.0, 5.0, far) * smoothstep(0.4, 1.4, far) * (1.0 - roofed(p)) * step(0.0, p.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'uniform vec3 sky; varying float a; void main() { if (a < 0.004) discard; gl_FragColor = vec4(sky * 1.25 + 0.10, a); }',
    })), n * 2);
  }

  points(n, attrs, vertex, fragment, extra = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(rand(n * 3, Math.random), 3));
    for (const [k, [size, f]] of Object.entries(attrs)) g.setAttribute(k, new THREE.BufferAttribute(rand(n * size, f), size));
    return this.put(new THREE.Points(g, this.mat({ vertexShader: vertex, fragmentShader: fragment, ...extra })), n);
  }

  dust() {
    // Motes in the apartment, bright where they cross the sunbeam
    this.motes = this.points(420, {}, `uniform float time, px, sunOn; uniform vec3 sun; varying float a;
      void main() {
        vec3 p = position * vec3(9.4, 2.7, 7.0) + vec3(-27.7, 0.3, -15.3);
        p += vec3(sin(time * 0.13 + position.y * 40.0), sin(time * 0.10 + position.x * 50.0), cos(time * 0.12 + position.z * 45.0)) * vec3(0.5, 0.25, 0.5);
        float t = (-8.08 - p.z) / max(sun.z, 0.05); vec3 w = p + sun * t;
        float beam = step(-26.2, w.x) * step(w.x, -23.8) * step(1.1, w.y) * step(w.y, 2.55) * sunOn;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        a = (0.05 + beam * 0.75) * smoothstep(0.3, 1.0, -mv.z);
        gl_Position = projectionMatrix * mv; gl_PointSize = clamp(0.0075 * px / -mv.z, 1.0, 9.0);
      }`, 'varying float a; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.0, 0.86, 0.62), a * smoothstep(0.5, 0.1, d)); }', { blending: THREE.AdditiveBlending });
  }

  leaves() {
    const n = 90;
    const g = new THREE.InstancedBufferGeometry();
    const s = 0.055;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-s, 0, 0, 0, 0.012, s * 0.7, s, 0, 0, -s, 0, 0, s, 0, 0, 0, 0.012, -s * 0.7]), 3));
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(rand(n * 4, Math.random), 4));
    g.instanceCount = n;
    this.litter = this.put(new THREE.Mesh(g, this.mat({
      side: THREE.DoubleSide, transparent: false, depthWrite: true,
      vertexShader: `attribute vec4 seed; uniform float time, rain; uniform vec3 cam; varying vec3 c; ${DRY}
        void main() {
          float fall = 0.45 + seed.w * 0.35;
          vec3 box = vec3(30.0, 7.0, 30.0);
          vec3 v = vec3(0.55 + 0.4 * seed.x, -fall, 0.3);
          vec3 p = seed.xyz * box + v * time; p.xz = mod(p.xz - cam.xz, box.xz) - box.xz * 0.5 + cam.xz;
          p.y = mod(p.y, box.y); p.x += sin(time * 1.7 + seed.y * 30.0) * 0.35; p.z += cos(time * 1.3 + seed.x * 30.0) * 0.3;
          float a = time * (1.5 + seed.z * 2.0) + seed.w * 9.0, b = time * 1.1 + seed.x * 7.0;
          vec3 q = position; q.yz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.yz; q.xz = mat2(cos(b), sin(b), -sin(b), cos(b)) * q.xz;
          c = mix(vec3(0.80, 0.36, 0.05), vec3(0.25, 0.42, 0.08), step(0.62, seed.w)) * (0.75 + 0.5 * seed.y);
          q *= 1.0 - roofed(p);
          gl_Position = projectionMatrix * viewMatrix * vec4(p + q, 1.0);
        }`,
      fragmentShader: 'uniform vec3 sky; varying vec3 c; void main() { gl_FragColor = vec4(c * (sky * 1.6 + 0.12), 1.0); }',
    })), n);
    this.litter.userData.instances = true;
  }

  bugs(city) {
    // Moths round the streetlights by night, midges over the planters by day
    const lamps = city.lampLights.map((l) => l.position);
    const day = [[-23.6, 0.95, -7.5], [-20, 1.1, 10.5], [-25, 1, 13], [16.5, 1, 16]];
    const n = 70;
    this.moths = this.points(n, { a0: [3, () => 0], b0: [3, () => 0] }, `attribute vec3 a0, b0; uniform float time, night, px, rain; varying float a;
      void main() {
        vec3 h = mix(b0, a0, step(0.5, night)); float r = mix(0.35, 0.25 + position.x * 0.8, step(0.5, night));
        float s = time * (1.5 + position.y * 3.0) + position.z * 60.0;
        vec3 p = h + vec3(cos(s) + 0.4 * sin(s * 2.7), sin(s * 1.6) * 0.6, sin(s * 1.1) + 0.4 * cos(s * 3.1)) * r;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        a = (1.0 - rain) * smoothstep(26.0, 12.0, -mv.z) * 0.9;
        gl_Position = projectionMatrix * mv; gl_PointSize = clamp(0.022 * px / -mv.z, 1.5, 7.0) * (0.75 + 0.25 * sin(time * 50.0 + position.x * 90.0));
      }`, 'uniform float night; varying float a; void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5 || a < 0.02) discard; gl_FragColor = vec4(mix(vec3(0.05, 0.04, 0.03), vec3(1.5, 1.2, 0.75), night), a); }');
    const { a0, b0 } = this.moths.geometry.attributes;
    for (let i = 0; i < n; i++) { const l = lamps[i % lamps.length]; a0.setXYZ(i, l.x, l.y - 0.1, l.z); b0.setXYZ(i, ...day[i % day.length]); }
  }

  steam() {
    // x, y, z, drift x, rise, size, density: manholes, an idling van, the kettle
    const vents = [[-2, 0.05, 0.9, 0.12, 0.65, 0.75, 0.5], [-30, 0.05, -1, 0.12, 0.65, 0.75, 0.5], [-10.25, 0.28, 3.4, 0.55, 0.16, 0.30, 0.55], [-21.72, 1.42, -15.1, 0.04, 0.28, 0.12, 0.35]];
    const per = 16;
    const n = vents.length * per;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setAttribute('from', new THREE.InstancedBufferAttribute(rand(n * 4, (i) => { const v = vents[Math.floor(i / 4) % vents.length]; return i % 4 < 3 ? v[i % 4] : Math.floor(i / 4 / vents.length) / per; }), 4));
    g.setAttribute('how', new THREE.InstancedBufferAttribute(rand(n * 4, (i) => vents[Math.floor(i / 4) % vents.length][3 + (i % 4)]), 4));
    g.instanceCount = n;
    this.puffs = this.put(new THREE.Mesh(g, this.mat({
      vertexShader: `attribute vec4 from, how; uniform float time, cold; varying vec2 q; varying float a; varying float s;
        void main() {
          float t = fract(time * 0.23 + from.w); s = from.w * 40.0;
          vec3 p = from.xyz + vec3(how.x * t * 3.0 + sin(t * 6.0 + s) * 0.12 * how.z, how.y * t * 3.4, sin(t * 5.0 + s * 1.7) * 0.15 * how.z);
          float size = how.z * (0.25 + t * 0.95);
          vec4 mv = viewMatrix * vec4(p, 1.0); q = position.xy; mv.xy += position.xy * size;
          a = how.w * (0.55 + 0.6 * cold) * smoothstep(0.0, 0.12, t) * (1.0 - t) * (1.0 - t) * smoothstep(0.4, 1.8, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 sky; uniform float time; varying vec2 q; varying float a; varying float s;
        void main() { float d = dot(q, q); float w = 0.72 + 0.28 * sin(q.x * 4.0 + s + time) * sin(q.y * 3.7 - s); float k = a * smoothstep(1.0, 0.0, d) * w * 0.6; if (k < 0.004) discard; gl_FragColor = vec4(sky * 1.5 + 0.10, k); }`,
    })), n);
    this.puffs.userData.instances = true;
  }

  cones(city) {
    const g = new THREE.CylinderGeometry(0.2, 2.5, 4.25, 28, 1, true);
    this.beams = city.lampLights.map((l) => {
      const m = new THREE.Mesh(g, this.mat({
        uniforms: { on: { value: 0 } }, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec3 w, n; varying float h; void main() { h = uv.y; w = (modelMatrix * vec4(position, 1.0)).xyz; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
        fragmentShader: `uniform float on, time, rain; varying vec3 w, n; varying float h;
          void main() { float k = clamp(h, 0.0, 1.0); // smoothed edges read slightly outside the mesh, and pow() of a negative is garbage on some cards
            vec3 v = normalize(cameraPosition - w); float edge = pow(abs(dot(v, normalize(n))), 2.2);
            float drift = 0.8 + 0.2 * sin(w.x * 1.9 + time * 0.4) * sin(w.y * 1.4 - time * 0.25 + w.z);
            gl_FragColor = vec4(vec3(1.0, 0.66, 0.32) * on * edge * pow(k, 1.7) * drift * (0.13 + rain * 0.10), 1.0); }`,
      }));
      m.position.set(l.position.x, l.position.y - 2.1, l.position.z);
      m.frustumCulled = true;
      this.group.add(m);
      return m;
    });
  }

  configure(gfx, height) {
    for (const o of this.group.children) {
      const max = o.userData.max;
      if (!max) continue;
      const n = Math.round(max * Math.min(1, gfx.particles / 1.6));
      if (o.userData.instances) o.geometry.instanceCount = n; else o.geometry.setDrawRange(0, n - (n % 2));
      o.visible = n > 0;
    }
    this.volumetrics = gfx.volumetrics;
    this.u.px.value = height;
  }

  update(dt, cam, sky, weather, indoors) {
    const { u } = this;
    u.time.value = (u.time.value + dt) % 3600;
    u.cam.value.copy(cam.position);
    u.rain.value = weather.rain;
    u.night.value = sky.night;
    u.cold.value = Math.max(sky.night, weather.cloud * 0.7);
    u.sun.value.copy(sky.dir);
    u.sunOn.value = (1 - sky.night) * (1 - weather.cloud * 0.9);
    u.sky.value.copy(sky.air);
    this.drops.visible = weather.rain > 0.01;
    this.motes.visible = indoors > 0 && this.motes.userData.max > 0;
    this.beams.forEach((b, i) => { b.visible = this.volumetrics && sky.night > 0.02; b.material.uniforms.on.value = sky.night * (sky.flicker?.[i] ?? 1); });
  }
}
