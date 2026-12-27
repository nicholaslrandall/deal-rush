// Luck score: the deal is recorded, stays hidden during play, never counts Payday, and adds up on the room's scoreboard.
// Run: node test/luck.test.js
const assert = require('node:assert/strict'), { spawn } = require('node:child_process'), path = require('node:path'), WebSocket = require('ws');
const { Game, buildDeck } = require('../game'), { expectedWins } = require('../luck');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`), total = o => Object.values(o).reduce((a, b) => a + b, 0);
const table = () => new Game(['a', 'b', 'c'].map(id => ({ id, name: id })));

let g = table(); const me = g.cur;
assert.equal(me.dealt.length, 7); assert.deepEqual(me.dealt, me.hand.map(c => c.id));
assert.ok(!JSON.stringify(g.view('a')).includes('dealt'), 'the deal must stay hidden');
const payday = buildDeck().find(c => c.action === 'passgo'); me.hand.push(payday);
assert.equal(g.act(me.id, { type: 'play', card: payday.id }), null); assert.equal(me.dealt.length, 7, 'Payday draws are a choice');
g.playsLeft = 1; me.hand = [payday]; g.act(me.id, { type: 'play', card: payday.id });
assert.equal(g.cur.dealt.length, 7, 'the next player still gets their draw counted'); assert.equal(me.dealt.length, 7);
near(total(expectedWins(g)), 1);

const ids = f => buildDeck().filter(f).map(c => c.id); // strong cards beat weak ones, and equal deals are equal
g.players[0].dealt = ids(c => c.action === 'dealbreaker' || c.action === 'nope'); g.players[1].dealt = g.players[2].dealt = ids(c => c.type === 'money' && c.value === 1);
let x = expectedWins(g); assert.ok(x.a > .8); near(x.b, x.c);
delete g.players[0].dealt; assert.equal(expectedWins(g), null, 'a game started before this existed has no score');
const old = Object.assign(Object.create(Game.prototype), JSON.parse(JSON.stringify(g))); old.phase = 'play'; old.pending = null; for (let i = 0; i < 3; i++) old.next(); // and still plays

const PORT = 3194, srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, TEST_FAST_BOTS: '1', NEXUS_URL: '', NEXUS_KEY: '', SNAP_KEY: '', RENDER: '' }, stdio: ['ignore', 'pipe', 'ignore'] });
const end = e => { srv.kill(); if (e) { console.error(e); process.exit(1); } console.log('luck test passed'); process.exit(0); };
setTimeout(() => end('timed out'), 60000);
srv.stdout.once('data', () => {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`), send = m => ws.send(JSON.stringify(m)); let games = 0, reset = false;
  ws.on('open', () => send({ t: 'create', name: 'T', bots: 1, start: true }));
  ws.on('message', raw => {
    try {
      const m = JSON.parse(raw); if (m.t === 'joined') return send({ t: 'autoplay', id: m.id }); if (m.t !== 'state') return;
      if (reset) { assert.deepEqual(m.room.luck, {}); return end(); }
      if (!m.game.winner) return assert.equal(m.room.deal, null, 'no luck shown during play');
      if (m.room.games === games) return; games++;
      near(total(m.room.deal), 1);
      const t = Object.values(m.room.luck); assert.equal(t.length, 2); assert.ok(t.every(p => p.n === games));
      near(t.reduce((a, p) => a + p.x, 0), games); assert.equal(t.reduce((a, p) => a + p.w, 0), games);
      for (const [id, p] of Object.entries(m.room.luck)) assert.equal(p.w, m.room.wins[id] || 0);
      if (games < 2) { send({ t: 'rematch' }); send({ t: 'autoplay', id: m.room.host }); } else { reset = true; send({ t: 'resetScores' }); }
    } catch (e) { end(e); }
  });
});
