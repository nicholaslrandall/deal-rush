// Pass 2: everyone hands 2 cards to one side before the first turn, left one game and right the next. Also checks the luck score that watches every draw.
// Run: node test/pass.test.js
const assert = require('node:assert/strict'), { spawn } = require('node:child_process'), path = require('node:path'), WebSocket = require('ws');
const { Game, buildDeck } = require('../game'), { botMove, LEVELS } = require('../bot'), { chances, luckyWins, story, moments } = require('../odds');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`), total = o => Object.values(o).reduce((a, b) => a + b, 0), ids = h => h.map(c => c.id);

for (const side of ['left', 'right']) for (const n of [2, 3, 5]) { // the cards move that way, all at once, and nothing is lost
  const g = new Game(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), { pass: side }), first = g.cur.id;
  assert.equal(g.waiting().length, n); assert.ok(g.players.every(p => p.hand.length === 5));
  const had = g.players.map(p => ids(p.hand)), give = had.map(h => h.slice(1, 3));
  assert.ok(g.act(first, { type: 'end' }), 'no turns before the pass');
  for (const bad of [give[0].slice(1), [give[0][0], give[0][0]], [...give[0], had[0][0]], [...give[0].slice(1), had[1][0]], null]) assert.ok(g.act('p0', { type: 'pass', cards: bad }));
  assert.equal(g.act('p0', { type: 'pass', cards: give[0] }), null); assert.ok(g.act('p0', { type: 'pass', cards: give[0] }), 'no second pick');
  assert.deepEqual(ids(g.view('p0').hand), [had[0][0], had[0][3], had[0][4]]); assert.equal(g.view('p0').passTo, side); assert.equal(g.view('p1').hand.length, 5, 'nobody gets cards early'); assert.equal(g.view('p1').got, null);
  assert.ok(!JSON.stringify(g.view('p1')).includes('passes'), 'picks stay secret');
  Object.setPrototypeOf(Object.assign(g, JSON.parse(JSON.stringify(g))), Game.prototype); // a server restart in the middle
  for (let i = 1; i < n; i++) assert.equal(g.act('p' + i, { type: 'pass', cards: give[i] }), null);
  assert.equal(g.phase, 'play'); assert.equal(g.cur.id, first); assert.deepEqual(g.waiting(), [first]);
  g.players.forEach((p, i) => { const from = (i + (side === 'left' ? n - 1 : 1)) % n; assert.deepEqual(ids(p.hand).slice(0, 5), [had[i][0], had[i][3], had[i][4], ...give[from]]); assert.deepEqual(g.view(p.id).got, { from: 'p' + from, cards: give[from] }); });
  assert.equal(new Set([...g.deck, ...g.players.flatMap(p => p.hand)].map(c => c.id)).size, buildDeck().length);
}
assert.equal(new Game([{ id: 'a' }, { id: 'b' }]).phase, 'play', 'off unless asked for');

for (const pass of ['left', 'right', false]) for (const level of LEVELS) { // whole games with every bot level: luck adds up, stays hidden
  const g = new Game(['a', 'b', 'c'].map(id => ({ id, name: id, bot: true })), { pass, track: true });
  for (let n = 0; g.phase !== 'over' && n < 5000; n++) {
    const w = g.waiting()[0], pd = g.pendingFor(w); if (n % 9 === 0) { near(total(luckyWins(g)), 1); assert.equal(story(g), null, 'no story before the end'); assert.ok(!/odds|luck|moments/.test(JSON.stringify(g.view(w)))); }
    if (g.act(w, botMove(g, w, level))) g.act(w, pd ? (pd.stage === 'pay' ? { type: 'pay', cards: g.payable(g.P(w)).map(c => c.id) } : { type: 'respond' }) : { type: 'end' });
  }
  assert.equal(g.phase, 'over'); near(total(luckyWins(g)), 1); assert.ok(Object.values(luckyWins(g)).every(Number.isFinite)); assert.ok(g.odds.run.length > 3);
  const { parts, log, cards } = story(g), lucky = luckyWins(g); assert.ok(moments(g).length && moments(g).length <= 10);
  if (log.length < 900) g.players.forEach((p, i) => assert.ok(Math.abs(100 / 3 + log.reduce((s, e) => s + e.d[i], 0) - (p.id === g.winner ? 100 : 0)) < 1, 'the log adds up to the result'));
  assert.equal(log[0].how, 'deal'); assert.equal(log[1].how, pass ? 'pass' : 'draw'); assert.ok(log.every(e => [...(e.c || []), ...(e.x || []).map(x => x[1])].every(id => cards[id])));
  if (log.length < 900) assert.ok(log.filter(e => ['prop', 'bank', 'play'].includes(e.how)).length + log.reduce((s, e) => s + (e.x || []).length, 0) === g.seq, 'every card played is in the log');
  assert.ok(log.filter(e => e.how === 'draw').every(e => e.y.length === e.c.length && Math.abs(e.w.reduce((a, x) => a + x, 0) - e.d[e.by]) < .05), 'the cards of a draw add up to the draw');
  for (const p of g.players) { // an even share plus every part is exactly how it ended, and the luck parts are the luck score
    const q = parts[p.id]; assert.ok(Math.abs(100 / 3 + total(q) - (p.id === g.winner ? 100 : 0)) < 1e-6); assert.ok(Math.abs(q.cards + q.draws - 100 * (lucky[p.id] - 1 / 3)) < 1e-6);
    if (!pass) near(q.pass, 0);
  }
}
{ // a game that was already running when the parts were added still finishes and gets its luck score, just no story
  const g = new Game(['a', 'b'].map(id => ({ id, name: id, bot: true })), { track: true }); delete g.odds.v;
  for (let n = 0; g.phase !== 'over' && n < 3000; n++) { const w = g.waiting()[0]; if (g.act(w, botMove(g, w, 'normal'))) break; }
  near(total(luckyWins(g)), 1); assert.equal(story(g), null);
}
{ // a Heist is worth a lot when it takes the winning set, little when there is nothing to take, and less into a Nope!
  const deck = buildDeck(), find = f => deck.find(f), heist = find(c => c.action === 'dealbreaker'), nope = find(c => c.action === 'nope'), cash = find(c => c.type === 'money');
  const odds = (card, theirSet, theirCard = cash) => {
    const g = new Game(['a', 'b', 'c'].map(id => ({ id, name: id }))), [a, b] = g.players, lay = (p, c) => deck.filter(x => x.type === 'prop' && x.colors[0] === c).forEach(x => g.place(p, { ...x }, c));
    lay(a, 'brown'); lay(a, 'utility'); if (theirSet) lay(b, 'darkblue');
    g.players.forEach(p => { p.hand = [cash]; }); a.hand = [card]; b.hand = [theirCard]; g.turn = 0; g.turnNo = 15; g.playsLeft = 3; g.deck = deck.slice(0, 60);
    return chances(g)[0];
  };
  assert.ok(odds(heist, true) > .85); assert.ok(odds(heist, true) - odds(cash, true) > odds(heist, false) - odds(cash, false)); /* played out the gap is about 3 times as big; the model still gives an idle Heist too much */ assert.ok(odds(heist, true, nope) < odds(heist, true));
}

const PORT = 3195, srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, TEST_FAST_BOTS: '1', NEXUS_URL: '', NEXUS_KEY: '', SNAP_KEY: '', RENDER: '' }, stdio: ['ignore', 'pipe', 'inherit'] });
const end = e => { srv.kill(); if (e) { console.error(e); process.exit(1); } console.log('pass test passed'); process.exit(0); };
setTimeout(() => end('timed out'), 40000);
srv.stdout.once('data', () => { // over the wire: the setting, the bots passing, a full game, and the next one passing the other way
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`), send = m => ws.send(JSON.stringify(m)); let id, step = 0;
  ws.on('open', () => send({ t: 'create', name: 'T', bots: 2 }));
  ws.on('message', raw => {
    try {
      const m = JSON.parse(raw); if (m.t === 'joined') { id = m.id; return send({ t: 'settings', pass: true }); } if (m.t !== 'state') return;
      if (!m.game) { if (m.room.settings.pass === true && !step) { step = 1; send({ t: 'start' }); } return; }
      if (step === 4) { if (m.game.winner) return; assert.equal(m.game.phase, 'pass'); assert.equal(m.game.passTo, 'right'); return end(); }
      if (step === 1) { assert.equal(m.game.phase, 'pass'); assert.equal(m.game.passTo, 'left'); assert.equal(m.game.needs, id); assert.ok(m.game.deadline); step = 2; return send({ t: 'act', move: { type: 'pass', cards: ids(m.game.hand).slice(0, 2) } }); }
      if (step === 2 && m.game.phase === 'play') { assert.equal(m.game.got.cards.length, 2); step = 3; return send({ t: 'autoplay', id }); }
      if (!m.game.winner) return assert.equal(m.room.story, null); near(total(m.room.deal), 1); assert.equal(Object.keys(m.room.story.parts).length, 3); step = 4; send({ t: 'ready' });
    } catch (e) { end(e); }
  });
});
