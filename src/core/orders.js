// Phone orders: who texts, what they want, and what happens when you turn up or don't. Pure rules, no rendering.
import { CLIENTS, ORDERS, RANKS, STRAINS, STRAIN_IDS, CRISP_BONUS } from '../config.js';

const no = (reason) => ({ ok: false, reason });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const newOrders = () => ({ list: [], next: 5, nextId: 1 }); // list: offers and accepted orders
export const newClients = () => Object.fromEntries(Object.keys(CLIENTS).map((id) => [id, { hearts: 0, done: 0, missed: 0 }]));

export function rankOf(rep) {
  let i = 0;
  while (i < RANKS.length - 1 && rep >= RANKS[i + 1].at) i++;
  return i;
}

export class OrderBook {
  constructor(state) { this.state = state; }

  get book() { return this.state.data.orders; }
  get offers() { return this.book.list.filter((o) => !o.taken); }
  get active() { return this.book.list.filter((o) => o.taken); }
  get rank() { return rankOf(this.state.data.rep); }
  get calls() { return RANKS[this.rank].calls; }
  find(id) { return this.book.list.find((o) => o.id === id); }
  knows(client) { return this.rank >= CLIENTS[client].rank; }

  /** Nobody texts until you've grown something once. */
  get open() { return this.state.data.stats.harvested > 0; }

  tick(dt) {
    if (!this.open) return;
    const missed = [];
    for (const o of this.book.list) { o.left -= dt; if (o.left <= 0 && o.taken) missed.push(o); }
    const before = this.book.list.length;
    this.book.list = this.book.list.filter((o) => o.left > 0);
    for (const o of missed) this.let(o);
    this.book.next -= dt;
    let fresh = null;
    if (this.book.next <= 0) { this.book.next = RANKS[this.rank].every; fresh = this.offer(); }
    if (missed.length) { this.state.news = missed[0]; this.state.changed('missed'); }
    if (fresh) { this.state.news = fresh; this.state.changed('text'); }
    if (missed.length || fresh || this.book.list.length !== before) this.state.changed();
  }

  /** You said you'd come, and you didn't. */
  let(o) {
    const c = this.state.data.clients[o.who];
    c.missed++;
    c.hearts = Math.max(0, c.hearts - 1);
    this.state.data.rep = Math.max(0, this.state.data.rep - ORDERS.repMissed);
  }

  /** Someone new texts, unless everyone you know already has or there are plenty waiting. */
  offer() {
    const { rng, data } = this.state;
    if (this.offers.length >= this.calls + 1) return null;
    const pick = (list) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
    const free = Object.keys(CLIENTS).filter((id) => this.knows(id) && !this.book.list.some((o) => o.who === id));
    if (!free.length) return null;
    const who = pick(free);
    const def = CLIENTS[who];
    const grown = STRAIN_IDS.filter((s) => data.tried[s]);
    const liked = def.likes.filter((s) => grown.includes(s));
    const strain = pick(liked.length ? liked : grown.length ? grown : ['porch']);
    const [lo, hi] = def.bags;
    const first = data.stats.delivered === 0;
    const qty = first ? 2 : lo + Math.floor(rng() * (hi - lo + 1)) + Math.floor(data.clients[who].hearts / 2);
    const crisp = !!def.crisp;
    const o = {
      id: this.book.nextId++, who, strain, qty, crisp, unit: this.unit(who, strain), taken: false, left: ORDERS.waits,
      time: Math.round((ORDERS.base + STRAINS[strain].seconds * ORDERS.perGrowth) * (def.hurry ?? 1)),
      line: Math.min(def.asks.length - 1, Math.floor(rng() * def.asks.length)), more: !first && rng() < ORDERS.moreChance,
    };
    this.book.list.push(o);
    return o;
  }

  unit(who, strain) { const c = CLIENTS[who]; return Math.round(STRAINS[strain].price * (c.crisp ? CRISP_BONUS : 1) * c.pays); }

  accept(id) {
    const o = this.find(id);
    if (!o) return no('Too late. They asked someone else.');
    if (o.taken) return no('You already said yes.');
    if (this.active.length >= this.calls) return no(this.calls === 1 ? 'Finish the order you have first.' : `You can only juggle ${this.calls} orders at once.`);
    o.taken = true;
    o.left = o.time;
    this.state.changed();
    return { ok: true, order: o };
  }

  /** Saying no to a text costs nothing. Backing out of a yes counts as not showing up. */
  drop(id) {
    const o = this.find(id);
    if (!o) return no('That one is gone.');
    this.book.list = this.book.list.filter((x) => x !== o);
    if (o.taken) this.let(o);
    this.state.changed();
    return { ok: true };
  }

  /** How many bags you're carrying that would do for this order. */
  carrying(o) { const b = this.state.data.bags[o.strain]; return o.crisp ? b.crisp : b.crisp + b.plain; }
  ready(o) { return this.carrying(o) >= o.qty; }
  /** Orders you could hand over right now, most urgent first. */
  get deliverable() { return this.active.filter((o) => this.ready(o)).sort((a, b) => a.left - b.left); }

  /** Bags spoken for by orders you accepted, so nobody sells them to Dez by accident. */
  get promised() {
    const out = Object.fromEntries(STRAIN_IDS.map((s) => [s, { crisp: 0, plain: 0 }]));
    for (const o of [...this.active].sort((a, b) => b.crisp - a.crisp)) {
      const have = this.state.data.bags[o.strain];
      const p = out[o.strain];
      const plain = o.crisp ? 0 : clamp(o.qty, 0, have.plain - p.plain);
      p.plain += plain;
      p.crisp += clamp(o.qty - plain, 0, have.crisp - p.crisp);
    }
    return out;
  }

  /** What they'd pay if you handed it over now. more: they asked for an extra bag and you have one. */
  bill(o, more = false) {
    const n = o.qty + (more ? 1 : 0);
    const have = this.state.data.bags[o.strain];
    const plain = o.crisp ? 0 : Math.min(n, have.plain); // the plain ones go first, they're worth less elsewhere
    const crisp = n - plain;
    if (crisp > have.crisp) return no(`You need ${n} ${o.crisp ? 'Crisp ' : ''}${STRAINS[o.strain].name}.`);
    const line = (grade, qty) => ({ strain: o.strain, grade, craved: false, qty, unit: o.unit, total: qty * o.unit });
    const lines = [line('crisp', crisp), line('plain', plain)].filter((l) => l.qty);
    const goods = n * o.unit;
    const quick = o.left >= o.time * ORDERS.quick ? Math.round(goods * ORDERS.quickTip) : 0;
    const { hearts } = this.state.data.clients[o.who];
    const regular = Math.round(goods * ORDERS.heartTip * hearts);
    return { ok: true, lines, count: n, quick, regular, total: goods + quick + regular, rep: n * ORDERS.repBag + ORDERS.repTrip };
  }

  /** Hand it over. The order is gone the moment this succeeds, so it can only ever pay once. */
  deliver(id, more = false, agreed = null) {
    const o = this.find(id);
    if (!o?.taken) return no('No such order.');
    if (more && !o.more) return no("They didn't ask for more.");
    let b = this.bill(o, more);
    if (!b.ok) return b;
    if (agreed?.ok && agreed.count === b.count) b = { ...agreed, lines: b.lines };
    const d = this.state.data;
    for (const l of b.lines) d.bags[l.strain][l.grade] -= l.qty;
    d.money += b.total;
    d.stats.sold += b.count;
    d.stats.earned += b.total;
    d.stats.delivered++;
    const c = d.clients[o.who];
    c.done++;
    c.hearts = Math.min(ORDERS.hearts, c.hearts + 1);
    this.book.list = this.book.list.filter((x) => x !== o);
    this.gain(b.rep);
    this.state.changed();
    return { ...b, who: o.who, balance: d.money };
  }

  gain(n) {
    const was = this.rank;
    this.state.data.rep += n;
    if (this.rank > was) this.state.changed('rank');
  }
}

/** Orders from a save, with anything that makes no sense left out. */
export function readOrders(raw, d) {
  const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
  d.rep = int(raw.rep, 0, 1e9) ?? Math.min(RANKS.at(-2).at, d.stats.sold); // a save from before reputation starts with what it earned
  for (const [id, c] of Object.entries(d.clients)) {
    const r = raw.clients?.[id];
    for (const k of ['done', 'missed']) c[k] = int(r?.[k], 0, 1e9) ?? 0;
    c.hearts = int(r?.hearts, 0, ORDERS.hearts) ?? 0;
  }
  const seen = new Set();
  for (const o of Array.isArray(raw.orders?.list) ? raw.orders.list : []) {
    const def = Object.hasOwn(CLIENTS, o?.who ?? '') && CLIENTS[o.who];
    if (!def || seen.has(o.who) || !Object.hasOwn(STRAINS, o.strain ?? '') || !int(o.qty, 1, def.bags[1] + ORDERS.hearts) || !(o.left > 0) || !(o.time > 0)) continue;
    seen.add(o.who);
    const time = Math.min(o.time, 3600);
    d.orders.list.push({ id: d.orders.nextId++, who: o.who, strain: o.strain, qty: o.qty, crisp: !!def.crisp, unit: Math.round(STRAINS[o.strain].price * (def.crisp ? CRISP_BONUS : 1) * def.pays),
      taken: !!o.taken, left: Math.min(o.left, o.taken ? time : ORDERS.waits), time, line: int(o.line, 0, def.asks.length - 1) ?? 0, more: !!o.more });
  }
  d.orders.next = clamp(Number.isFinite(raw.orders?.next) ? raw.orders.next : 15, 0, RANKS[0].every);
}
