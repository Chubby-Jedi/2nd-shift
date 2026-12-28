// What each person says and what you can do about it.
import { STRAINS, STRAIN_IDS } from '../config.js';

const pick = (list, n) => list[n % list.length];

export class Conversations {
  constructor(game) { this.game = game; this.count = { dez: 0, pilar: 0, vern: 0 }; }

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
      idle: ['Forty years a night watchman. Never saw a thing. That was the job.', "A plant that never runs dry gives an extra bud. Same can't be said for me.", 'Dez and I like different things. Check with both of us before you unload it all.'],
      selling: ['Ah. My medicine cabinet has legs.', 'Sit down. Or stand. I only have the one bench.', 'I pay cash. I also pay in stories, but nobody takes those.'],
      full: "Plenty for now. Come back in a bit, I'm not going anywhere. Obviously.",
    });
  }

  seeds(pot) {
    const g = this.game;
    const { state } = g;
    if (!state.seedTotal) { g.panels.dialog('Empty pot', 'You have no seeds. Pilar sells them at Mostly Open.', [this.bye('Okay')]); return; }
    g.panels.dialog('Plant a seed', 'Pick one from your pockets.', [
      ...STRAIN_IDS.filter((s) => state.data.seeds[s]).map((s) => ({ label: `${STRAINS[s].name} (${state.data.seeds[s]})`, icon: `seed:${s}`, note: `${STRAINS[s].seconds}s, ${STRAINS[s].yield}+ buds`, act: () => g.plant(pot, s) })),
      this.bye('Not now'),
    ]);
  }

  bed() {
    const g = this.game;
    g.panels.dialog('Your bed', "Sleep until 4:00 PM? Customers will be hungry again, but plants only grow until their water runs out.", [
      { label: 'Sleep until 4 PM', act: () => g.sleep() }, this.bye('Stay up'),
    ]);
  }
}
