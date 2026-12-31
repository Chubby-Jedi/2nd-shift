// Undo and redo for the layout. Each step remembers where things stood before and after, and nothing else,
// so undoing a move never touches money, plants or anything that happened in between.
import { ITEMS } from './grid.js';
import { isEmpty } from './storage.js';

const KEEP = 60;
const no = (reason) => ({ ok: false, reason });
const spot = ({ type, x, z, rot }) => ({ type, x, z, rot });

export class History {
  constructor(state) { this.state = state; this.clear(); }

  clear() { this.past = []; this.future = []; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  /** Run a change to the layout and remember what it did. */
  record(change) {
    const look = () => new Map(this.state.placed.map((p) => [p.id, spot(p)]));
    const before = look();
    change();
    const after = look();
    const step = [];
    for (const id of new Set([...before.keys(), ...after.keys()])) {
      const [a, b] = [before.get(id) ?? null, after.get(id) ?? null];
      if (JSON.stringify(a) !== JSON.stringify(b)) step.push({ id, before: a, after: b });
    }
    if (!step.length) return;
    this.past.push({ home: this.state.data.home, step });
    if (this.past.length > KEEP) this.past.shift();
    this.future = [];
  }

  step(way) {
    const { state } = this;
    const [from, to] = way === 'undo' ? [this.past, this.future] : [this.future, this.past];
    const entry = from.at(-1);
    if (!entry) return no(`Nothing to ${way}.`);
    if (entry.home !== state.data.home) return no('That was at another property.');
    const [was, goal] = way === 'undo' ? ['after', 'before'] : ['before', 'after'];
    // Check everything first, so it either happens completely or not at all
    for (const s of entry.step) {
      const item = state.item(s.id);
      if (!!item !== !!s[was]) return no(`Can't ${way} that any more.`);
      if (!s[goal] && item.type === 'cabinet' && !isEmpty(state.data)) return no('There are things in the cabinet now.');
      if (!s[goal] && item.plant) return no('Something is growing in it now.');
      if (!s[was] && state.stock(s[goal].type) < 1) return no(`The ${ITEMS[s[goal].type].name.toLowerCase()} isn't in storage any more.`);
    }
    for (const s of entry.step) {
      if (!s[goal]) { state.placed = state.placed.filter((p) => p.id !== s.id); state.addStock(s[was].type, 1); }
      else if (!s[was]) { state.addStock(s[goal].type, -1); state.placed.push({ id: s.id, ...s[goal], ...(s[goal].type === 'pot' && { plant: null }) }); }
      else Object.assign(state.item(s.id), s[goal]);
    }
    from.pop();
    to.push(entry);
    state.changed('layout'); state.changed();
    const main = entry.step[0];
    return { ok: true, type: (main.after ?? main.before).type };
  }
}
