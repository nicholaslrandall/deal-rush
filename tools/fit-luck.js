// Works out what each kind of card is worth from bot games, for WEIGHTS in luck.js, then checks the result on new games.
// Run: node tools/fit-luck.js   (about 30 seconds)
const { Game } = require('../game'), { botMove, choosePay } = require('../bot'), { KINDS, features, chances } = require('../luck');
function play(levels) {
  const g = new Game(levels.map((_, i) => ({ id: 'p' + i, name: 'P' + i, bot: true })));
  while (g.phase !== 'over') {
    const w = g.waiting()[0], pd = g.pendingFor(w);
    if (g.act(w, botMove(g, w, levels[+w.slice(1)]))) g.act(w, pd ? (pd.stage === 'pay' ? { type: 'pay', cards: choosePay(g, g.P(w), pd.amount) } : { type: 'respond' }) : { type: 'end' });
  }
  return { x: g.players.map(p => features(p.dealt)), y: g.players.findIndex(p => p.id === g.winner) };
}
const train = Array.from({ length: 16000 }, (_, i) => play(Array(2 + i % 4).fill('normal')));
const w = KINDS.map(() => 0);
for (let it = 0; it < 200; it++) {
  const step = w.map(x => -x * 1e-4);
  for (const { x, y } of train) { const p = chances(x, w); x.forEach((v, j) => { const d = ((j === y) - p[j]) / train.length; for (let i = 0; i < v.length; i++) step[i] += d * v[i]; }); }
  for (let i = 0; i < w.length; i++) w[i] += .5 * step[i];
}
console.log('const WEIGHTS = [' + w.map(x => +x.toFixed(2)).join(', ') + '];\n' + KINDS.map((k, i) => `${k} ${w[i].toFixed(2)}`).join(', '));
// one stronger bot per table: it should win more than its deal says, while its deal stays average
for (const n of [2, 3, 4, 5]) {
  let best = 0, won = 0, said = 0; const N = 4000, bins = Array.from({ length: 5 }, () => [0, 0, 0]);
  for (let i = 0; i < N; i++) {
    const s = i % n, a = play(Array(n).fill('normal')), p = chances(a.x, w); best += p.indexOf(Math.max(...p)) === a.y;
    p.forEach((q, j) => { const b = bins[Math.min(4, Math.floor(q * 5))]; b[0]++; b[1] += q; b[2] += j === a.y; });
    const h = play(Array.from({ length: n }, (_, j) => j === s ? 'hard' : 'normal')); won += h.y === s; said += chances(h.x, w)[s];
  }
  const pc = x => (100 * x).toFixed(0) + '%';
  console.log(`${n} players (even = ${pc(1 / n)}): best deal won ${pc(best / N)}; strong bot won ${pc(won / N)}, deal said ${pc(said / N)}; predicted/actual ${bins.filter(b => b[0] > 50).map(b => pc(b[1] / b[0]) + '/' + pc(b[2] / b[0])).join(' ')}`);
}
