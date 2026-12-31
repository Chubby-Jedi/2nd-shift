// Draws the frame: reflections, scene, contact shading, bloom, then one pass for fog, light shafts, motion blur and colour.
import * as THREE from 'three';
import { Mirror, SEEN, FLOOR } from './mirror.js';
import { shared, ROOMS } from './surfaces.js';

const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)));
quad.frustumCulled = false;
const flat = new THREE.Camera();
const VERT = 'varying vec2 uv0; void main() { uv0 = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (fragmentShader, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });
const v = (value) => ({ value });
const LAMPS = 6;

const DEPTH = /* glsl */`
  uniform sampler2D depth; uniform mat4 invProj;
  vec3 viewAt(vec2 uv) { vec4 p = invProj * vec4(vec3(uv, texture2D(depth, uv).r) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

export class Pipeline {
  constructor(renderer, scene, camera) {
    Object.assign(this, { renderer, scene, camera, frame: 0, fps: 0 });
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    this.ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.ao2 = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.mips = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, half));
    this.ups = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(4, 4, half));
    this.street = new Mirror(new THREE.Vector3(0, 0.01, 0), new THREE.Vector3(0, 1, 0), true);
    this.shop = new Mirror(new THREE.Vector3(0, 0, -8.02), new THREE.Vector3(0, 0, 1));
    this.blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.blank.needsUpdate = true;
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
    shared.mirror.value = this.blank;
    this.panes = new THREE.Box3(new THREE.Vector3(-7.4, 0.85, -8.1), new THREE.Vector3(5.4, 2.85, -7.9));
    this.view = new THREE.Frustum();
    this.makeGlass();
    this.makeSmooth();
    this.prev = new THREE.Matrix4();
    this.now = new THREE.Matrix4();

    this.aoMat = pass(`${DEPTH} varying vec2 uv0; uniform vec2 px; uniform float scale;
      void main() {
        float z = texture2D(depth, uv0).r; if (z >= 1.0) { gl_FragColor = vec4(1.0); return; }
        vec3 p = viewAt(uv0);
        vec3 r = viewAt(uv0 + vec2(px.x, 0)) - p, l = p - viewAt(uv0 - vec2(px.x, 0)), u = viewAt(uv0 + vec2(0, px.y)) - p, d = p - viewAt(uv0 - vec2(0, px.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
        float radius = 0.55, spin = ign(gl_FragCoord.xy) * 6.2832, dark = 0.0;
        for (int i = 0; i < TAPS; i++) {
          float k = (float(i) + 0.5) / float(TAPS), a = spin + float(i) * 2.39996;
          vec2 o = vec2(cos(a), sin(a) * scale) * sqrt(k) * clamp(radius / -p.z * 0.8, 0.0, 0.16);
          vec3 q = viewAt(uv0 + o) - p; float dist = length(q);
          dark += max(0.0, dot(q, n) - 0.012 - 0.0022 * -p.z) / (dist * dist + 0.02) * smoothstep(radius * 1.6, 0.0, dist) * 0.42;
        }
        gl_FragColor = vec4(vec3(clamp(1.0 - dark * 2.6 / float(TAPS), 0.0, 1.0)), 1.0);
      }`, { depth: v(null), invProj: v(new THREE.Matrix4()), px: v(new THREE.Vector2()), scale: v(1) }, { TAPS: 8 });
    this.blurMat = pass(`${DEPTH} varying vec2 uv0; uniform sampler2D src; uniform vec2 px;
      void main() { float z = viewAt(uv0).z, s = 0.0, w = 0.0;
        for (int x = -2; x < 2; x++) for (int y = -2; y < 2; y++) { vec2 q = uv0 + (vec2(x, y) + 0.5) * px; float k = exp(-abs(viewAt(q).z - z) * 5.0 / max(0.4, -z * 0.12)) + 1e-4; s += texture2D(src, q).r * k; w += k; }
        gl_FragColor = vec4(vec3(s / w), 1.0); }`, { depth: v(null), invProj: v(new THREE.Matrix4()), src: v(null), px: v(new THREE.Vector2()) });
    this.downMat = pass(`varying vec2 uv0; uniform sampler2D src; uniform vec2 px; uniform float first;
      vec3 tap(vec2 o) { vec3 c = min(texture2D(src, uv0 + o * px).rgb, vec3(24.0)); if (first > 0.5) { float m = max(c.r, max(c.g, c.b)); c *= smoothstep(0.95, 1.9, m); } return c; }
      void main() { gl_FragColor = vec4(tap(vec2(0)) * 0.5 + (tap(vec2(-1, -1)) + tap(vec2(1, -1)) + tap(vec2(-1, 1)) + tap(vec2(1, 1))) * 0.125, 1.0); }`, { src: v(null), px: v(new THREE.Vector2()), first: v(0) });
    this.upMat = pass(`varying vec2 uv0; uniform sampler2D src, add; uniform vec2 px;
      void main() { vec3 c = vec3(0); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(src, uv0 + vec2(x, y) * px).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0) / 16.0;
        gl_FragColor = vec4(c + texture2D(add, uv0).rgb, 1.0); }`, { src: v(null), add: v(null), px: v(new THREE.Vector2()) });
    this.final = pass(`${DEPTH} varying vec2 uv0;
      uniform sampler2D colour, ao, bloom; uniform mat4 invView, invViewProj, prevViewProj; uniform vec2 res;
      uniform vec3 eye, fogCol, sun, sunCol, lampPos[${LAMPS}], lift, gain; uniform float lampOn[${LAMPS}];
      uniform float fog, indoors, blur, sat, contrast, vignette, exposure, shafts, seed, bloomAmt, night; uniform vec4 rooms[2];
      vec3 neutral(vec3 c) { // Khronos PBR Neutral
        float x = min(c.r, min(c.g, c.b)), o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o; float p = max(c.r, max(c.g, c.b)); const float s = 0.76;
        if (p < s) return c; float d = 1.0 - s, n = 1.0 - d * d / (p + d - s); c *= n / p; float g = 1.0 - 1.0 / (0.15 * (p - n) + 1.0); return mix(c, vec3(n), g); }
      // Is this spot of air lit through a window? w: left, right, bottom, top of an opening on the plane z = -8.08
      float shaft(vec3 p, vec4 w, float bar) { if (sun.z < 0.05) return 0.0; vec3 q = p + sun * ((-8.08 - p.z) / sun.z);
        float e = 0.05; float a = smoothstep(w.x, w.x + e, q.x) * smoothstep(w.y, w.y - e, q.x) * smoothstep(w.z, w.z + e, q.y) * smoothstep(w.w, w.w - e, q.y);
        return a * smoothstep(0.02, 0.07, abs(mod(q.x - w.x + bar * 0.5, bar) - bar * 0.5)); }
      void main() {
        float z = texture2D(depth, uv0).r;
        vec4 cp = vec4(vec3(uv0, z) * 2.0 - 1.0, 1.0);
        vec4 wp = invViewProj * cp; vec3 world = wp.xyz / wp.w;
        vec3 ray = world - eye; float dist = z >= 1.0 ? 400.0 : length(ray); ray = normalize(ray);
        float dither = ign(gl_FragCoord.xy + seed);
        // Motion blur from how the camera moved. Hands and tools (very near) stay sharp, and so does slow movement.
        vec3 c;
        vec2 vel = vec2(0);
        if (blur > 0.0) { vec4 q = prevViewProj * vec4(z >= 1.0 ? eye + ray * 400.0 : world, 1.0); vel = (uv0 - (q.xy / q.w * 0.5 + 0.5)) * blur * step(1.1, dist);
          float m = length(vel * res); vel *= m > 0.0 ? min(max(0.0, m - 5.0), res.y * 0.045) / m : 0.0; }
        if (dot(vel, vel) > 1e-9) { c = vec3(0); for (int i = 0; i < 8; i++) c += texture2D(colour, uv0 + vel * ((float(i) + dither) / 8.0 - 0.5)).rgb; c *= 0.125; }
        else c = texture2D(colour, uv0).rgb;
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c *= mix(vec3(1), mix(vec3(0.10, 0.07, 0.10), vec3(1), texture2D(ao, uv0).r), 1.0 - smoothstep(0.7, 1.8, lum));
        // Air: thicker near the ground, tinted by the horizon, brighter toward the sun
        float open = 1.0 - indoors;
        if (z < 1.0) { float hAvg = max(0.0, (eye.y + world.y) * 0.5); float f = 1.0 - exp(-max(0.0, dist - 12.0) * fog * exp(-hAvg * 0.06) * (0.12 + 0.88 * open));
          vec3 haze = fogCol + sunCol * pow(max(dot(ray, sun), 0.0), 8.0) * 0.10; c = mix(c, haze, f); }
        // Streetlight glow in the air, solved exactly along the ray
        if (night > 0.01) for (int i = 0; i < ${LAMPS}; i++) { vec3 L = lampPos[i] - eye; float a = dot(L, ray), h = sqrt(max(0.02, dot(L, L) - a * a)), d = min(dist, 60.0);
          c += vec3(1.0, 0.60, 0.27) * lampOn[i] * max(0.0, (atan((d - a) / h) + atan(a / h)) / h - 0.10) * (0.016 + fog * 0.9) * open; }
        #ifdef SHAFTS
        if (shafts > 0.0) {
          vec4 R = rooms[0]; vec3 lo = vec3(R.x, 0.15, R.y), hi = vec3(R.z, 3.15, R.w), ia = (lo - eye) / ray, ib = (hi - eye) / ray, mn = min(ia, ib), mx = max(ia, ib);
          float t0 = max(0.0, max(mn.x, max(mn.y, mn.z))), t1 = min(dist, min(mx.x, min(mx.y, mx.z)));
          if (t1 > t0) { float s = 0.0; for (int i = 0; i < 16; i++) { vec3 p = eye + ray * mix(t0, t1, (float(i) + dither) / 16.0); s += shaft(p, vec4(-26.25, -23.75, 1.10, 2.55), 1.25); }
            c += sunCol * s / 16.0 * (t1 - t0) * shafts * 0.045; }
        }
        #endif
        c += texture2D(bloom, uv0).rgb * bloomAmt;
        c = neutral(c * exposure);
        // Grade
        c = max(vec3(0), c * gain + lift * (1.0 - c) * (1.0 - c));
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, sat);
        c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
        vec2 q = uv0 - 0.5; c *= 1.0 - vignette * smoothstep(0.18, 0.62, dot(q, q) * 1.5);
        c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        gl_FragColor = vec4(c + (dither - 0.5) / 255.0, 1.0);
      }`, {
      depth: v(null), invProj: v(new THREE.Matrix4()), colour: v(null), ao: v(this.white), bloom: v(this.blank), invView: v(new THREE.Matrix4()), invViewProj: v(new THREE.Matrix4()), prevViewProj: v(new THREE.Matrix4()),
      res: v(new THREE.Vector2()), eye: v(new THREE.Vector3()), fogCol: v(new THREE.Color()), sun: v(new THREE.Vector3()), sunCol: v(new THREE.Color()), lampPos: v(Array.from({ length: LAMPS }, () => new THREE.Vector3())), lampOn: v(new Array(LAMPS).fill(0)),
      lift: v(new THREE.Vector3()), gain: v(new THREE.Vector3(1, 1, 1)), fog: v(0.004), indoors: v(0), blur: v(0), sat: v(1), contrast: v(0), vignette: v(0.2), exposure: v(1), shafts: v(0), seed: v(0), bloomAmt: v(0.5), night: v(0), rooms: v(ROOMS),
    });
  }

  /** Softens stair-steps in the finished picture. The scene is smoothed too, but in raw light, where a bright edge against a dark one stays jagged. */
  makeSmooth() {
    this.smooth = pass(`varying vec2 uv0; uniform sampler2D src; uniform vec2 px;
      float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
      vec3 at(vec2 o) { return texture2D(src, uv0 + o * px).rgb; }
      void main() {
        vec3 m = at(vec2(0)); float M = lum(m);
        float n = lum(at(vec2(0, 1))), s = lum(at(vec2(0, -1))), e = lum(at(vec2(1, 0))), w = lum(at(vec2(-1, 0)));
        float hi = max(M, max(max(n, s), max(e, w))), lo = min(M, min(min(n, s), min(e, w)));
        if (hi - lo < max(0.045, hi * 0.11)) { gl_FragColor = vec4(m, 1.0); return; }
        float ne = lum(at(vec2(1, 1))), nw = lum(at(vec2(-1, 1))), se = lum(at(vec2(1, -1))), sw = lum(at(vec2(-1, -1)));
        // Which way does the edge run, and which side of it is the bigger step?
        float flatness = abs(nw + ne - 2.0 * n) + 2.0 * abs(w + e - 2.0 * M) + abs(sw + se - 2.0 * s);
        float upright = abs(nw + sw - 2.0 * w) + 2.0 * abs(n + s - 2.0 * M) + abs(ne + se - 2.0 * e);
        bool across = upright >= flatness; // the edge runs left to right
        float a = across ? s : w, b = across ? n : e, ga = abs(a - M), gb = abs(b - M);
        vec2 side = (across ? vec2(0, 1) : vec2(1, 0)) * (ga > gb ? -1.0 : 1.0), run = across ? vec2(1, 0) : vec2(0, 1);
        float edge = 0.5 * (M + (ga > gb ? a : b)), g = max(ga, gb) * 0.25;
        // Walk both ways to find where the step ends; the nearer the end, the more of the neighbour this pixel should be
        float d1 = 0.0, d2 = 0.0, l1 = 0.0, l2 = 0.0; bool end1 = false, end2 = false; float go = 1.0;
        for (int i = 0; i < 7; i++) {
          if (!end1) { d1 += go; l1 = lum(at(side * 0.5 - run * d1)) - edge; end1 = abs(l1) >= g; }
          if (!end2) { d2 += go; l2 = lum(at(side * 0.5 + run * d2)) - edge; end2 = abs(l2) >= g; }
          if (end1 && end2) break;
          go = i < 2 ? 1.0 : i < 4 ? 2.0 : 4.0;
        }
        float near = min(d1, d2), l = d1 < d2 ? l1 : l2;
        float shift = (l < 0.0) == (M - edge < 0.0) ? 0.0 : 0.5 - near / (d1 + d2);
        // Specks smaller than a pixel: lean toward the neighbourhood
        float mean = (2.0 * (n + s + e + w) + ne + nw + se + sw) / 12.0, k = smoothstep(0.0, 1.0, clamp(abs(mean - M) / (hi - lo), 0.0, 1.0));
        gl_FragColor = vec4(at(side * max(shift, k * k * 0.6)), 1.0);
      }`, { src: v(null), px: v(new THREE.Vector2()) });
    this.picture = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  }

  /** Panes for the shop front. They were open holes before. */
  makeGlass() {
    this.paneMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { mirror: v(this.blank), on: v(0), screen: shared.screen, sky: v(new THREE.Color()), rain: shared.rain, time: shared.time },
      vertexShader: 'varying vec3 w; void main() { w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
      fragmentShader: `uniform sampler2D mirror; uniform float on; uniform vec2 screen; uniform vec3 sky; varying vec3 w;
        void main() { vec3 e = normalize(cameraPosition - w); float f = 0.05 + 0.75 * pow(max(0.0, 1.0 - abs(e.z)), 3.0);
          vec2 s = gl_FragCoord.xy / screen; s.x = 1.0 - s.x; s += vec2(sin(w.y * 3.0 + w.x), cos(w.x * 2.0)) * 0.0012;
          vec3 c = mix(sky, texture2D(mirror, s).rgb, on); float k = clamp(f + 0.05 * on, 0.0, 1.0) * step(0.0, e.z); gl_FragColor = vec4(c * k, k * 0.9); }`,
    });
    for (const [x0, x1] of [[-7.4, -2.4], [0.4, 5.4]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 2), this.paneMat);
      m.position.set((x0 + x1) / 2, 1.85, -8.02);
      m.name = 'pane';
      this.scene.add(m);
    }
  }

  configure(gfx, w, h) {
    this.gfx = gfx;
    if (this.depthOnly) this.depthOnly.visible = gfx.post;
    this.hdr?.dispose();
    this.hdr = null;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    shared.screen.value.copy(size);
    if (!gfx.post) return;
    const depthTexture = new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType);
    this.hdr = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: gfx.samples, depthTexture });
    this.picture.setSize(size.x, size.y);
    for (const t of [this.ao, this.ao2]) t.setSize(size.x >> 1, size.y >> 1);
    this.mips.forEach((t, i) => t.setSize(Math.max(1, size.x >> (i + 1)), Math.max(1, size.y >> (i + 1))));
    this.ups.forEach((t, i) => t.setSize(Math.max(1, size.x >> (i + 1)), Math.max(1, size.y >> (i + 1))));
    const k = [0, 0.4, 0.75][gfx.reflections] || 0.1;
    this.street.setSize(size.x * k, size.y * k);
    this.shop.setSize(size.x * k, size.y * k);
    if (gfx.ao && this.aoMat.defines.TAPS !== gfx.ao) { this.aoMat.defines.TAPS = gfx.ao; this.aoMat.needsUpdate = true; }
    if (gfx.volumetrics) this.final.defines.SHAFTS = 1; else delete this.final.defines.SHAFTS;
    this.final.needsUpdate = true;
    this.cut = true;
  }

  /** Get the shaders ready ahead of the first frame, off to the side where the browser can manage it. */
  async compile() {
    const { renderer, gfx } = this;
    renderer.setRenderTarget(gfx.post ? this.hdr : null); // the same surface has a different shader for each kind of target
    const done = renderer.compileAsync(this.scene, this.camera);
    renderer.setRenderTarget(null);
    await done;
  }

  run(mat, target) { quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(quad, flat); }

  reflect() {
    const { camera: cam, gfx, renderer } = this;
    const auto = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false;
    shared.mirror.value = this.blank; shared.mirrorOn.value = 0;
    this.paneMat.uniforms.mirror.value = this.blank; this.paneMat.uniforms.on.value = 0;
    const eye = cam.position;
    const streetWet = gfx.reflections > 0 && !this.inShop && !this.inHome && shared.wet.value > 0.03;
    const nearShop = gfx.reflections > 0 && eye.z > -7.9 && eye.z < 9 && Math.abs(eye.x + 1) < 13 && this.view.setFromProjectionMatrix(this.now.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)).intersectsBox(this.panes);
    // When both are on screen they take turns, unless the setting says otherwise
    const both = streetWet && nearShop && gfx.reflections < 2;
    if (streetWet && (!both || this.frame % 2 === 0)) this.street.render(renderer, this.scene, cam);
    if (nearShop && (!both || this.frame % 2 === 1)) this.shop.render(renderer, this.scene, cam);
    if (streetWet) { shared.mirror.value = this.street.target.texture; shared.mirrorOn.value = 1; }
    if (nearShop) { this.paneMat.uniforms.mirror.value = this.shop.target.texture; this.paneMat.uniforms.on.value = 1; }
    renderer.shadowMap.needsUpdate = auto;
    this.reflected = streetWet || nearShop;
  }

  render(sky, weather, dt) {
    const { renderer, scene, camera: cam, gfx } = this;
    this.frame++;
    if (!gfx.post) { renderer.setRenderTarget(null); renderer.render(scene, cam); this.stats = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; return; }
    cam.updateMatrixWorld();
    const p = cam.position;
    const within = (b, m) => Math.max(0, Math.min(1, Math.min(p.x - b.x, b.z - p.x, p.z - b.y, b.w - p.z) / m + 0.5));
    this.inHome = this.dollhouse ? 1 : within(ROOMS[0], 1.2); this.inShop = this.dollhouse ? 0 : within(ROOMS[1], 1.2);
    this.paneMat.uniforms.sky.value.copy(sky.air);
    this.reflect();

    const mirrored = this.reflected ? { ...renderer.info.render } : { calls: 0, triangles: 0 };
    renderer.setRenderTarget(this.hdr);
    renderer.clear();
    renderer.render(scene, cam);
    this.stats = { calls: renderer.info.render.calls + mirrored.calls, triangles: renderer.info.render.triangles + mirrored.triangles };

    const { width: w, height: h, depthTexture: depth } = this.hdr;
    if (gfx.ao) {
      const a = this.aoMat.uniforms;
      a.depth.value = depth; a.invProj.value.copy(cam.projectionMatrixInverse); a.px.value.set(1 / w, 1 / h); a.scale.value = w / h;
      this.run(this.aoMat, this.ao);
      const b = this.blurMat.uniforms;
      b.depth.value = depth; b.invProj.value.copy(cam.projectionMatrixInverse); b.src.value = this.ao.texture; b.px.value.set(1 / this.ao.width, 1 / this.ao.height);
      this.run(this.blurMat, this.ao2);
    }
    if (gfx.bloom) {
      let src = this.hdr;
      for (const [i, t] of this.mips.entries()) { const d = this.downMat.uniforms; d.src.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); d.first.value = i ? 0 : 1; this.run(this.downMat, t); src = t; }
      for (let i = 2; i >= 0; i--) { const q = this.upMat.uniforms; q.src.value = src.texture; q.add.value = this.mips[i].texture; q.px.value.set(1 / src.width, 1 / src.height); this.run(this.upMat, this.ups[i]); src = this.ups[i]; }
    }
    const f = this.final.uniforms;
    this.now.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.cut) { this.prev.copy(this.now); this.cut = false; }
    f.depth.value = depth; f.colour.value = this.hdr.texture; f.ao.value = gfx.ao ? this.ao2.texture : this.white; f.bloom.value = gfx.bloom ? this.ups[0].texture : this.blank;
    f.invViewProj.value.copy(this.now).invert(); f.prevViewProj.value.copy(this.prev); this.prev.copy(this.now);
    f.res.value.set(w, h); f.eye.value.copy(p); f.seed.value = (this.frame % 8) * 5.588;
    f.blur.value = this.dollhouse ? 0 : gfx.motionBlur * Math.min(1.5, (1 / 60) / Math.max(dt, 1 / 240)); // same smear at any frame rate
    f.indoors.value = Math.max(this.inHome, this.inShop);
    f.sun.value.copy(sky.dir); f.sunCol.value.copy(sky.key.color).multiplyScalar(sky.key.intensity * (1 - sky.night * 0.8));
    f.shafts.value = this.dollhouse ? 0 : this.inHome > 0 || p.z > -8 ? 1 : 0;
    f.night.value = sky.night;
    sky.city.lampLights.forEach((l, i) => { if (i < LAMPS) { f.lampPos.value[i].copy(l.position); f.lampOn.value[i] = sky.night * sky.flicker[l.userData.lamp]; } });
    this.grade(f, sky, weather, 1 - 0.6 * f.indoors.value);
    this.run(this.final, this.picture);
    this.smooth.uniforms.src.value = this.picture.texture; this.smooth.uniforms.px.value.set(1 / w, 1 / h);
    this.run(this.smooth, null);
  }

  /** Each time of day has its own film stock. */
  grade(f, sky, weather, outside) {
    const n = sky.night * outside;
    const gold = sky.gold * outside * (1 - weather.cloud * 0.75);
    const wet = Math.max(0, weather.cloud - 0.22) * outside * (1 - n * 0.5);
    const mix = (day, sunset, night, grey) => { let a = day + (sunset - day) * gold; a += (night - a) * n; return a + (grey - a) * wet * 0.7; };
    f.gain.value.set(mix(1.03, 1.08, 0.98, 0.95), mix(1.0, 0.965, 0.98, 0.985), mix(0.95, 0.93, 1.06, 1.04));
    f.lift.value.set(mix(0.004, 0.026, 0.003, 0.006), mix(0.003, 0.006, 0.007, 0.009), mix(0.004, 0.040, 0.030, 0.016));
    f.sat.value = mix(1.10, 1.08, 1.02, 0.84);
    f.contrast.value = mix(0.40, 0.36, 0.30, 0.24);
    f.vignette.value = mix(0.16, 0.24, 0.30, 0.22);
    f.exposure.value = mix(0.98, 1.0, 1.22, 1.06);
    f.fog.value = mix(0.0024, 0.0050, 0.0050, 0.0085) + weather.rain * 0.006;
    f.fogCol.value.copy(sky.air);
    f.bloomAmt.value = mix(0.10, 0.18, 0.26, 0.16);
  }

  /** Lay down depth for the big solid meshes first, so hidden pixels never run the costly material. */
  prepass(city) {
    const mat = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    this.depthOnly = new THREE.Group();
    this.depthOnly.userData.unseen = true;
    for (const o of city.children) {
      if (!o.name.endsWith('|solid')) continue;
      const m = new THREE.Mesh(o.geometry, mat);
      m.matrix.copy(o.matrix);
      m.matrixAutoUpdate = false;
      m.renderOrder = -10;
      o.userData.depth = m;
      this.depthOnly.add(m);
    }
    this.scene.add(this.depthOnly);
  }

  /** What shows up in reflections. Small, hidden or ground-level things don't. */
  static tagReflected(scene) {
    const skip = /^(apt|shop\|flat)/;
    scene.traverse((o) => {
      if (o.name === 'effects' || o.name === 'pane' || skip.test(o.name)) return;
      for (let q = o; q; q = q.parent) if (q.name === 'effects' || q.userData.unseen) return;
      o.layers.enable(/^ground/.test(o.name) ? FLOOR : SEEN);
    });
  }
}
