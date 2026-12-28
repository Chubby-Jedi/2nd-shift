// What each person says and what you can do about it.
import { JAR_PRICE, QUALITY, QUALITY_ORDER } from '../config.js';

const pick = (list, n) => list[n % list.length];

export class Conversations {
  constructor(game) { this.game = game; this.count = { dez: 0, pilar: 0, vern: 0 }; }

  talk(id) { this.count[id]++; this[id](); }

  bye(label = 'Leave') { return { label, act: () => this.game.closePanel() }; }

  pilar(line) {
    const g = this.game;
    const { state } = g;
    if (state.isStuck) {
      return g.panels.dialog('Pilar', "You look like an overdue bill with shoes. One jar, on the house. Don't make it weird.", [
        { label: 'Take the free jar', act: () => { state.takePityJar(); g.sound.play('collect'); this.pilar('We never speak of this.'); } }, this.bye(),
      ]);
    }
    const money = state.data.money;
    const max = Math.floor(money / JAR_PRICE);
    const buy = (n) => ({
      label: `Buy ${n} jar${n > 1 ? 's' : ''}`, note: `$${n * JAR_PRICE}`, disabled: n > max || n < 1,
      act: () => { if (state.buyJars(n).ok) { g.sound.play('cash'); this.pilar(pick(["Pleasure. Allegedly.", "I don't ask. You don't tell. We both sleep fine.", 'No bag. The bags are load-bearing.'], n + money)); } },
    });
    const choices = [buy(1), buy(2), buy(4)];
    if (max > 4) choices.push(buy(max));
    g.panels.dialog('Pilar', line ?? pick(['Welcome to Mostly Open. Jars are four bucks. The rest of the stock is decorative.', 'Back again. The jars missed you.', "We're out of everything except jars, somehow."], this.count.pilar - 1), [...choices, this.bye()]);
    return undefined;
  }

  dez(line) {
    const g = this.game;
    const { state } = g;
    const { hum } = state.data;
    if (!state.humTotal) {
      return g.panels.dialog('Dez', line ?? pick(["They put in those silent streetlights and now nobody on this block can sleep. Bring me jarred Hum and I'll pay cash.", 'No Hum? Then this is just two people standing near a basketball.', "I dribble for the noise. It's not the same."], this.count.dez - 1), [this.bye()]);
    }
    const sold = (r) => { g.sound.play('cash'); g.hud.toast(`+$${r.earned}`, 'gain'); this.dez(state.humTotal ? 'Keep it coming.' : pick(['Good stuff. Listen to that. Sounds like a fridge with dreams.', "That's rent for somebody. Not me, but somebody."], r.count)); };
    const total = QUALITY_ORDER.reduce((n, q) => n + hum[q] * state.priceOf(q), 0);
    const kinds = QUALITY_ORDER.filter((q) => hum[q]);
    const choices = [{ label: `Sell all ${state.humTotal}`, note: `$${total}`, act: () => sold(state.sellAll()) }];
    if (kinds.length > 1) for (const q of kinds) choices.push({ label: `Sell ${hum[q]} ${QUALITY[q].name}`, note: `$${hum[q] * state.priceOf(q)}`, act: () => sold(state.sell(q)) });
    g.panels.dialog('Dez', line ?? (state.isNight ? "It's too quiet out here. Night rate, 25% on top." : 'Ooh, you clink. Day rate now, but I pay 25% more after 8 PM.'), [...choices, this.bye()]);
    return undefined;
  }

  vern() {
    const g = this.game;
    const st = g.state.data.station;
    const lines = [
      'Forty years a night watchman. Never saw a thing. That was the job.',
      'When the needle swings, watch the band, not the needle. Works for tuning. Ruined my marriage.',
      'Resonant pays nearly three times what Flat does. Dead center, every time.',
      'Dez pays extra after eight. Loneliness has a surge price.',
      st.level === 0 ? 'Save up for that Twin-Horn. Double the jars for the same walk, and I respect anything that reduces walking.' : 'Heard your new machine from here. Felt it, too. Had to sit down. I was already sitting down.',
    ];
    g.panels.dialog('Vern', pick(lines, this.count.vern - 1), [{ label: 'Got any more advice?', act: () => this.talk('vern') }, this.bye()]);
  }

  bed() {
    const g = this.game;
    g.panels.dialog('Your bed', 'Sleep until 4:00 PM? The condenser keeps running while you\'re out.', [
      { label: 'Sleep until 4 PM', act: () => g.sleep() }, this.bye('Stay up'),
    ]);
  }
}
