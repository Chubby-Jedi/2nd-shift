import { el } from './dom.js';
import { formatClock } from '../core/state.js';

export class Hud {
  constructor(root) {
    this.money = el('div.money');
    this.day = el('span.day');
    this.clock = el('span.clock');
    this.goal = el('p');
    this.dist = el('span.dist');
    this.promptText = el('span');
    this.prompt = el('div.prompt', {}, el('kbd', {}, 'E'), this.promptText);
    this.cross = el('div.cross');
    this.toasts = el('div.toasts', { role: 'status' });
    this.machine = el('div.machine');
    this.lookHint = el('div.look-hint', {}, 'Click to capture the mouse, or hold and drag to look around');
    this.root = el('div.hud', {},
      el('div.timecard', {}, el('div.row', {}, this.day, this.clock), this.money, this.machine),
      el('div.goal', {}, el('h2', {}, 'Next up'), this.goal, this.dist),
      this.cross, this.prompt, this.lookHint);
    root.append(this.root, this.toasts);
    this.shown = null;
  }

  set(node, text) { if (node.textContent !== text) node.textContent = text; }

  update(state, distance) {
    const d = state.data;
    this.set(this.day, `Day ${d.clock.day}`);
    this.set(this.clock, formatClock(d.clock.minutes));
    this.root.classList.toggle('night', state.isNight);
    if (this.shown === null) this.shown = d.money;
    if (this.shown !== d.money) {
      const diff = d.money - this.shown;
      this.shown += Math.sign(diff) * Math.max(1, Math.floor(Math.abs(diff) * 0.15));
      if (Math.sign(d.money - this.shown) !== Math.sign(diff)) this.shown = d.money;
    }
    this.set(this.money, `$${this.shown}`);
    const st = d.station;
    this.set(this.machine, st.status === 'running' ? `Condenser: ${Math.ceil(st.remaining)}s left` : st.status === 'ready' ? 'Condenser: jars ready' : 'Condenser: idle');
    this.machine.dataset.status = st.status;
    const goal = state.objective();
    this.set(this.goal, goal.text);
    this.set(this.dist, distance < 3 ? 'Right here' : `${Math.round(distance)} m away`);
    return goal;
  }

  resetMoney() { this.shown = null; }

  setPrompt(text) {
    this.prompt.classList.toggle('on', !!text);
    this.cross.classList.toggle('on', !!text);
    if (text) this.set(this.promptText, text);
  }

  toast(text, tone = '') {
    const t = el(`div.toast${tone ? `.${tone}` : ''}`, {}, text);
    this.toasts.append(t);
    while (this.toasts.children.length > 3) this.toasts.firstChild.remove();
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3000);
  }
}
