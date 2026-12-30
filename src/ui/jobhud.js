// The strip shown during a hands-on job: what to do, how far along you are, and how to stop. Drawn by the page, so it stays sharp.
import { el } from './dom.js';

export class JobHud {
  constructor(root) {
    this.title = el('b');
    this.fill = el('i');
    this.hint = el('span');
    this.node = el('div.job', { role: 'status' }, el('div.row', {}, this.title, el('span.stop', {}, el('kbd', {}, 'Q'), 'Stop')), el('div.meter', {}, this.fill), this.hint);
    this.cursor = el('div.job-cursor');
    root.append(this.node, this.cursor);
  }

  open(job) {
    this.title.textContent = job.title;
    this.hint.textContent = job.hint;
    this.node.className = `job on ${job.kind}`;
    this.cursor.classList.toggle('on', job.kind !== 'fill');
    document.body.classList.add('working');
  }

  update(job, { x, y }) {
    this.fill.style.width = `${job.progress() * 100}%`;
    this.cursor.style.transform = `translate(${((x + 1) / 2) * innerWidth}px, ${((1 - y) / 2) * innerHeight}px)`;
  }

  finish(job) {
    this.node.classList.add('finished');
    this.cursor.classList.remove('on');
    this.title.textContent = job.kind === 'harvest' ? 'All of it' : job.rules?.verdict ?? 'Full';
    this.hint.textContent = '';
  }

  close() { this.node.classList.remove('on'); this.cursor.classList.remove('on'); document.body.classList.remove('working'); }
}
