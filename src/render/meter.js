// Measures frames: how far apart they are, how long the game's own code takes, and (where the browser allows it) the graphics card.
const KEEP = 120;
/** "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x2504) Direct3D11 ...)" is mostly noise. */
const shortName = (gpu) => (/^ANGLE \([^,]*, (?:Vulkan [\d.]+ \()?(.+?)(?: \(| Direct3D|,|$)/.exec(gpu)?.[1] ?? gpu).replace(/^ANGLE Metal Renderer: /, '').slice(0, 40);
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

export class Meter {
  constructor(gl) {
    this.gl = gl;
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.gaps = []; this.cpu = []; this.card = [];
    this.gap = 0; this.at = 0; this.last = 0; this.text = null;
  }

  skip() { this.last = 0; }

  begin(now) {
    this.gap = this.last ? now - this.last : 0;
    this.last = now;
    this.started = performance.now();
  }

  startDraw() {
    const { gl, timer } = this;
    if (!timer || !this.wanted || this.query) return;
    this.query = gl.createQuery();
    gl.beginQuery(timer.TIME_ELAPSED_EXT, this.query);
    this.timing = true;
  }

  endDraw() {
    if (this.timing) { this.gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.timing = false; return; }
    const { gl, timer, query } = this;
    if (!query || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
    if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) this.push(this.card, gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
    gl.deleteQuery(query);
    this.query = null;
  }

  end() {
    if (this.gap) this.push(this.gaps, this.gap);
    this.push(this.cpu, performance.now() - this.started);
  }

  push(list, v) { list.push(v); if (list.length > KEEP) list.shift(); }

  get numbers() {
    if (!this.gaps.length) return null;
    const sorted = [...this.gaps].sort((a, b) => a - b);
    return { fps: 1000 / mean(this.gaps), frame: mean(this.gaps), worst: sorted[Math.ceil((sorted.length - 1) * 0.99)], cpu: mean(this.cpu), card: this.card.length ? mean(this.card) : null };
  }

  /** Text for the corner of the screen, refreshed twice a second so it can be read. */
  report(game, full) {
    this.wanted = full;
    const n = this.numbers;
    if (!n || (this.text !== null && this.full === full && this.last - this.at < 500)) return this.text ?? '';
    this.at = this.last; this.full = full;
    this.text = `${Math.round(n.fps)} FPS`;
    if (full) {
      const { width, height } = game.renderer.domElement;
      const { calls = 0, triangles = 0 } = game.pipeline.stats ?? {};
      this.text = [this.text, `frame ${n.frame.toFixed(1)} ms, worst ${n.worst.toFixed(1)}`, `game code ${n.cpu.toFixed(1)} ms${n.card === null ? '' : `, graphics card ${n.card.toFixed(1)} ms`}`,
        `${width} x ${height}, ${game.gfx.name}`, `${calls} draws, ${Math.round(triangles / 1000)}k triangles`, shortName(game.gpu)].join('\n');
    }
    return this.text;
  }
}
