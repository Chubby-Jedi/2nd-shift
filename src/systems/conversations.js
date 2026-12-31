// What each person says and what you can do about it.
import { STRAINS, STRAIN_IDS, CLIENTS, PLANT, SHIFT } from '../config.js';
import { formatClock } from '../core/state.js';

const pick = (list, n) => list[n % list.length];

export class Conversations {
  constructor(game) { this.game = game; this.count = { dez: 0, pilar: 0, vern: 0, door: 0, officer: 0 }; }

  talk(id) { this.count[id]++; this[id](); }

  bye(label = 'Leave') { return { label, act: () => this.game.closePanel() }; }

  pilar() {
    const g = this.game;
    const what = g.state.handout;
    if (what) {
      g.panels.dialog('Pilar', `You look like an overdue bill with shoes. Here's ${what === 'seed' ? 'a seed' : 'some baggies'}, on the house. Don't make it weird.`, [
        { label: what === 'seed' ? 'Take the free seed' : 'Take the free baggies', act: () => { g.state.takeHandout(); g.sound.play('collect'); g.panels.shop('We never speak of this.'); } }, this.bye(),
      ]);
      return;
    }
    g.panels.shop(pick(['Everything for the indoor gardener. The snacks are decorative.', 'Back again. The seeds missed you.', 'No bag. You are here to buy bags.'], this.count.pilar - 1));
  }

  customer(id, { idle, selling, full }) {
    const g = this.game;
    const { state } = g;
    const c = state.data.customers[id];
    const n = this.count[id] - 1;
    if (!c.appetite) g.panels.dialog(g.npcs[id].name, full, [this.bye()]);
    else if (state.bagTotal) g.panels.customer(id, pick(selling, n));
    else {
      const wants = `I'm after ${STRAINS[c.craving.strain].name}. ${c.craving.left} bags, and I'll pay extra.`;
      g.panels.dialog(g.npcs[id].name, `${pick(idle, n)} ${wants}`, [this.bye()]);
    }
  }

  dez() {
    this.customer('dez', {
      idle: ['Just got off my shift at the tire place.', 'No bags? Then this is just two adults standing near a basketball.', 'I only dribble. Shooting is a commitment.'],
      selling: ['There you are. What have you got?', 'My favorite small business.', 'Good timing. I just gave up on the free throws.'],
      full: "I'm stocked up. Give it a minute and I'll want more.",
    });
  }

  vern() {
    this.customer('vern', {
      idle: ['Forty years a night watchman. Never saw a thing. That was the job.', "Night Watch starts at nine. I trained half of them. The slow half.", 'Dez and I like different things. Check with both of us before you unload it all.'],
      selling: ['Ah. My medicine cabinet has legs.', 'Sit down. Or stand. I only have the one bench.', 'I pay cash. I also pay in stories, but nobody takes those.'],
      full: "Plenty for now. Come back in a bit, I'm not going anywhere. Obviously.",
    });
  }

  /** Night Watch. All talk, for now. */
  officer(npc) {
    this.game.panels.dialog(npc.name, pick([
      'Evening. Night Watch. We watch the night. So far it has not done anything.', 'Nice hoodie. Very hoodie.', 'If you see anything unusual, no you did not. The form is nine pages.',
      'I walk to the end of the street, then I walk back. They gave me a hat for it.', 'Shift ends at three. Yours too, by the look of you.'], this.count.officer++), [this.bye('Good night, officer')]);
  }

  // ---- Front doors ----
  /** The order you promised this door, if any. */
  promised(id) { return this.game.state.orders.active.find((o) => o.who === id); }

  doorLabel(id) {
    const c = CLIENTS[id];
    const o = this.promised(id);
    if (o && this.game.state.orders.ready(o)) return `Deliver to ${c.name}`;
    return this.game.state.orders.knows(id) ? `Buzz ${c.name}` : `Buzz the ${c.building}`;
  }

  door(id) {
    const g = this.game;
    const { orders } = g.state;
    const c = CLIENTS[id];
    const n = this.count.door++;
    const o = this.promised(id);
    if (!orders.knows(id)) { g.panels.dialog(`The ${c.building}`, pick(['It buzzes. Nobody here knows you.', 'A curtain moves. That is all you get.', 'The intercom says "wrong building" before you say anything.'], n), [this.bye()]); return; }
    if (!o) {
      const waiting = orders.offers.some((x) => x.who === id);
      g.panels.dialog(c.name, waiting ? '"I texted you. Answer the text. That is how texting works."' : pick(c.idle, n), [this.bye()]);
      return;
    }
    const what = `${o.qty} ${STRAINS[o.strain].name}`;
    if (!orders.ready(o)) { g.panels.dialog(c.name, `"${what}, we said. You have ${orders.carrying(o)}. I can count through a door."`, [this.bye('Be right back')]); return; }
    const icon = `bag:${o.strain}`;
    const bill = orders.bill(o);
    const extra = o.more && orders.bill(o, true);
    const pays = (b) => (b.quick + b.regular ? `$${b.total}, tip included` : `$${b.total}`);
    const line = extra?.ok ? '"There you are. Actually, could you spare one more?"' : bill.quick ? '"That was fast. Use the mail slot."' : '"There you are. Mail slot, please."';
    g.panels.dialog(c.name, line, [
      { label: `Hand over ${what}`, icon, note: pays(bill), act: () => g.deliver(o, false) },
      extra?.ok && { label: `Make it ${o.qty + 1}`, icon, note: pays(extra), act: () => g.deliver(o, true) },
      this.bye('Not yet'),
    ].filter(Boolean));
  }

  seeds(pot) {
    const g = this.game;
    const { state } = g;
    if (!state.seedTotal) { g.panels.dialog('Empty pot', 'You have no seeds. Pilar sells them at Mostly Open.', [this.bye('Okay')]); return; }
    g.panels.dialog('Plant a seed', 'Which one?', [
      ...STRAIN_IDS.filter((s) => state.data.seeds[s]).map((s) => ({ label: `${STRAINS[s].name} (${state.data.seeds[s]})`, icon: `seed:${s}`, note: `${STRAINS[s].seconds}s, gives ${PLANT.units}`, act: () => g.plant(pot, s) })),
      this.bye('Not now'),
    ]);
  }

  bed() {
    const g = this.game;
    const { shift } = g.state.data;
    const until = formatClock(SHIFT.start);
    g.panels.dialog('Your bed', `Call it a night? The next shift starts at ${until}. ${shift.xp ? `You have ${shift.xp} XP waiting, and it counts once you sleep.` : 'Plants only grow until their water runs out.'}`, [
      { label: `Sleep until ${until}`, note: shift.xp ? `+${shift.xp} XP` : '', act: () => g.sleep() }, this.bye('Stay up'),
    ]);
  }
}
