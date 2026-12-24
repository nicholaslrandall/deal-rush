// Runs many bot-only games and checks the rules engine never breaks or loses cards.
const { Game } = require('../game'); const { botMove, choosePay, LEVELS } = require('../bot');
let wins = 0, stuck = 0; const errs = {};
for (let n = 0; n < 500; n++) {
  const np = 2 + n % 4; const g = new Game(Array.from({ length: np }, (_, i) => ({ id: 'p' + i, name: 'P' + i, bot: true })));
  let steps = 0;
  while (g.phase !== 'over' && steps < 5000) {
    const ask = g.waiting(), w = ask[Math.floor(Math.random() * ask.length)]; const e = g.act(w, botMove(g, w, LEVELS[(n + +w.slice(1)) % 3]));
    if (e) { errs[e] = (errs[e] || 0) + 1; g.act(w, g.pending ? (g.pendingFor(w).stage === 'pay' ? { type: 'pay', cards: choosePay(g, g.P(w), g.pending.amount) } : { type: 'respond' }) : { type: 'end' }); }
    steps++;
    const cnt = g.deck.length + g.discard.length + g.players.reduce((s, p) => s + p.hand.length + p.bank.length + Object.values(p.sets).reduce((a, x) => a + x.cards.length + (x.house ? 1 : 0) + (x.hotel ? 1 : 0), 0), 0);
    if (cnt !== 106) throw new Error('card count ' + cnt);
  }
  g.phase === 'over' ? wins++ : stuck++;
}
console.log({ wins, stuck, errs });
