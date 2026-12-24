// Head-to-head bot games on the rules engine: Hard should beat Easy (and Normal should beat Easy).
// Run: node test/difficulty.test.js [games]
const { Game } = require('../game'); const { botMove, choosePay } = require('../bot');
const N = +process.argv[2] || 400;
function match(a, b, n) {
  const wins = { [a]: 0, [b]: 0 }, errs = {}; let stuck = 0;
  for (let i = 0; i < n; i++) {
    const lv = i % 2 ? [a, b] : [b, a]; // alternate seats
    const g = new Game(lv.map((l, k) => ({ id: 'p' + k, name: l, bot: true })));
    let steps = 0;
    while (g.phase !== 'over' && steps++ < 6000) {
      const w = g.needs(), l = lv[+w.slice(1)];
      const e = g.act(w, botMove(g, w, l));
      if (e) { errs[l + ': ' + e] = (errs[l + ': ' + e] || 0) + 1; g.act(w, g.pending ? (g.pendingFor(w).stage === 'pay' ? { type: 'pay', cards: choosePay(g, g.P(w), g.pending.amount) } : { type: 'respond' }) : { type: 'end' }); }
    }
    if (g.winner) wins[lv[+g.winner.slice(1)]]++; else stuck++;
  }
  return { wins, stuck, errs };
}
let ok = true;
for (const [a, b, min] of [['hard', 'easy', .6], ['normal', 'easy', .55], ['hard', 'normal', .52]]) {
  const r = match(a, b, N), rate = r.wins[a] / (r.wins[a] + r.wins[b]);
  const pass = rate >= min && r.stuck < N * .02;
  console.log(`${a} vs ${b}: ${(rate * 100).toFixed(1)}% (${r.wins[a]}-${r.wins[b]}, ${r.stuck} unfinished) ${pass ? 'ok' : 'FAIL (want ' + min * 100 + '%)'}`, Object.keys(r.errs).length ? r.errs : '');
  ok = ok && pass;
}
console.log(ok ? 'difficulty test passed' : 'difficulty test FAILED'); process.exit(ok ? 0 : 1);
