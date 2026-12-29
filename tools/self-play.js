// Step 1 of 2 for odds-model.json: bots that weigh every move (brain.js) play each other. Saves snapshots of the table and who won.
//   node tools/self-play.js play <out> <seconds> <seed> [model.json]     several at once with different seeds; without a model the ordinary bots play
//   node tools/self-play.js match <model.json> <hard|other.json> <seconds> [players]     one of the first against a table of the second
// Then tools/fit-model.py, and again from the start with the new model. Each round learns from better play.
const fs = require('fs'), { Game, buildDeck, COLORS, ALL } = require('../game'), { botMove, choosePay } = require('../bot'), { Brain, moves, copy, settle, ownRow, allRows, kind } = require('../brain');
const load = f => new Brain(JSON.parse(fs.readFileSync(f)));
// what the trained player does; `temp` adds some variety so it sees more kinds of tables
function choose(b, g, pid, temp = 0) {
  const i = g.players.findIndex(p => p.id === pid), p = g.players[i], pd = g.pendingFor(pid);
  const pick = (list, v) => { const top = Math.max(...v); if (!temp) return list[v.indexOf(top)]; const w = v.map(x => x < 0 ? 0 : Math.exp((x - top) / temp)); let r = Math.random() * w.reduce((a, x) => a + x, 0); return list[Math.max(0, w.findIndex(x => (r -= x) <= 0))]; };
  if (pd && pd.stage === 'respond') return g.hasNope(p) ? pick([{ type: 'respond', nope: false }, { type: 'respond', nope: true }], b.answer(g, i)) : { type: 'respond', nope: false };
  if (pd) { // the sensible payments, plus a few random ones that cover the bill
    const ways = new Map(), add = ids => ways.set(ids.slice().sort().join(), { type: 'pay', cards: ids }), all = g.payable(p); add(botMove(g, pid, 'hard').cards); add(choosePay(g, p, pd.amount));
    for (let t = 0; t < 8; t++) {
      const order = all.map(c => [c, Math.random() * (p.bank.includes(c) ? 1 : 2)]).sort((x, y) => x[1] - y[1]).map(x => x[0]), pay = []; let sum = 0;
      for (const c of order) { if (sum >= pd.amount) break; pay.push(c); sum += c.value; }
      for (const c of pay.slice().sort((x, y) => y.value - x.value)) if (sum - c.value >= pd.amount) { pay.splice(pay.indexOf(c), 1); sum -= c.value; }
      add(pay.map(c => c.id));
    }
    const list = [...ways.values()]; return pick(list, list.map(m => { const c = copy(g, i); if (c.act(pid, m)) return -1; settle(c); return b.chance(c, i); }));
  }
  if (g.phase === 'discard') {
    const c = copy(g, i), out = [];
    for (let need = p.hand.length - 7; need > 0; need--) {
      const list = [...new Map(c.players[i].hand.map(x => [kind(x), x])).values()], left = x => { const d = copy(c, i); d.discard.push(d.takeHand(d.players[i], x.id)); return b.chance(d, i); };
      const x = pick(list, list.map(left)); out.push(x.id); c.discard.push(c.takeHand(c.players[i], x.id));
    }
    return { type: 'discard', cards: out };
  }
  if (g.phase === 'pass') return botMove(g, pid, 'hard');
  const list = moves(g, p).filter(m => m.type !== 'move' || (g.shifts || {})[g.turnNo] !== 3), m = pick(list, list.map(m => b.value(g, i, m, 2) - (m.type === 'move' ? .004 : 0)));
  if (m.type === 'move') g.shifts = { [g.turnNo]: ((g.shifts || {})[g.turnNo] || 0) + 1 };
  return m;
}
function play(g, seats, look) {
  for (let k = 0; g.phase !== 'over' && k < 6000; k++) {
    const who = g.waiting()[0], s = seats[g.players.findIndex(p => p.id === who)], pd = g.pendingFor(who);
    if (look && !g.pending && g.phase === 'play') look(g);
    if (g.act(who, typeof s === 'string' ? botMove(g, who, s) : choose(s.brain, g, who, s.temp))) g.act(who, pd ? pd.stage === 'pay' ? { type: 'pay', cards: choosePay(g, g.P(who), pd.amount) } : { type: 'respond' } : g.phase === 'discard' ? botMove(g, who, 'normal') : { type: 'end' });
  }
  return g.winner && g.turnNo < 60 * g.players.length ? g.players.findIndex(p => p.id === g.winner) : -1;
}
const table = n => new Game(Array.from({ length: n }, (_, j) => ({ id: 'p' + j, name: 'P' + j })));
// a random table from the middle of a game, so the model also learns spots that ordinary play rarely reaches (a Heist with nothing to take, a rich player with no sets)
function scatter(g) {
  const deck = buildDeck(); for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const pull = f => { const k = deck.findIndex(f); return k < 0 ? null : deck.splice(k, 1)[0]; }, upTo = n => Math.floor(Math.random() * (n + 1));
  for (const p of g.players) {
    p.hand = []; p.bank = []; p.sets = {};
    for (let k = [0, 0, 1, 1, 2][upTo(4)], tries = 0; k > 0 && tries < 20; tries++) { const c = ALL[upTo(ALL.length - 1)], size = COLORS[c].size, own = deck.filter(x => x.type === 'prop' && x.colors[0] === c); if (p.sets[c] || own.length < size) continue; for (let q = 0; q < size; q++) g.place(p, pull(x => x === own[q]), c); k--; }
    for (let k = upTo(5); k > 0; k--) { const x = pull(x => x.type === 'prop'), c = x && x.colors[0]; if (!x) break; if (g.completeColors(p).length === 2 && (p.sets[c] ? p.sets[c].cards.length : 0) + 1 >= COLORS[c].size) { deck.push(x); continue; } g.place(p, x, c); }
    for (let k = upTo(5); k > 0; k--) { const x = pull(x => x.type === 'money'); if (x) p.bank.push(x); }
  }
  for (const p of g.players) p.hand = deck.splice(0, 1 + upTo(6));
  if (Math.random() < .5) { const x = pull(x => x.action === 'dealbreaker'), p = g.players[upTo(g.players.length - 1)]; if (x) p.hand[0] = x; }
  g.discard = deck.splice(0, upTo(25)); g.deck = deck; g.turnNo = g.players.length * (2 + upTo(5)); g.turn = upTo(g.players.length - 1); g.playsLeft = 3; g.phase = 'play'; g.pending = null;
  return g;
}
module.exports = { choose, play, table, load };

if (require.main === module) {
  const [, , job, a, b, c, d] = process.argv, start = Date.now();
  if (job === 'match') {
    const seat = f => /\.json$/.test(f) ? { brain: load(f), temp: 0 } : f, one = seat(a), rest = seat(b), n = +d || 3; let won = 0, games = 0;
    while (Date.now() - start < c * 1000) { const s = games % n, w = play(table(n), Array.from({ length: n }, (_, j) => j === s ? one : rest)); if (w >= 0) { games++; won += w === s; } }
    console.log(`${a} against ${n - 1} ${b}: won ${(100 * won / games).toFixed(1)}% of ${games} (even is ${(100 / n).toFixed(1)}%, give or take ${(100 * Math.sqrt(.25 / games)).toFixed(1)})`);
  } else {
    const brain = d && load(d), own = [], ownInfo = [], all = [], allInfo = []; let id = +c * 1e7, games = 0;
    const seat = () => { const r = Math.random(); return brain && r < .85 ? { brain, temp: Math.random() < .5 ? .01 : .03 } : r < (brain ? .93 : .6) ? 'hard' : 'normal'; };
    while (Date.now() - start < b * 1000) {
      const n = [3, 2, 3, 4, 3, 5][games++ % 6], g = brain && Math.random() < .6 ? scatter(table(n)) : table(n), seen = [];
      const w = play(g, Array.from({ length: n }, seat), g => { if (Math.random() < (brain ? .5 : .14)) { const i = Math.random() < .5 ? g.turn : Math.floor(Math.random() * n); seen.push([g.turnNo / n, i, ownRow(g, i), allRows(g)]); } }); if (w < 0) continue; id++;
      for (const [round, i, o, rows] of seen) { own.push(Float32Array.from(o)); ownInfo.push(id, n, w === i ? 1 : 0, round); rows.forEach((r, j) => { all.push(Float32Array.from(r)); allInfo.push(id, n, w === j ? 1 : 0, round); }); }
    }
    const save = (f, rows) => { const h = fs.openSync(f, 'w'); for (let k = 0; k < rows.length; k += 5000) fs.writeSync(h, Buffer.concat(rows.slice(k, k + 5000).map(r => Buffer.from(r.buffer)))); fs.closeSync(h); }, info = (f, x) => fs.writeFileSync(f, Buffer.from(Float64Array.from(x).buffer));
    save(a + '.i', own); save(a + '.o', all); info(a + '.im', ownInfo); info(a + '.om', allInfo); console.log(a, games, 'games', own.length, 'rows');
  }
}
