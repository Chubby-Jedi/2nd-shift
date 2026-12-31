// A strip along the top: which way you're facing, where the next job is, and where you asked to go.
import { el } from './dom.js';
import { heading, turnTo, wrap } from '../core/bearing.js';

const SPAN = Math.PI * 0.62; // how much of the horizon the strip shows
const POINTS = ['N', '', 'E', '', 'S', '', 'W', ''];

export class Compass {
  constructor(root) {
    this.marks = POINTS.map((t) => el(t ? 'b' : 'i', {}, t));
    this.job = el('span.job-mark', { ariaHidden: 'true' });
    this.way = el('span.way-mark', { ariaHidden: 'true' });
    this.strip = el('div.strip', { ariaHidden: 'true' }, this.marks, this.job, this.way, el('u'));
    this.text = el('p');
    this.node = el('div.compass', {}, this.strip, this.text);
    root.append(this.node);
  }

  /** Put a mark where it belongs, or against the edge if it's behind you. */
  put(node, turn, edge = false) {
    const half = this.width / 2;
    const x = (turn / SPAN) * this.width;
    const off = Math.abs(x) > half - 9;
    node.style.opacity = off && !edge ? 0 : 1;
    node.classList.toggle('left', off && edge && x < 0);
    node.classList.toggle('right', off && edge && x > 0);
    node.style.transform = `translateX(${(off ? Math.sign(x) * (half - 9) : x).toFixed(1)}px)`;
  }

  /** goal, way: { x, z } or null. name: what the waypoint is called. */
  update(on, player, goal, way, name) {
    if (on !== this.on) { this.on = on; this.node.classList.toggle('on', on); this.key = null; }
    if (!on) return;
    if (this.size !== innerWidth) { this.size = innerWidth; this.width = this.strip.clientWidth; this.key = null; }
    const key = [player.x.toFixed(1), player.z.toFixed(1), player.yaw.toFixed(3), goal?.x.toFixed(1), goal?.z.toFixed(1), way?.x.toFixed(1), way?.z.toFixed(1), name].join();
    if (key === this.key) return; // standing still costs nothing
    this.key = key;
    const facing = heading(player.yaw);
    this.marks.forEach((n, i) => this.put(n, wrap((i * Math.PI) / 4 - facing)));
    this.job.hidden = !goal; // some jobs are nowhere in particular
    if (goal) this.put(this.job, turnTo(player, player.yaw, goal), true);
    this.way.hidden = this.text.hidden = !way;
    if (!way) return;
    this.put(this.way, turnTo(player, player.yaw, way), true);
    const said = `${name}, ${Math.round(Math.hypot(way.x - player.x, way.z - player.z))} m`;
    if (this.text.textContent !== said) this.text.textContent = said;
  }
}
