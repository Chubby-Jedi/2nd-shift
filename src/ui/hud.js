import { el } from './dom.js';
import { formatClock } from '../core/state.js';
import { ITEMS } from '../core/grid.js';
import { GEAR, CLIENTS, SHIFT } from '../config.js';
import { clock } from './phone.js';

export class Hud {
  constructor(root) {
    this.money = el('span');
    this.delta = el('i.delta');
    this.day = el('span.day');
    this.clock = el('span.clock');
    this.goalHead = el('h2');
    this.goal = el('p');
    this.period = el('span.period');
    this.dist = el('span.dist');
    this.promptText = el('span');
    this.promptKey = el('span.main', {}, el('kbd', {}, 'E'), this.promptText);
    this.noText = el('span.no');
    this.altText = el('span');
    this.alt = el('span.alt', {}, el('kbd', {}, 'F'), this.altText);
    this.growBar = el('i');
    this.waterBar = el('i');
    this.pName = el('b');
    this.pStage = el('span');
    this.pStatus = el('p');
    this.pHelp = el('p.help');
    this.pBars = el('div.bars', {}, el('span', {}, 'Growth'), el('div.meter', {}, this.growBar), el('span', {}, 'Water'), el('div.meter.water', {}, this.waterBar));
    this.plant = el('div.plant', {}, el('div.row', {}, this.pName, this.pStage), this.pBars, this.pStatus, this.pHelp);
    this.prompt = el('div.prompt', {}, el('div.keys', {}, this.promptKey, this.noText, this.alt), this.plant);
    this.carry = el('div.carry');
    this.cross = el('div.cross');
    this.toasts = el('div.toasts', { role: 'status' });
    this.machine = el('div.machine');
    this.phoneText = el('span');
    this.phone = el('div.phone-chip', {}, el('kbd', {}, 'Tab'), this.phoneText);
    this.lookHint = el('div.look-hint', {}, 'Click to capture the mouse, or hold and drag to look around');
    this.root = el('div.hud', {},
      el('div.timecard', {}, el('div.row', {}, this.day, this.clock), this.period, el('div.money', {}, this.money, this.delta), this.machine),
      el('div.goal', {}, this.goalHead, this.goal, this.dist),
      this.phone, this.cross, this.prompt, this.lookHint, this.carry);
    this.fps = el('div.fps');
    this.bannerHead = el('b');
    this.bannerText = el('span');
    this.bannerNode = el('div.banner', { role: 'alert' }, this.bannerHead, this.bannerText);
    root.append(this.root, this.toasts, this.fps, this.bannerNode);
    this.shown = null;
  }

  setFps(text) { this.set(this.fps, text ?? ''); }

  set(node, text) { if (node.textContent !== text) node.textContent = text; }

  update(state, distance, goal) {
    const d = state.data;
    this.set(this.day, `Day ${d.clock.day}`);
    this.set(this.clock, formatClock(d.clock.minutes));
    this.root.classList.toggle('night', state.isNight);
    this.root.classList.toggle('over', state.shiftOver);
    this.set(this.period, state.shiftOver ? `End of Shift. Sleep until ${formatClock(SHIFT.start)}` : state.isNight ? 'Night Watch' : '');
    // The number is always the real one. What moves is the note next to it.
    if (this.shown === null) this.shown = d.money;
    if (this.shown !== d.money) {
      const diff = d.money - this.shown;
      this.shown = d.money;
      this.delta.textContent = `${diff < 0 ? '-' : '+'}$${Math.abs(diff)}`;
      this.delta.className = 'delta';
      void this.delta.offsetWidth; // start the animation again
      this.delta.className = `delta on ${diff < 0 ? 'out' : 'in'}`;
    }
    this.set(this.money, `$${d.money}`);
    const tally = { harvest: 0, water: 0, light: 0, ok: 0 };
    for (const p of state.pots) { const i = state.plantInfo(p); if (!i.empty) tally[i.need ?? 'ok']++; }
    const parts = [tally.harvest && `${tally.harvest} ready`, tally.water && `${tally.water} thirsty`, tally.light && `${tally.light} in the dark`, tally.ok && `${tally.ok} growing`].filter(Boolean);
    this.set(this.machine, parts.length ? `Plants: ${parts.join(', ')}` : 'Nothing planted');
    this.machine.dataset.status = tally.harvest ? 'ready' : tally.water || tally.light ? 'warn' : '';
    this.phoneChip(state.orders);
    this.set(this.goalHead, goal.pinned ? 'Pinned' : 'Next up');
    this.set(this.goal, goal.text);
    this.set(this.dist, distance === null ? '' : distance < 3 ? 'Right here' : `${Math.round(distance)} m away`);
  }

  /** The most pressing thing on the phone, or nothing at all. */
  phoneChip(orders) {
    const next = [...orders.active].sort((a, b) => a.left - b.left)[0];
    const news = orders.offers.length;
    const roomy = news > 0 && orders.active.length < orders.calls;
    this.phone.classList.toggle('on', !!next || news > 0);
    this.phone.classList.toggle('new', !next && roomy);
    this.phone.classList.toggle('late', !!next && next.left < 45);
    if (next) {
      const have = orders.carrying(next);
      this.set(this.phoneText, `${CLIENTS[next.who].name}: ${have >= next.qty ? 'ready' : `${have}/${next.qty} bags`}, ${clock(next.left)}${roomy ? `, ${news} new` : ''}`);
    } else if (news) this.set(this.phoneText, `${news} new message${news > 1 ? 's' : ''}`);
  }

  /** A different game: nothing left over from the last one. */
  reset() { this.shown = null; this.bannerNode.classList.remove('on'); this.delta.className = 'delta'; this.toasts.replaceChildren(); }

  /** no: why E won't do anything here. main/alt: labels for E and F. plant: state.plantInfo() for the pot being looked at. */
  setPrompt({ main, alt, plant, no } = {}) {
    this.prompt.classList.toggle('on', !!(main || alt || plant || no));
    this.noText.hidden = !no || !!main;
    if (no) this.set(this.noText, no);
    this.cross.classList.toggle('on', !!(main || alt));
    this.promptKey.hidden = !main;
    this.alt.hidden = !alt;
    this.plant.hidden = !plant;
    if (main) this.set(this.promptText, main);
    if (alt) this.set(this.altText, alt);
    if (!plant) return;
    this.set(this.pName, plant.empty ? 'Empty pot' : plant.name);
    this.set(this.pStage, plant.empty ? '' : plant.mature ? 'Mature' : `${plant.stageName}, ${plant.left}s left`);
    this.set(this.pStatus, plant.status);
    const h = !plant.empty && !plant.mature && plant.help;
    this.set(this.pHelp, h ? [h.barrel && `Barrel: stays wet ${GEAR.barrel.wet}× as long.`, h.fan && `Breeze: grows ${Math.round((GEAR.fan.grow - 1) * 100)}% faster, dries quicker.`].filter(Boolean).join(' ') : '');
    this.pHelp.hidden = !this.pHelp.textContent;
    this.plant.dataset.need = plant.need ?? '';
    this.pBars.hidden = plant.empty;
    this.growBar.style.width = `${(plant.progress ?? 0) * 100}%`;
    this.waterBar.style.width = `${(plant.water ?? 0) * 100}%`;
  }

  /** Instructions while carrying furniture. null hides them. */
  setCarry(a) {
    this.carry.classList.toggle('on', !!a);
    if (!a) { this.carryKey = ''; return; }
    const key = `${a.why}${a.type}${a.id}${a.tip}`;
    const { name, keep } = ITEMS[a.type];
    if (key === this.carryKey) return;
    this.carryKey = key;
    this.carry.replaceChildren(...[
      el('b', { className: a.ok ? '' : 'bad' }, a.why || a.tip || `${name} fits here`),
      el('span', {}, el('kbd', {}, 'E'), 'Put down'), a.type !== 'pot' && el('span', {}, el('kbd', {}, 'R'), 'Turn'),
      !(a.id && keep) && el('span', {}, el('kbd', {}, 'Q'), a.id ? 'Put away' : 'Cancel'), a.id && el('span', {}, el('kbd', {}, 'F'), 'Leave it'),
    ].filter(Boolean));
  }

  /** Big news, across the middle for a few seconds. */
  banner(title, text) {
    this.bannerHead.textContent = title; this.bannerText.textContent = text;
    this.bannerNode.classList.remove('on'); void this.bannerNode.offsetWidth; this.bannerNode.classList.add('on');
  }

  toast(text, tone = '', ms = 2600) {
    // Said it already and it's still up: say it again in the same place instead of stacking copies
    for (const old of this.toasts.children) if (old.textContent === text) old.remove();
    const t = el(`div.toast${tone ? `.${tone}` : ''}`, {}, text);
    this.toasts.append(t);
    while (this.toasts.children.length > 3) this.toasts.firstChild.remove();
    setTimeout(() => t.classList.add('out'), ms);
    setTimeout(() => t.remove(), ms + 400);
  }
}
