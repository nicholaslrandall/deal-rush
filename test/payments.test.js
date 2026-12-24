// Every rent bill and payment follows the rules: rent matches the ladder (x2 with Double Up, +3 house, +4 hotel),
// payers hand over at least what they owe (or everything they have), and value moves 1:1 from payer to receiver.
const assert = require('assert');
const { Game, COLORS, sum } = require('../game'); const { botMove, choosePay, LEVELS } = require('../bot');
const worth = (g, p) => sum(g.payable(p));
function ladder(p, c) {
  const g = p.sets[c]; if (!g || !g.cards.length) return 0;
  let r = COLORS[c].rent[Math.min(g.cards.length, COLORS[c].size) - 1];
  if (g.cards.length >= COLORS[c].size && g.cards.some(x => !x.any)) { if (g.house) r += 3; if (g.hotel) r += 4; }
  return r;
}
const T = Game.prototype.transfer; let payments = 0, rents = 0;
Game.prototype.transfer = function (from, to, ids) {
  const pd = this.pending, wf = worth(this, from), wt = worth(this, to);
  const sel = this.payable(from).filter(c => ids.includes(c.id)), tot = sum(sel);
  assert.strictEqual(sel.length, ids.length, 'payer handed over a card they do not have');
  T.call(this, from, to, ids);
  assert.strictEqual(wf - worth(this, from), tot, 'payer lost a different amount than paid');
  assert.strictEqual(worth(this, to) - wt, tot, 'receiver gained a different amount than paid');
  if (pd && pd.kind === 'pay') { payments++; if (tot < pd.amount) assert.strictEqual(worth(this, from), 0, 'underpaid while still holding value'); }
};
for (let n = 0; n < 400; n++) {
  const g = new Game(Array.from({ length: 2 + n % 4 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, bot: true })));
  for (let steps = 0; g.phase !== 'over' && steps < 5000; steps++) {
    const w = g.needs(), m = botMove(g, w, LEVELS[(n + +w.slice(1)) % 3]);
    let want = null;
    if (!g.pending && m.type === 'play') { const c = g.P(w).hand.find(x => x.id === m.card); if (c && c.type === 'rent') want = ladder(g.P(w), m.color) * (m.double ? 2 : 1); }
    const e = g.act(w, m);
    if (e) g.act(w, g.pending ? (g.pendingFor(w).stage === 'pay' ? { type: 'pay', cards: choosePay(g, g.P(w), g.pending.amount) } : { type: 'respond' }) : { type: 'end' });
    else if (want !== null) { rents++; const s = g.log.slice(-12).map(x => x.s).reverse().find(x => /charged \d+M rent/.test(x)); assert.strictEqual(+s.match(/charged (\d+)M/)[1], want, 'rent amount wrong: ' + s); }
  }
}
Game.prototype.transfer = T;
assert(rents > 1000 && payments > 3000);
console.log(`payments ok: ${rents} rent bills, ${payments} payments checked`);
