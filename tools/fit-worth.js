// Works out WORTH in odds.js: how much each kind of card moves your win chance on an average draw. Averages over whole bot games, so what is left is timing.
// Run: node tools/fit-worth.js 60   (seconds; prints one JSON line). Several runs can be averaged.
const { Game } = require('../game'), { botMove, choosePay } = require('../bot'), { kind, watch } = require('../odds');
const KINDS = ['cash1', 'cash3', 'cash10', 'prop', 'wild', 'wildany', 'dealbreaker', 'nope', 'sly', 'forced', 'debt', 'birthday', 'passgo', 'house', 'hotel', 'doublerent', 'rent', 'rentany'], K = KINDS.length;
const S = {}; for (const n of [2, 3, 4, 5]) S[n] = { A: Array.from({ length: K }, () => Array(K).fill(0)), b: Array(K).fill(0), n: 0 };
watch.own = (n, got, sure, pool, need, d) => {
  const x = Array(K).fill(0); for (const c of got) x[KINDS.indexOf(kind(c))]++; for (const c of sure) x[KINDS.indexOf(kind(c))]--; for (const c of pool) x[KINDS.indexOf(kind(c))] -= need / pool.length;
  const s = S[n]; s.n++; for (let i = 0; i < K; i++) if (x[i]) { s.b[i] += x[i] * d; for (let j = 0; j < K; j++) s.A[i][j] += x[i] * x[j]; }
};
for (let i = 0, end = Date.now() + (+process.argv[2] || 60) * 1000; Date.now() < end; i++) {
  const l = Array.from({ length: 2 + i % 4 }, () => Math.random() < .5 ? 'hard' : 'normal'), g = new Game(l.map((_, j) => ({ id: 'p' + j, name: 'P' + j, bot: true })), { track: true });
  while (g.phase !== 'over') { const w = g.waiting()[0], pd = g.pendingFor(w); if (g.act(w, botMove(g, w, l[+w.slice(1)]))) g.act(w, pd ? (pd.stage === 'pay' ? { type: 'pay', cards: choosePay(g, g.P(w), pd.amount) } : { type: 'respond' }) : { type: 'end' }); }
}
const solve = ({ A, b }) => { // least squares with a light pull to zero (the kinds always add up to the same count)
  const M = A.map((r, i) => [...r.map((v, j) => v + (i === j ? 5 : 0)), b[i]]);
  for (let i = 0; i < K; i++) { for (let k = i + 1; k < K; k++) { const f = M[k][i] / M[i][i]; for (let j = i; j <= K; j++) M[k][j] -= f * M[i][j]; } }
  const w = Array(K).fill(0); for (let i = K - 1; i >= 0; i--) w[i] = (M[i][K] - w.reduce((s, v, j) => j > i ? s + v * M[i][j] : s, 0)) / M[i][i]; return w;
};
console.log(JSON.stringify(Object.fromEntries(Object.entries(S).map(([n, s]) => [n, Object.fromEntries(solve(s).map((v, i) => [KINDS[i], +v.toFixed(3)]))]))));
console.error(Object.entries(S).map(([n, s]) => n + ' players: ' + s.n + ' draws').join(', '));
