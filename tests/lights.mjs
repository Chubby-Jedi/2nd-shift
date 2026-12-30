// Looks at every streetlight from many sides and checks that no pixel holds an invalid (NaN) or absurdly bright number.
// Some graphics cards return NaN for pow() of a negative and bloom turns each one into a white blob, but the
// software renderer used here forgives it. So every shader gets a strict pow() first, to behave like the picky cards.
//   node tests/lights.mjs [medium|high|ultra]
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';

const qualities = process.argv[2] ? [process.argv[2]] : ['medium', 'high', 'ultra'];
const strict = () => {
  const P = WebGL2RenderingContext.prototype, was = P.shaderSource;
  P.shaderSource = function (shader, src) {
    if (this.getShaderParameter(shader, this.SHADER_TYPE) === this.FRAGMENT_SHADER && /\bpow\s*\(/.test(src)) {
      const lines = src.split('\n');
      let at = 0;
      lines.forEach((l, i) => { if (/^\s*#(version|extension)/.test(l)) at = i + 1; });
      const nan = 'uintBitsToFloat(0x7fc00000u)';
      lines.splice(at, 0, 'precision highp float;', `float strictPow(float a, float b) { return a < 0.0 ? ${nan} : pow(a, b); }`,
        ...[2, 3, 4].map((n) => `vec${n} strictPow(vec${n} a, vec${n} b) { return vec${n}(${[...'xyzw'].slice(0, n).map((c) => `strictPow(a.${c}, b.${c})`).join(', ')}); }`),
        '#define pow strictPow');
      src = lines.join('\n');
      window.__strict = (window.__strict ?? 0) + 1;
    }
    return was.call(this, shader, src);
  };
};

for (const quality of qualities) {
  const { page, errors, close } = await launch({ medium: 5201, high: 5202, ultra: 5203 }[quality], { width: 640, height: 360 }, strict);
  await page.evaluate((q) => localStorage.setItem('2nd-shift/settings', JSON.stringify({ quality: q, volume: 0 })), quality);
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await page.click('text=New game');
  const lamps = await page.evaluate(() => { const g = window.__game; g.renderer.setAnimationLoop(null); return g.city.lampLights.length; });
  let shots = 0;
  const bad = [];
  for (let lamp = 0; lamp < lamps; lamp++) {
    const out = await page.evaluate((lamp) => {
      const g = window.__game, cam = g.camera, found = [];
      const L = g.city.lampLights[lamp].position.clone();
      // Reading the picture back turns NaN into 0, and edge smoothing here turns it into a huge number, so a shader has to flag the bad pixels: red is bad, green is lit
      const { hdr, final } = g.pipeline;
      const flag = new final.constructor({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: null } },
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform sampler2D t; void main() { vec4 c = texelFetch(t, ivec2(gl_FragCoord.xy), 0);
          vec3 a = abs(c.rgb);
          bool bad = any(isnan(c)) || any(isinf(c)) || max(a.r, max(a.g, a.b)) > 2000.0; gl_FragColor = vec4(bad ? 1.0 : 0.0, !bad && c.g > 0.0 ? 1.0 : 0.0, 0.0, 1.0); }` });
      const flags = new hdr.constructor(4, 4);
      const scan = (t, mayBeEmpty = false) => {
        const { width: w, height: h } = t, px = new Uint8Array(w * h * 4);
        flags.setSize(w, h);
        flag.uniforms.t.value = t.texture;
        g.pipeline.run(flag, flags);
        g.renderer.readRenderTargetPixels(flags, 0, 0, w, h, px);
        g.renderer.setRenderTarget(null);
        let n = 0, seen = 0;
        for (let i = 0; i < px.length; i += 4) { if (px[i]) n++; if (px[i + 1]) seen++; }
        if (!seen && !mayBeEmpty) throw new Error('read back an empty picture');
        return n;
      };
      let shots = 0;
      // Next to it, across the street, far off, and from above; on a wet night, a clear night and at dusk
      for (const [dx, y, dz] of [[2, 1.7, 2.5], [-7, 1.7, 4], [16, 1.7, -3], [5, 6, 5]])
        for (const [hour, cloud, rain] of [[22, 1, 1], [22, 0.22, 0], [19.3, 0.95, 0]]) {
          cam.position.set(L.x + dx, y, L.z + dz);
          cam.lookAt(L.x, 1.5, L.z);
          cam.updateMatrixWorld();
          Object.assign(g.weather, { cloud, rain, wet: rain });
          g.pipeline.cut = true;
          g.sky.update(hour * 60, cam.position, 5, g.weather);
          g.renderer.shadowMap.needsUpdate = true;
          g.draw(hour * 60, 0.016);
          const p = g.pipeline;
          const n = scan(p.hdr) + (p.gfx.bloom ? scan(p.ups[0]) : 0) + (rain && p.gfx.reflections ? scan(p.street.target, true) : 0);
          shots++;
          if (n) found.push(`lamp ${lamp} from ${dx},${y},${dz} at ${hour}h rain ${rain}: ${n} bad pixels`);
        }
      return { shots, found };
    }, lamp);
    shots += out.shots;
    bad.push(...out.found);
  }
  assert.ok(await page.evaluate(() => window.__strict > 0), 'the strict pow() was never installed');
  assert.deepEqual(errors, []);
  assert.deepEqual(bad, [], `${quality}: ${bad.length} of ${shots} views have invalid pixels`);
  console.log(`${quality}: ${lamps} streetlights, ${shots} views, no invalid pixels`);
  await close();
}
