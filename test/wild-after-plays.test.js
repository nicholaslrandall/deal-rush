// After the third play you can still move a wild; the turn ends when you say so. Without a wild it ends by itself.
// Run: node test/wild-after-plays.test.js
const assert = require('node:assert/strict'), { Game, buildDeck } = require('../game'), { botMove } = require('../bot');
const deck = buildDeck(), cash = deck.filter(c => c.type === 'money').slice(0, 5), wild = deck.find(c => c.type === 'wild' && !c.any), [from, to] = wild.colors;
const table = withWild => { const g = new Game(['A', 'B'].map(n => ({ id: n, name: n }))), a = g.players[0]; g.turn = 0; g.phase = 'play'; g.playsLeft = 1; g.pending = null; a.sets = {}; a.hand = cash.slice(0, 2); if (withWild) g.place(a, wild, from); return g; };
const bank = g => g.act('A', { type: 'bank', card: g.players[0].hand[0].id });

let g = table(false); assert.ok(!bank(g)); assert.equal(g.cur.id, 'B', 'no wild: the turn ends by itself');
g = table(true); assert.ok(!bank(g)); assert.equal(g.cur.id, 'A', 'a wild on the table keeps the turn open'); assert.equal(g.playsLeft, 0);
assert.equal(bank(g), 'No plays left');
assert.ok(!g.act('A', { type: 'move', card: wild.id, color: to })); assert.ok(g.players[0].sets[to]); assert.equal(g.cur.id, 'A');
assert.ok(!g.act('A', { type: 'move', card: wild.id, color: from }), 'and back again'); assert.ok(g.act('B', { type: 'end' }), 'still not B\'s turn');
assert.ok(!g.act('A', { type: 'end' })); assert.equal(g.cur.id, 'B');
// the wild itself can be the third play, and moving it then can win the game
g = table(false); const a = g.players[0], size = c => deck.filter(x => x.type === 'prop' && x.colors[0] === c), other = ['brown', 'darkblue', 'utility'].filter(c => c !== from && c !== to).slice(0, 2);
for (const c of [...other]) for (const x of size(c)) g.place(a, x, c); for (const x of size(to).slice(1)) g.place(a, x, to);
a.hand = [wild]; assert.ok(!g.act('A', { type: 'prop', card: wild.id, color: from })); assert.equal(g.phase, 'play'); assert.ok(!g.act('A', { type: 'move', card: wild.id, color: to })); assert.equal(g.phase, 'over'); assert.equal(g.winner, 'A');
// too many cards still means discarding, after the wild move
g = table(true); g.players[0].hand = deck.filter(c => c.type === 'action').slice(0, 8).concat(cash[0]); g.act('A', { type: 'bank', card: cash[0].id }); assert.equal(g.phase, 'play'); g.act('A', { type: 'end' }); assert.equal(g.phase, 'discard');
for (const l of ['easy', 'normal', 'hard']) { g = table(true); bank(g); assert.deepEqual(botMove(g, 'A', l), { type: 'end' }, 'bots just end'); }
console.log('wild after plays test passed');
